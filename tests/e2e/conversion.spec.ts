/** Un téléphone rempli par le site d'avant les noms en anglais. */
import { readdirSync, readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { sansDebordement } from './aides.ts';

const dossier = new URL('../fixtures/format-1/', import.meta.url);
const temoin = (f: string) => JSON.parse(readFileSync(new URL(f, dossier), 'utf8')) as { type: string; document: Record<string, unknown> };
const parties = readdirSync(dossier).filter((f) => f.startsWith('match-')).map(temoin).filter((t) => !t.document.supprimeLe);
const joueur = (id: string, nom: string) => ({ type: 'joueur', document: { id, nom, couleur: 'rouge', symbole: 'renard', partage: { type: 'appareil' }, creeLe: 1, modifieLe: 1 } });

/** Remplit l'ancienne base depuis une adresse du site qui ne lance pas l'application. */
async function ancien(page: Page, documents = [...parties, joueur('j1', 'Zoé')], reglages: Record<string, string> = { theme: 'sombre' }) {
	await page.goto('favicon.svg');
	await page.evaluate(
		async ([documents, reglages]) => {
			for (const [k, v] of Object.entries(reglages)) localStorage.setItem(k, v);
			await new Promise<void>((ok, ko) => {
				const r = indexedDB.open('ardoise', 1);
				r.onupgradeneeded = () => {
					for (const s of ['partie', 'joueur', 'feuille']) r.result.createObjectStore(s, { keyPath: 'id' });
					r.result.createObjectStore('reglage');
					r.result.createObjectStore('envoi', { keyPath: 'cle' });
				};
				r.onerror = ko;
				r.onsuccess = () => {
					const tx = r.result.transaction(['partie', 'joueur', 'feuille'], 'readwrite');
					for (const { type, document } of documents) tx.objectStore(type).put(document);
					tx.oncomplete = () => (r.result.close(), ok());
				};
			});
		},
		[documents, reglages] as const
	);
}
const titre = (page: Page) => page.getByRole('heading', { name: 'Marquassin fait peau neuve' });
const bouton = (page: Page) => page.getByRole('button', { name: 'Mettre à jour mes données' });

test('un bouton, et tout est là', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await ancien(page);
	await page.goto('');
	await expect(titre(page)).toBeFocused();
	await expect(page.getByText(`Vos ${parties.length} parties et 1 joueur doivent passer au nouveau format.`)).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('navigation', { name: 'Principale' })).toHaveCount(0);
	expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
	const { width, height } = page.viewportSize()!;
	await page.setViewportSize({ width: 270, height });
	await sansDebordement(page);
	await page.setViewportSize({ width, height });

	const fichier = page.waitForEvent('download');
	await page.getByRole('button', { name: "Enregistrer une copie d'abord" }).click();
	expect(JSON.parse(readFileSync(await (await fichier).path(), 'utf8'))).toMatchObject({ format: 1, joueurs: [{ nom: 'Zoé' }] });

	await page.keyboard.press('Shift+Tab');
	await bouton(page).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByText('Vos données sont à jour.')).toBeVisible();
	await expect(titre(page)).toHaveCount(0);
	await page.goto('joueurs/');
	await expect(page.getByRole('button', { name: 'Fiche de Zoé' })).toBeVisible();
	await page.goto(`partie/?id=${temoin('match-cooperative.json').document.id}`);
	await expect(page.getByText('Score du groupe : 12 points.')).toBeVisible();
	await page.reload();
	await expect(titre(page)).toHaveCount(0);
});

test("un échec laisse tout intact, et l'on peut continuer puis revenir", async ({ page }) => {
	await ancien(page);
	await page.addInitScript(() => {
		const put = IDBObjectStore.prototype.put;
		IDBObjectStore.prototype.put = function (...a) {
			if (this.name === 'match' && !sessionStorage.getItem('repare')) throw new DOMException('plein', 'QuotaExceededError');
			return put.apply(this, a);
		};
	});
	await page.goto('');
	await bouton(page).click();
	await expect(page.getByRole('alert')).toContainText('Vos données sont intactes');
	await page.getByRole('button', { name: 'Réessayer' }).click();
	await expect(page.getByRole('alert')).toContainText('Vos données sont intactes');
	await page.getByRole('button', { name: 'Continuer sans ces données' }).click();
	await expect(page.getByRole('navigation', { name: 'Principale' })).toBeVisible();
	await page.goto('joueurs/');
	await expect(titre(page)).toHaveCount(0);
	await expect(page.getByText('Aucun joueur enregistré.')).toBeVisible();

	await page.evaluate(() => sessionStorage.setItem('repare', '1'));
	await page.goto('reglages/');
	await bouton(page).click();
	await expect(titre(page)).toBeFocused();
	/* La page se recharge une fois la conversion finie. */
	const rechargee = page.waitForEvent('load');
	await bouton(page).click();
	await rechargee;
	await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Anciennes données' })).toHaveCount(0);
	await page.goto('joueurs/');
	await expect(page.getByRole('button', { name: 'Fiche de Zoé' })).toBeVisible();
});

test('la page fermée pendant la conversion, puis rouverte', async ({ page, context }) => {
	await ancien(page);
	await page.goto('');
	await bouton(page).click({ noWaitAfter: true });
	await page.close();
	const suite = await context.newPage();
	await suite.goto('joueurs/');
	const zoe = suite.getByRole('button', { name: 'Fiche de Zoé' });
	await expect(bouton(suite).or(zoe)).toBeVisible();
	if (await bouton(suite).isVisible()) await bouton(suite).click();
	await expect(zoe).toBeVisible();
});

test("sans rien à perdre, rien n'est demandé", async ({ page }) => {
	await ancien(page, [], { theme: 'clair', installer: 'non' });
	await page.goto('');
	await expect(page.getByRole('navigation', { name: 'Principale' })).toBeVisible();
	await expect(titre(page)).toHaveCount(0);
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	expect(await page.evaluate(() => localStorage.getItem('install'))).toBe('no');
});

test('la conversion marche sans réseau', async ({ page, context }) => {
	await page.goto('');
	await page.evaluate(async () => void (await navigator.serviceWorker.ready));
	/* La place est faite pour l'ancienne base avant de couper. */
	await ancien(page);
	await context.setOffline(true);
	await page.goto('');
	await bouton(page).click();
	await expect(page.getByText('Vos données sont à jour.')).toBeVisible();
	await page.goto('joueurs/');
	await expect(page.getByRole('button', { name: 'Fiche de Zoé' })).toBeVisible();
});
