/** The files of the site, and nothing outside its folder. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createStaticSite } from '../../server/static-site.ts';

const folder = mkdtempSync(join(tmpdir(), 'marquassin-static-'));
const site = join(folder, 'site');
let server: Server;
beforeAll(async () => {
	for (const d of ['site/joueurs', 'site-prive', 'visuels']) mkdirSync(join(folder, d), { recursive: true });
	for (const [f, text] of [
		['site/index.html', 'accueil'], ['site/404.html', 'introuvable'], ['site/app.js', 'script'], ['site/app.js.br', 'compresse'],
		['site/joueurs/index.html', 'joueurs'], ['secret.txt', 'SECRET'], ['site-prive/index.html', 'SECRET'], ['visuels/secret.txt', 'SECRET'], ['visuels/skyjo.webp', 'image'], ['visuels/visuels.js', 'liste']
	] as const)
		writeFileSync(join(folder, f), text);
	const serve = createStaticSite({ site, visuals: join(folder, 'visuels'), prefix: '', secure: false });
	server = createServer((q, r) => serve(q, r, q.url!.split('?')[0]!)).listen(0);
	await new Promise((ok) => server.once('listening', ok));
});
afterAll(async () => {
	await new Promise((ok) => server.close(ok));
	rmSync(folder, { recursive: true });
});
/** `fetch` would tidy the address before sending it. */
const get = (path: string, headers = {}) =>
	new Promise<{ status: number; body: string; location?: string }>((ok, ko) =>
		request({ port: (server.address() as AddressInfo).port, path, headers, agent: false }, (r) => {
			let body = '';
			r.on('data', (d) => (body += d)).on('end', () => ok({ status: r.statusCode!, body, location: r.headers.location }));
		}).on('error', ko).end()
	);

it.each([
	['/', 200, 'accueil'], ['/joueurs/', 200, 'joueurs'], ['/app.js', 200, 'script'], ['/visuels/skyjo.webp', 200, 'image'],
	['/absent', 404, 'introuvable'], ['/absent/', 404, 'introuvable'], ['/joueurs/../app.js', 200, 'script'], ['/%E0%A4%A', 400, '']
])('%s answers %i', async (path, status, body) => {
	expect(await get(path)).toMatchObject({ status, body });
});
it('a folder without its slash redirects, and a compressed copy is preferred', async () => {
	expect(await get('/joueurs?a=1')).toMatchObject({ status: 308, location: '/joueurs/?a=1' });
	expect((await get('/app.js', { 'Accept-Encoding': 'br' })).body).toBe('compresse');
});
it('the list of the pack is compressed, and follows its changes', async () => {
	const address = `http://localhost:${(server.address() as AddressInfo).port}/visuels/visuels.js`;
	const first = await fetch(address);
	expect(first.headers.get('content-encoding')).toBe('gzip');
	expect(await first.text()).toBe('liste');
	writeFileSync(join(folder, 'visuels/visuels.js'), 'liste plus longue');
	expect(await (await fetch(address)).text()).toBe('liste plus longue');
	expect((await get('/visuels/visuels.js')).body).toBe('liste plus longue');
});
it.each([
	'/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/joueurs/../../secret.txt', '/../site-prive/', '/../site-prive', '/..%2fsite-prive%2f',
	'/visuels/../../secret.txt', '/visuels/secret.txt', '/visuels/..%2fsecret.txt', '//secret.txt', '/secret.txt%00', '/app.js%00', '/C:%5cWindows%5cwin.ini', '/..', '/.'
])('%s shows nothing from outside', async (path) => {
	const r = await get(path);
	expect(r.body).not.toMatch(/SECRET|script|fonts/);
	if (path !== '/.') expect(r.status).toBe(404);
});
