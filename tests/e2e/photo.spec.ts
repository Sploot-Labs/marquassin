import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { demarrer, sansDebordement, suivant, total } from './aides.ts';

test.use({ serviceWorkers: 'block' });

type Element = { label: string; value: number; certain: boolean };
const el = (libelle: string, valeur: number, sur = true): Element => ({ label: libelle, value: valeur, certain: sur });
const ligne = (...elements: Element[]) => ({ read: true, doubt: '', items: elements });
/** L'exemple du livret : 40 points. */
const livret = () => ({
	readable: true,
	problem: '',
	fields: {
		cartes: ligne(el('carte 1', 1), el('carte 5', 5), el('carte 7', 7), el('carte 8', 8)),
		spirales: ligne(el('carte 1', 4), el('carte 4', 6), el('carte 2, spéciale bleue : 1, 2, 3, 4, 8', 5)),
		croix: ligne(el('carte 5', 1), el('carte 8', 3)),
		zone: ligne(el('carte 1, bleue', 1), el('carte 2, bleue', 1), el('carte 3, bleue', 1), el('carte 4, bleue', 1))
	}
});
const COMPTE = { id: 'c'.repeat(32), name: 'Ana' };

/** Pose un compte sur l'appareil et simule le serveur. */
async function preparer(page: Page, o: { game?: string; photos?: object | null; repondre?: (r: Route) => unknown } = {}) {
	const envois: Record<string, unknown>[] = [];
	await page.route('**/api/me', (r) => r.fulfill({ json: { account: COMPTE, groups: [], photos: o.photos === undefined ? { pixies: 1 } : o.photos } }));
	await page.route('**/api/sync', (r) => r.fulfill({ json: { account: COMPTE, groups: [], documents: [], withdrawals: [], cursors: {}, more: false, rejected: [] } }));
	await page.route('**/api/photo/read', async (r) => {
		envois.push(r.request().postDataJSON());
		await (o.repondre ?? ((x) => x.fulfill({ json: livret() })))(r);
	});
	await demarrer(page, o.game ?? 'pixies', ['Ana', 'Bob']);
	await page.evaluate(async (compte) => {
		const [{ name }] = (await indexedDB.databases()) as [{ name: string }];
		await new Promise<void>((ok, ko) => {
			const d = indexedDB.open(name);
			d.onerror = ko;
			d.onsuccess = () => {
				const tx = d.result.transaction('setting', 'readwrite');
				tx.objectStore('setting').put(compte, 'account');
				tx.oncomplete = () => (d.result.close(), ok());
				tx.onerror = ko;
			};
		});
	}, COMPTE);
	const moi = page.waitForResponse('**/api/me', { timeout: 3000 }).catch(() => null);
	await page.reload();
	await expect(page.locator('#joueur-actif')).toContainText('Ana');
	if (!o.game) await moi;
	return envois;
}
const bouton = (page: Page) => page.getByRole('button', { name: 'Compter avec une photo' });
const boite = (page: Page) => page.getByRole('dialog', { name: 'Compter avec une photo' });
const rang = (page: Page, nom: string) => boite(page).locator('details', { has: page.locator('summary', { hasText: nom }) });
const score = (page: Page) => boite(page).locator('[data-score]');
async function jpeg(page: Page) {
	const url = await page.evaluate(() => {
		const c = document.createElement('canvas');
		[c.width, c.height] = [3000, 2000];
		c.getContext('2d')!.fillRect(0, 0, 3000, 2000);
		return c.toDataURL('image/jpeg');
	});
	return { name: 'table.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(url.split(',')[1]!, 'base64') };
}
async function photographier(page: Page) {
	if (!(await boite(page).isVisible())) await bouton(page).click();
	await boite(page).locator('input[type=file]').last().setInputFiles(await jpeg(page));
}

test("l'exemple du livret : prévenir, montrer le détail, enregistrer, annuler", async ({ page }) => {
	const envois = await preparer(page);
	await bouton(page).click();
	await expect(boite(page).getByText('La photo est envoyée à Anthropic pour être lue.')).toBeVisible();
	await expect(boite(page).getByText("Photographiez d'en haut les 9 emplacements")).toBeVisible();
	expect(envois).toHaveLength(0);
	await photographier(page);
	await expect(score(page)).toHaveText('40 points');
	await expect(rang(page, 'Spirales').locator('summary')).toContainText('15');
	await expect(boite(page).getByText('Points de zone')).toBeVisible();
	await expect(boite(page).getByText('à vérifier')).toHaveCount(0);
	await rang(page, 'Spirales').locator('summary').click();
	await expect(rang(page, 'Spirales').getByText('carte 2, spéciale bleue : 1, 2, 3, 4, 8')).toBeVisible();

	expect(Object.keys(envois[0]!).sort()).toEqual(['game', 'image', 'version']);
	const cote = await page.evaluate(async (b64) => {
		const i = new Image();
		i.src = `data:image/jpeg;base64,${b64}`;
		await i.decode();
		return i.width;
	}, envois[0]!.image as string);
	expect(cote).toBe(2576);

	await sansDebordement(page);
	const { violations } = await new AxeBuilder({ page }).include('dialog[open]').analyze();
	expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);

	await boite(page).getByRole('button', { name: 'Enregistrer' }).click();
	await expect(boite(page)).toBeHidden();
	await expect(total(page)).toHaveText('40');
	await page.getByRole('button', { name: 'Annuler', exact: true }).click();
	await expect(total(page)).toHaveText('vide');
});

