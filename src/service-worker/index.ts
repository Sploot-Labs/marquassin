import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

/*
 * Tout le site est mis en cache à la première visite. Une nouvelle version
 * attend que l'utilisateur l'accepte, ou que tous les onglets soient fermés :
 * elle ne remplace jamais une page ouverte sur une partie.
 */
const PREFIXE = 'marquassin-';
const CACHE = PREFIXE + version;
const racine = new URL('./', self.location.href);
const adresse = (chemin: string) => new URL(chemin.replace(/^\//, ''), racine).href;

/* Le pack d'images change sans que l'application change de version. */
const PACK = `${racine.pathname}visuels/`;
const fichiers = [...immutable, ...assets, ...prerendered]
	.map((f) => adresse(f.path))
	.filter((u) => !/\.(br|gz)$/.test(u));

self.addEventListener('install', (e) => {
	e.waitUntil(
		caches.open(CACHE).then((cache) =>
			cache.addAll(
				[...new Set(fichiers)].map((u) => new Request(u, { cache: 'no-cache' }))
			)
		)
	);
});

self.addEventListener('activate', (e) => {
	e.waitUntil(
		(async () => {
			/* La version précédente reste : un onglet encore ouvert peut en avoir besoin. */
			const anciens = (await caches.keys()).filter((c) => /^(marquassin|ardoise)-/.test(c) && c !== CACHE);
			await Promise.all(anciens.slice(0, -1).map((c) => caches.delete(c)));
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
	if (!url.pathname.startsWith(racine.pathname)) return;
	if (url.pathname.startsWith(`${racine.pathname}api/`)) return;
	if (url.pathname.startsWith(PACK)) {
		const suite = visuel(request, url);
		e.respondWith(suite.then((s) => s.reponse));
		e.waitUntil(suite.then((s) => s.revue).catch(() => {}));
	} else e.respondWith(repondre(request, url));
});

/** Rend la copie gardée tout de suite, et la remplace pour la visite suivante. */
async function visuel(request: Request, url: URL): Promise<{ reponse: Response; revue: Promise<unknown> }> {
	const cache = await caches.open(CACHE);
	const nu = url.origin + url.pathname;
	const trouve = await cache.match(nu);
	const revue = fetch(request).then(async (r) => {
		if (r.ok) await cache.put(nu, r.clone());
		return r;
	});
	if (!trouve) return { reponse: await revue, revue };
	return { reponse: trouve, revue };
}

async function repondre(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	const nu = url.origin + url.pathname;
	const trouve =
		(await cache.match(nu)) ??
		(request.mode === 'navigate' && !nu.endsWith('/') ? await cache.match(`${nu}/`) : undefined) ??
		(await caches.match(nu));
	if (trouve) return trouve;
	try {
		return await fetch(request);
	} catch (erreur) {
		if (request.mode === 'navigate') {
			const accueil = await cache.match(racine.href);
			if (accueil) return accueil;
		}
		throw erreur;
	}
}
