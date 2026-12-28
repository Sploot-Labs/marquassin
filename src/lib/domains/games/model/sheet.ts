/** Types shared by the site, the server and the tools. */
import type { BaseDocument } from '#lib/shared/model/document.ts';

/** The round in question: its index, or `F` for the cells of the end of the match. */
export type Round = number | 'F';

export const SHEET_FORMAT = 1;

/**
 * Expression to compute. A number is a constant, a text is the id of a field or of a
 * computation declared higher in the sheet.
 */
export type Expr =
	| number
	| string
	| { somme: Expr[] }
	| { produit: Expr[] }
	| { oppose: Expr }
	| { difference: [Expr, Expr] }
	| { absolu: Expr }
	| { min: Expr[] }
	| { max: Expr[] }
	/** Integer division, rounded down. */
	| { quotient: [Expr, Expr] }
	/** One value per round; the last one is used for the following rounds. */
	| { parManche: number[] }
	| { numeroManche: true }
	| { nombreJoueurs: true }
	/** Total of the rounds, usable at the end of the match only. */
	| { total: true }
	| { siVide: [Expr, Expr] }
	| { si: Condition; alors: Expr; sinon: Expr }
	/** Points read in a list, at the index given by `valeur`. */
	| { table: { valeur: Expr; points: number[] } }
	/** Points of the highest threshold reached. */
	| { paliers: { valeur: Expr; seuils: [number, number][] } }
	/** Comparison with the other participants, in the same round. */
	| { autres: { operation: 'min' | 'max' | 'somme'; valeur: Expr } };
export type Condition =
	| { compare: [Expr, '=' | '!=' | '<' | '<=' | '>' | '>=', Expr] }
	| { et: Condition[] }
	| { ou: Condition[] }
	| { non: Condition };

interface FieldBase {
	id: string;
	libelle: string;
	/** Form used in labels: « Ajouter une spirale à Zoé ». */
	unite?: string;
	aide?: string;
	section?: string;
	/** « partie »: entered only once, at the end. */
	portee?: 'manche' | 'partie';
	/** An empty cell does not make the round incomplete. */
	facultatif?: boolean;
}

export interface NumberField extends FieldBase {
	type: 'nombre';
	min?: number;
	max?: number;
	/** Values added in one gesture. */
	raccourcis?: number[];
}

export interface CounterField extends FieldBase {
	type: 'compteur';
	min?: number;
	max?: number;
	/** Allowed values, in order. */
	valeurs?: number[];
}

export interface CellsField extends FieldBase {
	type: 'cases';
	valeurs: number[];
}

export interface CheckField extends FieldBase {
	type: 'case';
	points: number;
	/** Only one participant can check it per round. */
	exclusive?: boolean;
}

export interface ChoiceField extends FieldBase {
	type: 'choix';
	options: { valeur: number; libelle?: string }[];
}
export type Field = NumberField | CounterField | CellsField | CheckField | ChoiceField;

export interface Computation {
	id: string;
	libelle: string;
	valeur: Expr;
	portee?: 'manche' | 'partie';
}

export interface Source {
	titre: string;
	url?: string;
	consulteLe: string;
	remarque?: string;
}

/** Original settings of a sheet made in the editor, to open it again. */
export interface EditorModel {
	ambiance?: string;
	nom: string;
	min: number;
	max: number;
	mode: GameMode;
	manches: number | null;
	gagnant: Direction;
	seuil: number | null;
	departage: { categorie: string; sens: Direction } | null;
	categories: EditorCategory[];
}

export interface EditorCategory {
	id: string;
	nom: string;
	type: 'nombre' | 'compteur' | 'bonus';
	/** Multiplier, or points of the bonus. */
	points: number;
	negatif: boolean;
	finDePartie: boolean;
}
export type Direction = 'plus-haut' | 'plus-bas';
export type GameMode = 'individuel' | 'equipes' | 'cooperatif';

export interface Sheet {
	format: number;
	id: string;
	version: number;
	nom: string;
	motsCles?: string[];
	symbole: string;
	/** Theme, among those of lib/ambiances.json. An unknown name makes the table neutral. */
	ambiance?: string;
	joueurs: { min: number; max: number };
	mode: GameMode;
	/** `null`: free number of rounds. */
	manches: number | null;
	nomManche?: string;
	/** Total that ends the match when someone reaches it. */
	seuilFin?: number;
	gagnant: Direction;
	/** Victories that come before the total: final won, supremacy. Designates whoever has a positive value. */
	victoires?: { libelle: string; valeur: Expr }[];
	departage?: { libelle: string; valeur: Expr; sens: Direction }[];
	champs: Field[];
	calculs?: Computation[];
	score: Expr;
	/** Points added once to the total of the rounds. */
	final?: Expr;
	source?: Source;
	remarques?: string[];
	createur?: EditorModel;
}

export interface CustomSheet extends BaseDocument {
	feuille: Sheet;
}
export type Value = number | number[] | boolean;
