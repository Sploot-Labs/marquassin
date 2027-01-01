import { parse } from '#lib/shared/model/parse.ts';
import { document, identifier, integer, list, name, number, text } from '#lib/shared/model/schema.ts';
import { type Condition, type CustomSheet, type Expr, type Sheet, SHEET_FORMAT } from './sheet.ts';
import * as v from 'valibot';

/** Limits: they bound the computing time of an untrusted sheet. */
const MAX_DEPTH = 12;
const MAX_NODES = 400;
const expr: v.GenericSchema<Expr> = v.lazy(() =>
	v.union([
		number,
		identifier,
		v.strictObject({ sum: list(expr, 1, 40) }),
		v.strictObject({ product: list(expr, 1, 10) }),
		v.strictObject({ negate: expr }),
		v.strictObject({ difference: v.strictTuple([expr, expr]) }),
		v.strictObject({ absolute: expr }),
		v.strictObject({ min: list(expr, 1, 20) }),
		v.strictObject({ max: list(expr, 1, 20) }),
		v.strictObject({ quotient: v.strictTuple([expr, expr]) }),
		v.strictObject({ perRound: list(number, 1, 100) }),
		v.strictObject({ roundNumber: v.literal(true) }),
		v.strictObject({ playerCount: v.literal(true) }),
		v.strictObject({ total: v.literal(true) }),
		v.strictObject({ ifEmpty: v.strictTuple([expr, expr]) }),
		v.strictObject({ if: condition, then: expr, else: expr }),
		v.strictObject({ table: v.strictObject({ value: expr, points: list(number, 1, 200) }) }),
		v.strictObject({
			tiers: v.strictObject({
				value: expr,
				thresholds: list(v.strictTuple([number, number]), 1, 50)
			})
		}),
		v.strictObject({
			others: v.strictObject({ operation: v.picklist(['min', 'max', 'sum']), value: expr })
		})
	])
);
const condition: v.GenericSchema<Condition> = v.lazy(() =>
	v.union([
		v.strictObject({
			compare: v.strictTuple([expr, v.picklist(['=', '!=', '<', '<=', '>', '>=']), expr])
		}),
		v.strictObject({ and: list(condition, 1, 10) }),
		v.strictObject({ or: list(condition, 1, 10) }),
		v.strictObject({ not: condition })
	])
);
const fieldBase = {
	id: identifier,
	label: name(60),
	unit: v.optional(text(60)),
	help: v.optional(text(200)),
	section: v.optional(text(60)),
	scope: v.optional(v.picklist(['round', 'match'])),
	optional: v.optional(v.boolean())
};
const field = v.variant('type', [
	v.strictObject({
		...fieldBase,
		type: v.literal('number'),
		min: v.optional(number),
		max: v.optional(number),
		shortcuts: v.optional(list(number, 1, 6))
	}),
	v.strictObject({
		...fieldBase,
		type: v.literal('counter'),
		min: v.optional(number),
		max: v.optional(number),
		values: v.optional(list(number, 1, 100))
	}),
	v.strictObject({ ...fieldBase, type: v.literal('cells'), values: list(number, 1, 30) }),
	v.strictObject({
		...fieldBase,
		type: v.literal('check'),
		points: number,
		exclusive: v.optional(v.boolean())
	}),
	v.strictObject({
		...fieldBase,
		type: v.literal('choice'),
		options: list(v.strictObject({ value: number, label: v.optional(text(30)) }), 1, 12)
	})
]);
const direction = v.picklist(['highest', 'lowest']);
const mode = v.picklist(['individual', 'teams', 'cooperative']);

