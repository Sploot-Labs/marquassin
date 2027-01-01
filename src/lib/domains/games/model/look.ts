/** Look of the sheet of each game: data, never code specific to a game. */
import type { Field, Round } from './sheet.ts';

export const TINTS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'gray', 'brown', 'pink', 'turquoise', 'black', 'white'];

export interface FieldLook {
	icon?: string;
	tint?: string;
	/** Replaces the help of the sheet; a list follows the rounds. */
	help?: string | string[];
	/** Shortened name for entry, when the title of the section says the rest. */
	short?: string;
	/** Shortened name in the table. */
	table?: string;
}
export interface Look {
	/** Sentence above the table. */
	title?: string;
	/** Tiles per row for numbers that follow each other. */
	columns?: number;
	/** What changes in each round, under its tab. */
	rules?: string[];
	fields?: Record<string, FieldLook>;
	/** Id of the chosen YouTube video of the rules. */
	video?: string;
}

/** No « : » or « ! » alone at the start of a line. */
const keepTogether = (t?: string) => t?.replace(/ (?=[:;!?»])/g, '\u00a0').replace(/« /g, '«\u00a0');

export function fieldLook(p: Look, c: Field, round: Round): { icon?: string; tint?: string; help?: string; short: string; table: string } {
	const x = p.fields && Object.hasOwn(p.fields, c.id) ? p.fields[c.id]! : {};
	const help = Array.isArray(x.help) ? x.help[round === 'F' ? 0 : round] : x.help;
	return { icon: x.icon, tint: x.tint, help: keepTogether(help ?? c.help), short: x.short ?? c.label, table: x.table ?? c.label };
}
