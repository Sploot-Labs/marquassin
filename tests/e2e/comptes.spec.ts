import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { demarrer, suivant, total } from './aides.ts';

async function cle(context: BrowserContext, page: Page) {
	const c = await context.newCDPSession(page);
	await c.send('WebAuthn.enable');
	await c.send('WebAuthn.addVirtualAuthenticator', {
		options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
	});
}
async function inscrire(page: Page, nom: string): Promise<string> {
	await page.goto('compte/');
	await page.getByLabel('Nom ou pseudonyme').fill(nom);
	await page.getByRole('button', { name: 'Créer mon compte' }).click();
	const code = (await page.locator('.code').textContent())!;
	await page.getByRole('button', { name: "C'est noté" }).click();
	return code;
}
const synchroniser = async (page: Page) => {
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Synchroniser maintenant' }).click();
	await expect(page.getByText(/Tout est à jour, /)).toBeVisible();
};

test('compte : clé, reprise sur un second appareil, coupure et réunion des saisies', async ({ page, context, browser }) => {
	await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
	const partie = page.url();
	await page.locator('.pave').getByRole('button', { name: '5', exact: true }).click();
	await cle(context, page);
	const code = await inscrire(page, 'Ana');
	await page.getByRole('button', { name: 'Tout ajouter à mon compte' }).click();
	await expect(page.getByText('Vos données sont dans votre compte.')).toBeVisible();

	const autre = await browser.newContext({ baseURL: test.info().project.use.baseURL });
	const p2 = await autre.newPage();
	await p2.goto('compte/');
	await p2.getByText('Utiliser un code de secours').click();
	await p2.getByLabel('Code de secours').fill(code.toLowerCase());
	await p2.getByRole('button', { name: 'Ouvrir mon compte' }).click();
	await expect(p2.getByRole('heading', { name: 'Notez votre code de secours' })).toBeVisible();
	await p2.goto(partie);
	await expect(total(p2)).toHaveText('5');

	/* Les deux appareils marquent sans réseau, dans deux cases différentes. */
	await p2.evaluate(async () => void (await navigator.serviceWorker.ready));
	await autre.setOffline(true);
	await suivant(p2).click();
	await p2.locator('.pave').getByRole('button', { name: '8', exact: true }).click();
	await page.goto(partie);
	await page.locator('.pave').getByRole('button', { name: '9', exact: true }).click();
	await expect(total(page)).toHaveText('9');
	await synchroniser(page);
	await autre.setOffline(false);
	await synchroniser(p2);
	await synchroniser(page);
	for (const p of [page, p2]) {
		await p.goto(partie);
		await expect(p.locator('.ratelier li').nth(0)).toContainText('9');
		await expect(p.locator('.ratelier li').nth(1)).toContainText('8');
	}

	/* Se déconnecter en retirant les données, puis revenir avec la clé. */
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Se déconnecter' }).click();
	await page.getByRole('button', { name: 'Retirer de cet appareil' }).click();
	await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
	await page.goto(partie);
	await expect(page.getByRole('heading', { name: 'Partie introuvable' })).toBeVisible();
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Se connecter' }).click();
	await expect(page.getByRole('heading', { name: 'Ana' })).toBeVisible();
	await page.goto(partie);
	await expect(page.locator('.ratelier li').nth(1)).toContainText('8');

	/* Tout déconnecter : les deux appareils demandent une reconnexion et gardent leurs parties. */
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Déconnecter tous mes appareils' }).click();
	await page.getByRole('button', { name: 'Tout déconnecter' }).click();
	await p2.goto('compte/');
	for (const p of [page, p2]) {
		await expect(p.getByRole('heading', { name: 'Reconnectez-vous, Ana' })).toBeVisible();
		await p.goto(partie);
		await expect(p.locator('.ratelier li').nth(1)).toContainText('8');
	}
	await page.goto('compte/');
	await page.getByRole('button', { name: 'Se connecter' }).click();
	await expect(page.getByRole('heading', { name: 'Ana', exact: true })).toBeVisible();
	await autre.close();
});

test('groupe : invitation, partie commune et classement', async ({ page, context, browser }) => {
	await cle(context, page);
	await inscrire(page, 'Ana');
	await page.goto('groupes/');
	await page.getByLabel('Nom du groupe').fill('Les Durand');
	await page.getByRole('button', { name: 'Créer le groupe' }).click();
	await page.getByRole('button', { name: "Inviter quelqu'un" }).click();
	const code = await page.locator('.code').textContent();

	await page.goto('nouvelle/?jeu=feuille-libre');
	await page.getByLabel('Enregistrer la partie dans').selectOption({ label: 'Groupe Les Durand' });
	for (const n of ['Mamie', 'Tom']) {
		await page.getByLabel('Ajouter un joueur').fill(n);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('checkbox', { name: n })).toBeChecked();
	}
	await page.getByRole('button', { name: 'Commencer à 2' }).click();
	await page.locator('.pave').getByRole('button', { name: '6', exact: true }).click();
	await suivant(page).click();
	await page.locator('.pave').getByRole('button', { name: '2', exact: true }).click();
	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await expect(page.getByText('Victoire de Mamie avec 6 points.')).toBeVisible();
	await synchroniser(page);

	const autre = await browser.newContext({ baseURL: test.info().project.use.baseURL });
	const p2 = await autre.newPage();
	await cle(autre, p2);
	await inscrire(p2, 'Bob');
	await p2.goto(`groupes/#code=${code}`);
	await expect(p2.getByRole('heading', { name: 'Invitation de Les Durand' })).toBeVisible();
	await p2.getByRole('button', { name: 'Accepter' }).click();
	await expect(p2.getByRole('row', { name: /Mamie/ })).toContainText('100');
	await p2.goto('historique/');
	await expect(p2.getByText('Victoire de Mamie avec 6 points.')).toBeVisible();
	await autre.close();
});