test('corriger une ligne recalcule, un doublon bloque', async ({ page }) => {
	const l = livret();
	l.fields.cartes.items[3] = el('carte 8', 5);
	await preparer(page, { repondre: (r) => r.fulfill({ json: l }) });
	await photographier(page);
	const enregistrer = boite(page).getByRole('button', { name: 'Enregistrer' });
	await expect(boite(page).getByText('5 est compté deux fois.')).toBeVisible();
	await expect(enregistrer).toBeDisabled();
	await rang(page, 'Cartes validées').getByLabel('Valeur de carte 8').selectOption('8');
	await expect(enregistrer).toBeEnabled();
	await expect(score(page)).toHaveText('40 points');
	await rang(page, 'Croix').locator('summary').click();
	await rang(page, 'Croix').getByLabel('Valeur de carte 8').fill('2');
	await rang(page, 'Croix').getByLabel('Valeur de carte 8').blur();
	await expect(score(page)).toHaveText('41 points');
	await rang(page, 'Croix').getByRole('button', { name: 'Retirer carte 5' }).click();
	await expect(score(page)).toHaveText('42 points');
	await rang(page, 'Croix').getByRole('button', { name: 'Ajouter' }).click();
	await expect(score(page)).toHaveText('41 points');
});

test('une ligne non lue ou douteuse se signale et ne devient pas un zéro', async ({ page }) => {
	const l = livret();
	l.fields.croix = { read: false, doubt: 'Le haut des cartes est coupé.', items: [] };
	l.fields.spirales.items[0]!.certain = false;
	await preparer(page, { repondre: (r) => r.fulfill({ json: l }) });
	await photographier(page);
	await expect(rang(page, 'Croix').locator('summary')).toContainText('à vérifier');
	await expect(rang(page, 'Croix').getByText('Le haut des cartes est coupé.')).toBeVisible();
	await expect(rang(page, 'Spirales').getByText('carte 1', { exact: true })).toBeVisible();
	await expect(rang(page, 'Plus grande zone').locator('summary')).not.toContainText('à vérifier');
	await expect(score(page)).toHaveText('incomplet');
	await boite(page).getByRole('button', { name: 'Enregistrer' }).click();
	await expect(page.getByLabel('Croix, de Ana')).toHaveValue('');
	await expect(page.getByLabel('Spirales, de Ana')).toHaveValue('15');

	await photographier(page);
	await expect(boite(page).getByText('Ana a déjà des points pour cette manche.')).toBeVisible();
	await rang(page, 'Croix').getByRole('button', { name: "Il n'y en a pas" }).click();
	await expect(score(page)).toHaveText('44 points');
	await boite(page).getByRole('button', { name: 'Remplacer la saisie' }).click();
	await expect(total(page)).toHaveText('44');
});

test('une ligne non lue mais entamée se corrige ou se confirme', async ({ page }) => {
	const l = livret();
	l.problem = 'La rangée du bas est un peu coupée.';
	l.fields.croix = { read: false, doubt: '', items: [el('carte 5', 2, false)] };
	await preparer(page, { repondre: (r) => r.fulfill({ json: l }) });
	await photographier(page);
	await expect(boite(page).getByText('La rangée du bas est un peu coupée.')).toBeVisible();
	await expect(score(page)).toHaveText('incomplet');
	await expect(rang(page, 'Croix').getByRole('button', { name: "Il n'y en a pas" })).toHaveCount(0);
	await rang(page, 'Croix').getByLabel('Valeur de carte 5').fill('3');
	await rang(page, 'Croix').getByLabel('Valeur de carte 5').blur();
	await expect(score(page)).toHaveText('41 points');

	await boite(page).getByRole('button', { name: 'Reprendre une photo' }).click();
	await expect(boite(page).getByRole('heading', { name: 'Ana, manche 1' })).toBeFocused();
	await photographier(page);
	await rang(page, 'Croix').getByRole('button', { name: 'Compter ces éléments' }).click();
	await expect(score(page)).toHaveText('42 points');
	await rang(page, 'Croix').getByRole('button', { name: 'Retirer carte 5' }).click();
	await expect(score(page)).toHaveText('44 points');
	await expect(rang(page, 'Croix').getByRole('button', { name: 'Ajouter' })).toBeFocused();
});

