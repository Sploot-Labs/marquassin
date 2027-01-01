/** Ending a link: a player moved or deleted, a sharing stopped, an account closed. */
import type { Match } from '../../../src/lib/domains/match/model/match.ts';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { Aliases } from './aliases.ts';
import type { People } from './people.ts';
import type { Visibility } from './visibility.ts';

export function createSeparation(
	{ one, all, run, now, nextSequence }: Context,
	people: People,
	visibility: Visibility,
	aliases: Aliases
) {
	/** The player went to another list or group. */
	function move(player: string, scope: string) {
		const [type, id] = scope.split(':') as [string, string];
		run('UPDATE fiches SET compte = ?, groupe = ? WHERE joueur = ?', type === 'compte' ? id : null, type === 'groupe' ? id : null, player);
	}
	/** Deleting a spare card does not stop the sharing: another one still stands for this person. */
	function playerDeleted(account: string, player: string) {
		const p = people.personOf(player);
		if (p && !people.cardsOf(account).some((x) => x.personne === p.id)) stop(account, player);
	}
	/** This player no longer stands for the same person as the others. */
	function detach(account: string, player: string) {
		people.requirePlayer(account, player);
		const card = one<{ compte: string | null }>('SELECT compte FROM fiches WHERE joueur = ?', player);
		if (!card) return;
		const p = people.personOf(player)!;
		if (!card.compte && p.compte && p.compte !== account) throw new Refusal(403, 'Ce joueur est relié à un compte : seule cette personne peut le séparer.');
		run('DELETE FROM fiches WHERE joueur = ?', player);
		people.removeUnused();
		for (const { partie } of all<{ partie: string }>('SELECT partie FROM presences WHERE joueur = ?', player)) visibility.distribute(partie, false);
	}
	function stop(account: string, player: string) {
		const p = people.personOf(player);
		const card = one<{ compte: string | null; groupe: string | null }>('SELECT compte, groupe FROM fiches WHERE joueur = ?', player);
		if (!p || !card || p.compte === account || !(card.compte === account || (card.groupe && people.isMember(card.groupe, account)))) return;
		const affected = new Set([account, ...all<{ compte: string }>('SELECT compte FROM fiches WHERE personne = ? AND compte IS NOT NULL', p.id).map((x) => x.compte)]);
		if (p.compte) affected.add(p.compte);
		const before = [...affected].map((x) => [x, aliases.aliasesOf(x)] as const);
		if (p.compte) {
			/* Players without an account shared with this person stop going through as well. */
			run(
				`DELETE FROM fiches WHERE compte = ?1 AND personne IN (
					SELECT f.personne FROM fiches f JOIN personnes q ON q.id = f.personne WHERE f.compte = ?2 AND q.compte IS NULL)`,
				account,
				p.compte
			);
			const [a, b] = [account, p.compte].sort() as [string, string];
			run('DELETE FROM proches WHERE a = ? AND b = ?', a, b);
			const self = people.personOfAccount(account);
			if (self) run('DELETE FROM fiches WHERE compte = ? AND personne = ?', p.compte, self.id);
			run('DELETE FROM propositions WHERE (de = ?1 AND vers = ?2) OR (de = ?2 AND vers = ?1)', account, p.compte);
		}
		run('DELETE FROM fiches WHERE compte = ? AND personne = ?', account, p.id);
		people.removeUnused();
		for (const [x, previous] of before) {
			const after = aliases.aliasesOf(x);
			for (const [other, mine] of Object.entries(previous)) if (!after[other]) aliases.remember(x, other, mine);
		}
	}
	/** The matches of a deleted account stay with those who saw them. */
	function bequeath(account: string) {
		const names = new Map(
			all<{ compte: string }>(
				"SELECT DISTINCT v.compte FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie WHERE d.portee = ?",
				`compte:${account}`
			).map((v) => [v.compte, aliases.aliasesOf(v.compte)])
		);
		for (const [v, l] of names) for (const [x, mine] of Object.entries(l)) aliases.remember(v, x, mine);
		for (const { partie } of all<{ partie: string }>(
			"SELECT DISTINCT v.partie FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie WHERE d.portee = ? AND d.supprime = 0 AND v.masquee = 0",
			`compte:${account}`
		)) {
			const { compte: heir } = one<{ compte: string }>('SELECT compte FROM vues WHERE partie = ? AND masquee = 0 ORDER BY rowid LIMIT 1', partie)!;
			const doc = JSON.parse(one<{ contenu: string }>("SELECT contenu FROM documents WHERE type = 'partie' AND id = ?", partie)!.contenu) as Match;
			const t = Math.max(now(), doc.modifieLe + 1);
			doc.partage = { type: 'compte', id: heir };
			doc.modifieLe = doc.dates.partage = t;
			const mine = names.get(heir)!;
			const others = all<{ compte: string }>('SELECT compte FROM vues WHERE partie = ? AND compte <> ?', partie, heir);
			for (const j of doc.participants.flatMap((p) => p.joueurs)) {
				const replacement = mine[j.id];
				if (!replacement) continue;
				for (const { compte: v } of others) if (names.get(v)?.[j.id]) aliases.remember(v, replacement, names.get(v)![j.id]!);
				j.id = replacement;
			}
			run('DELETE FROM vues WHERE compte = ? AND partie = ?', heir, partie);
			run(
				"UPDATE documents SET portee = ?, auteur = ?, contenu = ?, seq = ? WHERE type = 'partie' AND id = ?",
				`compte:${heir}`, heir, JSON.stringify(doc), nextSequence(), partie
			);
			run('DELETE FROM presences WHERE partie = ?', partie);
			for (const j of doc.participants.filter((p) => !p.retire).flatMap((p) => p.joueurs))
				run('INSERT OR IGNORE INTO presences VALUES (?, ?, ?)', partie, heir, j.id);
		}
		run('DELETE FROM presences WHERE auteur = ?', account);
	}
	return { move, playerDeleted, detach, stop, bequeath };
}
