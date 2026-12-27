/** Sert le site construit et l'API de comptes. Aucune dépendance de serveur web. */
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { creerApi, DUREE_SESSION, type Config } from './api.ts';
import { creerBoiteLocale, creerBrevo } from './courriel.ts';
import { copierBase, ouvrirBase } from './base.ts';
import { creerDepot } from './demandes.ts';
import { chargerJeux, creerLecteur } from './photo.ts';

const env = process.env;
const port = Number(env.PORT ?? 4173);
const origine = env.ORIGINE ?? `http://localhost:${port}`;
/* Comparée telle quelle à l'en-tête Origin : le moindre écart ferait refuser toutes les connexions. */
if (!/^https?:/.test(origine) || !URL.canParse(origine) || new URL(origine).origin !== origine)
	throw new Error('ORIGINE doit être une adresse sans chemin ni barre finale, par exemple https://scores.exemple.fr. Le sous-dossier se règle dans SOUS_DOSSIER.');
/** Sous-dossier public, par exemple /scores. Vide à la racine d'un domaine. */
const prefixe = (env.SOUS_DOSSIER ?? '').replace(/\/$/, '');
const site = resolve(env.SITE ?? join(import.meta.dirname, '../build'));
/** Pack d'images facultatif, servi à la place du dossier vide de l'application. */
const visuels = resolve(env.VISUELS ?? join(import.meta.dirname, '../visuels'));
const VISUEL = /^\/visuels\/(visuels\.js|[a-z0-9-]+\.webp)$/;
const demandee = env.BASE_DONNEES ?? join(import.meta.dirname, '../donnees/marquassin.db');
const chemin = demandee === ':memory:' ? demandee : resolve(demandee);
const securise = origine.startsWith('https:');
/* Le préfixe __Host- exige HTTPS. */
const COOKIE = securise ? '__Host-session' : 'session';
const CORPS_MAX = 20_000_000;
/** Sans connexion, rien de ce que le site envoie n'approche cette taille. */
const CORPS_ANONYME = 64_000;

if (chemin !== ':memory:') mkdirSync(dirname(chemin), { recursive: true });
const base = ouvrirBase(chemin);
const api = creerApi(base, { origine, photo: configurerPhoto(), demandes: configurerDemandes(), courriel: configurerCourriel() });

/** Sans clé, la lecture des photos est éteinte et rien ne part vers Anthropic. */
function configurerPhoto(): Config['photo'] {
	const apiKey = env.ANTHROPIC_API_KEY?.trim();
	if (!apiKey) return undefined;
	const limite = Number(env.PHOTO_LIMITE || 50);
	if (!Number.isInteger(limite) || limite < 1) throw new Error('PHOTO_LIMITE doit être un nombre entier, 1 au moins.');
	const comptes = new Set((env.PHOTO_COMPTES ?? '').split(',').map((c) => c.trim()).filter(Boolean));
	return { comptes, limite, jeux: chargerJeux(), lire: creerLecteur(new Anthropic({ apiKey })) };
}

/** Sans jeton, la page des demandes renvoie vers GitHub. */
function configurerDemandes(): Config['demandes'] {
	const jeton = env.DEMANDES_JETON?.trim();
	if (!jeton) return undefined;
	const limite = Number(env.DEMANDES_LIMITE || 10);
	if (!Number.isInteger(limite) || limite < 1) throw new Error('DEMANDES_LIMITE doit être un nombre entier, 1 au moins.');
	const depot = env.DEMANDES_DEPOT || 'Sploot-Labs/marquassin';
	if (!/^[\w.-]+\/[\w.-]+$/.test(depot)) throw new Error('DEMANDES_DEPOT doit ressembler à compte/depot.');
	return { limite, deposer: creerDepot(jeton, depot) };
}

/** Sans Brevo ni boîte locale, on entre avec une clé d'accès ou un code de secours. */
function configurerCourriel(): Config['courriel'] {
	const cle = env.BREVO_CLE?.trim();
	const de = env.MAIL_DE?.trim();
	const locale = env.MAIL_LOCAL?.trim();
	/* La boîte locale montre les codes à qui l'ouvre : jamais derrière une adresse publique. */
	if (locale && securise) throw new Error('MAIL_LOCAL sert au développement, sur une adresse http.');
	if (locale && cle) throw new Error('Choisissez BREVO_CLE ou MAIL_LOCAL, pas les deux.');
	if (!locale && Boolean(cle) !== Boolean(de)) throw new Error('BREVO_CLE et MAIL_DE vont ensemble.');
	if (!locale && !cle) return undefined;
	const limite = Number(env.MAIL_LIMITE || 250);
	if (!Number.isInteger(limite) || limite < 1) throw new Error('MAIL_LIMITE doit être un nombre entier, 1 au moins.');
	return { limite, envoyer: locale ? creerBoiteLocale(locale, de || 'Marquassin <essai@exemple.fr>') : creerBrevo(cle!, de!) };
}

const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.webmanifest': 'application/manifest+json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8'
};
const COMMUNS: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer',
	'Content-Security-Policy': "frame-ancestors 'none'",
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
	...(securise ? { 'Strict-Transport-Security': 'max-age=31536000' } : {})
};

function fichier(p: string) {
	try {
		const s = statSync(p);
		return s.isFile() ? s : null;
	} catch {
		return null;
	}
}

