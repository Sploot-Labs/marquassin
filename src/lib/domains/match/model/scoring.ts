import { fieldsOf, fieldValue, hasFinalRound } from '#lib/domains/games/model/fields.ts';
import type { Condition, Expr, Round, Sheet } from '#lib/domains/games/model/sheet.ts';
import type { Match, Participant } from './match.ts';

export function entryKey(round: Round, participant: string, field: string): string {
	return `${round}|${participant}|${field}`;
}
type ScoringInput = Pick<Match, 'feuille' | 'participants' | 'manches' | 'saisies'>;

interface Context {
	match: ScoringInput;
	active: Participant[];
	participant: string;
	round: Round;
	total: number | null;
}

function knownSum(values: (number | null)[]): number | null {
	let total: number | null = null;
	for (const v of values) if (v !== null) total = (total ?? 0) + v;
	return total;
}

function readName(name: string, ctx: Context): number | null {
	const { feuille: sheet, saisies: entries, manches: rounds } = ctx.match;
	const field = sheet.champs.find((c) => c.id === name);
	if (field) {
		const wholeMatch = field.portee === 'partie';
		const readAt = (m: Round) =>
			fieldValue(field, entries[entryKey(m, ctx.participant, field.id)]?.v);
		if (wholeMatch) return readAt('F');
		if (ctx.round !== 'F') return readAt(ctx.round);
		return knownSum(Array.from({ length: rounds }, (_, m) => readAt(m)));
	}
	const computation = sheet.calculs?.find((c) => c.id === name);
	return computation ? evaluate(computation.valeur, ctx) : null;
}

function evaluateAll(exprs: Expr[], ctx: Context): number[] | null {
	const values: number[] = [];
	for (const e of exprs) {
		const v = evaluate(e, ctx);
		if (v === null) return null;
		values.push(v);
	}
	return values;
}

/**
 * Interprets an expression. A sum ignores empty cells; the other operations stay empty while a
 * value is missing.
 */
function evaluate(e: Expr, ctx: Context): number | null {
	if (typeof e === 'number') return e;
	if (typeof e === 'string') return readName(e, ctx);
	if ('somme' in e) return knownSum(e.somme.map((x) => evaluate(x, ctx)));
	if ('produit' in e) return evaluateAll(e.produit, ctx)?.reduce((a, b) => a * b, 1) ?? null;
	if ('oppose' in e) {
		const v = evaluate(e.oppose, ctx);
		return v === null ? null : 0 - v;
	}
	if ('difference' in e) {
		const v = evaluateAll(e.difference, ctx);
		return v ? v[0]! - v[1]! : null;
	}
	if ('absolu' in e) {
		const v = evaluate(e.absolu, ctx);
		return v === null ? null : Math.abs(v);
	}
	if ('min' in e) {
		const v = evaluateAll(e.min, ctx);
		return v ? Math.min(...v) : null;
	}
	if ('max' in e) {
		const v = evaluateAll(e.max, ctx);
		return v ? Math.max(...v) : null;
	}
	if ('quotient' in e) {
		const v = evaluateAll(e.quotient, ctx);
		return v && v[1] !== 0 ? Math.floor(v[0]! / v[1]!) : null;
	}
	if ('parManche' in e) {
		if (ctx.round === 'F') return null;
		return e.parManche[Math.min(ctx.round, e.parManche.length - 1)] ?? null;
	}
	if ('numeroManche' in e) return ctx.round === 'F' ? null : ctx.round + 1;
	if ('nombreJoueurs' in e) return ctx.active.length;
	if ('total' in e) return ctx.total;
	if ('siVide' in e) return evaluate(e.siVide[0], ctx) ?? evaluate(e.siVide[1], ctx);
	if ('si' in e) {
		const c = test(e.si, ctx);
		return c === null ? null : evaluate(c ? e.alors : e.sinon, ctx);
	}
	if ('table' in e) {
		const v = evaluate(e.table.valeur, ctx);
		if (v === null) return null;
		const i = Math.max(0, Math.min(Math.floor(v), e.table.points.length - 1));
		return e.table.points[i] ?? null;
	}
	if ('paliers' in e) {
		const v = evaluate(e.paliers.valeur, ctx);
		if (v === null) return null;
		let points = 0;
		let reached = -Infinity;
		for (const [threshold, p] of e.paliers.seuils)
			if (v >= threshold && threshold > reached) [reached, points] = [threshold, p];
		return points;
	}
	const { operation, valeur: value } = e.autres;
	const values = ctx.active
		.filter((p) => p.id !== ctx.participant)
		.map((p) => evaluate(value, { ...ctx, participant: p.id }))
		.filter((v) => v !== null);
	if (values.length === 0) return null;
	if (operation === 'min') return Math.min(...values);
	if (operation === 'max') return Math.max(...values);
	return values.reduce((a, b) => a + b, 0);
}

