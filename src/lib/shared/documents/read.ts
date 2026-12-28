import { parseCustomSheet } from '#lib/domains/games/model/sheet-schema.ts';
import { parseMatch } from '#lib/domains/match/model/schema.ts';
import { parsePlayer } from '#lib/domains/players/model/schema.ts';
import { isObject, type ParseResult } from '../model/parse.ts';
import { migrateMatch, migrateSheet } from './migrations.ts';
import type { Documents, DocumentType } from './types.ts';

/** Migrates then validates an untrusted document: imported file or data from the network. */
export function parseDocument(type: DocumentType, d: unknown): ParseResult<Documents[DocumentType]> {
	if (!isObject(d)) return { ok: false, message: 'Format inattendu.' };
	try {
		if (type === 'joueur') return parsePlayer(d);
		if (type === 'partie') return parseMatch(migrateMatch(d));
		return parseCustomSheet({ ...d, feuille: isObject(d.feuille) ? migrateSheet(d.feuille) : null });
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : 'Format inattendu.' };
	}
}
