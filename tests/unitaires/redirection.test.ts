import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

const site = mkdtempSync(join(tmpdir(), 'marquassin-site-'));
const adresse = 'http://127.0.0.1:4196';
let serveur: ChildProcess;
beforeAll(async () => {
	mkdirSync(join(site, 'nouvelle'));
	writeFileSync(join(site, 'nouvelle/index.html'), 'nouvelle');
	serveur = spawn(process.execPath, ['serveur/index.ts'], { env: { ...process.env, PORT: '4196', BASE_DONNEES: ':memory:', SITE: site } });
	while (!(await fetch(`${adresse}/api/etat`).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100));
}, 20_000);
afterAll(async () => {
	const fini = new Promise((r) => serveur.once('exit', r));
	serveur.kill();
	await fini;
	rmSync(site, { recursive: true });
});

test.each([
	['/nouvelle?jeu=pixies', '/nouvelle/?jeu=pixies'],
	['/nouvelle', '/nouvelle/']
])('%s mène à %s', async (de, vers) => {
	const r = await fetch(adresse + de, { redirect: 'manual' });
	expect(r.status).toBe(308);
	expect(r.headers.get('location')).toBe(vers);
});