/** Three-valued logic: `null` while the answer depends on an empty cell. */
function test(c: Condition, ctx: Context): boolean | null {
	if ('compare' in c) {
		const [ga, op, da] = c.compare;
		const g = evaluate(ga, ctx);
		const d = evaluate(da, ctx);
		if (g === null || d === null) return null;
		switch (op) {
			case '=':
				return g === d;
			case '!=':
				return g !== d;
			case '<':
				return g < d;
			case '<=':
				return g <= d;
			case '>':
				return g > d;
			case '>=':
				return g >= d;
		}
	}
	if ('et' in c) {
		const r = c.et.map((x) => test(x, ctx));
		return r.includes(false) ? false : r.includes(null) ? null : true;
	}
	if ('ou' in c) {
		const r = c.ou.map((x) => test(x, ctx));
		return r.includes(true) ? true : r.includes(null) ? null : false;
	}
	const r = test(c.non, ctx);
	return r === null ? null : !r;
}

export interface CellResult {
	/** `null` while nothing that counts was entered. */
	score: number | null;
	computations: Record<string, number | null>;
	/** Required fields still empty. */
	missing: string[];
}

export interface ParticipantResult {
	participant: Participant;
	rounds: CellResult[];
	/** `null` if the sheet has nothing to enter at the end of the match. */
	final: CellResult | null;
	total: number | null;
	tieBreaks: (number | null)[];
	/** Label of the victory won without counting points. */
	victory: string | null;
	rank: number;
	tied: boolean;
	winner: boolean;
}

export interface Results {
	participants: ParticipantResult[];
	/** Active participants, from first to last. */
	ranking: ParticipantResult[];
	emptyCells: number;
	/** A tie-break decided the first place. */
	tieBreak: string | null;
	/** The sheet says the match is over. */
	endReached: boolean;
}

function computeCell(ctx: Context, score: Expr | undefined): CellResult {
	const { feuille: sheet, saisies: entries } = ctx.match;
	const scope = ctx.round === 'F' ? 'partie' : 'manche';
	const computations: Record<string, number | null> = {};
	for (const c of sheet.calculs ?? [])
		if ((c.portee ?? 'manche') === scope) computations[c.id] = evaluate(c.valeur, ctx);
	const fields = fieldsOf(sheet, ctx.round);
	const missing = fields
		.filter(
			(c) =>
				!c.facultatif &&
				c.type !== 'case' &&
				fieldValue(c, entries[entryKey(ctx.round, ctx.participant, c.id)]?.v) === null
		)
		.map((c) => c.id);
	/*
	 * A round where nothing was entered has no score, even if a checkbox is worth zero by default.
	 */
	const touched = fields.some((c) => {
		const v = entries[entryKey(ctx.round, ctx.participant, c.id)]?.v;
		return v !== undefined && v !== null && v !== false;
	});
	return {
		score: score === undefined || (!touched && missing.length > 0) ? null : evaluate(score, ctx),
		computations,
		missing
	};
}

