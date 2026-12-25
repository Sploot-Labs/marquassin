/** Une planche par jeu, pour relire les ambiances : node outils/captures-jeux.ts <dossier> */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { demarrer } from '../tests/e2e/aides.ts';

const dossier = process.argv[2]!;
const port = 4177;
const s = spawn('node', ['serveur/index.ts'], { env: { ...process.env, PORT: String(port), BASE_DONNEES: ':memory:' }, stdio: 'ignore' });
const limite = setTimeout(() => (s.kill(), process.exit(1)), 55_000);
await new Promise((r) => setTimeout(r, 1000));
const nav = await chromium.launch();
const jeux = process.argv.length > 3 ? process.argv.slice(3) : ['pixies', 'skyjo', 'yahtzee', 'skull-king', '7-wonders', 'feuille-libre'];
const vues = [['m', 360, 740, 'light'], ['s', 360, 740, 'dark'], ['d', 1280, 800, 'light']] as const;
const issues = await Promise.allSettled(vues.map(async ([p, width, height, colorScheme]) => {
	const c = await nav.newContext({ viewport: { width, height }, colorScheme, baseURL: `http://localhost:${port}/`, locale: 'fr-FR' });
	c.setDefaultTimeout(6000);
	const page = await c.newPage();
	page.on('console', (m) => m.type() === 'error' && console.log(p, m.text()));
	page.on('pageerror', (e) => console.log(p, e));
	const voir = async (nom: string) => { await page.waitForTimeout(250); await page.screenshot({ path: `${dossier}/${p}-${nom}.png` }); };
	for (const j of jeux) {
		await page.goto(`nouvelle/?jeu=${j}`);
		await voir(`${j}-choix`);
		await demarrer(page, j, [`Zoé ${j}`, `Max ${j}`, `Lou ${j}`]);
		const premier = page.locator('.saisie .bascule input, .saisie .compteur .btn:last-child, .pave .btn').nth(j === 'yahtzee' ? 2 : 0);
		await premier.click();
		await voir(j);
		await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
		await voir(`${j}-fin`);
	}
	await page.goto('');
	await voir('accueil');
}));
for (const i of issues) if (i.status === 'rejected') console.log(String(i.reason).slice(0, 600));
await nav.close();
s.kill();
clearTimeout(limite);
