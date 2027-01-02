import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

/*
 * The whole site is cached on the first visit. A new version waits for the user to accept it,
 * or for every tab to be closed: it never replaces a page open on a match.
 */
const PREFIX = 'marquassin-';
const CACHE = PREFIX + version;
/** The images already seen outlive the versions of the app: no second download, and still there offline. */
const ARTWORK = `${PREFIX}artwork`;
const root = new URL('./', self.location.href);
const absolute = (path: string) => new URL(path.replace(/^\//, ''), root).href;

/* The artwork pack changes without the app changing version. */
const PACK = `${root.pathname}visuels/`;
const files = [...immutable, ...assets, ...prerendered]
	.map((f) => absolute(f.path))
	.filter((u) => !/\.(br|gz)$/.test(u));

self.addEventListener('install', (e) => {
	e.waitUntil(
		caches.open(CACHE).then((cache) =>
			cache.addAll(
				[...new Set(files)].map((u) => new Request(u, { cache: 'no-cache' }))
			)
		)
	);
});

self.addEventListener('activate', (e) => {
	e.waitUntil(
		(async () => {
			/* The previous version stays: a tab still open may need it. */
			const old = (await caches.keys()).filter((c) => /^(marquassin|ardoise)-/.test(c) && c !== CACHE && c !== ARTWORK);
			await Promise.all(old.slice(0, -1).map((c) => caches.delete(c)));
			await self.clients.claim();
		})()
	);
});

self.addEventListener('message', (e) => {
	if (e.data === 'activer') void self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
	const { request } = e;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;
	if (!url.pathname.startsWith(root.pathname)) return;
	if (url.pathname.startsWith(`${root.pathname}api/`)) return;
	if (url.pathname.startsWith(PACK)) {
		const pending = serveArtwork(request, url);
		e.respondWith(pending.then((s) => s.response));
		e.waitUntil(pending.then((s) => s.refresh).catch(() => {}));
	} else e.respondWith(respond(request, url));
});

/** Returns the kept copy at once, and replaces it for the next visit. */
async function serveArtwork(request: Request, url: URL): Promise<{ response: Response; refresh: Promise<unknown> }> {
	const cache = await caches.open(ARTWORK);
	const bare = url.origin + url.pathname;
	/* Before the first update, the images are in the cache of a version. */
	const found = (await cache.match(bare)) ?? (await caches.match(bare));
	const refresh = fetch(request).then(async (r) => {
		if (r.ok) await cache.put(bare, r.clone());
		/* Removed from the pack: the phone forgets it too. */
		else if (r.status === 404) await cache.delete(bare);
		return r;
	});
	if (!found) return { response: await refresh, refresh };
	return { response: found, refresh };
}

async function respond(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	const bare = url.origin + url.pathname;
	const found =
		(await cache.match(bare)) ??
		(request.mode === 'navigate' && !bare.endsWith('/') ? await cache.match(`${bare}/`) : undefined) ??
		(await caches.match(bare));
	if (found) return found;
	try {
		return await fetch(request);
	} catch (error) {
		if (request.mode === 'navigate') {
			const home = await cache.match(root.href);
			if (home) return home;
		}
		throw error;
	}
}
