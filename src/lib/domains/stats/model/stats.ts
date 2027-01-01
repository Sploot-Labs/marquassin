import type { Direction } from '#lib/domains/games/model/sheet.ts';
import type { Match } from '#lib/domains/match/model/match.ts';
import { computeScores, noPoints, type ParticipantResult } from '#lib/domains/match/model/scoring.ts';

export interface PlayerStats {
	id: string;
	nom: string;
	parties: number;
	victoires: number;
	/** From 0 (always last) to 100 (always first), over ranked matches. */
	place: number | null;
	classees: number;
}
/** The record of one person, without the names of the others. */
export interface PlayerRecord {
	parties: number;
	victoires: number;
	jeux: { id: string; nom: string; sens: Direction; parties: number; victoires: number; record: { score: number; le: number } | null }[];
}
export interface GameStats {
	id: string;
	nom: string;
	sens: Direction;
	parties: number;
	moyenne: number | null;
	record: { score: number; joueurs: string[]; le: number } | null;
	dernierLe: number;
}
export interface Statistics {
	joueurs: PlayerStats[];
	jeux: GameStats[];
	parties: number;
}

/** `ids`: every player that stands for this person, from one list to another. */
export function playerRecord(matches: Match[], ids: ReadonlySet<string>): PlayerRecord {
	const games = new Map<string, PlayerRecord['jeux'][number]>();
	for (const match of matches) {
		if (match.statut !== 'terminee' || match.supprimeLe) continue;
		const { ranking } = computeScores(match);
		const r = ranking.find((x) => x.participant.joueurs.some((j) => ids.has(j.id)));
		if (!r) continue;
		const { id, nom: name, gagnant: direction, mode } = match.feuille;
		const game = games.get(id) ?? { id, nom: name, sens: direction, parties: 0, victoires: 0, record: null };
		games.set(id, game);
		game.parties++;
		if (r.winner && mode !== 'cooperatif' && rankPoints(r, ranking) !== null) game.victoires++;
		if (r.total !== null && (!game.record || best(r.total, game.record.score, direction)))
			game.record = { score: r.total, le: match.termineeLe ?? match.modifieLe };
	}
	return mergeRecords([{ parties: 0, victoires: 0, jeux: [...games.values()] }]);
}
/** Adds up records that do not count the same matches. */
export function mergeRecords(records: PlayerRecord[]): PlayerRecord {
	const games = new Map<string, PlayerRecord['jeux'][number]>();
	for (const j of records.flatMap((b) => b.jeux)) {
		const x = games.get(j.id);
		if (!x) {
			games.set(j.id, { ...j });
			continue;
		}
		x.parties += j.parties;
		x.victoires += j.victoires;
		if (j.record && (!x.record || best(j.record.score, x.record.score, x.sens))) x.record = j.record;
	}
	const l = [...games.values()].sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, 'fr'));
	const total = (k: 'parties' | 'victoires') => l.reduce((n, j) => n + j[k], 0);
	return { parties: total('parties'), victoires: total('victoires'), jeux: l };
}

/** Below this number of matches, an average place does not mean much. */
export const MIN_MATCHES = 3;

/**
 * Rank points: 1 for the first, 0 for the last, whatever the number of participants. Ties
 * share their places.
 */
export function rankPoints(r: ParticipantResult, ranking: ParticipantResult[]): number | null {
	const n = ranking.length;
	if (n < 2 || r.total === null) return null;
	const equal = ranking.filter((x) => x.rank === r.rank).length;
	const averageRank = r.rank + (equal - 1) / 2;
	return (n - averageRank) / (n - 1);
}

export function best(a: number, b: number, direction: Direction): boolean {
	return direction === 'plus-haut' ? a > b : a < b;
}

