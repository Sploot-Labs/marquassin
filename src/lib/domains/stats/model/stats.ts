import type { Direction } from '#lib/domains/games/model/sheet.ts';
import type { Match } from '#lib/domains/match/model/match.ts';
import { computeScores, noPoints, type ParticipantResult } from '#lib/domains/match/model/scoring.ts';

export interface PlayerStats {
	id: string;
	name: string;
	matches: number;
	victories: number;
	/** From 0 (always last) to 100 (always first), over ranked matches. */
	place: number | null;
	ranked: number;
}
/** The record of one person, without the names of the others. */
export interface PlayerRecord {
	matches: number;
	victories: number;
	games: { id: string; name: string; direction: Direction; matches: number; victories: number; record: { score: number; le: number } | null }[];
}
export interface GameStats {
	id: string;
	name: string;
	direction: Direction;
	matches: number;
	average: number | null;
	record: { score: number; players: string[]; le: number } | null;
	lastPlayedAt: number;
}
export interface Statistics {
	players: PlayerStats[];
	games: GameStats[];
	matches: number;
}

/** `ids`: every player that stands for this person, from one list to another. */
export function playerRecord(matches: Match[], ids: ReadonlySet<string>): PlayerRecord {
	const games = new Map<string, PlayerRecord['games'][number]>();
	for (const match of matches) {
		if (match.status !== 'finished' || match.deletedAt) continue;
		const { ranking } = computeScores(match);
		const r = ranking.find((x) => x.participant.players.some((j) => ids.has(j.id)));
		if (!r) continue;
		const { id, name, winner: direction, mode } = match.sheet;
		const game = games.get(id) ?? { id, name, direction, matches: 0, victories: 0, record: null };
		games.set(id, game);
		game.matches++;
		if (r.winner && mode !== 'cooperative' && rankPoints(r, ranking) !== null) game.victories++;
		if (r.total !== null && (!game.record || best(r.total, game.record.score, direction)))
			game.record = { score: r.total, le: match.finishedAt ?? match.updatedAt };
	}
	return mergeRecords([{ matches: 0, victories: 0, games: [...games.values()] }]);
}
/** Adds up records that do not count the same matches. */
export function mergeRecords(records: PlayerRecord[]): PlayerRecord {
	const games = new Map<string, PlayerRecord['games'][number]>();
	for (const j of records.flatMap((b) => b.games)) {
		const x = games.get(j.id);
		if (!x) {
			games.set(j.id, { ...j });
			continue;
		}
		x.matches += j.matches;
		x.victories += j.victories;
		if (j.record && (!x.record || best(j.record.score, x.record.score, x.direction))) x.record = j.record;
	}
	const l = [...games.values()].sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name, 'fr'));
	const total = (k: 'matches' | 'victories') => l.reduce((n, j) => n + j[k], 0);
	return { matches: total('matches'), victories: total('victories'), games: l };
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
	return direction === 'highest' ? a > b : a < b;
}

export function computeStatistics(matches: Match[]): Statistics {
	const finished = matches
		.filter((p) => p.status === 'finished' && !p.deletedAt)
		.map((match) => ({ match, results: computeScores(match) }))
		.filter((x) => !noPoints(x.results));
	const players = new Map<string, PlayerStats & { sum: number; seenAt: number }>();
	const games = new Map<string, GameStats & { sum: number; scores: number }>();

	for (const { match, results } of finished) {
		const { sheet } = match;
		const at = match.finishedAt ?? match.updatedAt;
		const { ranking } = results;
		const game = games.get(sheet.id) ?? {
			id: sheet.id,
			name: sheet.name,
			direction: sheet.winner,
			matches: 0,
			average: null,
			record: null,
			lastPlayedAt: 0,
			sum: 0,
			scores: 0
		};
		games.set(sheet.id, game);
		game.matches++;
		if (at >= game.lastPlayedAt) Object.assign(game, { lastPlayedAt: at, name: sheet.name });

		for (const r of ranking) {
			if (r.total !== null) {
				game.sum += r.total;
				game.scores++;
				if (!game.record || best(r.total, game.record.score, game.direction))
					game.record = { score: r.total, players: [r.participant.name], le: at };
				else if (r.total === game.record.score && !game.record.players.includes(r.participant.name))
					game.record.players.push(r.participant.name);
			}
			const points = sheet.mode === 'cooperative' ? null : rankPoints(r, ranking);
			for (const j of r.participant.players) {
				const line = players.get(j.id) ?? {
					id: j.id,
					name: j.name,
					matches: 0,
					victories: 0,
					place: null,
					ranked: 0,
					sum: 0,
					seenAt: 0
				};
				players.set(j.id, line);
				line.matches++;
				if (at >= line.seenAt) Object.assign(line, { seenAt: at, name: j.name });
				if (points === null) continue;
				line.ranked++;
				line.sum += points;
				if (r.winner) line.victories++;
			}
		}
	}

	return {
		matches: finished.length,
		players: [...players.values()]
			.map(({ sum, seenAt: _, ...l }) => ({
				...l,
				place: l.ranked ? Math.round((sum / l.ranked) * 100) : null
			}))
			.sort(
				(a, b) =>
					Number(b.ranked >= MIN_MATCHES) - Number(a.ranked >= MIN_MATCHES) ||
					(b.place ?? -1) - (a.place ?? -1) ||
					b.victories - a.victories ||
					a.name.localeCompare(b.name, 'fr')
			),
		games: [...games.values()]
			.map(({ sum, scores, ...j }) => ({
				...j,
				average: scores ? Math.round((sum / scores) * 10) / 10 : null
			}))
			.sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name, 'fr'))
	};
}

export interface LeagueGame {
	id: string;
	name: string;
	direction: Direction;
	/** From the best record to the worst. No player name is passed on. */
	groups: { group: string; record: number; rank: number; matches: number }[];
}
export interface League {
	games: LeagueGame[];
	ranking: { group: string; place: number; games: number; rank: number }[];
}

/** Compares groups by their records, on the games played by at least two of them. */
export function league(groups: { id: string; matches: Match[] }[]): League {
	const byGame = new Map<string, LeagueGame>();
	for (const g of groups)
		for (const j of computeStatistics(g.matches).games) {
			if (!j.record) continue;
			const game = byGame.get(j.id) ?? { id: j.id, name: j.name, direction: j.direction, groups: [] };
			game.groups.push({ group: g.id, record: j.record.score, rank: 0, matches: j.matches });
			byGame.set(j.id, game);
		}
	const games = [...byGame.values()].filter((j) => j.groups.length > 1);
	const totals = new Map<string, { sum: number; games: number }>();
	for (const j of games) {
		j.groups.sort((a, b) => (j.direction === 'highest' ? b.record - a.record : a.record - b.record));
		for (const g of j.groups) g.rank = 1 + j.groups.findIndex((x) => x.record === g.record);
		for (const g of j.groups) {
			const equal = j.groups.filter((x) => x.rank === g.rank).length;
			const n = j.groups.length;
			const c = totals.get(g.group) ?? { sum: 0, games: 0 };
			c.sum += (n - (g.rank + (equal - 1) / 2)) / (n - 1);
			c.games++;
			totals.set(g.group, c);
		}
	}
	const ranking = [...totals]
		.map(([group, c]) => ({
			group,
			place: Math.round((c.sum / c.games) * 100),
			games: c.games,
			rank: 0
		}))
		.sort((a, b) => b.place - a.place || b.games - a.games);
	for (const l of ranking) l.rank = 1 + ranking.findIndex((x) => x.place === l.place);
	games.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
	return { games, ranking };
}
