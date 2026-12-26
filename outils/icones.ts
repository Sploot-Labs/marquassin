/** Dessine les icônes PNG à partir du SVG, avec le navigateur de test. */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const svg = readFileSync('static/icone.svg', 'utf8');
const nav = await chromium.launch();
for (const [nom, taille, marge] of [['icone-180', 180, 0.02], ['icone-192', 192, 0], ['icone-512', 512, 0], ['icone-masque-512', 512, 0.127]] as const) {
	const page = await nav.newPage({ viewport: { width: taille, height: taille } });
	const fond = marge ? 'background:#f2b33d;' : '';
	await page.setContent(`<style>*{margin:0}body{${fond}padding:${taille * marge}px}svg{display:block;width:${taille * (1 - 2 * marge)}px}</style>${svg}`);
	writeFileSync(`static/${nom}.png`, await page.screenshot({ omitBackground: true }));
}
await nav.close();
