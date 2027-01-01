/** Accounts linked to each other, and the identifier that lets one find another. */
import { randomInt } from 'node:crypto';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';

const RELATIVES_MAX = 100;

/** True if the accounts `x` and `y`, two SQL expressions, are linked. */
export const linked = (x: string, y: string) => `EXISTS (SELECT 1 FROM relatives WHERE a = min(${x}, ${y}) AND b = max(${x}, ${y}))`;

/** Capitals, accents and spaces do not count. */
const simplify = (name: string) => name.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export type Relatives = ReturnType<typeof createRelatives>;
export function createRelatives({ one, all, run, now }: Context) {
	const nameOf = (account: string) => one<{ name: string }>('SELECT name FROM accounts WHERE id = ?', account)?.name ?? '';
	const areLinked = (x: string, y: string) => Boolean(one(`SELECT 1 WHERE ${linked('?1', '?2')}`, x, y));
	const listOf = (account: string) =>
		all<{ id: string; name: string }>(
			`SELECT id, name FROM accounts WHERE id IN (SELECT b FROM relatives WHERE a = ?1 UNION SELECT a FROM relatives WHERE b = ?1) ORDER BY name`,
			account
		);

	function link(x: string, y: string) {
		if (x === y || areLinked(x, y)) return;
		for (const account of [x, y])
			if (one<{ n: number }>('SELECT count(*) AS n FROM relatives WHERE a = ?1 OR b = ?1', account)!.n >= RELATIVES_MAX)
				throw new Refusal(400, `La limite de ${RELATIVES_MAX} proches est atteinte.`);
		const [a, b] = [x, y].sort() as [string, string];
		run('INSERT INTO relatives VALUES (?, ?, ?)', a, b, now());
	}
	/** In a group, those who said "It's me" are linked to each other. */
	function linkWithinGroups(account: string) {
		for (const { account: other } of all<{ account: string }>(
			`SELECT DISTINCT q.account FROM cards f JOIN people p ON p.id = f.person AND p.account = ?1
			 JOIN members m ON m.group_id = f.group_id AND m.account = ?1
			 JOIN cards g ON g.group_id = f.group_id JOIN people q ON q.id = g.person AND q.account <> ?1
			 JOIN members n ON n.group_id = f.group_id AND n.account = q.account`,
			account
		))
			link(account, other);
	}

	/** Name and digits, for example Léa#2075. Created on first use. */
	function identifierOf(account: string): string {
		const name = nameOf(account);
		const key = simplify(name);
		const known = one<{ key: string; digits: string }>('SELECT key, digits FROM identifiers WHERE account = ?', account);
		if (known?.key === key) return `${name}#${known.digits}`;
		/* The account changed its name: it keeps its digits if they are free. */
		if (known && !one('SELECT 1 FROM identifiers WHERE key = ? AND digits = ?', key, known.digits)) {
			run('UPDATE identifiers SET key = ? WHERE account = ?', key, account);
			return `${name}#${known.digits}`;
		}
		run('DELETE FROM identifiers WHERE account = ?', account);
		/* Four digits, then more if many people have this name. */
		for (let attempt = 0; ; attempt++) {
			const size = 4 + Math.floor(attempt / 20);
			const digits = String(randomInt(10 ** size)).padStart(size, '0');
			if (one('SELECT 1 FROM identifiers WHERE key = ? AND digits = ?', key, digits)) continue;
			run('INSERT INTO identifiers VALUES (?, ?, ?)', account, key, digits);
			return `${name}#${digits}`;
		}
	}
	function findByIdentifier(written: string): string | undefined {
		const i = written.lastIndexOf('#');
		if (i < 0) throw new Refusal(400, 'Un identifiant ressemble à Léa#2075.');
		return one<{ account: string }>(
			'SELECT account FROM identifiers WHERE key = ? AND digits = ?',
			simplify(written.slice(0, i)),
			written.slice(i + 1).replace(/\s/g, '')
		)?.account;
	}
	return { nameOf, areLinked, listOf, link, linkWithinGroups, identifierOf, findByIdentifier };
}
