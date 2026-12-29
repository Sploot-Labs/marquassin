import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { demarrer, sansDebordement, total } from './aides.ts';
import { adresse, appareil, codeDe, demander, inscrire, recopier, test } from './aides-email.ts';

async function cle(page: Page) {
	const c = await page.context().newCDPSession(page);
	await c.send('WebAuthn.enable');
	await c.send('WebAuthn.addVirtualAuthenticator', {
		options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
	});
}
async function verifier(page: Page) {
	/* Un message en plein fondu fausserait le contraste. */
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await sansDebordement(page);
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

test('inscription, rechargement avant le code, puis retour sur un autre appareil', async ({ page, browser }) => {
	const email = adresse('ana');
	await page.goto('compte/');
	await verifier(page);
	await page.getByLabel('Adresse e-mail').fill('ana');
	await page.getByRole('button', { name: 'Recevoir un code' }).click();
	await expect(page.getByRole('alert')).toHaveText('Vérifiez votre adresse e-mail.');
	await demander(page, email);
	await verifier(page);

	/* Sur iPhone, l'application se recharge quand on revient du courriel. */
	await page.reload();
	await expect(page.getByText(email)).toBeVisible();
	await expect(page.getByRole('button', { name: /^Renvoyer un code \(\d+ s\)$/ })).toBeDisabled();
	await page.getByRole('button', { name: "Corriger l'adresse" }).click();
	await expect(page.getByLabel('Adresse e-mail')).toHaveValue(email);
	await demander(page, email);
	await page.getByLabel('Code à 6 chiffres').fill((await codeDe(email)) === '000000' ? '111111' : '000000');
	await page.getByRole('button', { name: 'Continuer' }).click();
	await expect(page.getByRole('alert')).toHaveText("Ce code n'est pas le bon. Il reste 4 essais.");
	await recopier(page, email);
	await expect(page.getByRole('heading', { name: 'Comment vous appelez-vous ?' })).toBeFocused();
	await verifier(page);
	await page.reload();
	await page.getByLabel('Nom ou pseudonyme').fill('Ana');
	await page.getByRole('button', { name: 'Créer mon compte' }).dblclick();
	await expect(page.getByRole('heading', { level: 1, name: 'Ana' })).toBeVisible();
	await expect(page.getByText(email)).toBeVisible();
	await verifier(page);

	const p2 = await appareil(browser);
	await p2.goto('compte/');
	await demander(p2, email.toUpperCase());
	await recopier(p2, email);
	await expect(p2.getByRole('heading', { level: 1, name: 'Ana' })).toBeVisible();
	await p2.context().close();
});

test('un compte sans e-mail reçoit son adresse, sans créer de second compte', async ({ page }) => {
	await cle(page);
	await page.goto('compte/');
	await page.getByText('Autres moyens').click();
	await page.getByLabel('Nom ou pseudonyme').fill('Bob');
	await page.getByRole('button', { name: 'Créer mon compte sans e-mail' }).click();
	await page.getByRole('button', { name: "C'est noté" }).click();
	await expect(page.getByText('Ajoutez votre e-mail pour retrouver votre compte plus facilement.')).toBeVisible();
	await page.getByRole('button', { name: 'Plus tard' }).click();
	await page.reload();
	await expect(page.getByRole('button', { name: 'Ajouter un e-mail' })).toBeVisible();
	await expect(page.getByText('Ajoutez votre e-mail pour')).toHaveCount(0);
	await page.getByRole('button', { name: 'Se déconnecter' }).click();
	await page.getByRole('button', { name: 'Garder une copie ici' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);

	const email = adresse('bob');
	await demander(page, email);
	await recopier(page, email);
	await page.getByRole('button', { name: "J'ai déjà un compte" }).click();
	await verifier(page);
	await page.getByRole('button', { name: "Entrer avec une clé d'accès" }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Bob' })).toBeVisible();
	await expect(page.getByText(email)).toBeVisible();

	/* Puis il change d'adresse. */
	const neuve = adresse('bob-neuf');
	await page.getByRole('button', { name: "Changer l'e-mail" }).click();
	await demander(page, neuve);
	await verifier(page);
	await recopier(page, neuve);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByText(neuve)).toBeVisible();
});

test("session expirée : l'appareil se souvient d'Ana, et le compte de Bob ne l'efface pas", async ({ page, browser }) => {
	const p2 = await appareil(browser);
	const bob = await inscrire(p2, 'Bob');
	await p2.context().close();

	await inscrire(page, 'Ana');
	await demarrer(page, 'feuille-libre', ['Ana', 'Zoé']);
	const partie = page.url();
	/* La saisie ne part pas : la session tombe avant. */
	await page.context().clearCookies();
	await page.locator('.keypad').getByRole('button', { name: '7', exact: true }).click();
	await expect(total(page)).toHaveText('7');
	await page.goto('compte/');
	await expect(page.getByRole('heading', { level: 1, name: 'Reconnectez-vous, Ana' })).toBeVisible();
	await verifier(page);

	const inconnue = adresse('inconnue');
	await demander(page, inconnue);
	await recopier(page, inconnue);
	await expect(page.getByRole('heading', { name: "Cette adresse n'est pas celle de ce compte" })).toBeFocused();
	await expect(page.getByRole('button', { name: /Créer/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Changer de compte' }).click();
	await expect(page.getByRole('dialog')).toContainText('garder une copie');
	await page.getByRole('button', { name: 'Fermer' }).click();

	await page.getByRole('button', { name: 'Essayer une autre adresse' }).click();
	await demander(page, bob);
	await recopier(page, bob);
	await expect(page.getByRole('heading', { level: 1, name: 'Bob' })).toBeVisible();
	await expect(page.getByText('seulement sur cet appareil')).toBeVisible();
	await page.goto(partie);
	await expect(total(page)).toHaveText('7');
});