export function computeStatistics(matches: Match[]): Statistics {
	const finished = matches
		.filter((p) => p.statut === 'terminee' && !p.supprimeLe)
		.map((match) => ({ partie: match, resultats: computeScores(match) }))
		.filter((x) => !noPoints(x.resultats));
	const players = new Map<string, PlayerStats & { somme: number; vuLe: number }>();
	const games = new Map<string, GameStats & { somme: number; scores: number }>();

	for (const { partie: match, resultats: results } of finished) {
		const { feuille: sheet } = match;
		const at = match.termineeLe ?? match.modifieLe;
		const { ranking } = results;
		const game = games.get(sheet.id) ?? {
			id: sheet.id,
			nom: sheet.nom,
			sens: sheet.gagnant,
			parties: 0,
			moyenne: null,
			record: null,
			dernierLe: 0,
			somme: 0,
			scores: 0
		};
		games.set(sheet.id, game);
		game.parties++;
		if (at >= game.dernierLe) Object.assign(game, { dernierLe: at, nom: sheet.nom });

		for (const r of ranking) {
			if (r.total !== null) {
				game.somme += r.total;
				game.scores++;
				if (!game.record || best(r.total, game.record.score, game.sens))
					game.record = { score: r.total, joueurs: [r.participant.nom], le: at };
				else if (r.total === game.record.score && !game.record.joueurs.includes(r.participant.nom))
					game.record.joueurs.push(r.participant.nom);
			}
			const points = sheet.mode === 'cooperatif' ? null : rankPoints(r, ranking);
			for (const j of r.participant.joueurs) {
				const line = players.get(j.id) ?? {
					id: j.id,
					nom: j.nom,
					parties: 0,
					victoires: 0,
					place: null,
					classees: 0,
					somme: 0,
					vuLe: 0
				};
				players.set(j.id, line);
				line.parties++;
				if (at >= line.vuLe) Object.assign(line, { vuLe: at, nom: j.nom });
				if (points === null) continue;
				line.classees++;
				line.somme += points;
				if (r.winner) line.victoires++;
			}
		}
	}

	return {
		parties: finished.length,
		joueurs: [...players.values()]
			.map(({ somme: sum, vuLe: _, ...l }) => ({
				...l,
				place: l.classees ? Math.round((sum / l.classees) * 100) : null
			}))
			.sort(
				(a, b) =>
					Number(b.classees >= MIN_MATCHES) - Number(a.classees >= MIN_MATCHES) ||
					(b.place ?? -1) - (a.place ?? -1) ||
					b.victoires - a.victoires ||
					a.nom.localeCompare(b.nom, 'fr')
			),
		jeux: [...games.values()]
			.map(({ somme: sum, scores, ...j }) => ({
				...j,
				moyenne: scores ? Math.round((sum / scores) * 10) / 10 : null
			}))
			.sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, 'fr'))
	};
}

export interface LeagueGame {
	id: string;
	nom: string;
	sens: Direction;
	/** From the best record to the worst. No player name is passed on. */
	groupes: { groupe: string; record: number; rang: number; parties: number }[];
}
export interface League {
	jeux: LeagueGame[];
	classement: { groupe: string; place: number; jeux: number; rang: number }[];
}

/** Compares groups by their records, on the games played by at least two of them. */
export function league(groups: { id: string; parties: Match[] }[]): League {
	const byGame = new Map<string, LeagueGame>();
	for (const g of groups)
		for (const j of computeStatistics(g.parties).jeux) {
			if (!j.record) continue;
			const game = byGame.get(j.id) ?? { id: j.id, nom: j.nom, sens: j.sens, groupes: [] };
			game.groupes.push({ groupe: g.id, record: j.record.score, rang: 0, parties: j.parties });
			byGame.set(j.id, game);
		}
	const games = [...byGame.values()].filter((j) => j.groupes.length > 1);
	const totals = new Map<string, { somme: number; jeux: number }>();
	for (const j of games) {
		j.groupes.sort((a, b) => (j.sens === 'plus-haut' ? b.record - a.record : a.record - b.record));
		for (const g of j.groupes) g.rang = 1 + j.groupes.findIndex((x) => x.record === g.record);
		for (const g of j.groupes) {
			const equal = j.groupes.filter((x) => x.rang === g.rang).length;
			const n = j.groupes.length;
			const c = totals.get(g.groupe) ?? { somme: 0, jeux: 0 };
			c.somme += (n - (g.rang + (equal - 1) / 2)) / (n - 1);
			c.jeux++;
			totals.set(g.groupe, c);
		}
	}
	const ranking = [...totals]
		.map(([group, c]) => ({
			groupe: group,
			place: Math.round((c.somme / c.jeux) * 100),
			jeux: c.jeux,
			rang: 0
		}))
		.sort((a, b) => b.place - a.place || b.jeux - a.jeux);
	for (const l of ranking) l.rang = 1 + ranking.findIndex((x) => x.place === l.place);
	games.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	return { jeux: games, classement: ranking };
}