export function computeScores(match: ScoringInput): Results {
	const { feuille: sheet, participants } = match;
	const active = participants.filter((p) => !p.retire);
	const final = hasFinalRound(sheet) || sheet.final !== undefined;

	const results = participants.map((participant): ParticipantResult => {
		const base = { match, active, participant: participant.id, total: null };
		const rounds = Array.from({ length: match.manches }, (_, round) =>
			computeCell({ ...base, round }, sheet.score)
		);
		const roundsTotal = knownSum(rounds.map((m) => m.score));
		const finalCtx: Context = { ...base, round: 'F', total: roundsTotal };
		const finalCell = final ? computeCell(finalCtx, sheet.final) : null;
		return {
			participant,
			rounds,
			final: finalCell,
			total: knownSum([roundsTotal, finalCell?.score ?? null]),
			victory: sheet.victoires?.find((x) => (evaluate(x.valeur, finalCtx) ?? 0) > 0)?.libelle ?? null,
			tieBreaks: (sheet.departage ?? []).map((d) => evaluate(d.valeur, finalCtx)),
			rank: 0,
			tied: false,
			winner: false
		};
	});

	const { ranking, tieBreak } = rank(results, sheet);
	const playing = results.filter((r) => !r.participant.retire);
	const decided = playing.some((r) => r.victory);
	/* A decided victory stops the count: what is missing is no longer expected. */
	const emptyCells = decided ? 0 : playing.reduce(
		(n, r) =>
			n +
			r.rounds.reduce((a, m) => a + m.missing.length, 0) +
			(r.final?.missing.length ?? 0),
		0
	);
	const lastComplete =
		playing.length > 0 && playing.every((r) => (r.rounds.at(-1)?.missing.length ?? 1) === 0);
	const finalComplete = playing.every((r) => (r.final?.missing.length ?? 0) === 0);
	const threshold = sheet.seuilFin;
	const thresholdReached =
		threshold !== undefined && playing.some((r) => r.total !== null && r.total >= threshold);
	const roundsDone = sheet.manches !== null && match.manches >= sheet.manches;

	return {
		participants: results,
		ranking,
		emptyCells,
		tieBreak,
		endReached: decided || (lastComplete && finalComplete && (roundsDone || thresholdReached))
	};
}

/** Nobody has points: the match was not played. Zero is a point entered. */
export const noPoints = (r: Results): boolean => r.ranking.every((x) => x.total === null && x.victory === null);

/** No cell filled: there is nothing to lose. A bid without a score is already an entry. */
export const nothingEntered = ({ saisies: entries }: Pick<Match, 'saisies'>): boolean =>
	Object.values(entries).every(({ v }) => v === null || v === false);

export interface Omission {
	participant: Participant;
	round: Round;
}

/** Who stayed empty in a round where someone else has points. */
export function findOmissions({ feuille: sheet }: Pick<Match, 'feuille'>, r: Results): Omission[] {
	if (r.ranking.some((x) => x.victory)) return [];
	const playing = r.participants.filter((x) => !x.participant.retire);
	const rounds: Round[] = (playing[0]?.rounds ?? []).map((_, i) => i);
	if (hasFinalRound(sheet)) rounds.push('F');
	return rounds.flatMap((round) => {
		const score = (x: ParticipantResult) => (round === 'F' ? x.final : x.rounds[round])?.score ?? null;
		const empty = playing.filter((x) => score(x) === null);
		return empty.length === playing.length ? [] : empty.map((x) => ({ participant: x.participant, round }));
	});
}

function compare(a: number | null, b: number | null, direction: 'plus-haut' | 'plus-bas'): number {
	if (a === b) return 0;
	if (a === null) return 1;
	if (b === null) return -1;
	return direction === 'plus-haut' ? b - a : a - b;
}

function rank(results: ParticipantResult[], sheet: Sheet) {
	const criteria = sheet.departage ?? [];
	const compareResults = (a: ParticipantResult, b: ParticipantResult) => {
		if (!a.victory !== !b.victory) return a.victory ? -1 : 1;
		const t = compare(a.total, b.total, sheet.gagnant);
		if (t !== 0) return t;
		for (const [i, c] of criteria.entries()) {
			const d = compare(a.tieBreaks[i] ?? null, b.tieBreaks[i] ?? null, c.sens);
			if (d !== 0) return d;
		}
		return 0;
	};
	const ranking = results.filter((r) => !r.participant.retire).sort(compareResults);
	ranking.forEach((r, i) => {
		const previous = ranking[i - 1];
		r.rank = previous && compareResults(previous, r) === 0 ? previous.rank : i + 1;
	});
	for (const r of ranking) {
		r.tied = r.total !== null && ranking.some((x) => x !== r && x.rank === r.rank);
		r.winner = r.rank === 1 && (r.total !== null || r.victory !== null);
	}
	const [first, second] = ranking;
	let tieBreak: string | null = null;
	if (first && second && !first.victory && first.total !== null && first.total === second.total) {
		const i = criteria.findIndex((_, k) => first.tieBreaks[k] !== second.tieBreaks[k]);
		tieBreak = criteria[i]?.libelle ?? null;
	}
	return { ranking, tieBreak };
}
