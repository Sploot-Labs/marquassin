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
		run('UPDATE cards SET account = ?, group_id = ? WHERE player = ?', type === 'account' ? id : null, type === 'group' ? id : null, player);
	}
	/** Deleting a spare card does not stop the sharing: another one still stands for this person. */
	function playerDeleted(account: string, player: string) {
		const p = people.personOf(player);
		if (p && !people.cardsOf(account).some((x) => x.person === p.id)) stop(account, player);
	}
	/** This player no longer stands for the same person as the others. */
	function detach(account: string, player: string) {
		people.requirePlayer(account, player);
		const card = one<{ account: string | null }>('SELECT account FROM cards WHERE player = ?', player);
		if (!card) return;
		const p = people.personOf(player)!;
		if (!card.account && p.account && p.account !== account) throw new Refusal(403, 'Ce joueur est relié à un compte : seule cette personne peut le séparer.');
		run('DELETE FROM cards WHERE player = ?', player);
		people.removeUnused();
		for (const { match_id: match } of all<{ match_id: string }>('SELECT match_id FROM presences WHERE player = ?', player)) visibility.distribute(match, false);
	}
	function stop(account: string, player: string) {
		const p = people.personOf(player);
		const card = one<{ account: string | null; group_id: string | null }>('SELECT account, group_id FROM cards WHERE player = ?', player);
		if (!p || !card || p.account === account || !(card.account === account || (card.group_id && people.isMember(card.group_id, account)))) return;
		const affected = new Set([account, ...all<{ account: string }>('SELECT account FROM cards WHERE person = ? AND account IS NOT NULL', p.id).map((x) => x.account)]);
		if (p.account) affected.add(p.account);
		const before = [...affected].map((x) => [x, aliases.aliasesOf(x)] as const);
		if (p.account) {
			/* Players without an account shared with this person stop going through as well. */
			run(
				`DELETE FROM cards WHERE account = ?1 AND person IN (
					SELECT f.person FROM cards f JOIN people q ON q.id = f.person WHERE f.account = ?2 AND q.account IS NULL)`,
				account,
				p.account
			);
			const [a, b] = [account, p.account].sort() as [string, string];
			run('DELETE FROM relatives WHERE a = ? AND b = ?', a, b);
			const self = people.personOfAccount(account);
			if (self) run('DELETE FROM cards WHERE account = ? AND person = ?', p.account, self.id);
			run('DELETE FROM proposals WHERE (sender = ?1 AND recipient = ?2) OR (sender = ?2 AND recipient = ?1)', account, p.account);
		}
		run('DELETE FROM cards WHERE account = ? AND person = ?', account, p.id);
		people.removeUnused();
		for (const [x, previous] of before) {
			const after = aliases.aliasesOf(x);
			for (const [other, mine] of Object.entries(previous)) if (!after[other]) aliases.remember(x, other, mine);
		}
	}
	/** The matches of a deleted account stay with those who saw them. */
	function bequeath(account: string) {
		const names = new Map(
			all<{ account: string }>(
				"SELECT DISTINCT v.account FROM views v JOIN documents d ON d.type = 'match' AND d.id = v.match_id WHERE d.scope = ?",
				`account:${account}`
			).map((v) => [v.account, aliases.aliasesOf(v.account)])
		);
		for (const [v, l] of names) for (const [x, mine] of Object.entries(l)) aliases.remember(v, x, mine);
		for (const { match_id: match } of all<{ match_id: string }>(
			"SELECT DISTINCT v.match_id FROM views v JOIN documents d ON d.type = 'match' AND d.id = v.match_id WHERE d.scope = ? AND d.deleted = 0 AND v.hidden = 0",
			`account:${account}`
		)) {
			const { account: heir } = one<{ account: string }>('SELECT account FROM views WHERE match_id = ? AND hidden = 0 ORDER BY rowid LIMIT 1', match)!;
			const doc = JSON.parse(one<{ content: string }>("SELECT content FROM documents WHERE type = 'match' AND id = ?", match)!.content) as Match;
			const t = Math.max(now(), doc.updatedAt + 1);
			doc.share = { type: 'account', id: heir };
			doc.updatedAt = doc.dates.share = t;
			const mine = names.get(heir)!;
			const others = all<{ account: string }>('SELECT account FROM views WHERE match_id = ? AND account <> ?', match, heir);
			for (const j of doc.participants.flatMap((p) => p.players)) {
				const replacement = mine[j.id];
				if (!replacement) continue;
				for (const { account: v } of others) if (names.get(v)?.[j.id]) aliases.remember(v, replacement, names.get(v)![j.id]!);
				j.id = replacement;
			}
			run('DELETE FROM views WHERE account = ? AND match_id = ?', heir, match);
			run(
				"UPDATE documents SET scope = ?, author = ?, content = ?, seq = ? WHERE type = 'match' AND id = ?",
				`account:${heir}`, heir, JSON.stringify(doc), nextSequence(), match
			);
			run('DELETE FROM presences WHERE match_id = ?', match);
			for (const j of doc.participants.filter((p) => !p.removed).flatMap((p) => p.players))
				run('INSERT OR IGNORE INTO presences VALUES (?, ?, ?)', match, heir, j.id);
		}
		run('DELETE FROM presences WHERE author = ?', account);
	}
	return { move, playerDeleted, detach, stop, bequeath };
}
