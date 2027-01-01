/** Starts the server: the built site and the API, without any web framework. */
import { copyFileSync, mkdirSync, renameSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname } from 'node:path';
import { createApi } from './api.ts';
import { readSettings } from './config.ts';
import { SESSION_DURATION } from './domains/accounts/sessions.ts';
import { report } from './legacy/clients.ts';
import { translateVariables } from './legacy/env.ts';
import { backupDatabase, openDatabase, removeOldCopy } from './shared/database.ts';
import { DAY } from './shared/time.ts';
import { commonHeaders, createStaticSite } from './static-site.ts';

translateVariables(process.env);
const settings = readSettings(process.env);
const { prefix, secure, database } = settings;
/* The __Host- prefix requires HTTPS. */
const COOKIE = secure ? '__Host-session' : 'session';
const BODY_MAX = 20_000_000;
/** Signed out, nothing the site sends comes close to this size. */
const ANONYMOUS_BODY = 64_000;

if (database !== ':memory:') mkdirSync(dirname(database), { recursive: true });
const db = openDatabase(database);
const api = createApi(db, settings.api);
const serveSite = createStaticSite(settings);

/** Beyond `kept`, the rest is received without being kept in memory and the request counts as empty. */
async function readBody(req: IncomingMessage, kept: number): Promise<unknown> {
	if (!String(req.headers['content-type']).startsWith('application/json')) return undefined;
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of req as AsyncIterable<Buffer>) {
		size += chunk.length;
		if (size > BODY_MAX) throw new RangeError();
		if (size > kept) chunks.length = 0;
		else chunks.push(chunk);
	}
	return size && size <= kept ? (JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown) : undefined;
}

async function serveApi(req: IncomingMessage, res: ServerResponse, path: string) {
	const headers: Record<string, string> = {
		...commonHeaders(secure),
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	};
	const session = new RegExp(`(?:^|; )${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
	let body: unknown;
	try {
		body = await readBody(req, api.isSignedIn(session) ? BODY_MAX : ANONYMOUS_BODY);
	} catch (e) {
		const status = e instanceof RangeError ? 413 : 400;
		return void res.writeHead(status, { ...headers, Connection: 'close' }).end('{"message":"Demande illisible."}');
	}
	/* Behind a trusted proxy, the last address added is the right one. */
	const forwarded = settings.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() : '';
	const answer = await api({
		method: req.method ?? 'GET',
		path,
		body,
		session,
		origin: req.headers.origin,
		ip: forwarded || req.socket.remoteAddress || ''
	});
	if (answer.session !== undefined)
		headers['Set-Cookie'] =
			`${COOKIE}=${answer.session ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${answer.session ? SESSION_DURATION / 1000 : 0}${secure ? '; Secure' : ''}`;
	res.writeHead(answer.status, headers).end(JSON.stringify(answer.body));
}

const server = createServer((req, res) => {
	let path = (req.url ?? '/').split('?')[0]!;
	if (prefix) {
		if (path === prefix) return void res.writeHead(308, { Location: `${prefix}/` }).end();
		if (!path.startsWith(`${prefix}/`)) return void res.writeHead(404).end();
		path = path.slice(prefix.length);
	}
	if (path.startsWith('/api/'))
		serveApi(req, res, path.slice(4)).catch((e) => {
			console.error(e);
			res.destroy();
		});
	else serveSite(req, res, path);
});
/* Every day: how many devices still use the old site. */
const logClients = () => console.log(report(db));
server.listen(settings.port, () => {
	console.log(`Marquassin écoute sur ${settings.origin}${prefix}/`);
	logClients();
});
setInterval(logClients, DAY).unref();

/* A backup that reads the folder may fall in the middle of a write: this copy is always sound. */
if (database !== ':memory:') {
	/* The second name is the first one this copy had: backups made elsewhere still read it. */
	const backUp = async () => {
		try {
			/* First: it must go even if there is no room for a new copy. */
			removeOldCopy(database);
			await backupDatabase(db, `${database}.copy`);
			copyFileSync(`${database}.copy`, `${database}.copie.partial`);
			renameSync(`${database}.copie.partial`, `${database}.copie`);
		} catch (e) {
			console.error('Copie de la base impossible', e);
		}
	};
	void backUp();
	setInterval(() => void backUp(), 3_600_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const)
	process.on(signal, () => {
		server.close(() => {
			db.close();
			process.exit(0);
		});
		server.closeAllConnections();
	});
