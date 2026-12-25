import { expect, type Page } from '@playwright/test';

export async function demarrer(page: Page, jeu: string, noms: string[]) {
	await page.goto(`nouvelle/?jeu=${jeu}`);
	for (const nom of noms) {
		await page.getByLabel('Ajouter un joueur').fill(nom);
		await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
		await expect(page.getByRole('checkbox', { name: nom, exact: true })).toBeChecked();
	}
	await page.getByRole('button', { name: `Commencer à ${noms.length}` }).click();
	await expect(page).toHaveURL(/partie\/\?id=/);
	await expect(page.locator('#joueur-actif')).toContainText(noms[0]!);
}
export const total = (page: Page) => page.locator('[data-total]');
export const suivant = (page: Page) => page.locator('.barre .suivant');

/** Laisse le temps à la dernière écriture, puis vérifie qu'elle est faite. */
export async function sansDebordement(page: Page) {
	const d = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	expect(d, 'défilement horizontal de la page').toBeLessThanOrEqual(0);
}
