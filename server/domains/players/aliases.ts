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
		for (const x of mine) if (!cards.has(x.personne)) cards.set(x.personne, x.joueur);
		const known = new Map(mine.map((x) => [x.joueur, cards.get(x.personne)!]));
		const result: Record<string, string> = {};
		for (const s of all<{ joueur: string; mien: string }>('SELECT joueur, mien FROM souvenirs WHERE compte = ?', account))
			if (!known.has(s.joueur) && people.findPlayer(account, s.mien)) result[s.joueur] = known.get(s.mien) ?? s.mien;
		for (const f of all<{ joueur: string; personne: string }>(
			`SELECT f.joueur, f.personne FROM fiches f
			 WHERE f.personne IN (SELECT value FROM json_each(?2)) AND EXISTS (SELECT 1 FROM presences p WHERE p.joueur = f.joueur AND ${visibleTo('?1')})`,
			account,
			JSON.stringify([...cards.keys()])
		))
			result[f.joueur] = cards.get(f.personne)!;
		for (const [player, card] of known)
			if (player === card) delete result[player];
			else result[player] = card;
		return result;
	}
	/** Keeps, after a separation, who was who on the matches already received. */
	const remember = (account: string, player: string, mine: string) =>
		run('INSERT OR REPLACE INTO souvenirs VALUES (?, ?, ?)', account, player, mine);

	/** In the matches of a group a person has a single name: the one of their player in this group. */
	function unify(group: string, matches: Match[]): Match[] {
		const rows = all<{ joueur: string; personne: string; contenu: string | null }>(
			`SELECT f.joueur, f.personne, d.contenu FROM fiches f
			 LEFT JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.portee = ?1 AND d.supprime = 0
			 WHERE f.personne IN (SELECT g.personne FROM presences p JOIN fiches g ON g.joueur = p.joueur WHERE p.auteur = ?1)
			 ORDER BY d.contenu IS NULL, f.rowid`,
			`groupe:${group}`
		);
		const kept = new Map<string, string>();
		const names = new Map<string, string>();
		const to: Record<string, string> = {};
		for (const x of rows) {
			if (!kept.has(x.personne)) kept.set(x.personne, x.joueur);
			const player = kept.get(x.personne)!;
			if (player !== x.joueur) to[x.joueur] = player;
			else if (x.contenu) names.set(player, (JSON.parse(x.contenu) as Player).nom);
		}
		return matches.map((p) => renamePlayers(p, to, names));
	}

	/** The record of each of my players who is linked or shared, or was. */
	function recordsOf(account: string): Record<string, PlayerRecord> {
		const aliases = aliasesOf(account);
		const cards = new Map(people.cardsOf(account).filter((f) => !aliases[f.joueur]).map((f) => [f.joueur, f]));
		const read = (sql: string, ...p: string[]) => all<{ id: string; contenu: string }>(sql, ...p).map((x) => [x.id, x.contenu] as const);
		const records: Record<string, PlayerRecord> = {};
		for (const mine of new Set([...cards.keys(), ...Object.values(aliases)])) {
			const f = cards.get(mine);
			const ids = new Set([mine, ...Object.keys(aliases).filter((x) => aliases[x] === mine)]);
			/* First the matches this account can open or removed from its history. */
			const matches = new Map(
				read(
					`SELECT DISTINCT d.id, d.contenu FROM presences p JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE p.joueur IN (SELECT value FROM json_each(?1)) AND ${visibleTo('?2')}`,
					JSON.stringify([...ids]),
					account
				)
			);
			/* A player known only through the group sticks to the matches one can open. */
			const shared = f && (f.compte ? f.compte === account || relatives.areLinked(f.compte, account) : one('SELECT 1 FROM fiches WHERE compte = ? AND personne = ?', account, f.personne));
			if (f && shared) {
				for (const x of all<{ joueur: string }>('SELECT joueur FROM fiches WHERE personne = ?', f.personne)) ids.add(x.joueur);
				for (const [id, content] of read(
					`SELECT DISTINCT d.id, d.contenu FROM fiches f JOIN presences p ON p.joueur = f.joueur
					 JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE f.personne = ? AND (f.compte = p.auteur OR ${linked('f.compte', 'p.auteur')} OR p.auteur = 'groupe:' || f.groupe
					 OR EXISTS (SELECT 1 FROM membres m WHERE (m.groupe = f.groupe AND m.compte = p.auteur)
						OR ('groupe:' || m.groupe = p.auteur AND m.compte = f.compte)))`,
					f.personne
				))
					matches.set(id, content);
			}
			records[mine] = playerRecord([...matches.values()].map((x) => JSON.parse(x) as Match), ids);
		}
		return records;
	}
	return { aliasesOf, remember, unify, recordsOf };
}
