import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demarrer, sansDebordement, suivant, total } from './aides.ts';

const taper = async (page: Page, n: string) => {
	for (const c of n) await page.locator('.keypad').getByRole('button', { name: c, exact: true }).click();
};
const finir = (page: Page) => page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
const boite = (page: Page) => page.getByRole('dialog');
async function axe(page: Page) {
	/* Une carte en plein fondu fausserait le contraste. */
	await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished)));
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}
/** Le haut de la barre du bas : ce qui passe dessous ne se voit pas. */
const bas = (page: Page, s: string) => page.locator(s).first().evaluate((e) => e.getBoundingClientRect().bottom);
const barre = (page: Page) => page.locator('.bar').evaluate((e) => e.getBoundingClientRect().top);

test('une manche sautée est signalée, puis rappelée avant le résultat', async ({ page }) => {
	await demarrer(page, 'skyjo', ['Zoé', 'Max']);
	await suivant(page).click();
	await taper(page, '20');
	await expect(page.locator('.forgotten')).toHaveCount(0);
	await suivant(page).click();
	await expect(page.locator('.forgotten')).toContainText("Manche 1 : Zoé n'a pas de points.");
	await axe(page);
	await taper(page, '5');
	await suivant(page).click();
	await taper(page, '6');

	await finir(page);
	await expect(boite(page)).toContainText('Il manque des points');
	await axe(page);
	await boite(page).getByRole('button', { name: 'Zoé, manche 1' }).click();
	await expect(boite(page)).toHaveCount(0);
	await expect(page.locator('#joueur-actif')).toContainText('Zoé');
	await expect(page.getByRole('group', { name: 'Manche' }).locator('[aria-current]')).toContainText('Manche 1');
	await taper(page, '40');
	await expect(total(page)).toHaveText('45');
	await finir(page);
	await expect(page.getByText('Victoire de Max avec 26 points.')).toBeVisible();
});

test('voir le résultat malgré une manche vide', async ({ page }) => {
	await demarrer(page, 'skyjo', ['Zoé', 'Max']);
	await taper(page, '8');
	await finir(page);
	await boite(page).getByRole('button', { name: 'Voir le résultat quand même' }).click();
	await expect(page.locator('#titre-partie')).toContainText('résultat');
	await expect(page.locator('#titre-partie')).toBeFocused();
});

test("une partie sans aucun point s'abandonne sans laisser de trace", async ({ page }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max']);
	await finir(page);
	await expect(boite(page)).toContainText('Aucun point saisi');
	await boite(page).getByRole('button', { name: 'Continuer la partie' }).click();
	await expect(page.locator('#joueur-actif')).toContainText('Zoé');
	await finir(page);
	await boite(page).getByRole('button', { name: 'Abandonner la partie' }).click();
	await expect(page.getByRole('heading', { name: 'À quoi jouez-vous ?' })).toBeVisible();
	await page.goto('historique/');
	await expect(page.getByText("Aucune partie pour l'instant")).toBeVisible();
});

