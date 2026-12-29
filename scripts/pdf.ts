/**
 * Écrit un PDF par jeu, à la taille de sa boîte : node scripts/pdf.ts <dossier> [jeu…]
 * Signale au passage tout texte qui sort de sa feuille. Le site doit être construit.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { catalogue } from '../src/lib/generated/catalogue.ts';

const [dossier = 'feuilles-pdf', ...choix] = process.argv.slice(2);
mkdirSync(dossier, { recursive: true });
const jeux = catalogue.map((j) => j.id).filter((id) => (choix.length ? choix.includes(id) : !id.startsWith('feuille-libre')));
const serveur = spawn('node', ['server/index.ts'], {
	env: { ...process.env, PORT: '4176', BASE_DONNEES: ':memory:' },
	stdio: 'inherit'
});
await new Promise((r) => setTimeout(r, 1000));
const nav = await chromium.launch();
let defauts = 0;
try {
	const contexte = await nav.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR', serviceWorkers: 'block' });
	const file = [...jeux];
	await Promise.all(
		Array.from({ length: 4 }, async () => {
			const page = await contexte.newPage();
			for (let id = file.shift(); id; id = file.shift()) {
				try {
					await page.goto(`http://localhost:4176/imprimer/?jeu=${id}`);
					await page.locator('.box-sheet').first().waitFor({ timeout: 8000 });
					await page.emulateMedia({ media: 'print' });
					const ecarts = await page.evaluate(async () => {
						await document.fonts.ready;
						await Promise.all([...document.querySelectorAll<HTMLImageElement>('.box-sheet img')].map((i) => i.decode().catch(() => {})));
						const sorties: string[] = [];
						for (const f of document.querySelectorAll('.box-sheet:not([aria-hidden=true])')) {
							const bas = f.getBoundingClientRect().bottom - parseFloat(getComputedStyle(f).paddingBottom);
							const dernier = [...f.querySelectorAll('table, .notes')].at(-1)!.getBoundingClientRect().bottom;
							if (dernier > bas + 1) sorties.push(`dépasse de ${((dernier - bas) / 3.78).toFixed(1)} mm`);
							for (const r of f.querySelectorAll('tr')) if (new Set([...r.children].map((c) => Math.round(c.getBoundingClientRect().top))).size > 1) sorties.push('ligne cassée');
							for (const c of f.querySelectorAll<HTMLElement>('th')) if (c.scrollWidth > c.clientWidth + 2) sorties.push(`« ${c.textContent} » trop large`);
						}
						return sorties;
					});
					await page.pdf({ path: `${dossier}/${id}.pdf`, preferCSSPageSize: true, printBackground: true });
					await page.emulateMedia({ media: 'screen' });
					if (ecarts.length) (defauts++, console.log(id, ecarts.join(', ')));
				} catch (x) {
					defauts++;
					console.log(id, String(x).slice(0, 200));
				}
			}
		})
	);
} finally {
	await nav.close();
	serveur.kill();
}
console.log(`${jeux.length} jeux, ${defauts} à revoir.`);
process.exitCode = defauts ? 1 : 0;
