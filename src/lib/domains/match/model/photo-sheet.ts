/** Checks photo sheets and the answers of Claude. Server and tools only. */
import * as v from 'valibot';
import { fieldsOf } from '#lib/domains/games/model/fields.ts';
import type { Field, Sheet } from '#lib/domains/games/model/sheet.ts';
import { parse, type ParseResult } from '#lib/shared/model/parse.ts';
import type { PhotoReading, PhotoSheet } from './photo-reading.ts';

const MAX_ITEMS = 60;
const READABLE = ['nombre', 'compteur', 'cases'];

const sentence = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
/** An object with exactly one entry per line of the sheet. */
const byField = <T extends v.GenericSchema>(sheet: Sheet, schema: (c: Field) => T) =>
	v.strictObject(Object.fromEntries(fieldsOf(sheet, 0).map((c) => [c.id, schema(c)])));

export function parsePhotoSheet(d: unknown, sheet: Sheet): ParseResult<PhotoSheet> {
	const unreadable = fieldsOf(sheet, 0).find((c) => !READABLE.includes(c.type));
	if (unreadable) return { ok: false, message: `${unreadable.id} : une ligne de type « ${unreadable.type} » ne se lit pas sur une photo.` };
	return parse<PhotoSheet>(
		v.strictObject({
			jeu: v.literal(sheet.id),
			consigne: sentence(300),
			contexte: sentence(6000),
			champs: byField(sheet, () => sentence(1000))
		}),
		d
	);
}

/** A text that is too long is shortened: refusing the whole answer would lose a correct count, already paid for. */
const shortText = v.pipe(
	v.string(),
	v.trim(),
	v.transform((s) => (s.length > 200 ? `${s.slice(0, 199)}…` : s))
);
export function parseReading(d: unknown, sheet: Sheet): ParseResult<PhotoReading> {
	return parse<PhotoReading>(
		v.strictObject({
			lisible: v.boolean(),
			probleme: shortText,
			champs: byField(sheet, (c) => {
				/* Crosses returned as a negative number would be added to the score. */
				const min = 'min' in c && c.min !== undefined ? Math.min(0, c.min) : 0;
				return v.strictObject({
					lu: v.boolean(),
					doute: shortText,
					elements: v.pipe(
						v.array(
							v.strictObject({
								libelle: shortText,
								valeur: v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(10_000)),
								sur: v.boolean()
							})
						),
						v.maxLength(MAX_ITEMS)
					)
				});
			})
		}),
		d
	);
}

const strictObject = (properties: Record<string, unknown>) => ({
	type: 'object',
	properties,
	required: Object.keys(properties),
	additionalProperties: false
});
/** Shape imposed on Claude. Bounds are checked afterwards by `parseReading`. */
export function readingJsonSchema(sheet: Sheet): Record<string, unknown> {
	const line = (c: Field) => ({
		description: c.libelle,
		...strictObject({
			lu: { type: 'boolean', description: "Faux si la ligne n'a pas pu être comptée." },
			doute: { type: 'string', description: 'Une phrase courte si un élément a pu échapper, sinon vide.' },
			elements: {
				type: 'array',
				items: strictObject({
					libelle: { type: 'string', description: 'Ce qui est compté, en quelques mots.' },
					valeur: { type: 'integer' },
					sur: { type: 'boolean', description: 'Faux au moindre doute.' }
				})
			}
		})
	});
	return strictObject({
		lisible: { type: 'boolean' },
		probleme: { type: 'string', description: 'Ce qui empêche la lecture, sinon vide.' },
		champs: strictObject(Object.fromEntries(fieldsOf(sheet, 0).map((c) => [c.id, line(c)])))
	});
}
