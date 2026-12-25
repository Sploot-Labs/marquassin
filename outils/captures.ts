/** Captures d'écran pour relecture visuelle : node outils/captures.ts <dossier> */
import { chromium, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { demarrer } from '../tests/e2e/aides.ts';

const dossier = process.argv[2]!;
const s = spawn('node', ['serveur/index.ts'], {
	env: { ...process.env, PORT: '4175', BASE_DONNEES: ':memory:' },
	stdio: 'inherit'
});
const limite = setTimeout(() => (s.kill(), process.exit(1)), 55_000);
await new Promise((r) => setTimeout(r, 1000));
const nav = await chromium.launch();
async function voir(page: Page, nom: string) {
	await page.waitForTimeout(200);
	await page.screenshot({ path: `${dossier}/${nom}.png` });
}
const vues = [
	['m', 360, 740, 'light'],
	['s', 360, 740, 'dark'],
	['d', 1280, 800, 'light']
] as const;
const issues = await Promise.allSettled(
	vues.map(async ([p, width, height, colorScheme]) => {
		const c = await nav.newContext({
			viewport: { width, height },
			colorScheme,
			baseURL: 'http://localhost:4175/',
			locale: 'fr-FR'
		});
		c.setDefaultTimeout(5000);
		const page = await c.newPage();
		page.on('console', (m) => m.type() === 'error' && console.log(p, m.text()));
		page.on('pageerror', (e) => console.log(p, e));
		await page.goto('');
		await voir(page, `${p}1-accueil`);
		await demarrer(page, 'pixies', ['Zoé', 'Maximilien-Alexandre', 'Lou']);
		for (const n of [1, 5, 7, 8]) await page.getByRole('checkbox', { name: String(n), exact: true }).check({ force: true });
		for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Ajouter une spirale à Zoé' }).click();
		await page.getByRole('button', { name: 'Ajouter une croix à Zoé' }).click();
		for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Ajouter une carte de zone à Zoé' }).click();
		await voir(page, `${p}2-saisie`);
		if (p !== 'd') {
			await page.getByRole('button', { name: 'Tableau' }).click();
			await voir(page, `${p}3-tableau`);
			await page.getByRole('button', { name: 'Saisie' }).click();
		}
		await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
		await voir(page, `${p}4-resultat`);
		await page.goto('');
		await voir(page, `${p}5-accueil`);
		await demarrer(page, 'skyjo', ['Ana', 'Bob', 'Cléo', 'Dan', 'Eve', 'Flo', 'Gus']);
		await page.locator('.pave').getByRole('button', { name: '7' }).click();
		await voir(page, `${p}6-skyjo`);
		await demarrer(page, 'yahtzee', ['Ida', 'Jo']);
		await voir(page, `${p}7-yahtzee`);
	})
);
for (const i of issues) if (i.status === 'rejected') console.log(String(i.reason).slice(0, 900));
await nav.close();
s.kill();
clearTimeout(limite);
