/** Brings the data of the site before the English names into the current database. The old one is only read. */
import { convert, convertSafely, type OldType, rename } from '../shared/documents/convert.ts';
import { merge } from '../shared/documents/merge.ts';
import { DOCUMENT_TYPES, LINKS_SHAPE, SHARE_SHAPE } from '../shared/documents/names.ts';
import type { Documents, DocumentType } from '../shared/documents/types.ts';
import type { Raw } from '../shared/model/raw.ts';
import { finished, openDatabase, waitFor } from '../shared/storage/indexeddb.ts';
import { type OldData, openOldDatabase } from './old-database.ts';

const OLD_TYPES = Object.keys(DOCUMENT_TYPES) as OldType[];
const STORES = ['match', 'player', 'sheet', 'outgoing', 'setting'] as const;
/** In the settings: what became of the old data. */
const MARK = 'conversion';
export type Conversion = { at: number; kept: number } | { skipped: true };
type Doc = Documents[DocumentType];

interface Old {
	documents: Record<OldType, Raw[]>;
	settings: Map<string, unknown>;
	queue: { type: OldType; id: string }[];
}

/** `exclusive`: the tabs left on the old site let go of the database, and can no longer write in it. */
async function readOld(exclusive = false): Promise<Old> {
	let db = await openOldDatabase();
	if (exclusive && db) {
		const next = db.version + 1;
		db.close();
		db = await openOldDatabase(next);
	}
	if (!db) throw new Error("Les anciennes données n'ont pas été trouvées.");
	try {
		const tx = db.transaction([...OLD_TYPES, 'reglage', 'envoi']);
		const all = <T>(store: string) => waitFor<T[]>(tx.objectStore(store).getAll());
		const [partie, joueur, feuille, keys, values, queue] = await Promise.all([
			all<Raw>('partie'), all<Raw>('joueur'), all<Raw>('feuille'),
			waitFor(tx.objectStore('reglage').getAllKeys()), all<unknown>('reglage'), all<{ type: OldType; id: string }>('envoi')
		]);
		return { documents: { partie, joueur, feuille }, settings: new Map(keys.map((k, i) => [String(k), values[i]])), queue };
	} finally {
		db.close();
	}
}
const living = (documents: Raw[]) => documents.filter((d) => !d.supprimeLe);

async function readMark(): Promise<Conversion | undefined> {
	const db = await openDatabase();
	try {
		return await waitFor<Conversion | undefined>(db.transaction('setting').objectStore('setting').get(MARK));
	} finally {
		db.close();
	}
}

export async function countOld(): Promise<OldData> {
	const { documents, queue, settings } = await readOld();
	return {
		matches: living(documents.partie).length,
		players: living(documents.joueur).length,
		sheets: living(documents.feuille).length,
		pending: queue.length,
		account: Boolean(settings.get('compte'))
	};
}

export async function convertIfNeeded(ask: (data: OldData) => Promise<void>): Promise<void> {
	const mark = await readMark();
	if (mark && 'skipped' in mark) return;
	if (!mark) {
		const data = await countOld();
		if (data.matches || data.players || data.sheets || data.pending) return ask(data);
		/* Only settings: they are not worth stopping the site, and the next start tries again. */
		await convertDevice().catch((e: unknown) => console.error('Anciens réglages non repris', e));
	}
	moveDrafts();
}

/** The copies kept against a sudden stop: entries that the old database does not have yet. */
function readDrafts(): { key: string; match: Raw }[] {
	try {
		return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)
			.filter((key) => key.startsWith('secours:'))
			.flatMap((key) => {
				try {
					return [{ key, match: JSON.parse(localStorage.getItem(key)!) as Raw }];
				} catch {
					return [];
				}
			});
	} catch {
		/* Storage is blocked: there is nothing to read. */
		return [];
	}
}

/** Hands the drafts over: the start of the site merges them with their match. */
function moveDrafts(): void {
	try {
		for (const { key, match } of readDrafts()) {
			const english = convertSafely('partie', match);
			if (!english) continue;
			const old = localStorage.getItem(key)!;
			/* Removed first: there may be no room for two. */
			localStorage.removeItem(key);
			try {
				localStorage.setItem(`draft:${key}`, JSON.stringify(english));
			} catch {
				localStorage.setItem(key, old);
			}
		}
	} catch {
		/* Storage is blocked: there is nothing to move. */
	}
}

const ACCOUNT = { fields: { id: 'id', nom: 'name' } } as const;
/** Old setting: its new name, and how to read it. Cursors and records are left out: the first exchange reads everything again. */
const SETTINGS: Record<string, [name: string, read?: (value: unknown) => unknown]> = {
	ecranAllume: ['keepAwake'],
	daltonien: ['colorBlind'],
	favoris: ['favorites'],
	compte: ['account', (x) => convert(ACCOUNT, x, 'english')],
	groupes: ['groups', (x) => convert({ list: { fields: { id: 'id', nom: 'name', role: ['role', { words: { admin: 'admin', membre: 'member' } }] } } }, x, 'english')],
	liens: ['links', (x) => convert(LINKS_SHAPE, x, 'english')],
	partage: ['defaultShare', (x) => convert(SHARE_SHAPE, x, 'english')],
	distincts: ['distinct'],
	invites: ['invites']
};
const ACCOUNT_SETTINGS = ['account', 'groups', 'links', 'defaultShare'];

