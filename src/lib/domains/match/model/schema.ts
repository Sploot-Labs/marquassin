import { sheetSchema } from '#lib/domains/games/model/sheet-schema.ts';
import { parse } from '#lib/shared/model/parse.ts';
import { date, document, identifier, integer, list, name, number, text } from '#lib/shared/model/schema.ts';
import { type Match, MATCH_FORMAT } from './match.ts';
import * as v from 'valibot';

const participant = v.strictObject({
	id: identifier,
	nom: name(40),
	couleur: identifier,
	symbole: identifier,
	joueurs: list(v.strictObject({ id: identifier, nom: name(40) }), 0, 20),
	retire: v.optional(v.boolean())
});
const value = v.union([number, v.boolean(), list(number, 0, 30)]);
const entryKey = v.pipe(
	v.string(),
	v.regex(/^(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i, 'Case inconnue')
);
const action = v.strictObject({
	id: identifier,
	t: date,
	libelle: text(300),
	changements: list(
		v.union([
			v.strictObject({ c: v.literal('participants'), avant: list(participant, 0, 20), apres: list(participant, 0, 20) }),
			v.strictObject({ c: v.literal('manches'), avant: integer(1, 100), apres: integer(1, 100) }),
			v.strictObject({ c: v.literal('note'), avant: text(2000), apres: text(2000) }),
			v.strictObject({ c: v.literal('statut'), avant: v.picklist(['en-cours', 'terminee']), apres: v.picklist(['en-cours', 'terminee']) }),
			v.strictObject({ c: v.literal('termineeLe'), avant: v.nullable(date), apres: v.nullable(date) }),
			v.strictObject({
				c: v.pipe(v.string(), v.regex(/^s:(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i)),
				avant: v.nullable(value),
				apres: v.nullable(value)
			})
		]),
		1,
		50
	)
});
export const matchSchema = v.strictObject({
	...document,
	format: v.literal(MATCH_FORMAT),
	feuille: sheetSchema,
	participants: list(participant, 1, 20),
	manches: integer(1, 100),
	saisies: v.pipe(
		v.record(
			entryKey,
			v.strictObject({ v: v.nullable(value), t: date, o: v.optional(v.literal('photo')) })
		),
		v.check((s) => Object.keys(s).length <= 20000, 'Trop de cases')
	),
	note: text(2000),
	statut: v.picklist(['en-cours', 'terminee']),
	termineeLe: v.nullable(date),
	dates: v.strictObject({
		participants: v.optional(date),
		manches: v.optional(date),
		note: v.optional(date),
		statut: v.optional(date),
		termineeLe: v.optional(date),
		partage: v.optional(date)
	}),
	journal: list(action, 0, 500),
	refaire: list(action, 0, 500),
	position: v.strictObject({
		vue: v.picklist(['saisie', 'tableau']),
		participant: text(64),
		manche: v.union([integer(0, 100), v.literal('F')])
	})
});
export const parseMatch = (d: unknown) => parse<Match>(matchSchema, d);
