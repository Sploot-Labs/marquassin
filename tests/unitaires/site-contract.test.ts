/** What a phone already keeps and what the server already expects, whatever the names in the code. */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';

const ACCOUNT = { id: 'a'.repeat(32), nom: 'Ana' };
const SAVED = {
	ecranAllume: false,
	daltonien: true,
	favoris: ['pixies'],
	compte: ACCOUNT,
	groupes: [{ id: 'b'.repeat(32), nom: 'Famille', role: 'admin' }],
	liens: { identifiant: 'Ana#1234', moi: null, proches: [], fiches: {}, alias: {}, demandes: [] },
	partage: { type: 'compte', id: ACCOUNT.id }
};
const STORES = ['envoi', 'feuille', 'joueur', 'partie', 'reglage'];

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ko) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ko(r.error))));
async function openRaw(): Promise<IDBDatabase> {
	const r = indexedDB.open('ardoise', 1);
	r.onupgradeneeded = () => {
		for (const s of STORES) r.result.createObjectStore(s, s === 'reglage' ? undefined : { keyPath: s === 'envoi' ? 'cle' : 'id' });
	};
	return done(r);
}
async function readSettings(): Promise<Record<string, unknown>> {
	const db = await openRaw();
	const store = db.transaction('reglage').objectStore('reglage');
	const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
	db.close();
	return Object.fromEntries(keys.map((k, i) => [String(k), values[i]]));
}
async function fill() {
	const db = await openRaw();
	const tx = db.transaction('reglage', 'readwrite');
	for (const [k, v] of Object.entries(SAVED)) tx.objectStore('reglage').put(v, k);
	await new Promise((ok) => (tx.oncomplete = ok));
	db.close();
}
class FakeStorage {
	map = new Map<string, string>();
	get length() { return this.map.size; }
	key = (i: number) => [...this.map.keys()][i] ?? null;
	getItem = (k: string) => this.map.get(k) ?? null;
	setItem = (k: string, v: string) => void this.map.set(k, v);
	removeItem = (k: string) => void this.map.delete(k);
}
let storage: FakeStorage;
beforeEach(async () => {
	vi.resetModules();
	vi.unstubAllGlobals();
	const { IDBFactory } = await import('fake-indexeddb');
	vi.stubGlobal('indexedDB', new IDBFactory());
	storage = new FakeStorage();
	vi.stubGlobal('localStorage', storage);
	vi.stubGlobal('navigator', { onLine: true });
});
const load = async () => (await import('../../src/lib/shared/state/app.svelte.ts')).app;

it('reads the settings a phone already has', async () => {
	await fill();
	const app = await load();
	await app.store();
	expect({
		ecranAllume: app.keepAwake,
		daltonien: app.colorBlind,
		favoris: app.favorites,
		compte: app.account,
		groupes: app.groups,
		liens: app.links,
		partage: app.defaultShare
	}).toEqual(SAVED);
});
it('writes them under the same keys', async () => {
	const app = await load();
	await app.store();
	await app.setSetting('keepAwake', SAVED.ecranAllume);
	await app.setSetting('colorBlind', SAVED.daltonien);
	await app.setSetting('favorites', SAVED.favoris);
	await app.setSetting('account', SAVED.compte);
	await app.setSetting('groups', SAVED.groupes);
	await app.setSetting('links', SAVED.liens);
	await app.setSetting('defaultShare', SAVED.partage);
	expect(await readSettings()).toEqual(SAVED);
	expect(app.account).toEqual(ACCOUNT);
	expect(app.keepAwake).toBe(false);
});
it('keeps the names of the stores and of the channel between tabs', async () => {
	const app = await load();
	const store = await app.store();
	const heard = new Promise((ok) => {
		const channel = new BroadcastChannel('ardoise');
		channel.onmessage = (e) => (channel.close(), ok((e as MessageEvent).data));
	});
	await store.save('joueur', { id: 'j1', nom: 'Bob', couleur: 'rouge', symbole: 'rond', partage: { type: 'appareil' }, creeLe: 1, modifieLe: 1 });
	expect(await heard).toEqual({ type: 'joueur', id: 'j1' });
	const db = await openRaw();
	expect([...db.objectStoreNames].sort()).toEqual(STORES);
	db.close();
});
it('keeps the names of the drafts in localStorage', async () => {
	const { saveStep } = await import('../../src/lib/domains/accounts/services/entry-step.ts');
	const { saveDraft } = await import('../../src/lib/shared/storage/rescue.ts');
	const step = { demande: 'd', email: 'a@exemple.fr', envoyeLe: 1, expireLe: 2 };
	saveStep('/entrer', step);
	saveDraft({ id: 'p1' } as never);
	expect([...storage.map.keys()]).toEqual(['entree:/entrer', 'secours:p1']);
	expect(JSON.parse(storage.getItem('entree:/entrer')!)).toEqual(step);
});
it('sends the queue in the format the server expects', async () => {
	await fill();
	const player = { id: 'j1', nom: 'Bob', couleur: 'rouge', symbole: 'rond', partage: SAVED.partage, creeLe: 1, modifieLe: 1 };
	const sent = vi.fn(async (_url: string, _init: RequestInit) =>
		Response.json({ compte: ACCOUNT, groupes: SAVED.groupes, documents: [], retraits: [], curseurs: { x: 3 }, encore: false, refuses: [] })
	);
	vi.stubGlobal('fetch', sent);
	const app = await load();
	await (await app.store()).save('joueur', player as never);
	const { sync } = await import('../../src/lib/shared/sync/sync.svelte.ts');
	await sync.launch();
	expect(sync.message).toBe('');
	const [url, init] = sent.mock.calls[0]!;
	expect(url).toMatch(/\/api\/synchro$/);
	expect(JSON.parse(init.body as string)).toEqual({ depuis: {}, documents: [{ type: 'joueur', contenu: player }], retraits: [] });
	expect((await readSettings())[`curseurs:${ACCOUNT.id}`]).toEqual({ x: 3 });
});

it('finds the files of the games and their photo sheets', async () => {
	const { loadGame } = await import('../../src/lib/domains/games/services/catalog.ts');
	const { loadPhotoSheet } = await import('../../src/lib/domains/match/services/photo.ts');
	expect(await loadGame('skyjo')).toMatchObject({ id: 'skyjo' });
	expect(await loadPhotoSheet('pixies')).toMatchObject({ jeu: 'pixies' });
});
