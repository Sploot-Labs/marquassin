/** Accounts linked to each other, and the identifier that lets one find another. */
import { randomInt } from 'node:crypto';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';

const RELATIVES_MAX = 100;

/** True if the accounts `x` and `y`, two SQL expressions, are linked. */
export const linked = (x: string, y: string) => `EXISTS (SELECT 1 FROM proches WHERE a = min(${x}, ${y}) AND b = max(${x}, ${y}))`;

/** Capitals, accents and spaces do not count. */
const simplify = (name: string) => name.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export type Relatives = ReturnType<typeof createRelatives>;
export function createRelatives({ one, all, run, now }: Context) {
	const nameOf = (account: string) => one<{ nom: string }>('SELECT nom FROM comptes WHERE id = ?', account)?.nom ?? '';
	const areLinked = (x: string, y: string) => Boolean(one(`SELECT 1 WHERE ${linked('?1', '?2')}`, x, y));
	const listOf = (account: string) =>
		all<{ id: string; nom: string }>(
			`SELECT id, nom FROM comptes WHERE id IN (SELECT b FROM proches WHERE a = ?1 UNION SELECT a FROM proches WHERE b = ?1) ORDER BY nom`,
			account
		);

	function link(x: string, y: string) {
		if (x === y || areLinked(x, y)) return;
		for (const account of [x, y])
			if (one<{ n: number }>('SELECT count(*) AS n FROM proches WHERE a = ?1 OR b = ?1', account)!.n >= RELATIVES_MAX)
				throw new Refusal(400, `La limite de ${RELATIVES_MAX} proches est atteinte.`);
		const [a, b] = [x, y].sort() as [string, string];
		run('INSERT INTO proches VALUES (?, ?, ?)', a, b, now());
	}
	/** In a group, those who said "It's me" are linked to each other. */
	function linkWithinGroups(account: string) {
		for (const { compte } of all<{ compte: string }>(
			`SELECT DISTINCT q.compte FROM fiches f JOIN personnes p ON p.id = f.personne AND p.compte = ?1
			 JOIN membres m ON m.groupe = f.groupe AND m.compte = ?1
			 JOIN fiches g ON g.groupe = f.groupe JOIN personnes q ON q.id = g.personne AND q.compte <> ?1
			 JOIN membres n ON n.groupe = f.groupe AND n.compte = q.compte`,
			account
		))
			link(account, compte);
	}

	/** Name and digits, for example Léa#2075. Created on first use. */
	function identifierOf(account: string): string {
		const name = nameOf(account);
		const key = simplify(name);
		const known = one<{ cle: string; chiffres: string }>('SELECT cle, chiffres FROM identifiants WHERE compte = ?', account);
		if (known?.cle === key) return `${name}#${known.chiffres}`;
		/* The account changed its name: it keeps its digits if they are free. */
		if (known && !one('SELECT 1 FROM identifiants WHERE cle = ? AND chiffres = ?', key, known.chiffres)) {
			run('UPDATE identifiants SET cle = ? WHERE compte = ?', key, account);
			return `${name}#${known.chiffres}`;
		}
		run('DELETE FROM identifiants WHERE compte = ?', account);
		/* Four digits, then more if many people have this name. */
		for (let attempt = 0; ; attempt++) {
			const size = 4 + Math.floor(attempt / 20);
			const digits = String(randomInt(10 ** size)).padStart(size, '0');
			if (one('SELECT 1 FROM identifiants WHERE cle = ? AND chiffres = ?', key, digits)) continue;
			run('INSERT INTO identifiants VALUES (?, ?, ?)', account, key, digits);
			return `${name}#${digits}`;
		}
	}
	function findByIdentifier(written: string): string | undefined {
		const i = written.lastIndexOf('#');
		if (i < 0) throw new Refusal(400, 'Un identifiant ressemble à Léa#2075.');
		return one<{ compte: string }>(
			'SELECT compte FROM identifiants WHERE cle = ? AND chiffres = ?',
			simplify(written.slice(0, i)),
			written.slice(i + 1).replace(/\s/g, '')
		)?.compte;
	}
	return { nameOf, areLinked, listOf, link, linkWithinGroups, identifierOf, findByIdentifier };
}
