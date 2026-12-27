import { expect, test } from '@playwright/test';
import { demarrer, sansDebordement } from './aides.ts';

test("changer l'animal d'un joueur, il reste après un rechargement", async ({ page }) => {
	const planche = page.waitForResponse((r) => /avatars.*\.svg/.test(r.url()));
	await page.goto('nouvelle/?jeu=skyjo');
	await page.getByLabel('Ajouter un joueur').fill('Zoé');
	await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
	expect((await planche).ok()).toBe(true);
	await page.goto('joueurs/');
	const carte = page.getByRole('button', { name: /Fiche de Zoé/ });
	await expect(carte.locator('use')).toHaveAttribute('href', /#renard$/);
	await carte.click();
	await page.getByRole('button', { name: "Changer le nom ou l'avatar" }).click();
	await expect(page.getByRole('radio', { name: 'renard', exact: true })).toBeChecked();
	await page.getByRole('radio', { name: 'pieuvre', exact: true }).check();
	await sansDebordement(page);
	await page.getByRole('button', { name: 'Enregistrer' }).click();
	await page.getByRole('button', { name: 'Fermer', exact: true }).click();
	await expect(carte.locator('use')).toHaveAttribute('href', /#pieuvre$/);
	await page.reload();
	await expect(carte.locator('use')).toHaveAttribute('href', /#pieuvre$/);
});

test('le mode daltonien ajoute un symbole, seulement quand on le demande', async ({ page }) => {
	await demarrer(page, 'skyjo', ['Zoé', 'Max']);
	await expect(page.locator('.jeton').first()).toBeVisible();
	await expect(page.locator('.jeton .signe')).toHaveCount(0);
	const partie = page.url();
	await page.goto('reglages/');
	const option = page.getByRole('checkbox', { name: /Mode daltonien/ });
	await expect(option).not.toBeChecked();
	await option.check();
	await expect(page.locator('.jeton .signe').first()).toBeVisible();
	await page.goto(partie);
	await expect(page.locator('#joueur-actif .signe')).toBeVisible();
	await sansDebordement(page);
	await page.goto('reglages/');
	await expect(option).toBeChecked();
	await option.uncheck();
	await expect(page.locator('.jeton .signe')).toHaveCount(0);
});