/** All or nothing: documents, queue, settings and the mark of success are written together. */
export async function convertDevice(): Promise<{ converted: number; kept: number }> {
	const old = await readOld(true);
	let converted = 0;
	let kept = 0;
	const documents: [DocumentType, Doc][] = [];
	for (const type of OLD_TYPES)
		for (const d of old.documents[type]) {
			const english = convertSafely(type, d);
			if (english) documents.push([DOCUMENT_TYPES[type], english as unknown as Doc]);
			if (!d.supprimeLe) english ? converted++ : kept++;
		}
	const queued = new Set(old.queue.map((q) => `${rename(DOCUMENT_TYPES, q.type, 'english')}:${q.id}`));

	const db = await openDatabase();
	try {
		const tx = db.transaction(STORES, 'readwrite');
		const end = finished(tx);
		/* When a step fails, its own error says more than the one of the transaction. */
		end.catch(() => {});
		try {
			const settings = tx.objectStore('setting');
			/* Another tab has done it: what was changed since must stay. */
			const mark = await waitFor<Conversion | undefined>(settings.get(MARK));
			if (mark && 'at' in mark) return { converted: 0, kept: mark.kept };
			const account = await waitFor<{ id: string } | null | undefined>(settings.get('account'));
			/* Someone else has signed in since: what belonged to the old account stays here as local copies. */
			const foreign = Boolean(account && account.id !== (old.settings.get('compte') as { id?: string } | null | undefined)?.id);
			for (const [type, d] of documents) {
				const store = tx.objectStore(type);
				const present = await waitFor<Doc | undefined>(store.get(d.id));
				const local = foreign && d.share.type !== 'device';
				if (local && d.deletedAt) continue;
				const mine = local ? { ...d, share: { type: 'device' as const } } : d;
				const result = present ? merge(type, present, mine as never) : mine;
				store.put(result);
				const key = `${type}:${d.id}`;
				if (!local && queued.has(key)) tx.objectStore('outgoing').put({ key, type, id: d.id, updatedAt: result.updatedAt });
			}
			for (const [name, [key, read]] of Object.entries(SETTINGS)) {
				if (!old.settings.has(name) || (account && ACCOUNT_SETTINGS.includes(key))) continue;
				const value = old.settings.get(name);
				const present = await waitFor<unknown>(settings.get(key));
				if (key === 'favorites' && Array.isArray(present) && Array.isArray(value)) settings.put([...new Set([...present, ...value])], key);
				else if (present === undefined || (!account && ACCOUNT_SETTINGS.includes(key))) settings.put(read ? read(value) : value, key);
			}
			for (const key of await waitFor(settings.getAllKeys())) if (String(key).startsWith('cursors:')) settings.delete(key);
			settings.put({ at: Date.now(), kept } satisfies Conversion, MARK);
		} catch (e) {
			tx.abort();
			throw e;
		}
		await end;
	} finally {
		db.close();
	}
	moveDrafts();
	return { converted, kept };
}

/** The site starts without the old data. They can still be converted from the settings. */
export async function skipConversion(): Promise<void> {
	const db = await openDatabase();
	try {
		const tx = db.transaction('setting', 'readwrite');
		const end = finished(tx);
		const settings = tx.objectStore('setting');
		const mark = await waitFor<Conversion | undefined>(settings.get(MARK));
		if (!mark) settings.put({ skipped: true } satisfies Conversion, MARK);
		await end;
	} finally {
		db.close();
	}
}

/** What could not be converted, as it was, or everything when the conversion was put off. Goes into the exports. */
export async function readKept(everything = false): Promise<{ matches: Raw[]; players: Raw[]; sheets: Raw[] }> {
	const { documents } = await readOld();
	const lost = (type: OldType) => living(documents[type]).filter((d) => everything || !convertSafely(type, d));
	return { matches: lost('partie'), players: lost('joueur'), sheets: lost('feuille') };
}

/** Changes that are only in the old database, and that the account never received. */
export async function oldPending(): Promise<number> {
	const mark = await readMark();
	const { documents, queue } = await readOld();
	return queue.filter(({ type, id }) => {
		const d = documents[type]?.find((x) => x.id === id);
		return d && (!mark || 'skipped' in mark || !convertSafely(type, d));
	}).length;
}

/** An export in the old format, which the import still reads. */
export async function oldBackup() {
	const { documents, settings } = await readOld();
	const matches = new Map(documents.partie.map((d) => [d.id, d]));
	for (const { match } of readDrafts()) {
		const saved = matches.get(match.id);
		if (!saved || (!saved.supprimeLe && (match.modifieLe as number) >= (saved.modifieLe as number))) matches.set(match.id, match);
	}
	return {
		application: 'marquassin',
		format: 1,
		exporteLe: new Date().toISOString(),
		joueurs: living(documents.joueur),
		feuilles: living(documents.feuille),
		parties: living([...matches.values()]),
		favoris: (settings.get('favoris') as string[] | undefined) ?? []
	};
}

/** Nothing of the account is left in the old database either. */
export async function forgetOldAccount(): Promise<void> {
	const db = await openOldDatabase();
	if (!db) return;
	try {
		const tx = db.transaction([...OLD_TYPES, 'reglage', 'envoi'], 'readwrite');
		const end = finished(tx);
		for (const type of OLD_TYPES) {
			const store = tx.objectStore(type);
			for (const d of await waitFor<Raw[]>(store.getAll())) if ((d.partage as Raw | undefined)?.type !== 'appareil') store.delete(d.id as string);
		}
		const settings = tx.objectStore('reglage');
		for (const key of await waitFor(settings.getAllKeys()))
			if (/^(compte|groupes|liens|partage|invites|distincts)$|^(curseurs|bilans):/.test(String(key))) settings.delete(key);
		tx.objectStore('envoi').clear();
		await end;
		for (const { key, match } of readDrafts()) if ((match.partage as Raw | undefined)?.type !== 'appareil') localStorage.removeItem(key);
	} finally {
		db.close();
	}
}
