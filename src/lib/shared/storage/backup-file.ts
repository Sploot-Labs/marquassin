import { merge } from '../documents/merge.ts';
import { parseDocument } from '../documents/read.ts';
import { type Documents, type DocumentType, TYPES } from '../documents/types.ts';
import { isObject } from '../model/parse.ts';
import type { Store } from './store.ts';

export const MAX_SIZE = 20 * 1024 * 1024;
const MAX_DOCUMENTS = 20_000;

export interface Backup {
	application: 'marquassin';
	format: 2;
	exportedAt: string;
	players: unknown[];
	sheets: unknown[];
	matches: unknown[];
	favorites: string[];
}

export async function exportBackup(store: Store): Promise<Backup> {
	const [players, sheets, matches, unreadable] = await Promise.all([
		store.list('player'),
		store.list('sheet'),
		store.list('match'),
		store.unreadable()
	]);
	return {
		application: 'marquassin',
		format: 2,
		exportedAt: new Date().toISOString(),
		players,
		sheets,
		matches: [...matches, ...unreadable],
		favorites: (await store.getSetting<string[]>('favorites')) ?? []
	};
}

export interface ImportReport {
	added: number;
	merged: number;
	rejected: { name: string; reason: string }[];
}

function describe(d: unknown): string {
	if (!isObject(d)) return 'Élément sans nom';
	const sheet = d.sheet ?? d.feuille;
	const f = isObject(sheet) ? (sheet.name ?? sheet.nom) : (d.name ?? d.nom);
	return typeof f === 'string' ? f.slice(0, 60) : 'Élément sans nom';
}

/** Reads an untrusted file. Nothing is overwritten: everything is merged. */
export async function importBackup(store: Store, text: string): Promise<ImportReport> {
	if (text.length > MAX_SIZE) throw new Error('Ce fichier dépasse 20 Mo. Choisissez un export du site.');
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		throw new Error("Ce fichier n'est pas du JSON valide. Choisissez un export du site.");
	}
	/* « ardoise »: first name of the site, its exports stay readable. */
	if (!isObject(raw) || !['marquassin', 'ardoise'].includes(raw.application as string))
		throw new Error("Ce fichier ne vient pas de Marquassin. Choisissez un export du site.");
	if (raw.format !== 1 && raw.format !== 2)
		throw new Error("Cet export vient d'une version plus récente. Mettez le site à jour, puis réessayez.");

	const report: ImportReport = { added: 0, merged: 0, rejected: [] };
	/* The lists of the exports of format 1 had French names. */
	const listNames = raw.format === 1 ? { player: 'joueurs', sheet: 'feuilles', match: 'parties' } : { player: 'players', sheet: 'sheets', match: 'matches' };
	let count = 0;
	for (const type of TYPES) {
		const list = raw[listNames[type]];
		if (!Array.isArray(list)) continue;
		for (const d of list) {
			if (++count > MAX_DOCUMENTS) throw new Error("Ce fichier contient trop d'éléments. L'import s'est arrêté.");
			const parsed = parseDocument(type, d);
			if (!parsed.ok) {
				report.rejected.push({ name: describe(d), reason: parsed.message });
				continue;
			}
			const existing = await store.get(type, parsed.value.id);
			/* A file cannot send data to an account or a group. */
			const share = existing?.share ?? { type: 'device' as const };
			const doc = { ...parsed.value, share };
			if (existing) {
				const merged = merge(type, existing, doc);
				if (JSON.stringify(merged) === JSON.stringify(existing)) continue;
				report.merged++;
			} else report.added++;
			await store.save(type, doc);
		}
	}
	const favorites = raw.format === 1 ? raw.favoris : raw.favorites;
	if (Array.isArray(favorites)) {
		const received = favorites.filter((x) => typeof x === 'string' && x.length < 65).slice(0, 500);
		const current = (await store.getSetting<string[]>('favorites')) ?? [];
		await store.setSetting('favorites', [...new Set([...current, ...received])]);
	}
	return report;
}
