import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { sansDebordement } from './aides.ts';

const LIEN = 'https://github.com/Sploot-Labs/marquassin/issues/1';
test.use({ serviceWorkers: 'block' });

test("un jeu introuvable se demande depuis la recherche, sans perdre son texte si l'envoi échoue", async ({ page }) => {
	const recues: unknown[] = [];
	await page.route('**/api/game-requests', (r) => {
		if (r.request().method() === 'GET') return r.fulfill({ json: { open: true } });
		recues.push(r.request().postDataJSON());
		return recues.length === 1 ? r.fulfill({ status: 503, json: { message: "La demande n'est pas partie." } }) : r.fulfill({ json: { link: LIEN, already: false } });
	});
	await page.goto('');
	await page.getByLabel('Chercher un jeu').fill('Zorglub & Cie');
	await page.getByRole('link', { name: 'Demander ce jeu' }).click();
	await expect(page.getByLabel('Jeu et édition')).toHaveValue('Zorglub & Cie');
	await page.getByLabel('Comment les points se comptent').fill('Un point par carte.');
	await sansDebordement(page);
	expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
	await page.getByRole('button', { name: 'Envoyer la demande' }).click();
	await expect(page.getByRole('alert')).toContainText("n'est pas partie");
	await expect(page.getByLabel('Comment les points se comptent')).toHaveValue('Un point par carte.');
	await page.getByRole('button', { name: 'Envoyer la demande' }).click();
	await expect(page.getByRole('heading', { name: 'Votre demande est partie' })).toBeFocused();
	await expect(page.getByRole('link', { name: 'Suivre la demande' })).toHaveAttribute('href', LIEN);
	expect(recues[1]).toEqual({ game: 'Zorglub & Cie', link: '', scoring: 'Un point par carte.' });
});
test('un jeu déjà présent est signalé', async ({ page }) => {
	await page.route('**/api/game-requests', (r) => r.fulfill({ json: { open: true } }));
	await page.goto('demander/?jeu=skyjo');
	await expect(page.getByRole('link', { name: 'jouer à Skyjo' })).toBeVisible();
});
test('sans jeton, la page renvoie vers GitHub', async ({ page }) => {
	await page.goto('demander/');
	await expect(page.getByRole('link', { name: 'Demander sur GitHub' })).toBeVisible();
});