/* An imported address becomes a link: only https is accepted. */
const url = v.pipe(v.string(), v.maxLength(500), v.regex(/^https:\/\//, 'Adresse https attendue'));
const editorModel = v.strictObject({
	name: name(60),
	theme: v.optional(identifier),
	min: integer(1, 20),
	max: integer(1, 20),
	mode,
	rounds: v.nullable(integer(1, 100)),
	winner: direction,
	threshold: v.nullable(number),
	tieBreak: v.nullable(v.strictObject({ category: identifier, direction })),
	categories: list(
		v.strictObject({
			id: identifier,
			name: name(60),
			type: v.picklist(['number', 'counter', 'bonus']),
			points: number,
			negative: v.boolean(),
			endOfMatch: v.boolean()
		}),
		1,
		30
	)
});

/** Children of an expression or a condition, to walk through it. */
function* nodes(e: unknown, depth = 0): Generator<{ node: unknown; depth: number }> {
	yield { node: e, depth };
	if (depth > MAX_DEPTH * 3 || typeof e !== 'object' || e === null) return;
	for (const [k, x] of Object.entries(e)) {
		if (['points', 'thresholds', 'perRound', 'operation'].includes(k)) continue;
		if (k === 'compare' && Array.isArray(x)) {
			yield* nodes(x[0], depth + 1);
			yield* nodes(x[2], depth + 1);
		} else yield* nodes(x, depth + (Array.isArray(e) ? 0 : 1));
	}
}

/** Checks that the shape alone does not guarantee. Returns a message, or `null`. */
export function findInconsistency(f: Sheet): string | null {
	const known = new Set<string>();
	for (const c of f.fields) {
		if (known.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		known.add(c.id);
	}
	const examine = (e: Expr, where: string, final: boolean): string | null => {
		let n = 0;
		let comparisons = 0;
		for (const { node, depth } of nodes(e)) {
			if (++n > MAX_NODES || depth > MAX_DEPTH) return `Calcul trop complexe : ${where}.`;
			if (typeof node === 'string' && !known.has(node))
				return `« ${node} » est inconnu dans ${where}.`;
			if (typeof node === 'object' && node !== null) {
				if ('others' in node && ++comparisons > 2) return `Trop de comparaisons : ${where}.`;
				if ('total' in node && !final) return `« total » n'est permis qu'en fin de partie.`;
			}
		}
		return null;
	};
	for (const c of f.computations ?? []) {
		if (known.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		const problem = examine(c.value, c.label, c.scope === 'match');
		if (problem) return problem;
		known.add(c.id);
	}
	for (const [e, where, final] of [
		[f.score, 'le score', false],
		[f.final, 'la fin de partie', true],
		...(f.tieBreaks ?? []).map((d) => [d.value, 'le départage', true] as const)
	] as const) {
		const problem = e === undefined ? null : examine(e, where, final);
		if (problem) return problem;
	}
	if (f.players.min > f.players.max) return 'Le minimum de joueurs dépasse le maximum.';
	if (!f.fields.some((c) => c.scope !== 'match')) return 'Il faut au moins une case par manche.';
	return null;
}
export const sheetSchema = v.pipe(
	v.strictObject({
		format: v.literal(SHEET_FORMAT),
		id: identifier,
		version: integer(1, 1e6),
		name: name(60),
		keywords: v.optional(list(text(40), 0, 20)),
		symbol: identifier,
		theme: v.optional(identifier),
		players: v.strictObject({ min: integer(1, 20), max: integer(1, 20) }),
		mode,
		rounds: v.nullable(integer(1, 100)),
		roundName: v.optional(text(30)),
		endThreshold: v.optional(number),
		winner: direction,
		victories: v.optional(list(v.strictObject({ label: name(60), value: expr }), 0, 5)),
		tieBreaks: v.optional(list(v.strictObject({ label: name(60), value: expr, direction }), 0, 5)),
		fields: list(field, 1, 40),
		computations: v.optional(
			list(
				v.strictObject({
					id: identifier,
					label: name(60),
					value: expr,
					scope: v.optional(v.picklist(['round', 'match']))
				}),
				0,
				20
			)
		),
		score: expr,
		final: v.optional(expr),
		source: v.optional(
			v.strictObject({
				title: text(200),
				url: v.optional(url),
				checkedOn: text(20),
				note: v.optional(text(500))
			})
		),
		notes: v.optional(list(text(300), 0, 10)),
		editor: v.optional(editorModel)
	}),
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		const problem = findInconsistency(dataset.value as Sheet);
		if (problem) addIssue({ message: problem });
	})
);
export const customSheetSchema = v.strictObject({ ...document, sheet: sheetSchema });
export const parseSheet = (d: unknown) => parse<Sheet>(sheetSchema, d);
export const parseCustomSheet = (d: unknown) => parse<CustomSheet>(customSheetSchema, d);
