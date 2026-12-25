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
		await demarrer(page, 'pixies', ['Zoé', 'Maximilien-Alexandre', 'Lou']);
		await page.getByRole('checkbox', { name: '9', exact: true }).click();
		await page.getByRole('button', { name: 'Options' }).click();
		await voir(page, `${p}1-options`);
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
		for (const [n, chemin] of ['', 'historique/', 'statistiques/', 'joueurs/', 'reglages/', 'feuilles/creer/', 'imprimer/?jeu=7-wonders', 'compte/', 'accessibilite/'].entries()) {
			await page.goto(chemin);
			await page.waitForTimeout(150);
			await page.screenshot({ path: `${dossier}/${p}${n + 2}-${chemin.replace(/\W.*/, '') || 'accueil'}.png`, fullPage: true });
		}
		if (p === 'd') {
			await page.goto('imprimer/?jeu=pixies');
			await page.locator('.feuille tbody').first().waitFor();
			await page.pdf({ path: `${dossier}/pixies.pdf`, preferCSSPageSize: true });
			await page.goto('imprimer/?jeu=yahtzee');
			await page.locator('.feuille tbody').first().waitFor();
			await page.getByLabel('Papier').selectOption('A5');
			await page.pdf({ path: `${dossier}/yahtzee-a5.pdf`, preferCSSPageSize: true });
		}
	})
);
for (const i of issues) if (i.status === 'rejected') console.log(String(i.reason).slice(0, 900));
await nav.close();
s.kill();
clearTimeout(limite);
