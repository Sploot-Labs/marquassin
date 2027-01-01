import type { Sheet, Value } from '#lib/domains/games/model/sheet.ts';
import type { BaseDocument } from '#lib/shared/model/document.ts';

export const MATCH_FORMAT = 2;

export interface Participant {
	id: string;
	name: string;
	color: string;
	symbol: string;
	/** A single player, except in teams or in cooperation. */
	players: { id: string; name: string }[];
	removed?: boolean;
}

export interface Entry {
	/** `null`: cell erased, so empty. */
	v: Value | null;
	/** Date of the entry. */
	t: number;
	/** Origin. */
	o?: 'photo';
}
export type Status = 'in-progress' | 'finished';

export interface Change {
	/** `s:<entry key>` or the name of a property of the match. */
	c: string;
	before: unknown;
	after: unknown;
}

export interface LogEntry {
	id: string;
	t: number;
	label: string;
	changes: Change[];
}

export interface Match extends BaseDocument {
	format: number;
	sheet: Sheet;
	participants: Participant[];
	/** Number of open rounds. */
	rounds: number;
	entries: Record<string, Entry>;
	note: string;
	status: Status;
	finishedAt: number | null;
	/** Modification dates of simple properties, for merging. */
	dates: Partial<Record<Property, number>>;
	log: LogEntry[];
	redo: LogEntry[];
	position: Position;
}
export type Property = 'participants' | 'rounds' | 'note' | 'status' | 'finishedAt' | 'share';

export interface Position {
	view: 'entry' | 'table';
	participant: string;
	/** Index of the round, or `F` for the end of the match. */
	round: number | 'F';
}