function servir(req: IncomingMessage, res: ServerResponse, voie: string) {
	if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405, COMMUNS).end();
	let cible: string;
	try {
		cible = normalize(join(site, decodeURIComponent(voie)));
	} catch {
		return void res.writeHead(400, COMMUNS).end();
	}
	if ((cible !== site && !cible.startsWith(site + sep)) || cible.includes('\0'))
		return void res.writeHead(404, COMMUNS).end();
	let statut = 200;
	const image = VISUEL.exec(voie)?.[1];
	if (image && fichier(join(visuels, image))) cible = join(visuels, image);
	if (voie.endsWith('/')) cible = join(cible, 'index.html');
	else if (!fichier(cible) && fichier(join(cible, 'index.html')))
		return void res.writeHead(308, { ...COMMUNS, Location: `${prefixe}${voie}/${/\?.*/.exec(req.url ?? '')?.[0] ?? ''}` }).end();
	if (!fichier(cible)) {
		statut = 404;
		cible = join(site, '404.html');
		if (!fichier(cible)) return void res.writeHead(404, COMMUNS).end('Page introuvable');
	}
	const ext = extname(cible);
	const accepte = String(req.headers['accept-encoding'] ?? '');
	const encodage = (['br', 'gzip'] as const).find(
		(e) => accepte.includes(e) && fichier(`${cible}.${e === 'gzip' ? 'gz' : e}`)
	);
	const envoye = encodage ? `${cible}.${encodage === 'gzip' ? 'gz' : encodage}` : cible;
	const s = fichier(envoye)!;
	const etag = `W/"${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}"`;
	const entetes: Record<string, string | number> = {
		...COMMUNS,
		'Content-Type': TYPES[ext] ?? 'application/octet-stream',
		'Cache-Control': voie.includes('/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache',
		ETag: etag,
		Vary: 'Accept-Encoding',
		...(encodage ? { 'Content-Encoding': encodage } : {})
	};
	if (statut === 200 && req.headers['if-none-match'] === etag) return void res.writeHead(304, entetes).end();
	res.writeHead(statut, { ...entetes, 'Content-Length': s.size });
	if (req.method === 'HEAD') return void res.end();
	createReadStream(envoye).on('error', () => res.destroy()).pipe(res);
}

/** Au-delà de `garde`, la suite est reçue sans être gardée en mémoire et la demande passe pour vide. */
async function lireCorps(req: IncomingMessage, garde: number): Promise<unknown> {
	if (!String(req.headers['content-type']).startsWith('application/json')) return undefined;
	const morceaux: Buffer[] = [];
	let taille = 0;
	for await (const m of req as AsyncIterable<Buffer>) {
		taille += m.length;
		if (taille > CORPS_MAX) throw new RangeError();
		if (taille > garde) morceaux.length = 0;
		else morceaux.push(m);
	}
	return taille && taille <= garde ? (JSON.parse(Buffer.concat(morceaux).toString('utf8')) as unknown) : undefined;
}

async function repondreApi(req: IncomingMessage, res: ServerResponse, voie: string) {
	const entetes: Record<string, string> = {
		...COMMUNS,
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	};
	const session = new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
	let corps: unknown;
	try {
		corps = await lireCorps(req, api.connecte(session) ? CORPS_MAX : CORPS_ANONYME);
	} catch (e) {
		const statut = e instanceof RangeError ? 413 : 400;
		return void res.writeHead(statut, { ...entetes, Connection: 'close' }).end('{"message":"Demande illisible."}');
	}
	/* Derrière un mandataire de confiance, la dernière adresse ajoutée fait foi. */
	const transmise = env.MANDATAIRE ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '';
	const r = await api({
		methode: req.method ?? 'GET',
		chemin: voie,
		corps,
		session,
		origine: req.headers.origin,
		ip: transmise || req.socket.remoteAddress || ''
	});
	if (r.session !== undefined)
		entetes['Set-Cookie'] =
			`${COOKIE}=${r.session ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${r.session ? DUREE_SESSION / 1000 : 0}${securise ? '; Secure' : ''}`;
	res.writeHead(r.statut, entetes).end(JSON.stringify(r.corps));
}

const serveur = createServer((req, res) => {
	let voie = (req.url ?? '/').split('?')[0]!;
	if (prefixe) {
		if (voie === prefixe) return void res.writeHead(308, { Location: `${prefixe}/` }).end();
		if (!voie.startsWith(`${prefixe}/`)) return void res.writeHead(404).end();
		voie = voie.slice(prefixe.length);
	}
	if (voie.startsWith('/api/'))
		repondreApi(req, res, voie.slice(4)).catch((e) => {
			console.error(e);
			res.destroy();
		});
	else servir(req, res, voie);
});
serveur.listen(port, () => console.log(`Marquassin écoute sur ${origine}${prefixe}/`));

/* Une sauvegarde qui lit le dossier peut tomber au milieu d'une écriture : la copie, elle, est toujours saine. */
if (chemin !== ':memory:') {
	const copier = () => copierBase(base, `${chemin}.copie`).catch((e) => console.error('Copie de la base impossible', e));
	copier();
	setInterval(copier, 3_600_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const)
	process.on(signal, () => {
		serveur.close(() => {
			base.close();
			process.exit(0);
		});
		serveur.closeAllConnections();
	});
