import { merge } from '../documents/merge.ts';
import { upgrade as upgradeRaw } from '../documents/migrations.ts';
import type { Documents, DocumentType } from '../documents/types.ts';
import type { Raw } from '../model/raw.ts';
import type { Outgoing, Store } from './store.ts';

/** What is saved is not checked again: only its format is brought up to date. */
const upgrade = <T extends DocumentType>(type: T, raw: unknown) => upgradeRaw(type, raw as Raw) as unknown as Documents[T];

/** One step per version of the schema. Never change a published step. */
const STEPS: ((database: IDBDatabase) => void)[] = [
	(database) => {
		database.createObjectStore('match', { keyPath: 'id' });
		database.createObjectStore('player', { keyPath: 'id' });
		database.createObjectStore('sheet', { keyPath: 'id' });
		database.createObjectStore('setting');
		database.createObjectStore('outgoing', { keyPath: 'key' });
	}
];

export function waitFor<T>(r: IDBRequest<T>): Promise<T> {
	return new Promise((ok, ko) => {
		r.onsuccess = () => ok(r.result);
		r.onerror = () => ko(r.error);
	});
}
export function finished(tx: IDBTransaction): Promise<void> {
	return new Promise((ok, ko) => {
		tx.oncomplete = () => ok();
		tx.onerror = () => ko(tx.error);
		tx.onabort = () => ko(tx.error ?? new Error('Enregistrement interrompu'));
	});
}

/** Before the names in English, the database was called « ardoise »: src/lib/legacy reads it. */
export async function openDatabase(name = 'marquassin'): Promise<IDBDatabase> {
	/* Without a number, the current version opens, even one left by a more recent site. A new database is version 1. */
	const request = indexedDB.open(name);
	request.onupgradeneeded = (e) => {
		for (const step of STEPS.slice(e.oldVersion)) step(request.result);
	};
	const database = await waitFor(request);
	/* Another tab opens a more recent version: make way for it. */
	database.onversionchange = () => database.close();
	return database;
}

export async function openStore(name = 'marquassin'): Promise<Store> {
	const database = await openDatabase(name);
	const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);
	const notify = (type: DocumentType, id: string) => channel?.postMessage({ type, id });

	const enqueue = (tx: IDBTransaction, type: DocumentType, doc: Documents[DocumentType]) => {
		const outgoing: Outgoing = { key: `${type}:${doc.id}`, type, id: doc.id, updatedAt: doc.updatedAt };
		tx.objectStore('outgoing').put(outgoing);
	};

	const store: Store = {
		async list(type) {
			const raws = await waitFor(database.transaction(type).objectStore(type).getAll());
			const docs = [];
			for (const b of raws) {
				if (b.deletedAt) continue;
				try {
					docs.push(upgrade(type, b));
				} catch (error) {
					console.error('Document illisible, conservé tel quel', b.id, error);
				}
			}
			return docs.sort((a, b) => b.updatedAt - a.updatedAt);
		},
		async get(type, id) {
			const b = await waitFor(database.transaction(type).objectStore(type).get(id));
			return b && !b.deletedAt ? upgrade(type, b) : null;
		},
		async save(type, doc) {
			const tx = database.transaction([type, 'outgoing'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const before = await waitFor(objects.get(doc.id));
			const result = before ? merge(type, upgrade(type, before), doc) : doc;
			objects.put(result);
			/* A match that leaves the account must also be removed from it. */
			if (result.share.type !== 'device' || (before && before.share.type !== 'device'))
				enqueue(tx, type, result);
			await end;
			notify(type, doc.id);
			return result;
		},
		async delete(type, id) {
			const tx = database.transaction([type, 'outgoing'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const doc = await waitFor(objects.get(id));
			if (doc?.share.type === 'device') objects.delete(id);
			else if (doc) {
				const t = Math.max(Date.now(), doc.updatedAt + 1);
				const trace = {
					id,
					share: doc.share,
					createdAt: doc.createdAt,
					updatedAt: t,
					deletedAt: t
				} as Documents[DocumentType];
				objects.put(trace);
				enqueue(tx, type, trace);
			}
			await end;
			notify(type, id);
		},
		async receive(type, doc, replace = false) {
			const tx = database.transaction([type, 'outgoing'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const before = replace ? undefined : await waitFor(objects.get(doc.id));
			const result = before ? merge(type, before, doc) : doc;
			objects.put(result);
			await end;
			notify(type, doc.id);
		},
		async forget(type, id) {
			const tx = database.transaction([type, 'outgoing'], 'readwrite');
			const end = finished(tx);
			tx.objectStore(type).delete(id);
			tx.objectStore('outgoing').delete(`${type}:${id}`);
			await end;
			notify(type, id);
		},
		queue: () => waitFor(database.transaction('outgoing').objectStore('outgoing').getAll()),
		async toSend({ type, id }) {
			const b = await waitFor(database.transaction(type).objectStore(type).get(id));
			return b ? upgrade(type, b) : null;
		},
		async markSent(outgoing) {
			const tx = database.transaction('outgoing', 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore('outgoing');
			for (const e of outgoing) {
				const current = await waitFor<Outgoing | undefined>(objects.get(e.key));
				if (current?.updatedAt === e.updatedAt) objects.delete(e.key);
			}
			await end;
		},
		getSetting: (key) => waitFor(database.transaction('setting').objectStore('setting').get(key)),
		async setSetting(key, value) {
			const tx = database.transaction('setting', 'readwrite');
			const end = finished(tx);
			tx.objectStore('setting').put(value, key);
			await end;
		},
		async unreadable() {
			const lost: unknown[] = [];
			for (const type of ['match', 'sheet'] as const)
				for (const b of await waitFor(database.transaction(type).objectStore(type).getAll()))
					try {
						upgrade(type, b);
					} catch {
						lost.push(b);
					}
			return lost;
		}
	};
	return store;
}
