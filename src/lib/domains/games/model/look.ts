/** Look of the sheet of each game: data, never code specific to a game. */
import type { Field, Round } from './sheet.ts';
import data from '#lib/presentations.json' with { type: 'json' };

export const TINTS = ['rouge', 'bleu', 'vert', 'jaune', 'violet', 'orange', 'gris', 'brun', 'rose', 'turquoise', 'noir', 'blanc'];

export interface FieldLook {
	icone?: string;
	teinte?: string;
	/** Replaces the help of the sheet; a list follows the rounds. */
	aide?: string | string[];
	/** Shortened name for entry, when the title of the section says the rest. */
	court?: string;
	/** Shortened name in the table. */
	tableau?: string;
}
export interface Look {
	/** Sentence above the table. */
	titre?: string;
	/** Tiles per row for numbers that follow each other. */
	colonnes?: number;
	/** What changes in each round, under its tab. */
	regles?: string[];
	champs?: Record<string, FieldLook>;
}
const all = data as Record<string, Look>;
const NONE: Look = {};

export const lookOf = (game: string): Look => (Object.hasOwn(all, game) ? all[game]! : NONE);

/** No « : » or « ! » alone at the start of a line. */
const keepTogether = (t?: string) => t?.replace(/ (?=[:;!?»])/g, '\u00a0').replace(/« /g, '«\u00a0');

export function fieldLook(p: Look, c: Field, round: Round): { icone?: string; teinte?: string; aide?: string; court: string; tableau: string } {
	const x = p.champs && Object.hasOwn(p.champs, c.id) ? p.champs[c.id]! : {};
	const help = Array.isArray(x.aide) ? x.aide[round === 'F' ? 0 : round] : x.aide;
	return { icone: x.icone, teinte: x.teinte, aide: keepTogether(help ?? c.aide), court: x.court ?? c.libelle, tableau: x.tableau ?? c.libelle };
}
