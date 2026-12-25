import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

/*
 * Tout le site est mis en cache à la première visite. Une nouvelle version
 * attend que l'utilisateur l'accepte, ou que tous les onglets soient fermés :
 * elle ne remplace jamais une page ouverte sur une partie.
 */
const PREFIXE = 'ardoise-';
const CACHE = PREFIXE + version;
const racine = new URL('./', self.location.href);
const adresse = (chemin: string) => new URL(chemin.replace(/^\//, ''), racine).href;

const VISUEL = /-(logo|fond|couverture)\.[\w-]+\.webp$/;
const fichiers = [...immutable, ...assets, ...prerendered]
	.map((f) => adresse(f.path))
	.filter((u) => !/\.(br|gz)$/.test(u))
	/* Logos et illustrations : trop lourds pour la première visite, gardés dès qu'on les voit. */
	.filter((u) => !VISUEL.test(u));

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
			const anciens = (await caches.keys()).filter((c) => c.startsWith(PREFIXE) && c !== CACHE);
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
	e.respondWith(repondre(request, url));
});

async function repondre(request: Request, url: URL): Promise<Response> {
	const cache = await caches.open(CACHE);
	const nu = url.origin + url.pathname;
	const trouve =
		(await cache.match(nu)) ??
		(request.mode === 'navigate' && !nu.endsWith('/') ? await cache.match(`${nu}/`) : undefined) ??
		(await caches.match(nu));
	if (trouve) return trouve;
	try {
		const reponse = await fetch(request);
		if (reponse.ok && VISUEL.test(url.pathname)) await cache.put(nu, reponse.clone());
		return reponse;
	} catch (erreur) {
		if (request.mode === 'navigate') {
			const accueil = await cache.match(racine.href);
			if (accueil) return accueil;
		}
		throw erreur;
	}
}
