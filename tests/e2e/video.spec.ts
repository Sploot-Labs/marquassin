import { expect, test } from '@playwright/test';
import { demarrer, sansDebordement } from './aides.ts';

const NOM = /règles en vidéo/;

test('les règles en vidéo se trouvent avant de jouer, puis pendant la partie', async ({ page }) => {
	await page.goto('nouvelle/?jeu=carcassonne');
	const lien = page.getByRole('link', { name: NOM });
	await expect(lien).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/.*/);
	await expect(lien).toHaveAttribute('target', '_blank');
	await expect(lien).toHaveAttribute('rel', 'noreferrer');
	await sansDebordement(page);

	await demarrer(page, 'carcassonne', ['Zoé', 'Max']);
	await expect(page.getByRole('link', { name: NOM })).toHaveCount(0);
	await page.getByRole('button', { name: 'Options' }).click();
	await expect(page.getByRole('dialog').getByRole('link', { name: NOM })).toBeVisible();
	await sansDebordement(page);
});

test('une feuille libre ne propose pas de vidéo', async ({ page }) => {
	await page.goto('nouvelle/?jeu=feuille-libre');
	await expect(page.getByRole('heading', { name: 'Feuille libre' })).toBeVisible();
	await expect(page.getByRole('link', { name: NOM })).toHaveCount(0);
	await expect(page.locator('.place-video')).toHaveCount(0);
});
