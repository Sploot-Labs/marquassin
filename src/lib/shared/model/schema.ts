import * as v from 'valibot';

export const identifier = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,63}$/i, 'Identifiant invalide'));
export const text = (max: number) => v.pipe(v.string(), v.maxLength(max));
export const name = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
export const number = v.pipe(v.number(), v.finite(), v.minValue(-1e9), v.maxValue(1e9));
export const integer = (min: number, max: number) =>
	v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
export const date = integer(0, 8.64e15);
export const list = <T extends v.GenericSchema>(s: T, min: number, max: number) =>
	v.pipe(v.array(s), v.minLength(min), v.maxLength(max));
const share = v.variant('type', [
	v.strictObject({ type: v.literal('appareil') }),
	v.strictObject({ type: v.literal('compte'), id: identifier }),
	v.strictObject({ type: v.literal('groupe'), id: identifier })
]);
export const document = {
	id: identifier,
	partage: share,
	creeLe: date,
	modifieLe: date,
	supprimeLe: v.optional(date)
};
