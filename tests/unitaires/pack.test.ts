import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

/* Le vrai serveur et un pack : ce que voit un visiteur. */
const dossier = mkdtempSync(join(tmpdir(), 'marquassin-pack-'));
const adresse = 'http://127.0.0.1:4197';
let serveur: ChildProcess;
beforeAll(async () => {
	for (const f of ['visuels.js', 'yahtzee-logo.webp', 'visuels.json', 'sources.json', 'secret.txt']) writeFileSync(join(dossier, f), f);
	serveur = spawn(process.execPath, ['serveur/index.ts'], {
		env: { ...process.env, PORT: '4197', BASE_DONNEES: ':memory:', SITE: join(dossier, 'site-absent'), VISUELS: dossier }
	});
	while (!(await fetch(`${adresse}/api/etat`).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100));
}, 20_000);
afterAll(async () => {
	const fini = new Promise((r) => serveur.once('exit', r));
	serveur.kill();
	await fini;
	rmSync(dossier, { recursive: true });
});

test.each(['visuels.js', 'yahtzee-logo.webp'])('le serveur montre %s du pack', async (f) => {
	const r = await fetch(`${adresse}/visuels/${f}`);
	expect(r.status).toBe(200);
	expect(await r.text()).toBe(f);
});

test.each(['visuels.json', 'sources.json', 'secret.txt', '.git/config', '..%2fsecret.txt', '%2e%2e/secret.txt', 'absente.webp'])('le serveur ne montre pas %s', async (f) => {
	expect((await fetch(`${adresse}/visuels/${f}`)).status).toBe(404);
});
