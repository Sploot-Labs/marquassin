/** What a phone already keeps and what the server already expects, whatever the names in the code. */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';

const ACCOUNT = { id: 'a'.repeat(32), name: 'Ana' };
const SAVED = {
	keepAwake: false,
	colorBlind: true,
	favorites: ['pixies'],
	account: ACCOUNT,
	groups: [{ id: 'b'.repeat(32), name: 'Famille', role: 'admin' }],
	links: { identifier: 'Ana#1234', me: null, relatives: [], cards: {}, alias: {}, requests: [] },
	defaultShare: { type: 'account', id: ACCOUNT.id }
};
const STORES = ['outgoing', 'sheet', 'player', 'match', 'setting'];

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ko) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ko(r.error))));
async function openRaw(): Promise<IDBDatabase> {
	const r = indexedDB.open('marquassin', 1);
	r.onupgradeneeded = () => {
		for (const s of STORES) r.result.createObjectStore(s, s === 'setting' ? undefined : { keyPath: s === 'outgoing' ? 'key' : 'id' });
	};
	return done(r);
}
async function readSettings(): Promise<Record<string, unknown>> {
	const db = await openRaw();
	const store = db.transaction('setting').objectStore('setting');
	const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
	db.close();
	return Object.fromEntries(keys.map((k, i) => [String(k), values[i]]));
}
async function fill() {
	const db = await openRaw();
	const tx = db.transaction('setting', 'readwrite');
	for (const [k, v] of Object.entries(SAVED)) tx.objectStore('setting').put(v, k);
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
		keepAwake: app.keepAwake,
		colorBlind: app.colorBlind,
		favorites: app.favorites,
		account: app.account,
		groups: app.groups,
		links: app.links,
		defaultShare: app.defaultShare
	}).toEqual(SAVED);
});
it('writes them under the same keys', async () => {
	const app = await load();
	await app.store();
	await app.setSetting('keepAwake', SAVED.keepAwake);
	await app.setSetting('colorBlind', SAVED.colorBlind);
	await app.setSetting('favorites', SAVED.favorites);
	await app.setSetting('account', SAVED.account);
	await app.setSetting('groups', SAVED.groups);
	await app.setSetting('links', SAVED.links);
	await app.setSetting('defaultShare', SAVED.defaultShare);
	expect(await readSettings()).toEqual(SAVED);
	expect(app.account).toEqual(ACCOUNT);
	expect(app.keepAwake).toBe(false);
});
it('keeps the names of the stores and of the channel between tabs', async () => {
	const app = await load();
	const store = await app.store();
	const heard = new Promise((ok) => {
		const channel = new BroadcastChannel('marquassin');
		channel.onmessage = (e) => (channel.close(), ok((e as MessageEvent).data));
	});
	await store.save('player', { id: 'j1', name: 'Bob', color: 'red', symbol: 'circle', share: { type: 'device' }, createdAt: 1, updatedAt: 1 });
	expect(await heard).toEqual({ type: 'player', id: 'j1' });
	const db = await openRaw();
	expect([...db.objectStoreNames].sort()).toEqual([...STORES].sort());
	db.close();
});
it('keeps the names of the drafts in localStorage', async () => {
	const { saveStep } = await import('../../src/lib/domains/accounts/services/entry-step.ts');
	const { saveDraft } = await import('../../src/lib/shared/storage/rescue.ts');
	const step = { request: 'd', email: 'a@exemple.fr', sentAt: 1, expiresAt: 2 };
	saveStep('/email-sign-in', step);
	saveDraft({ id: 'p1' } as never);
	expect([...storage.map.keys()]).toEqual(['step:/email-sign-in', 'draft:p1']);
	expect(JSON.parse(storage.getItem('step:/email-sign-in')!)).toEqual(step);
});
it('sends the queue in the format the server expects', async () => {
	await fill();
	const player = { id: 'j1', name: 'Bob', color: 'red', symbol: 'circle', share: SAVED.defaultShare, createdAt: 1, updatedAt: 1 };
	const sent = vi.fn(async (_url: string, _init: RequestInit) =>
		Response.json({ account: ACCOUNT, groups: SAVED.groups, documents: [], withdrawals: [], cursors: { x: 3 }, more: false, rejected: [] })
	);
	vi.stubGlobal('fetch', sent);
	const app = await load();
	await (await app.store()).save('player', player as never);
	const { sync } = await import('../../src/lib/shared/sync/sync.svelte.ts');
	await sync.launch();
	expect(sync.message).toBe('');
	const [url, init] = sent.mock.calls[0]!;
	expect(url).toMatch(/\/api\/sync$/);
	expect(JSON.parse(init.body as string)).toEqual({ since: {}, documents: [{ type: 'player', content: player }], withdrawals: [] });
	expect((await readSettings())[`cursors:${ACCOUNT.id}`]).toEqual({ x: 3 });
});

it('finds the files of the games and their photo sheets', async () => {
	const { loadGame } = await import('../../src/lib/domains/games/services/catalog.ts');
	const { loadPhotoSheet } = await import('../../src/lib/domains/match/services/photo.ts');
	expect(await loadGame('skyjo')).toMatchObject({ id: 'skyjo' });
	expect(await loadPhotoSheet('pixies')).toMatchObject({ game: 'pixies' });
});
