/** Who sees which match. A match shows to another account that played in it and is linked to its author. */
import type { Player } from '../../../src/lib/domains/players/model/player.ts';
import { newId } from '../../shared/codes.ts';
import type { Context } from '../../shared/context.ts';
import type { People } from './people.ts';
import { linked, type Relatives } from './relatives.ts';

/** True if the account can open the match of presence `p`, or removed it from its history. */
export const visibleTo = (account: string) => `(p.auteur = ${account} OR p.auteur IN (SELECT 'groupe:' || groupe FROM membres WHERE compte = ${account})
	OR EXISTS (SELECT 1 FROM vues v WHERE v.compte = ${account} AND v.partie = p.partie))`;

export type Visibility = ReturnType<typeof createVisibility>;
export function createVisibility({ one, all, run, now, nextSequence }: Context, relatives: Relatives, people: People) {
	/** Scope of the matches received from others. */
	const receivedScope = (account: string) => `recues:${account}`;
	function noteWithdrawal(account: string, match: string) {
		run("INSERT OR REPLACE INTO retraits VALUES (?, 'partie', ?, ?)", receivedScope(account), match, nextSequence());
	}

	/** Updates who sees the match. `changed`: its content too, it is sent again to everyone. */
	function distribute(match: string, changed: boolean) {
		const d = one<{ portee: string; supprime: number }>("SELECT portee, supprime FROM documents WHERE type = 'partie' AND id = ?", match);
		const author = d?.portee.startsWith('compte:') ? d.portee.slice(7) : null;
		const views = all<{ compte: string; masquee: number }>('SELECT compte, masquee FROM vues WHERE partie = ?', match);
		if (!author) {
			for (const v of views) noteWithdrawal(v.compte, match);
			run('DELETE FROM vues WHERE partie = ?', match);
			return;
		}
		const wanted = new Set(
			all<{ compte: string }>(
				`SELECT DISTINCT q.compte FROM presences p JOIN fiches f ON f.joueur = p.joueur JOIN personnes q ON q.id = f.personne
				 WHERE p.partie = ?1 AND q.compte IS NOT NULL AND q.compte <> ?2 AND ${linked('q.compte', '?2')}
				 AND (f.compte = ?2 OR ${linked('f.compte', '?2')} OR f.groupe IN (SELECT groupe FROM membres WHERE compte = ?2))`,
				match,
				author
			).map((x) => x.compte)
		);
		for (const v of views) {
			const kept = wanted.delete(v.compte);
			/* After a separation, a match already received stays, and no longer changes. */
			if (!relatives.areLinked(v.compte, author)) continue;
			if (kept || d!.supprime) {
				if (changed && !v.masquee) run('UPDATE vues SET seq = ? WHERE compte = ? AND partie = ?', nextSequence(), v.compte, match);
			} else {
				run('DELETE FROM vues WHERE compte = ? AND partie = ?', v.compte, match);
				noteWithdrawal(v.compte, match);
			}
		}
		for (const account of wanted) {
			run('DELETE FROM retraits WHERE portee = ? AND id = ?', receivedScope(account), match);
			run('INSERT INTO vues VALUES (?, ?, 0, ?)', account, match, nextSequence());
		}
	}
	/** Call after every write of a match. */
	function matchChanged(match: string, account?: string) {
		run('DELETE FROM presences WHERE partie = ?', match);
		run(
			`INSERT OR IGNORE INTO presences
			 SELECT d.id, CASE WHEN d.portee LIKE 'compte:%' THEN substr(d.portee, 8) ELSE d.portee END, json_extract(j.value, '$.id')
			 FROM documents d, json_each(d.contenu, '$.participants') p, json_each(p.value, '$.joueurs') j
			 WHERE d.type = 'partie' AND d.id = ? AND d.supprime = 0 AND json_extract(p.value, '$.retire') IS NOT 1`,
			match
		);
		if (account)
			for (const { joueur, auteur } of all<{ joueur: string; auteur: string }>('SELECT joueur, auteur FROM presences WHERE partie = ?', match))
				if (auteur.startsWith('groupe:')) copyToGroup(account, auteur.slice(7), joueur);
		distribute(match, true);
	}
	/** Brings a player into a group without making them someone else: both stand for the same person. */
	function copyToGroup(account: string, group: string, player: string) {
		const row = people.findPlayer(account, player);
		if (!row || !people.isMember(group, account) || row.portee === `groupe:${group}`) return;
		if (!people.personOf(player) && people.cardsFull(account)) return;
		const person = people.designate(account, player);
		if (one("SELECT 1 FROM fiches f JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.supprime = 0 WHERE f.groupe = ? AND f.personne = ?", group, person.id)) return;
		const { nom, couleur, symbole } = JSON.parse(row.contenu) as Player;
		const t = now();
		const copy: Player = { id: newId(), nom, couleur, symbole, partage: { type: 'groupe', id: group }, creeLe: t, modifieLe: t };
		run("INSERT INTO documents VALUES ('joueur', ?, ?, ?, ?, 0, ?)", copy.id, `groupe:${group}`, account, JSON.stringify(copy), nextSequence());
		run('INSERT INTO fiches VALUES (?, NULL, ?, ?)', copy.id, group, person.id);
	}
	/** After a new link, past matches find their place. */
	function redistribute(persons: string[]) {
		const ids = new Set(
			persons.flatMap((p) =>
				all<{ partie: string }>('SELECT DISTINCT p.partie FROM presences p JOIN fiches f ON f.joueur = p.joueur WHERE f.personne = ?', p).map((x) => x.partie)
			)
		);
		for (const id of ids) distribute(id, false);
	}

	const viewOf = (account: string, match: string) =>
		one<{ auteur: string }>(
			`SELECT substr(d.portee, 8) AS auteur FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie
			 WHERE v.compte = ? AND v.partie = ? AND v.masquee = 0`,
			account,
			match
		);
	const canEdit = (account: string, match: string) => {
		const v = viewOf(account, match);
		return Boolean(v && relatives.areLinked(account, v.auteur));
	};
	/** Removed from one's own history only. Returns false if this account did not see it. */
	function hide(account: string, match: string): boolean {
		if (!viewOf(account, match)) return false;
		run('UPDATE vues SET masquee = 1 WHERE compte = ? AND partie = ?', account, match);
		noteWithdrawal(account, match);
		return true;
	}
	/** A refused correction becomes a copy on the device: the match kept here must not double it. */
	function release(account: string, match: string) {
		if (!viewOf(account, match)) return;
		run('DELETE FROM vues WHERE compte = ? AND partie = ?', account, match);
		noteWithdrawal(account, match);
	}
	return { receivedScope, distribute, matchChanged, copyToGroup, redistribute, canEdit, hide, release };
}
