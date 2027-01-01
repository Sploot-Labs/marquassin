/** Types shared by the site, the server and the tools. */
import type { BaseDocument } from '#lib/shared/model/document.ts';

/** The round in question: its index, or `F` for the cells of the end of the match. */
export type Round = number | 'F';

export const SHEET_FORMAT = 2;

/**
 * Expression to compute. A number is a constant, a text is the id of a field or of a
 * computation declared higher in the sheet.
 */
export type Expr =
	| number
	| string
	| { sum: Expr[] }
	| { product: Expr[] }
	| { negate: Expr }
	| { difference: [Expr, Expr] }
	| { absolute: Expr }
	| { min: Expr[] }
	| { max: Expr[] }
	/** Integer division, rounded down. */
	| { quotient: [Expr, Expr] }
	/** One value per round; the last one is used for the following rounds. */
	| { perRound: number[] }
	| { roundNumber: true }
	| { playerCount: true }
	/** Total of the rounds, usable at the end of the match only. */
	| { total: true }
	| { ifEmpty: [Expr, Expr] }
	| { if: Condition; then: Expr; else: Expr }
	/** Points read in a list, at the index given by `valeur`. */
	| { table: { value: Expr; points: number[] } }
	/** Points of the highest threshold reached. */
	| { tiers: { value: Expr; thresholds: [number, number][] } }
	/** Comparison with the other participants, in the same round. */
	| { others: { operation: 'min' | 'max' | 'sum'; value: Expr } };
export type Condition =
	| { compare: [Expr, '=' | '!=' | '<' | '<=' | '>' | '>=', Expr] }
	| { and: Condition[] }
	| { or: Condition[] }
	| { not: Condition };

interface FieldBase {
	id: string;
	label: string;
	/** Form used in labels: « Ajouter une spirale à Zoé ». */
	unit?: string;
	help?: string;
	section?: string;
	/** « partie »: entered only once, at the end. */
	scope?: 'round' | 'match';
	/** An empty cell does not make the round incomplete. */
	optional?: boolean;
}

export interface NumberField extends FieldBase {
	type: 'number';
	min?: number;
	max?: number;
	/** Values added in one gesture. */
	shortcuts?: number[];
}

export interface CounterField extends FieldBase {
	type: 'counter';
	min?: number;
	max?: number;
	/** Allowed values, in order. */
	values?: number[];
}

export interface CellsField extends FieldBase {
	type: 'cells';
	values: number[];
}

export interface CheckField extends FieldBase {
	type: 'check';
	points: number;
	/** Only one participant can check it per round. */
	exclusive?: boolean;
}

export interface ChoiceField extends FieldBase {
	type: 'choice';
	options: { value: number; label?: string }[];
}
export type Field = NumberField | CounterField | CellsField | CheckField | ChoiceField;

export interface Computation {
	id: string;
	label: string;
	value: Expr;
	scope?: 'round' | 'match';
}

export interface Source {
	title: string;
	url?: string;
	checkedOn: string;
	note?: string;
}

/** Original settings of a sheet made in the editor, to open it again. */
export interface EditorModel {
	theme?: string;
	name: string;
	min: number;
	max: number;
	mode: GameMode;
	rounds: number | null;
	winner: Direction;
	threshold: number | null;
	tieBreak: { category: string; direction: Direction } | null;
	categories: EditorCategory[];
}

export interface EditorCategory {
	id: string;
	name: string;
	type: 'number' | 'counter' | 'bonus';
	/** Multiplier, or points of the bonus. */
	points: number;
	negative: boolean;
	endOfMatch: boolean;
}
export type Direction = 'highest' | 'lowest';
export type GameMode = 'individual' | 'teams' | 'cooperative';

export interface Sheet {
	format: number;
	id: string;
	version: number;
	name: string;
	keywords?: string[];
	symbol: string;
	/** Theme, among those of themes.json. An unknown name makes the table neutral. */
	theme?: string;
	players: { min: number; max: number };
	mode: GameMode;
	/** `null`: free number of rounds. */
	rounds: number | null;
	roundName?: string;
	/** Total that ends the match when someone reaches it. */
	endThreshold?: number;
	winner: Direction;
	/** Victories that come before the total: final won, supremacy. Designates whoever has a positive value. */
	victories?: { label: string; value: Expr }[];
	tieBreaks?: { label: string; value: Expr; direction: Direction }[];
	fields: Field[];
	computations?: Computation[];
	score: Expr;
	/** Points added once to the total of the rounds. */
	final?: Expr;
	source?: Source;
	notes?: string[];
	editor?: EditorModel;
}

export interface CustomSheet extends BaseDocument {
	sheet: Sheet;
}
export type Value = number | number[] | boolean;