test('une partie terminée ailleurs pendant la vérification ne perd pas la lecture', async ({ page, context }) => {
	await preparer(page);
	await photographier(page);
	await expect(score(page)).toHaveText('40 points');
	const autre = await context.newPage();
	await autre.goto(page.url());
	/* Bob a des points, Ana pas encore : sa photo est en cours de lecture. */
	await suivant(autre).click();
	await autre.locator('.number').first().fill('2');
	await autre.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await autre.getByRole('button', { name: 'Voir le résultat quand même' }).click();
	await expect(page.locator('#titre-partie')).toContainText('résultat');
	await boite(page).getByRole('button', { name: 'Enregistrer' }).click();
	await expect(page.getByText('La partie était terminée. Elle est rouverte')).toBeVisible();
	await expect(total(page)).toHaveText('40');
});

test("fermer pendant la lecture ignore la réponse, et deux gestes ne font qu'un envoi", async ({ page }) => {
	let liberer = () => {};
	const attente = new Promise<void>((ok) => (liberer = ok));
	const envois = await preparer(page, { repondre: async (r) => (await attente, r.fulfill({ json: livret() })) });
	await bouton(page).click();
	const entree = boite(page).locator('input[type=file]').last();
	const [{ buffer }] = [await jpeg(page)];
	await entree.evaluate((e: HTMLInputElement, b64) => {
		const f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'table.jpg', { type: 'image/jpeg' });
		const poser = () => {
			const d = new DataTransfer();
			d.items.add(f);
			e.files = d.files;
			e.dispatchEvent(new Event('change', { bubbles: true }));
		};
		poser();
		poser();
	}, buffer.toString('base64'));
	await expect(boite(page).getByRole('status')).toContainText('Lecture de la photo');
	await expect.poll(() => envois.length).toBe(1);
	await boite(page).getByRole('button', { name: 'Annuler' }).click();
	await expect(boite(page)).toBeHidden();
	await suivant(page).click();
	await expect(page.locator('#joueur-actif')).toContainText('Bob');
	const arrivee = page.waitForResponse('**/api/photo/read');
	liberer();
	await arrivee;
	await page.waitForTimeout(300);
	await expect(boite(page)).toBeHidden();
	await expect(total(page)).toHaveText('vide');
	expect(envois).toHaveLength(1);
	await bouton(page).click();
	await expect(boite(page).getByRole('button', { name: 'Choisir une photo' })).toBeVisible();
});

test('les échecs se disent et laissent recommencer', async ({ page }) => {
	const reponses = [
		{ status: 429, json: { message: 'La limite de photos du jour est atteinte.' } },
		{ json: { ...livret(), readable: false, problem: 'Deux aires de jeu sont visibles.' } },
		{ json: livret() }
	];
	const envois = await preparer(page, { repondre: (r) => r.fulfill(reponses.shift()!) });
	await bouton(page).click();
	await boite(page).locator('input[type=file]').last().setInputFiles({ name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('pas une image') });
	await expect(boite(page).getByText("Cette image ne s'ouvre pas ici.")).toBeVisible();
	expect(envois).toHaveLength(0);
	await photographier(page);
	await expect(boite(page).getByText('La limite de photos du jour est atteinte.')).toBeVisible();
	await photographier(page);
	await expect(boite(page).getByText('Deux aires de jeu sont visibles.')).toBeVisible();
	await expect(boite(page).getByRole('button', { name: 'Enregistrer' })).toHaveCount(0);
	await photographier(page);
	await expect(score(page)).toHaveText('40 points');
});

test('au clavier', async ({ page }) => {
	await preparer(page);
	await bouton(page).focus();
	await page.keyboard.press('Enter');
	const choix = page.waitForEvent('filechooser');
	await boite(page).getByRole('button', { name: 'Choisir une photo' }).focus();
	await page.keyboard.press('Enter');
	await (await choix).setFiles(await jpeg(page));
	await expect(boite(page).getByRole('heading', { name: 'Ana, manche 1' })).toBeFocused();
	await boite(page).getByRole('button', { name: 'Enregistrer' }).focus();
	await page.keyboard.press('Enter');
	await expect(total(page)).toHaveText('40');
	await expect(bouton(page)).toBeFocused();
});

for (const [cas, o] of [
	['compte non autorisé', { photos: {} }],
	['fonction éteinte', { photos: null }],
	['autre version de la feuille', { photos: { pixies: 2 } }],
	['jeu sans fiche', { game: 'uno' }]
] as const)
	test(`pas de bouton : ${cas}`, async ({ page }) => {
		await preparer(page, o);
		await page.waitForLoadState('networkidle');
		await expect(bouton(page)).toHaveCount(0);
	});
test('pas de bouton sans compte', async ({ page }) => {
	await demarrer(page, 'pixies', ['Ana', 'Bob']);
	await page.waitForLoadState('networkidle');
	await expect(bouton(page)).toHaveCount(0);
});

test("la page Compte donne l'identifiant seulement si le serveur lit les photos", async ({ page }) => {
	await preparer(page, { photos: {} });
	await page.goto('compte/');
	await expect(page.getByText(COMPTE.id)).toBeVisible();
	await page.route('**/api/me', (r) => r.fulfill({ json: { account: COMPTE, groups: [], photos: null } }));
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Accès et données' })).toBeVisible();
	await page.waitForLoadState('networkidle');
	await expect(page.getByText(COMPTE.id)).toHaveCount(0);
});
