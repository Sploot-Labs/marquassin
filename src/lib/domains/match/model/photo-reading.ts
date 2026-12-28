/** What Claude counted on a photo. Pure functions, shared by the site and the server. */
import type { Field, Value } from '#lib/domains/games/model/sheet.ts';

/** What must be known about a game to read a photo: data, never code. */
export interface PhotoSheet {
	jeu: string;
	/** What the player must photograph. */
	consigne: string;
	/** Components, rules and pitfalls useful for reading. */
	contexte: string;
	/** For each line of the sheet, what an item is and its value. */
	champs: Record<string, string>;
}
export interface ReadItem {
	libelle: string;
	valeur: number;
	sur: boolean;
}
export interface ReadLine {
	/** False: the line could not be counted. */
	lu: boolean;
	/** Empty if everything is certain. */
	doute: string;
	elements: ReadItem[];
}
export interface PhotoReading {
	lisible: boolean;
	probleme: string;
	champs: Record<string, ReadLine>;
}

/** `null`: line not read, to leave empty. An empty cell is not a zero. */
export function readValue(field: Field, line: ReadLine): Value | null {
	if (!line.lu) return null;
	const values = line.elements.map((e) => e.valeur);
	return field.type === 'cases' ? values.sort((a, b) => a - b) : values.reduce((a, b) => a + b, 0);
}

/** Message that prevents saving, or `null`. */
export function lineError(field: Field, line: ReadLine): string | null {
	if (field.type !== 'cases' || !line.lu) return null;
	const seen = new Set<number>();
	for (const { valeur: value } of line.elements) {
		if (!field.valeurs.includes(value)) return `${value} ne fait pas partie des valeurs possibles.`;
		if (seen.has(value)) return `${value} est compté deux fois.`;
		seen.add(value);
	}
	return null;
}

export const needsCheck = (line: ReadLine): boolean =>
	!line.lu || line.doute !== '' || line.elements.some((e) => !e.sur);
