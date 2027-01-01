import type { CounterField, Field, Value } from '#lib/domains/games/model/sheet.ts';

/** The fields that follow each other under the same title. */
export function sectionsOf(fields: Field[]): { name: string; fields: Field[] }[] {
	const sections: { name: string; fields: Field[] }[] = [];
	for (const field of fields) {
		const name = field.section ?? '';
		const last = sections.at(-1);
		if (last?.name === name) last.fields.push(field);
		else sections.push({ name, fields: [field] });
	}
	return sections;
}

export type TileKind = false | 'simple' | 'alone';

/** Numbers that follow each other become tiles; the last of an odd series takes the row. */
export function tileKind(fields: Field[], i: number, columns: number): TileKind {
	const isNumber = (n: number) => fields[n]?.type === 'nombre';
	if (columns < 2 || !isNumber(i) || (!isNumber(i - 1) && !isNumber(i + 1))) return false;
	let first = i;
	while (isNumber(first - 1)) first--;
	return !isNumber(i + 1) && (i - first) % columns === 0 ? 'alone' : 'simple';
}

/** `null` for an empty input, `undefined` for what is not a number. */
export function parseTyped(text: string): number | null | undefined {
	const t = text.replace(/[\u2212\u2013]/g, '-').replace(/\s/g, '');
	if (t === '' || t === '-') return null;
	return /^-?\d{1,7}$/.test(t) ? Number(t) : undefined;
}

/** Where a button of the counter leads, `null` when it leads nowhere. */
export function nextAllowed(field: CounterField, value: Value | null, direction: 1 | -1): number | null {
	const list = field.valeurs;
	const min = list?.[0] ?? field.min ?? -Infinity;
	if (typeof value !== 'number') {
		if (direction === -1) return null;
		return list ? (list.find((x) => x > 0) ?? list[0]!) : Math.max(1, Number.isFinite(min) ? min : 1);
	}
	/* A typed value can be outside the list or the limits: go back to the closest one. */
	if (list) return (direction === 1 ? list.find((x) => x > value) : list.findLast((x) => x < value)) ?? null;
	const max = field.max ?? Infinity;
	if (direction === 1) return value >= max ? null : Math.max(value + 1, min);
	return value <= min ? null : Math.min(value - 1, max);
}
