/** A phone filled by the site before the English names, opened by the current one. */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { convertDevice, convertIfNeeded, forgetOldAccount, oldBackup, oldPending, readKept, skipConversion } from '../../src/lib/legacy/convert-device.ts';
import { openOldDatabase, prepareOldData } from '../../src/lib/legacy/old-database.ts';
import { type OldType, toEnglish } from '../../src/lib/shared/documents/convert.ts';
import { DOCUMENT_TYPES } from '../../src/lib/shared/documents/names.ts';
import type { Raw } from '../../src/lib/shared/model/parse.ts';
import { importBackup } from '../../src/lib/shared/storage/backup-file.ts';
import { openStore } from '../../src/lib/shared/storage/indexeddb.ts';
import { restoreDrafts } from '../../src/lib/shared/storage/rescue.ts';

const folder = join(import.meta.dirname, '../fixtures/format-1');
const witnesses = readdirSync(folder)
	.filter((f) => f !== 'backup.json')
	.map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as { type: OldType; document: Raw })
	.filter((w, i, all) => all.findIndex((x) => x.type === w.type && x.document.id === w.document.id) === i);
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ko) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ko(r.error))));
const player = (id: string, plus: Raw = {}): Raw => ({ id, nom: 'Zoé', couleur: 'rouge', symbole: 'lune', partage: { type: 'appareil' }, creeLe: 1, modifieLe: 1, ...plus });

async function fillOld(docs: { type: OldType; document: Raw }[], settings: Raw = {}, queue: Raw[] = []) {
	const r = indexedDB.open('ardoise', 1);
	r.onupgradeneeded = () => {
		for (const s of ['partie', 'joueur', 'feuille']) r.result.createObjectStore(s, { keyPath: 'id' });
		r.result.createObjectStore('reglage');
		r.result.createObjectStore('envoi', { keyPath: 'cle' });
	};
	const db = await done(r);
	const tx = db.transaction(['partie', 'joueur', 'feuille', 'reglage', 'envoi'], 'readwrite');
	for (const { type, document } of docs) tx.objectStore(type).put(document);
	for (const [k, v] of Object.entries(settings)) tx.objectStore('reglage').put(v, k);
	for (const q of queue) tx.objectStore('envoi').put(q);
	await new Promise((ok) => (tx.oncomplete = ok));
	db.close();
}
async function raw(type: string, id: string): Promise<Raw | undefined> {
	const db = await done(indexedDB.open('marquassin'));
	const d = (await done(db.transaction(type).objectStore(type).get(id))) as Raw | undefined;
	db.close();
	return d;
}
const names = async () => (await indexedDB.databases()).map((d) => d.name).sort();
const storage = new Map<string, string>();
beforeEach(() => {
	vi.stubGlobal('indexedDB', new IDBFactory());
	storage.clear();
	vi.stubGlobal('localStorage', {
		get length() { return storage.size; },
		key: (i: number) => [...storage.keys()][i] ?? null,
		getItem: (k: string) => storage.get(k) ?? null,
		setItem: (k: string, v: string) => void storage.set(k, v),
		removeItem: (k: string) => void storage.delete(k)
	});
});

