/**
 * Budgets de performance, sur le site construit : node outils/perf.ts
 * Téléphone moyen simulé : processeur ralenti 4 fois, 4G lente de Lighthouse
 * (1,6 Mbit/s, 150 ms d'aller-retour), cache vide.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { demarrer } from '../tests/e2e/aides.ts';

const port = 4176;
const base = `http://localhost:${port}/`;
const s = spawn('node', ['serveur/index.ts'], { env: { ...process.env, PORT: String(port), BASE_DONNEES: ':memory:' }, stdio: 'ignore' });
const limite = setTimeout(() => (s.kill(), console.error('Trop long'), process.exit(1)), 90_000);
for (let i = 0; i < 50; i++) if (await fetch(`${base}api/etat`).then((r) => r.ok, () => false)) break; else await new Promise((r) => setTimeout(r, 100));

const nav = await chromium.launch();
const mediane = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]!;
let depasse = false;
const dire = (quoi: string, valeur: number, budget: number, unite: string) => {
	const ok = valeur < budget;
	depasse ||= !ok;
	console.log(`${ok ? 'ok   ' : 'TROP '} ${quoi} : ${valeur.toFixed(unite === '' ? 3 : 0)}${unite} (budget ${budget}${unite})`);
};
async function telephone(etat?: Awaited<ReturnType<Awaited<ReturnType<typeof nav.newContext>>['storageState']>>, sw: 'allow' | 'block' = 'block') {
	const c = await nav.newContext({ baseURL: base, viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'fr-FR', storageState: etat, serviceWorkers: sw });
	await c.addInitScript(() => {
		const m = ((window as never as { m: object }).m = { lcp: 0, cls: 0, inp: 0, decalages: [] as string[] }) as { lcp: number; cls: number; inp: number; decalages: string[] };
		new PerformanceObserver((l) => l.getEntries().forEach((e) => (m.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true });
		new PerformanceObserver((l) => {
			for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node?: Element }[] })[])
				if (!e.hadRecentInput) {
					m.cls += e.value;
					m.decalages.push(`${e.value.toFixed(3)} ${e.sources.map((x) => `${x.node?.nodeName}.${x.node?.className}`).join(' ')}`);
				}
		}).observe({ type: 'layout-shift', buffered: true });
		new PerformanceObserver((l) => l.getEntries().forEach((e) => (m.inp = Math.max(m.inp, e.duration)))).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
	});
	c.setDefaultTimeout(10_000);
	const page = await c.newPage();
	const cdp = await c.newCDPSession(page);
	return { c, page, cdp };
}
type M = { lcp: number; cls: number; inp: number; decalages: string[] };
const lire = (page: import('@playwright/test').Page) => page.evaluate(() => (window as never as { m: M }).m);

/* Trois passages par page, l'un après l'autre : en parallèle ils se gêneraient. */
for (const chemin of ['', 'nouvelle/?jeu=pixies', 'statistiques/', 'tirage/']) {
	const mesures: M[] = [];
	let octets = 0;
	for (let i = 0; i < 3; i++) {
		const { c, page, cdp } = await telephone();
		await cdp.send('Network.enable');
		await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6e6 / 8) * 0.9, uploadThroughput: (750e3 / 8) * 0.9 });
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		const scripts = new Set<string>();
		octets = 0;
		cdp.on('Network.responseReceived', (e) => e.type === 'Script' && scripts.add(e.requestId));
		cdp.on('Network.loadingFinished', (e) => scripts.has(e.requestId) && (octets += e.encodedDataLength));
		await page.goto(chemin);
		await page.waitForTimeout(1500);
		mesures.push(await lire(page));
		await c.close();
	}
	const nom = `/${chemin}`;
	dire(`${nom} LCP`, mediane(mesures.map((m) => m.lcp)), 2500, ' ms');
	dire(`${nom} CLS`, Math.max(...mesures.map((m) => m.cls)), 0.1, '');
	dire(`${nom} JavaScript compressé`, octets / 1024, 100, ' Ko');
	const pire = mesures.flatMap((m) => m.decalages)[0];
	if (pire) console.log(`      décalage : ${pire}`);
}

/* Réactivité : une partie de Yahtzee à 8, le plus gros tableau. */
{
	const { c, page, cdp } = await telephone(undefined, 'allow');
	await demarrer(page, 'yahtzee', ['Ana', 'Bob', 'Cléo', 'Dan', 'Eve', 'Flo', 'Gus', 'Ida']);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await page.reload();
	await page.locator('.barre').waitFor();
	for (let j = 0; j < 8; j++) {
		await page.locator('.options .bascule').nth(3 + j).tap();
		await page.locator('.options .bascule').nth(9 + j).tap();
		/* Après le dernier joueur, la feuille est finie : on reste dessus. */
		if (j < 7) await page.locator('.barre .suivant').tap();
	}
	await page.getByRole('button', { name: 'Annuler' }).tap();
	await page.getByRole('button', { name: 'Tableau', exact: true }).tap();
	await page.waitForTimeout(500);
	const m = await lire(page);
	dire('partie à 8 joueurs, interaction la plus lente', m.inp, 200, ' ms');
	dire('partie à 8 joueurs, CLS', m.cls, 0.1, '');
	if (m.decalages.length) console.log(`      décalages : ${m.decalages.slice(0, 4).join(' | ')}`);
	/* Retour à l'accueil avec des données : partie en cours et jeux récents. */
	await page.goto('');
	await page.waitForTimeout(800);
	dire('accueil déjà utilisé, CLS', (await lire(page)).cls, 0.1, '');
	await page.reload();
	await page.waitForTimeout(800);
	dire('accueil déjà utilisé, deuxième visite, CLS', (await lire(page)).cls, 0.1, '');
	await c.close();
}
await nav.close();
s.kill();
clearTimeout(limite);
process.exitCode = depasse ? 1 : 0;
