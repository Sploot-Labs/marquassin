import type { Sheet, Value } from '#lib/domains/games/model/sheet.ts';
import type { BaseDocument } from '#lib/shared/model/document.ts';

export const MATCH_FORMAT = 1;

export interface Participant {
	id: string;
	nom: string;
	couleur: string;
	symbole: string;
	/** A single player, except in teams or in cooperation. */
	joueurs: { id: string; nom: string }[];
	retire?: boolean;
}

export interface Entry {
	/** `null`: cell erased, so empty. */
	v: Value | null;
	/** Date of the entry. */
	t: number;
	/** Origin. */
	o?: 'photo';
}
export type Status = 'en-cours' | 'terminee';

export interface Change {
	/** `s:<entry key>` or the name of a property of the match. */
	c: string;
	avant: unknown;
	apres: unknown;
}

export interface LogEntry {
	id: string;
	t: number;
	libelle: string;
	changements: Change[];
}

export interface Match extends BaseDocument {
	format: number;
	feuille: Sheet;
	participants: Participant[];
	/** Number of open rounds. */
	manches: number;
	saisies: Record<string, Entry>;
	note: string;
	statut: Status;
	termineeLe: number | null;
	/** Modification dates of simple properties, for merging. */
	dates: Partial<Record<Property, number>>;
	journal: LogEntry[];
	refaire: LogEntry[];
	position: Position;
}
export type Property = 'participants' | 'manches' | 'note' | 'statut' | 'termineeLe' | 'partage';

export interface Position {
	vue: 'saisie' | 'tableau';
	participant: string;
	/** Index of the round, or `F` for the end of the match. */
	manche: number | 'F';
}