it('a new visitor is asked nothing, and no old database appears', async () => {
	const ask = vi.fn();
	await prepareOldData(ask);
	expect(ask).not.toHaveBeenCalled();
	expect(await names()).toEqual([]);
});
it('everything is converted, deleted documents and queue included', async () => {
	await fillOld(
		witnesses,
		{ ecranAllume: false, daltonien: true, favoris: ['pixies'], compte: { id: A, nom: 'Ana' }, groupes: [{ id: B, nom: 'Durand', role: 'membre' }],
			liens: { identifiant: 'Ana#1234', moi: 'j', proches: [{ id: B, nom: 'Bob' }], fiches: { j: { compte: A, avec: ['Bob'] } }, alias: { x: 'j' }, demandes: [{ id: 'd', de: 'Léa', relier: true }] },
			partage: { type: 'compte', id: A }, distincts: ['a|b'], invites: { j: 5 }, [`curseurs:${A}`]: { x: 3 }, [`bilans:${A}`]: {} },
		[{ cle: `${witnesses[0]!.type}:${witnesses[0]!.document.id}`, type: witnesses[0]!.type, id: witnesses[0]!.document.id, modifieLe: 1 }]
	);
	expect(await convertDevice()).toEqual({ converted: witnesses.filter((w) => !w.document.supprimeLe).length, kept: 0 });
	for (const { type, document } of witnesses) expect(await raw(DOCUMENT_TYPES[type], document.id as string)).toEqual(toEnglish(type, document));
	const store = await openStore();
	const first = witnesses[0]!;
	expect(await store.queue()).toEqual([{ key: `${DOCUMENT_TYPES[first.type]}:${first.document.id}`, type: DOCUMENT_TYPES[first.type], id: first.document.id, updatedAt: first.document.modifieLe }]);
	const settings = Object.fromEntries(await Promise.all(['keepAwake', 'colorBlind', 'favorites', 'account', 'groups', 'links', 'defaultShare', 'distinct', 'invites', `cursors:${A}`].map(async (k) => [k, await store.getSetting(k)])));
	expect(settings).toEqual({
		keepAwake: false, colorBlind: true, favorites: ['pixies'], account: { id: A, name: 'Ana' }, groups: [{ id: B, name: 'Durand', role: 'member' }],
		links: { identifier: 'Ana#1234', me: 'j', relatives: [{ id: B, name: 'Bob' }], cards: { j: { account: A, with: ['Bob'] } }, alias: { x: 'j' }, requests: [{ id: 'd', from: 'Léa', link: true }] },
		defaultShare: { type: 'account', id: A }, distinct: ['a|b'], invites: { j: 5 }, [`cursors:${A}`]: undefined
	});
});
it('asks only when there is something to lose, and only once', async () => {
	await fillOld([], { favoris: ['skyjo'] });
	const ask = vi.fn(async () => void (await convertDevice()));
	await prepareOldData(ask);
	expect(ask).not.toHaveBeenCalled();
	expect(await (await openStore()).getSetting('favorites')).toEqual(['skyjo']);

	vi.stubGlobal('indexedDB', new IDBFactory());
	await fillOld([{ type: 'joueur', document: player('a') }, { type: 'joueur', document: player('b', { supprimeLe: 2 }) }]);
	await prepareOldData(ask);
	expect(ask).toHaveBeenCalledExactlyOnceWith({ matches: 0, players: 1, sheets: 0, pending: 0, account: false });
	await prepareOldData(ask);
	expect(ask).toHaveBeenCalledOnce();
});
it('a document that cannot be converted stays in the old database, and is exported', async () => {
	const bad = player('bad', { name: 'double' });
	await fillOld([{ type: 'joueur', document: player('good') }, { type: 'joueur', document: bad }]);
	expect(await convertDevice()).toEqual({ converted: 1, kept: 1 });
	expect(await raw('player', 'bad')).toBeUndefined();
	expect(await readKept()).toEqual({ players: [bad], sheets: [], matches: [] });
});
it('an interruption leaves everything as it was, and the next try succeeds', async () => {
	await fillOld([{ type: 'joueur', document: player('a') }, { type: 'joueur', document: player('b') }]);
	const put = vi.spyOn(IDBObjectStore.prototype, 'put');
	put.mockImplementationOnce(function (this: IDBObjectStore, ...args) { put.mockRestore(); void args; throw new Error('coupure'); });
	await expect(convertDevice()).rejects.toThrow('coupure');
	expect(await raw('player', 'a')).toBeUndefined();
	expect(await (await openStore()).getSetting('conversion')).toBeUndefined();
	const ask = vi.fn(async () => {});
	await prepareOldData(ask);
	expect(ask).toHaveBeenCalledOnce();
	expect(await convertDevice()).toEqual({ converted: 2, kept: 0 });
});
it('continuing without the data, then converting later, merges both', async () => {
	await fillOld([{ type: 'joueur', document: player('a', { nom: 'Ancien' }) }, { type: 'joueur', document: player('b') }], { favoris: ['skyjo'], daltonien: true });
	await skipConversion();
	const ask = vi.fn();
	await prepareOldData(ask);
	expect(ask).not.toHaveBeenCalled();
	const store = await openStore();
	await store.save('player', { id: 'a', name: 'Récent', color: 'red', symbol: 'moon', share: { type: 'device' }, createdAt: 1, updatedAt: 9 });
	await store.setSetting('favorites', ['pixies']);
	await store.setSetting('colorBlind', false);
	await convertDevice();
	expect((await store.list('player')).map((p) => p.name).sort()).toEqual(['Récent', 'Zoé']);
	expect(await store.getSetting('favorites')).toEqual(['pixies', 'skyjo']);
	expect(await store.getSetting('colorBlind')).toBe(false);
});
it('data of another account becomes local copies', async () => {
	await fillOld([{ type: 'joueur', document: player('a', { partage: { type: 'compte', id: A } }) }], { compte: { id: A, nom: 'Ana' } }, [{ cle: 'joueur:a', type: 'joueur', id: 'a', modifieLe: 1 }]);
	await skipConversion();
	const store = await openStore();
	await store.setSetting('account', { id: B, name: 'Bob' });
	await convertDevice();
	expect(await store.get('player', 'a')).toMatchObject({ share: { type: 'device' } });
	expect(await store.queue()).toEqual([]);
	expect(await store.getSetting('account')).toEqual({ id: B, name: 'Bob' });
});
it('what an old tab writes after the conversion is not lost', async () => {
	const match = witnesses.find((w) => w.type === 'partie' && !w.document.supprimeLe)!.document;
	await fillOld([{ type: 'partie', document: match }]);
	await convertDevice();
	storage.set(`secours:${match.id}`, JSON.stringify({ ...match, note: 'dernier point', modifieLe: (match.modifieLe as number) + 5, dates: { ...(match.dates as Raw), note: (match.modifieLe as number) + 5 } }));
	await prepareOldData(vi.fn());
	const store = await openStore();
	await restoreDrafts(store);
	expect(await store.get('match', match.id as string)).toMatchObject({ note: 'dernier point' });
	expect(storage.size).toBe(0);
});
it('leaving the account without a copy also erases it from the old database', async () => {
	await fillOld(
		[{ type: 'joueur', document: player('mine', { partage: { type: 'compte', id: A } }) }, { type: 'joueur', document: player('here') }],
		{ compte: { id: A, nom: 'Ana' }, favoris: ['skyjo'], [`curseurs:${A}`]: {} },
		[{ cle: 'joueur:mine', type: 'joueur', id: 'mine', modifieLe: 1 }]
	);
	await convertDevice();
	await forgetOldAccount();
	const old = (await openOldDatabase())!;
	const tx = old.transaction(['joueur', 'reglage', 'envoi']);
	expect(await done(tx.objectStore('joueur').getAllKeys())).toEqual(['here']);
	expect(await done(tx.objectStore('reglage').getAllKeys())).toEqual(['favoris']);
	expect(await done(tx.objectStore('envoi').count())).toBe(0);
	old.close();
});
it('the copy saved before converting can be imported', async () => {
	await fillOld([...witnesses, { type: 'joueur', document: player('a') }], { favoris: ['skyjo'] });
	const backup = await oldBackup();
	expect(backup).toMatchObject({ application: 'marquassin', format: 1, favoris: ['skyjo'] });
	const report = await importBackup(await openStore('import'), JSON.stringify(backup));
	expect(report.rejected).toEqual([]);
	expect(report.added).toBe(witnesses.filter((w) => !w.document.supprimeLe).length + 1);
});
it('an open tab of the old site lets go of the database', async () => {
	await fillOld([{ type: 'joueur', document: player('a') }]);
	const tab = await done(indexedDB.open('ardoise'));
	tab.onversionchange = () => tab.close();
	expect(await convertDevice()).toEqual({ converted: 1, kept: 0 });
	expect(() => tab.transaction('joueur')).toThrow();
});
it('a second tab left on the button changes nothing once the first has converted', async () => {
	await fillOld([{ type: 'joueur', document: player('a', { partage: { type: 'compte', id: A } }) }, { type: 'joueur', document: player('b') }], { compte: { id: A, nom: 'Ana' } }, [{ cle: 'joueur:a', type: 'joueur', id: 'a', modifieLe: 1 }]);
	await convertDevice();
	const store = await openStore();
	await store.forget('player', 'b');
	await store.setSetting('account', null);
	await store.markSent(await store.queue());
	expect(await convertDevice()).toEqual({ converted: 0, kept: 0 });
	await skipConversion();
	expect(await raw('player', 'b')).toBeUndefined();
	expect(await store.getSetting('account')).toBeNull();
	expect(await store.queue()).toEqual([]);
	expect(await store.getSetting('conversion')).toMatchObject({ kept: 0, at: expect.any(Number) });
});
it('changes never sent and never converted are counted before leaving the account', async () => {
	await fillOld([{ type: 'joueur', document: player('a', { partage: { type: 'compte', id: A } }) }], { compte: { id: A, nom: 'Ana' } }, [{ cle: 'joueur:a', type: 'joueur', id: 'a', modifieLe: 1 }]);
	await skipConversion();
	expect(await oldPending()).toBe(1);
	await convertDevice();
	expect(await oldPending()).toBe(0);
});
const draftOf = (d: Raw, plus: Raw = {}) => storage.set(`secours:${d.id}`, JSON.stringify({ ...d, note: 'dernier point', modifieLe: (d.modifieLe as number) + 5, ...plus }));
it('the copy saved first contains the last entry, even interrupted', async () => {
	const match = witnesses.find((w) => w.type === 'partie' && !w.document.supprimeLe)!.document;
	await fillOld([{ type: 'partie', document: match }]);
	draftOf(match);
	draftOf({ ...match, id: 'new' });
	expect((await oldBackup()).parties.map((p) => [p.id, p.note])).toEqual([[match.id, 'dernier point'], ['new', 'dernier point']]);
});
it('leaving the account also erases its interrupted entries', async () => {
	const match = witnesses.find((w) => w.type === 'partie' && !w.document.supprimeLe)!.document;
	await fillOld([{ type: 'partie', document: match }]);
	draftOf(match, { partage: { type: 'compte', id: A } });
	draftOf({ ...match, id: 'here' }, { partage: { type: 'appareil' } });
	await forgetOldAccount();
	expect([...storage.keys()]).toEqual(['secours:here']);
});
it('an old tab that does not let go never freezes the screen', async () => {
	await fillOld([{ type: 'joueur', document: player('a') }]);
	const tab = await done(indexedDB.open('ardoise'));
	await expect(convertDevice()).rejects.toThrow('autre onglet');
	await expect(oldBackup()).rejects.toThrow('autre onglet');
	tab.close();
	await new Promise((ok) => setTimeout(ok, 50));
	expect(await convertDevice()).toEqual({ converted: 1, kept: 0 });
}, 15_000);
it('an old tab opened after a failed try lets go too', async () => {
	await fillOld([{ type: 'joueur', document: player('a') }]);
	(await openOldDatabase(2))!.close();
	const tab = await done(indexedDB.open('ardoise'));
	tab.onversionchange = () => tab.close();
	await convertDevice();
	expect(() => tab.transaction('joueur')).toThrow();
});
it('settings that cannot be brought over do not stop the site', async () => {
	await fillOld([], { favoris: ['skyjo'] });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new Error('plein'); });
	await convertIfNeeded(vi.fn());
	put.mockRestore();
	await convertIfNeeded(vi.fn());
	expect(await (await openStore()).getSetting('favorites')).toEqual(['skyjo']);
});
