import { SHEET_FORMAT } from '#lib/domains/games/model/sheet.ts';
import { MATCH_FORMAT } from '#lib/domains/match/model/match.ts';
import { isObject, type Raw } from '../model/raw.ts';
import type { DocumentType } from './types.ts';

export class FormatTooRecent extends Error {
	constructor() {
		super("Ces données viennent d'une version plus récente du site. Mettez le site à jour, puis réessayez.");
	}
}

/** `migrations[n]` takes a document from format n to format n + 1. Format 1, in French, has its own converter: see `read.ts`. */
export type Migrations = Record<number, (d: Raw) => Raw>;

export const matchMigrations: Migrations = {};
export const sheetMigrations: Migrations = {};

export function migrate(document: Raw, migrations: Migrations, target: number): Raw {
	let d = document;
	let format = typeof d.format === 'number' ? d.format : target;
	if (format > target) throw new FormatTooRecent();
	while (format < target) {
		const step = migrations[format];
		if (!step) throw new Error(`Migration manquante depuis le format ${format}`);
		d = { ...step(structuredClone(d)), format: ++format };
	}
	return d;
}

/** Brings a document in English to the current format, without checking its content. In every page: keep it small. */
export function upgrade(type: DocumentType, d: Raw): Raw {
	if (type === 'player' || Object.hasOwn(d, 'deletedAt')) return d;
	const m = type === 'match' ? migrate(d, matchMigrations, MATCH_FORMAT) : d;
	return isObject(m.sheet) ? { ...m, sheet: migrate(m.sheet, sheetMigrations, SHEET_FORMAT) } : m;
}
