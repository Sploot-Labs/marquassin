import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openDatabase } from '../../server/shared/database.ts';

const dossier = mkdtempSync(join(tmpdir(), 'marquassin-corps-'));
const adresse = 'http://localhost:4198';
let serveur: ChildProcess;
beforeAll(async () => {
	const chemin = join(dossier, 'base.db');
	const base = openDatabase(chemin);
	base.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run('1'.repeat(32), 'Ana');
	base
		.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)')
		.run(createHash('sha256').update('jeton').digest('hex'), '1'.repeat(32), Date.now() + 1e9);
	base.close();
	serveur = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: '4198', ORIGIN: adresse, DATABASE: chemin } });
	while (!(await fetch(`${adresse}/api/status`).then((r) => r.ok, () => false))) await new Promise((r) => setTimeout(r, 100));
}, 20_000);
afterAll(async () => {
	const fini = new Promise((r) => serveur.once('exit', r));
	serveur.kill();
	await fini;
	rmSync(dossier, { recursive: true });
});

const envoyer = async (chemin: string, corps: object, octets: number, jeton?: string) =>
	(
		await fetch(`${adresse}/api${chemin}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Origin: adresse, ...(jeton ? { Cookie: `session=${jeton}` } : {}) },
			body: JSON.stringify({ ...corps, bourrage: 'x'.repeat(octets) })
		})
	).status;

it('sans connexion, un envoi volumineux n’est pas lu', async () => {
	expect(await envoyer('/sign-in/recovery', { code: 'FAUX' }, 10_000)).toBe(401);
	expect(await envoyer('/sign-in/recovery', { code: 'FAUX' }, 3_000_000)).toBe(400);
});
it('une session expirée reste une session expirée, même avec beaucoup à envoyer', async () => {
	expect(await envoyer('/sync', {}, 3_000_000)).toBe(401);
	expect(await envoyer('/sync', {}, 3_000_000, 'perime')).toBe(401);
});
it('une fois connecté, la synchronisation accepte un gros envoi', async () => {
	expect(await envoyer('/sync', {}, 3_000_000, 'jeton')).toBe(200);
});