for (const [width, height] of [[360, 740], [360, 640], [390, 844], [740, 360]] as const)
	test(`Skyjo : la case et le pavé se voient sans défiler, ${width} × ${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await demarrer(page, 'skyjo', ['Zoé', 'Max', 'Lou', 'Papi']);
		const limite = await barre(page);
		expect(await bas(page, '.entry .check')).toBeLessThanOrEqual(limite);
		/* Sur les plus petits écrans, seule la dernière rangée peut demander un geste. */
		if (height > 640 || width > height) expect(await bas(page, '.keypad')).toBeLessThanOrEqual(limite);
		await sansDebordement(page);
	});

test('trois chiffres tiennent sur une ligne, et quatre joueurs dans le tableau', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await demarrer(page, 'skyjo', ['Zoé', 'Max', 'Lou', 'Papi']);
	const haut = () => page.locator('.rack button').first().evaluate((e) => e.clientHeight);
	const avant = await haut();
	await taper(page, '102');
	expect(await haut()).toBe(avant);
	await page.getByRole('button', { name: 'Tableau', exact: true }).click();
	const large = () => page.locator('.scroller').evaluate((e) => e.scrollWidth - e.clientWidth);
	expect(await large()).toBeLessThanOrEqual(0);
	await page.getByRole('link', { name: /Quitter la partie/ }).click();
	await page.goto('nouvelle/?jeu=pixies');
	await page.getByRole('button', { name: /^Comme la dernière fois/ }).click();
	await page.getByRole('button', { name: 'Commencer à 4' }).click();
	await page.getByRole('button', { name: 'Tableau', exact: true }).click();
	expect(await large()).toBeLessThanOrEqual(0);
});

/** Les mots écrits sur deux lignes dans les noms de la saisie. */
const motsCoupes = (page: Page) =>
	page.locator('.entry .name').evaluateAll((noms) =>
		noms.flatMap((n) => {
			const coupes: string[] = [];
			const textes = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
			while (textes.nextNode()) {
				const t = textes.currentNode as Text;
				if (t.parentElement!.closest('.sr')) continue;
				for (const m of t.data.matchAll(/[\p{L}\d]+/gu)) {
					const r = document.createRange();
					r.setStart(t, m.index);
					r.setEnd(t, m.index + m[0].length);
					if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) coupes.push(m[0]);
				}
			}
			return coupes;
		})
	);
for (const lot of [
	['7-wonders', 'agricola', 'ark-nova', 'carcassonne', 'dog-park'],
	['dinosaur-island-rawr-n-write', 'la-petite-mort', 'imperial-steam', 'monopoly', 'harmonies', 'otys'],
	['sabika', 'space-aztecs', 'terraforming-mars', 'monopoly-pokemon', '7-wonders-architects']
])
	test(`aucun mot coupé dans la saisie : ${lot.join(', ')}`, async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		for (const jeu of lot) {
			await demarrer(page, jeu, ['A', 'B', 'C'].map((x) => `${x} ${jeu}`));
			expect(await motsCoupes(page), jeu).toEqual([]);
			await sansDebordement(page);
		}
	});

test('reprendre la tablée de la dernière fois, et enchaîner les prénoms', async ({ page }) => {
	await page.goto('nouvelle/?jeu=pixies');
	await expect(page.getByRole('button', { name: /^Comme la dernière fois/ })).toHaveCount(0);
	for (const nom of ['Zoé', 'Max']) {
		await page.getByLabel('Ajouter un joueur').fill(nom);
		await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
		await expect(page.getByRole('checkbox', { name: nom })).toBeChecked();
		await expect(page.getByLabel('Ajouter un joueur')).toBeFocused();
	}
	await page.getByRole('button', { name: 'Commencer à 2' }).click();
	await expect(page.locator('#joueur-actif')).toContainText('Zoé');
	await page.goto('nouvelle/?jeu=skyjo');
	await page.getByRole('button', { name: 'Comme la dernière fois : Zoé et Max' }).click();
	await expect(page.getByRole('button', { name: /^Comme la dernière fois/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Commencer à 2' }).click();
	await expect(page.locator('.rack li')).toHaveCount(2);
});

test('« Qui commence ? » se voit sans défiler à quatre', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('nouvelle/?jeu=pixies');
	for (const nom of ['Zoé', 'Max', 'Lou', 'Papi']) {
		await page.getByLabel('Ajouter un joueur').fill(nom);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('checkbox', { name: nom })).toBeChecked();
	}
	await page.evaluate(() => scrollTo(0, 0));
	const b = await page.getByRole('button', { name: 'Qui commence ?' }).boundingBox();
	const c = await page.getByRole('button', { name: 'Commencer à 4' }).boundingBox();
	expect(b!.y + b!.height).toBeLessThan(c!.y);
	await sansDebordement(page);
});

test("l'accueil met la recherche et la feuille libre d'abord, puis vos jeux", async ({ page }) => {
	await page.goto('');
	const y = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!.y;
	const recherche = page.getByLabel('Chercher un jeu');
	const libre = page.locator('.shortcuts').getByRole('link', { name: 'Feuille libre' });
	expect(await y(recherche)).toBeLessThan(await y(libre));
	await expect(page.locator('.games li').first()).toBeInViewport();
	await expect(page.locator('.install')).toBeHidden();
	await expect(page.locator('.your-games')).toHaveCount(0);

	for (const jeu of ['pixies', 'skyjo', 'yahtzee']) await demarrer(page, jeu, [`A ${jeu}`, `B ${jeu}`]);
	await page.goto('');
	const vos = page.locator('.your-games').getByRole('link');
	await expect(vos).toHaveText([/Yahtzee/, /Skyjo/, /Pixies/]);
	await axe(page);
	await sansDebordement(page);
	await recherche.fill('pixis');
	await expect(page.locator('.your-games')).toHaveCount(0);
	await expect(page.locator('.games li')).toHaveCount(1);
	await expect(page.locator('.games li')).toContainText('Pixies');
});

test("l'installation se propose après une première partie terminée", async ({ page }) => {
	await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
	await taper(page, '9');
	await suivant(page).click();
	await taper(page, '4');
	await finir(page);
	await page.getByRole('link', { name: 'Changer de jeu' }).click();
	await expect(page.locator('.install')).toBeVisible();
});

/** Le réglage s'enregistre en arrière-plan : recharger avant couperait l'écriture. */
const ecranEnregistre = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<unknown>((ok, ko) => {
				const d = indexedDB.open('marquassin');
				d.onerror = () => ko(d.error);
				d.onsuccess = () => {
					const l = d.result.transaction('setting').objectStore('setting').get('keepAwake');
					l.onerror = () => ko(l.error);
					l.onsuccess = () => {
						d.result.close();
						ok(l.result);
					};
				};
			})
	);

test('un réglage touché avant le démarrage du code ne se perd pas', async ({ page }) => {
	await page.route(/\.js(\?|$)/, async (r) => {
		await new Promise((f) => setTimeout(f, 800));
		await r.continue();
	});
	await page.goto('reglages/', { waitUntil: 'commit' });
	const case_ = page.getByRole('checkbox', { name: /Garder l'écran allumé/ });
	await case_.uncheck();
	await expect.poll(() => ecranEnregistre(page)).toBe(false);
	await expect(case_).not.toBeChecked();
});

test("l'écran reste allumé par défaut, et le refus se garde", async ({ page }) => {
	await page.goto('reglages/');
	const case_ = page.getByRole('checkbox', { name: /Garder l'écran allumé/ });
	await expect(case_).toBeChecked();
	await case_.uncheck();
	await expect.poll(() => ecranEnregistre(page)).toBe(false);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
	await expect(case_).not.toBeChecked();
});

test('« Plus » mène à tout ce qui était en pied de page', async ({ page }) => {
	await page.goto('');
	const nav = page.getByRole('navigation', { name: 'Principale' });
	await nav.getByRole('link', { name: 'Plus' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Plus' })).toBeVisible();
	const liste = page.locator('main');
	for (const nom of ['Réglages', 'Compte', 'Famille et amis', 'Imprimer', 'Mes feuilles', 'Tirer au sort', 'Demander un jeu'])
		await expect(liste.getByRole('link', { name: new RegExp(`^${nom}`) })).toBeVisible();
	await liste.getByRole('link', { name: /^Réglages/ }).click();
	await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
	/* L'onglet reste allumé sur les écrans qu'il contient. */
	await expect(nav.locator('[aria-current]')).toHaveText(/Plus/);
});

test.describe('sans écran tactile', () => {
	test.use({ hasTouch: false });
	test('le tirage ne demande pas de poser les doigts', async ({ page }) => {
		await page.goto('tirage/');
		await expect(page.getByText('Posez chacun un doigt')).toHaveCount(0);
		await page.getByRole('button', { name: 'Tirer au sort' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Tirer au sort' }).click();
		await expect(page.getByRole('dialog').getByRole('status')).toHaveText(/^Joueur \d commence\.$/);
		await axe(page);
	});
});
