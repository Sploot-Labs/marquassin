/** One name per person: which player of my list each player of others stands for. */
import type { Match } from '../../../src/lib/domains/match/model/match.ts';
import { renamePlayers } from '../../../src/lib/domains/match/model/play.ts';
import type { Player } from '../../../src/lib/domains/players/model/player.ts';
import { playerRecord, type PlayerRecord } from '../../../src/lib/domains/stats/model/stats.ts';
import type { Context } from '../../shared/context.ts';
import type { People } from './people.ts';
import { linked, type Relatives } from './relatives.ts';
import { visibleTo } from './visibility.ts';

export type Aliases = ReturnType<typeof createAliases>;
export function createAliases({ one, all, run }: Context, relatives: Relatives, people: People) {
	/** Every player that stands for someone in my list, to their card: my duplicates together, and those of other lists seen in my matches. */
	function aliasesOf(account: string): Record<string, string> {
		const mine = people.cardsOf(account);
		const cards = new Map<string, string>();
		for (const x of mine) if (!cards.has(x.person)) cards.set(x.person, x.player);
		const known = new Map(mine.map((x) => [x.player, cards.get(x.person)!]));
		const result: Record<string, string> = {};
		for (const s of all<{ player: string; mine: string }>('SELECT player, mine FROM memories WHERE account = ?', account))
			if (!known.has(s.player) && people.findPlayer(account, s.mine)) result[s.player] = known.get(s.mine) ?? s.mine;
		for (const f of all<{ player: string; person: string }>(
			`SELECT f.player, f.person FROM cards f
			 WHERE f.person IN (SELECT value FROM json_each(?2)) AND EXISTS (SELECT 1 FROM presences p WHERE p.player = f.player AND ${visibleTo('?1')})`,
			account,
			JSON.stringify([...cards.keys()])
		))
			result[f.player] = cards.get(f.person)!;
		for (const [player, card] of known)
			if (player === card) delete result[player];
			else result[player] = card;
		return result;
	}
	/** Keeps, after a separation, who was who on the matches already received. */
	const remember = (account: string, player: string, mine: string) =>
		run('INSERT OR REPLACE INTO memories VALUES (?, ?, ?)', account, player, mine);

	/** In the matches of a group a person has a single name: the one of their player in this group. */
	function unify(group: string, matches: Match[]): Match[] {
		const rows = all<{ player: string; person: string; content: string | null }>(
			`SELECT f.player, f.person, d.content FROM cards f
			 LEFT JOIN documents d ON d.type = 'player' AND d.id = f.player AND d.scope = ?1 AND d.deleted = 0
			 WHERE f.person IN (SELECT g.person FROM presences p JOIN cards g ON g.player = p.player WHERE p.author = ?1)
			 ORDER BY d.content IS NULL, f.rowid`,
			`group:${group}`
		);
		const kept = new Map<string, string>();
		const names = new Map<string, string>();
		const to: Record<string, string> = {};
		for (const x of rows) {
			if (!kept.has(x.person)) kept.set(x.person, x.player);
			const player = kept.get(x.person)!;
			if (player !== x.player) to[x.player] = player;
			else if (x.content) names.set(player, (JSON.parse(x.content) as Player).name);
		}
		return matches.map((p) => renamePlayers(p, to, names));
	}

	/** The record of each of my players who is linked or shared, or was. */
	function recordsOf(account: string): Record<string, PlayerRecord> {
		const aliases = aliasesOf(account);
		const cards = new Map(people.cardsOf(account).filter((f) => !aliases[f.player]).map((f) => [f.player, f]));
		const read = (sql: string, ...p: string[]) => all<{ id: string; content: string }>(sql, ...p).map((x) => [x.id, x.content] as const);
		const records: Record<string, PlayerRecord> = {};
		for (const mine of new Set([...cards.keys(), ...Object.values(aliases)])) {
			const f = cards.get(mine);
			const ids = new Set([mine, ...Object.keys(aliases).filter((x) => aliases[x] === mine)]);
			/* First the matches this account can open or removed from its history. */
			const matches = new Map(
				read(
					`SELECT DISTINCT d.id, d.content FROM presences p JOIN documents d ON d.type = 'match' AND d.id = p.match_id AND d.deleted = 0
					 WHERE p.player IN (SELECT value FROM json_each(?1)) AND ${visibleTo('?2')}`,
					JSON.stringify([...ids]),
					account
				)
			);
			/* A player known only through the group sticks to the matches one can open. */
			const shared = f && (f.account ? f.account === account || relatives.areLinked(f.account, account) : one('SELECT 1 FROM cards WHERE account = ? AND person = ?', account, f.person));
			if (f && shared) {
				for (const x of all<{ player: string }>('SELECT player FROM cards WHERE person = ?', f.person)) ids.add(x.player);
				for (const [id, content] of read(
					`SELECT DISTINCT d.id, d.content FROM cards f JOIN presences p ON p.player = f.player
					 JOIN documents d ON d.type = 'match' AND d.id = p.match_id AND d.deleted = 0
					 WHERE f.person = ? AND (f.account = p.author OR ${linked('f.account', 'p.author')} OR p.author = 'group:' || f.group_id
					 OR EXISTS (SELECT 1 FROM members m WHERE (m.group_id = f.group_id AND m.account = p.author)
						OR ('group:' || m.group_id = p.author AND m.account = f.account)))`,
					f.person
				))
					matches.set(id, content);
			}
			records[mine] = playerRecord([...matches.values()].map((x) => JSON.parse(x) as Match), ids);
		}
		return records;
	}
	return { aliasesOf, remember, unify, recordsOf };
}
