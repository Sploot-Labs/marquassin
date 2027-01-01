import { merge } from '../documents/merge.ts';
import { migrateMatch, migrateSheet } from '../documents/migrations.ts';
import type { Documents, DocumentType } from '../documents/types.ts';
import type { Outgoing, Store } from './store.ts';

/** One step per version of the schema. Never change a published step. */
const STEPS: ((database: IDBDatabase) => void)[] = [
	(database) => {
		database.createObjectStore('partie', { keyPath: 'id' });
		database.createObjectStore('joueur', { keyPath: 'id' });
		database.createObjectStore('feuille', { keyPath: 'id' });
		database.createObjectStore('reglage');
		database.createObjectStore('envoi', { keyPath: 'cle' });
	}
];

function waitFor<T>(r: IDBRequest<T>): Promise<T> {
	return new Promise((ok, ko) => {
		r.onsuccess = () => ok(r.result);
		r.onerror = () => ko(r.error);
	});
}
function finished(tx: IDBTransaction): Promise<void> {
	return new Promise((ok, ko) => {
		tx.oncomplete = () => ok();
		tx.onerror = () => ko(tx.error);
		tx.onabort = () => ko(tx.error ?? new Error('Enregistrement interrompu'));
	});
}

function upgrade<T extends DocumentType>(type: T, raw: unknown): Documents[T] {
	const d = raw as Record<string, unknown>;
	if (d.supprimeLe) return d as unknown as Documents[T];
	if (type === 'partie') return migrateMatch(d) as unknown as Documents[T];
	if (type === 'feuille')
		return {
			...d,
			feuille: migrateSheet(d.feuille as Record<string, unknown>)
		} as unknown as Documents[T];
	return d as unknown as Documents[T];
}

/* First name of the site: changing it would make the saved matches disappear. */
export async function openStore(name = 'ardoise'): Promise<Store> {
	/* Without a number, the current version opens, even one left by a more recent site. A new database is version 1. */
	const request = indexedDB.open(name);
	request.onupgradeneeded = (e) => {
		for (const step of STEPS.slice(e.oldVersion)) step(request.result);
	};
	const database = await waitFor(request);
	/* Another tab opens a more recent version: make way for it. */
	database.onversionchange = () => database.close();

	const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);
	const notify = (type: DocumentType, id: string) => channel?.postMessage({ type, id });

	const enqueue = (tx: IDBTransaction, type: DocumentType, doc: Documents[DocumentType]) => {
		const outgoing: Outgoing = { cle: `${type}:${doc.id}`, type, id: doc.id, modifieLe: doc.modifieLe };
		tx.objectStore('envoi').put(outgoing);
	};

	const store: Store = {
		async list(type) {
			const raws = await waitFor(database.transaction(type).objectStore(type).getAll());
			const docs = [];
			for (const b of raws) {
				if (b.supprimeLe) continue;
				try {
					docs.push(upgrade(type, b));
				} catch (error) {
					console.error('Document illisible, conservé tel quel', b.id, error);
				}
			}
			return docs.sort((a, b) => b.modifieLe - a.modifieLe);
		},
		async get(type, id) {
			const b = await waitFor(database.transaction(type).objectStore(type).get(id));
			return b && !b.supprimeLe ? upgrade(type, b) : null;
		},
		async save(type, doc) {
			const tx = database.transaction([type, 'envoi'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const before = await waitFor(objects.get(doc.id));
			const result = before ? merge(type, upgrade(type, before), doc) : doc;
			objects.put(result);
			/* A match that leaves the account must also be removed from it. */
			if (result.partage.type !== 'appareil' || (before && before.partage.type !== 'appareil'))
				enqueue(tx, type, result);
			await end;
			notify(type, doc.id);
			return result;
		},
		async delete(type, id) {
			const tx = database.transaction([type, 'envoi'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const doc = await waitFor(objects.get(id));
			if (doc?.partage.type === 'appareil') objects.delete(id);
			else if (doc) {
				const t = Math.max(Date.now(), doc.modifieLe + 1);
				const trace = {
					id,
					partage: doc.partage,
					creeLe: doc.creeLe,
					modifieLe: t,
					supprimeLe: t
				} as Documents[DocumentType];
				objects.put(trace);
				enqueue(tx, type, trace);
			}
			await end;
			notify(type, id);
		},
		async receive(type, doc, replace = false) {
			const tx = database.transaction([type, 'envoi'], 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore(type);
			const before = replace ? undefined : await waitFor(objects.get(doc.id));
			const result = before ? merge(type, before, doc) : doc;
			objects.put(result);
			await end;
			notify(type, doc.id);
		},
		async forget(type, id) {
			const tx = database.transaction([type, 'envoi'], 'readwrite');
			const end = finished(tx);
			tx.objectStore(type).delete(id);
			tx.objectStore('envoi').delete(`${type}:${id}`);
			await end;
			notify(type, id);
		},
		queue: () => waitFor(database.transaction('envoi').objectStore('envoi').getAll()),
		async toSend({ type, id }) {
			const b = await waitFor(database.transaction(type).objectStore(type).get(id));
			return b ? upgrade(type, b) : null;
		},
		async markSent(outgoing) {
			const tx = database.transaction('envoi', 'readwrite');
			const end = finished(tx);
			const objects = tx.objectStore('envoi');
			for (const e of outgoing) {
				const current = await waitFor<Outgoing | undefined>(objects.get(e.cle));
				if (current?.modifieLe === e.modifieLe) objects.delete(e.cle);
			}
			await end;
		},
		getSetting: (key) => waitFor(database.transaction('reglage').objectStore('reglage').get(key)),
		async setSetting(key, value) {
			const tx = database.transaction('reglage', 'readwrite');
			const end = finished(tx);
			tx.objectStore('reglage').put(value, key);
			await end;
		},
		async unreadable() {
			const lost: unknown[] = [];
			for (const type of ['partie', 'feuille'] as const)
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
