import { expect, test as base, type Browser, type Page } from '@playwright/test';

/* Le second serveur : il envoie ses courriels à tests/e2e/boite.ts. */
const port = Number(process.env.PORT_E2E ?? 4174);
const SITE = `http://localhost:${port + 1000}/`;
let n = 0;
/* Une adresse réseau par contexte : la limite d'envoi par réseau ne gêne pas les tests. */
const reseau = () => ({ 'X-Forwarded-For': `10.${process.pid & 255}.${++n >> 8}.${n & 255}` });
export const test = base.extend({
	baseURL: SITE,
	extraHTTPHeaders: async ({}, use) => use(reseau())
});
export const adresse = (nom: string) => `${nom}-${process.pid}-${++n}-${Date.now()}@exemple.fr`;
export const appareil = async (browser: Browser) => (await browser.newContext({ baseURL: SITE, extraHTTPHeaders: reseau() })).newPage();

export async function codeDe(email: string): Promise<string> {
	const m = (await (await fetch(`http://localhost:${port + 2000}/?a=${encodeURIComponent(email)}`)).json()) as { Subject: string };
	return /\d{6}/.exec(m.Subject)![0];
}
export async function demander(page: Page, email: string) {
	await page.getByLabel('Adresse e-mail').fill(email);
	await page.getByRole('button', { name: 'Recevoir un code' }).click();
	await expect(page.getByRole('heading', { name: 'Recopiez le code reçu' })).toBeFocused();
}
export async function recopier(page: Page, email: string) {
	const c = await codeDe(email);
	await page.getByLabel('Code à 6 chiffres').fill(` ${c.slice(0, 3)} ${c.slice(3)} `);
	await page.getByRole('button', { name: 'Continuer' }).click();
}
export async function inscrire(page: Page, nom: string, email = adresse(nom.toLowerCase())) {
	await page.goto('compte/');
	await demander(page, email);
	await recopier(page, email);
	await page.getByLabel('Nom ou pseudonyme').fill(nom);
	await page.getByRole('button', { name: 'Créer mon compte' }).click();
	await expect(page.getByRole('heading', { level: 1, name: nom })).toBeVisible();
	return email;
}
