import { sheetSchema } from '#lib/domains/games/model/sheet-schema.ts';
import { parse } from '#lib/shared/model/parse.ts';
import { date, document, identifier, integer, list, name, number, text } from '#lib/shared/model/schema.ts';
import { type Match, MATCH_FORMAT } from './match.ts';
import * as v from 'valibot';

const participant = v.strictObject({
	id: identifier,
	name: name(40),
	color: identifier,
	symbol: identifier,
	players: list(v.strictObject({ id: identifier, name: name(40) }), 0, 20),
	removed: v.optional(v.boolean())
});
const value = v.union([number, v.boolean(), list(number, 0, 30)]);
const entryKey = v.pipe(
	v.string(),
	v.regex(/^(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i, 'Case inconnue')
);
const action = v.strictObject({
	id: identifier,
	t: date,
	label: text(300),
	changes: list(
		v.union([
			v.strictObject({ c: v.literal('participants'), before: list(participant, 0, 20), after: list(participant, 0, 20) }),
			v.strictObject({ c: v.literal('rounds'), before: integer(1, 100), after: integer(1, 100) }),
			v.strictObject({ c: v.literal('note'), before: text(2000), after: text(2000) }),
			v.strictObject({ c: v.literal('status'), before: v.picklist(['in-progress', 'finished']), after: v.picklist(['in-progress', 'finished']) }),
			v.strictObject({ c: v.literal('finishedAt'), before: v.nullable(date), after: v.nullable(date) }),
			v.strictObject({
				c: v.pipe(v.string(), v.regex(/^s:(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i)),
				before: v.nullable(value),
				after: v.nullable(value)
			})
		]),
		1,
		50
	)
});
export const matchSchema = v.strictObject({
	...document,
	format: v.literal(MATCH_FORMAT),
	sheet: sheetSchema,
	participants: list(participant, 1, 20),
	rounds: integer(1, 100),
	entries: v.pipe(
		v.record(
			entryKey,
			v.strictObject({ v: v.nullable(value), t: date, o: v.optional(v.literal('photo')) })
		),
		v.check((s) => Object.keys(s).length <= 20000, 'Trop de cases')
	),
	note: text(2000),
	status: v.picklist(['in-progress', 'finished']),
	finishedAt: v.nullable(date),
	dates: v.strictObject({
		participants: v.optional(date),
		rounds: v.optional(date),
		note: v.optional(date),
		status: v.optional(date),
		finishedAt: v.optional(date),
		share: v.optional(date)
	}),
	log: list(action, 0, 500),
	redo: list(action, 0, 500),
	position: v.strictObject({
		view: v.picklist(['entry', 'table']),
		participant: text(64),
		round: v.union([integer(0, 100), v.literal('F')])
	})
});
export const parseMatch = (d: unknown) => parse<Match>(matchSchema, d);
