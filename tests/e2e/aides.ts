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

export async function sansDebordement(page: Page) {
	const d = await page.evaluate(() => {
		const largeur = document.documentElement.clientWidth;
		if (document.documentElement.scrollWidth <= largeur) return [];
		/* Nomme les coupables, sauf ce qui défile dans sa propre zone. */
		const coupables = [...document.querySelectorAll<HTMLElement>('body *')]
			.filter((e) => e.getBoundingClientRect().right > largeur + 0.5 && !e.closest('.defile, .apercu'))
			.map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)} > ${largeur}`)
			.slice(0, 6);
		return coupables.length ? coupables : [`page large de ${document.documentElement.scrollWidth}`];
	});
	expect(d, `défilement horizontal en ${page.viewportSize()?.width} px`).toEqual([]);
}
