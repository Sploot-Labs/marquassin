import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/* Le vrai serveur, réglé comme chez quelqu'un qui l'héberge. */
const racine = join(import.meta.dirname, '../..');
const lire = (f: string) => readFileSync(join(racine, f), 'utf8');
const PORT = '4195';
let serveur: ChildProcess | undefined;
afterEach(async () => {
	if (!serveur) return;
	const fini = new Promise((r) => serveur!.once('exit', r));
	serveur.kill();
	await fini;
	serveur = undefined;
});

/** Attend l'écoute, ou rend le message d'un serveur qui refuse de démarrer. */
function demarrer(env: Record<string, string>): Promise<string | null> {
	const p = spawn(process.execPath, ['server/index.ts'], {
		cwd: racine,
		env: { ...process.env, PORT, BASE_DONNEES: ':memory:', ...env }
	});
	return new Promise((ok) => {
		let erreur = '';
		p.stderr!.on('data', (d) => (erreur += d));
		p.stdout!.once('data', () => {
			serveur = p;
			ok(null);
		});
		p.once('close', () => ok(erreur));
	});
}

describe('ORIGINE', () => {
	it.each(['https://exemple.test/scores', 'https://exemple.test/', 'exemple.test', 'ftp://exemple.test'])(
		'refuse de démarrer avec %s',
		async (ORIGINE) => {
			expect(await demarrer({ ORIGINE })).toContain('ORIGINE doit être');
		}
	);
	it.each<Record<string, string>>([{ ORIGINE: 'exemple.test' }, { BREVO_CLE: 'k', MAIL_DE: '' }])('checks %o before creating the database', async (env) => {
		const folder = mkdtempSync(join(tmpdir(), 'marquassin-'));
		const error = await demarrer({ ...env, BASE_DONNEES: join(folder, 'data', 'x.db') });
		expect(error).toBeTruthy();
		expect(existsSync(join(folder, 'data'))).toBe(false);
		rmSync(folder, { recursive: true });
	});
	it.each(['https://exemple.test', 'http://192.168.1.10:4173'])('accepte %s', async (ORIGINE) => {
		expect(await demarrer({ ORIGINE })).toBeNull();
	});
});

describe("sonde de l'image Docker", () => {
	const commande = JSON.parse(/HEALTHCHECK[\s\S]*?CMD (\[.*\])/.exec(lire('Dockerfile'))![1]!) as string[];
	const sonder = (env: Record<string, string>) =>
		spawnSync(process.execPath, commande.slice(1), { env: { ...process.env, PORT, ...env } }).status;

	it.each(['', '/scores', '/scores/'])('trouve le serveur avec SOUS_DOSSIER « %s »', async (SOUS_DOSSIER) => {
		await demarrer({ SOUS_DOSSIER });
		expect(sonder({ SOUS_DOSSIER })).toBe(0);
	});
	it('signale un serveur absent', () => {
		expect(sonder({ SOUS_DOSSIER: '' })).toBe(1);
	});
});

describe('exemple de déploiement', () => {
	const variables = [...new Set([...lire('server/config.ts').matchAll(/env\.([A-Z_]+)/g)].map((m) => m[1]!))];
	/* L'image fixe ces chemins, et VISUELS y est un dossier monté. MAIL_LOCAL ne sert qu'au développement. */
	const fixees = ['PORT', 'SITE', 'BASE_DONNEES', 'VISUELS', 'MAIL_LOCAL'];

	it.each(variables.filter((v) => !fixees.includes(v)))('compose.yaml transmet %s', (v) => {
		expect(lire('deploy/compose.yaml')).toMatch(new RegExp(`^ {6}${v}: `, 'm'));
	});
});

it("l'image publiée reçoit son numéro de version, affiché dans le menu", () => {
	expect(lire('.github/workflows/release.yml')).toContain('build-args: VERSION=${{ steps.meta.outputs.version }}');
	expect(lire('Dockerfile')).toMatch(/ARG VERSION=\nRUN VERSION="\$VERSION" npm run build/);
});
