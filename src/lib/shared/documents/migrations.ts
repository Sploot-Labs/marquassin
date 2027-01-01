import { SHEET_FORMAT } from '#lib/domains/games/model/sheet.ts';
import { MATCH_FORMAT } from '#lib/domains/match/model/match.ts';
import type { Raw } from '../model/parse.ts';

/** `migrations[n]` takes a document from format n to format n + 1. */
export type Migrations = Record<number, (d: Raw) => Raw>;

export const matchMigrations: Migrations = {};
export const sheetMigrations: Migrations = {};

export class FormatTooRecent extends Error {
	constructor() {
		super("Ces données viennent d'une version plus récente du site. Mettez le site à jour, puis réessayez.");
	}
}

export function migrate(document: Raw, migrations: Migrations, target: number): Raw {
	let d = document;
	let format = typeof d.format === 'number' ? d.format : 1;
	if (format > target) throw new FormatTooRecent();
	while (format < target) {
		const step = migrations[format];
		if (!step) throw new Error(`Migration manquante depuis le format ${format}`);
		d = { ...step(structuredClone(d)), format: ++format };
	}
	return d;
}

export function migrateSheet(f: Raw): Raw {
	return migrate(f, sheetMigrations, SHEET_FORMAT);
}

export function migrateMatch(p: Raw): Raw {
	const m = migrate(p, matchMigrations, MATCH_FORMAT);
	const f = m.feuille;
	return typeof f === 'object' && f !== null ? { ...m, feuille: migrateSheet(f as Raw) } : m;
}
