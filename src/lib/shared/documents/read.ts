import { parseCustomSheet } from '#lib/domains/games/model/sheet-schema.ts';
import { parseMatch } from '#lib/domains/match/model/schema.ts';
import { parsePlayer } from '#lib/domains/players/model/schema.ts';
import { isObject, type ParseResult, type Raw } from '../model/parse.ts';
import { isOldDocument, type OldType, toEnglish } from './convert.ts';
import { upgrade } from './migrations.ts';
import type { Documents, DocumentType } from './types.ts';

const PARSERS = { match: parseMatch, player: parsePlayer, sheet: parseCustomSheet };

const OLD_TYPES: Record<DocumentType, OldType> = { match: 'partie', player: 'joueur', sheet: 'feuille' };

/** Brings a document of any format, even in French, to the current one. */
export const upgradeAny = (type: DocumentType, d: Raw): Raw => upgrade(type, isOldDocument(d) ? toEnglish(OLD_TYPES[type], d) : d);

/** Upgrades then validates an untrusted document: imported file or data from the network. */
export function parseDocument(type: DocumentType, d: unknown): ParseResult<Documents[DocumentType]> {
	if (!isObject(d)) return { ok: false, message: 'Format inattendu.' };
	try {
		return PARSERS[type](upgradeAny(type, d));
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : 'Format inattendu.' };
	}
}
