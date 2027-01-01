/**
 * The database of the site before the English names. This file is in every page: the conversion itself is
 * only loaded by the devices that have this database.
 */
export interface OldData {
	matches: number;
	players: number;
	sheets: number;
	/** Changes not sent to the account yet. */
	pending: number;
	account: boolean;
}

const BUSY = 'Marquassin est ouvert dans un autre onglet. Fermez-le, puis réessayez.';
/** An opening waits for another tab: the next ones would wait behind it, without being told. */
let stuck = false;

/** `null` when it does not exist. It is never created. */
export function openOldDatabase(version?: number): Promise<IDBDatabase | null> {
	return new Promise((ok, ko) => {
		const r = indexedDB.open('ardoise', version);
		let missing = false;
		let waiting: ReturnType<typeof setTimeout> | undefined;
		let late = false;
		const wait = () => {
			waiting = setTimeout(() => {
				late = true;
				ko(new Error(BUSY));
			}, 3000);
		};
		if (stuck) wait();
		r.onupgradeneeded = (e) => {
			/* Cancelling the creation leaves nothing behind, even where the list of databases is not available. */
			if (e.oldVersion === 0) {
				missing = true;
				r.transaction!.abort();
			}
		};
		r.onblocked = () => {
			stuck = true;
			wait();
		};
		r.onsuccess = () => {
			clearTimeout(waiting);
			stuck = false;
			/* Nobody waits for it any more: it must not hold the others. */
			if (late) return r.result.close();
			r.result.onversionchange = () => r.result.close();
			ok(r.result);
		};
		r.onerror = (e) => {
			clearTimeout(waiting);
			stuck = false;
			e.preventDefault();
			if (missing) ok(null);
			else ko(r.error);
		};
	});
}

/** Call before opening the database. `ask` shows the button, and ends when the site can start. */
export async function prepareOldData(ask: (data: OldData) => Promise<void>): Promise<void> {
	const old = await openOldDatabase();
	if (!old) return;
	old.close();
	await (await import('./convert-device.ts')).convertIfNeeded(ask);
}
