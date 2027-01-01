/** What Claude counted on a photo. Pure functions, shared by the site and the server. */
import type { Field, Value } from '#lib/domains/games/model/sheet.ts';

/** What must be known about a game to read a photo: data, never code. */
export interface PhotoSheet {
	game: string;
	/** What the player must photograph. */
	instruction: string;
	/** Components, rules and pitfalls useful for reading. */
	context: string;
	/** For each line of the sheet, what an item is and its value. */
	fields: Record<string, string>;
}
export interface ReadItem {
	label: string;
	value: number;
	certain: boolean;
}
export interface ReadLine {
	/** False: the line could not be counted. */
	read: boolean;
	/** Empty if everything is certain. */
	doubt: string;
	items: ReadItem[];
}
export interface PhotoReading {
	readable: boolean;
	problem: string;
	fields: Record<string, ReadLine>;
}

/** `null`: line not read, to leave empty. An empty cell is not a zero. */
export function readValue(field: Field, line: ReadLine): Value | null {
	if (!line.read) return null;
	const values = line.items.map((e) => e.value);
	return field.type === 'cells' ? values.sort((a, b) => a - b) : values.reduce((a, b) => a + b, 0);
}

/** Message that prevents saving, or `null`. */
export function lineError(field: Field, line: ReadLine): string | null {
	if (field.type !== 'cells' || !line.read) return null;
	const seen = new Set<number>();
	for (const { value } of line.items) {
		if (!field.values.includes(value)) return `${value} ne fait pas partie des valeurs possibles.`;
		if (seen.has(value)) return `${value} est compté deux fois.`;
		seen.add(value);
	}
	return null;
}

export const needsCheck = (line: ReadLine): boolean =>
	!line.read || line.doubt !== '' || line.items.some((e) => !e.certain);
