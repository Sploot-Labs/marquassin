/** Who sees which match. A match shows to another account that played in it and is linked to its author. */
import type { Player } from '../../../src/lib/domains/players/model/player.ts';
import { newId } from '../../shared/codes.ts';
import type { Context } from '../../shared/context.ts';
import { idOfScope } from '../../shared/scope.ts';
import type { People } from './people.ts';
import { linked, type Relatives } from './relatives.ts';

/** True if the account can open the match of presence `p`, or removed it from its history. */
export const visibleTo = (account: string) => `(p.author = ${account} OR p.author IN (SELECT 'group:' || group_id FROM members WHERE account = ${account})
	OR EXISTS (SELECT 1 FROM views v WHERE v.account = ${account} AND v.match_id = p.match_id))`;

export type Visibility = ReturnType<typeof createVisibility>;
export function createVisibility({ one, all, run, now, nextSequence }: Context, relatives: Relatives, people: People) {
	/** Scope of the matches received from others. */
	const receivedScope = (account: string) => `received:${account}`;
	function noteWithdrawal(account: string, match: string) {
		run("INSERT OR REPLACE INTO withdrawals VALUES (?, 'match', ?, ?)", receivedScope(account), match, nextSequence());
	}

	/** Updates who sees the match. `changed`: its content too, it is sent again to everyone. */
	function distribute(match: string, changed: boolean) {
		const d = one<{ scope: string; deleted: number }>("SELECT scope, deleted FROM documents WHERE type = 'match' AND id = ?", match);
		const author = d?.scope.startsWith('account:') ? idOfScope(d.scope) : null;
		const views = all<{ account: string; hidden: number }>('SELECT account, hidden FROM views WHERE match_id = ?', match);
		if (!author) {
			for (const v of views) noteWithdrawal(v.account, match);
			run('DELETE FROM views WHERE match_id = ?', match);
			return;
		}
		const wanted = new Set(
			all<{ account: string }>(
				`SELECT DISTINCT q.account FROM presences p JOIN cards f ON f.player = p.player JOIN people q ON q.id = f.person
				 WHERE p.match_id = ?1 AND q.account IS NOT NULL AND q.account <> ?2 AND ${linked('q.account', '?2')}
				 AND (f.account = ?2 OR ${linked('f.account', '?2')} OR f.group_id IN (SELECT group_id FROM members WHERE account = ?2))`,
				match,
				author
			).map((x) => x.account)
		);
		for (const v of views) {
			const kept = wanted.delete(v.account);
			/* After a separation, a match already received stays, and no longer changes. */
			if (!relatives.areLinked(v.account, author)) continue;
			if (kept || d!.deleted) {
				if (changed && !v.hidden) run('UPDATE views SET seq = ? WHERE account = ? AND match_id = ?', nextSequence(), v.account, match);
			} else {
				run('DELETE FROM views WHERE account = ? AND match_id = ?', v.account, match);
				noteWithdrawal(v.account, match);
			}
		}
		for (const account of wanted) {
			run('DELETE FROM withdrawals WHERE scope = ? AND id = ?', receivedScope(account), match);
			run('INSERT INTO views VALUES (?, ?, 0, ?)', account, match, nextSequence());
		}
	}
	/** Call after every write of a match. */
	function matchChanged(match: string, account?: string) {
		run('DELETE FROM presences WHERE match_id = ?', match);
		run(
			`INSERT OR IGNORE INTO presences
			 SELECT d.id, CASE WHEN d.scope LIKE 'account:%' THEN substr(d.scope, 9) ELSE d.scope END, json_extract(j.value, '$.id')
			 FROM documents d, json_each(d.content, '$.participants') p, json_each(p.value, '$.players') j
			 WHERE d.type = 'match' AND d.id = ? AND d.deleted = 0 AND json_extract(p.value, '$.removed') IS NOT 1`,
			match
		);
		if (account)
			for (const { player, author } of all<{ player: string; author: string }>('SELECT player, author FROM presences WHERE match_id = ?', match))
				if (author.startsWith('group:')) copyToGroup(account, idOfScope(author), player);
		distribute(match, true);
	}
	/** Brings a player into a group without making them someone else: both stand for the same person. */
	function copyToGroup(account: string, group: string, player: string) {
		const row = people.findPlayer(account, player);
		if (!row || !people.isMember(group, account) || row.scope === `group:${group}`) return;
		if (!people.personOf(player) && people.cardsFull(account)) return;
		const person = people.designate(account, player);
		if (one("SELECT 1 FROM cards f JOIN documents d ON d.type = 'player' AND d.id = f.player AND d.deleted = 0 WHERE f.group_id = ? AND f.person = ?", group, person.id)) return;
		const { name, color, symbol } = JSON.parse(row.content) as Player;
		const t = now();
		const copy: Player = { id: newId(), name, color, symbol, share: { type: 'group', id: group }, createdAt: t, updatedAt: t };
		run("INSERT INTO documents VALUES ('player', ?, ?, ?, ?, 0, ?)", copy.id, `group:${group}`, account, JSON.stringify(copy), nextSequence());
		run('INSERT INTO cards VALUES (?, NULL, ?, ?)', copy.id, group, person.id);
	}
	/** After a new link, past matches find their place. */
	function redistribute(persons: string[]) {
		const ids = new Set(
			persons.flatMap((p) =>
				all<{ match_id: string }>('SELECT DISTINCT p.match_id FROM presences p JOIN cards f ON f.player = p.player WHERE f.person = ?', p).map((x) => x.match_id)
			)
		);
		for (const id of ids) distribute(id, false);
	}

	const viewOf = (account: string, match: string) =>
		one<{ author: string }>(
			`SELECT substr(d.scope, 9) AS author FROM views v JOIN documents d ON d.type = 'match' AND d.id = v.match_id
			 WHERE v.account = ? AND v.match_id = ? AND v.hidden = 0`,
			account,
			match
		);
	const canEdit = (account: string, match: string) => {
		const v = viewOf(account, match);
		return Boolean(v && relatives.areLinked(account, v.author));
	};
	/** Removed from one's own history only. Returns false if this account did not see it. */
	function hide(account: string, match: string): boolean {
		if (!viewOf(account, match)) return false;
		run('UPDATE views SET hidden = 1 WHERE account = ? AND match_id = ?', account, match);
		noteWithdrawal(account, match);
		return true;
	}
	/** A refused correction becomes a copy on the device: the match kept here must not double it. */
	function release(account: string, match: string) {
		if (!viewOf(account, match)) return;
		run('DELETE FROM views WHERE account = ? AND match_id = ?', account, match);
		noteWithdrawal(account, match);
	}
	return { receivedScope, distribute, matchChanged, copyToGroup, redistribute, canEdit, hide, release };
}
