import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { catalogue } from '../../src/lib/generated/catalogue.ts';
import { demarrer, sansDebordement, suivant, total } from './aides.ts';

/* Les images des éditeurs ne sont pas dans le dépôt public. */
const pack = existsSync('visuels/visuels.json');

test('jouer une partie complète de Pixies, corriger, annuler, puis rejouer', async ({ page }) => {
	await page.goto('');
	await page.getByLabel('Chercher un jeu').fill('pixi');
	await page.getByRole('link', { name: /Pixies/ }).click();
	for (const nom of ['Zoé', 'Max']) {
		await page.getByLabel('Ajouter un joueur').fill(nom);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('checkbox', { name: nom })).toBeChecked();
	}
	await page.getByRole('button', { name: 'Commencer à 2' }).click();

	for (const n of ['1', '5', '7', '8']) await page.getByRole('checkbox', { name: n, exact: true }).click();
	for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'Ajouter une spirale à Zoé' }).click();
	await page.getByRole('button', { name: 'Ajouter une croix à Zoé' }).click();
	for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Ajouter une carte de zone à Zoé' }).click();
	await expect(total(page)).toHaveText('40');
	await expect(page.locator('[data-announcement]')).toHaveText('Plus grande zone : 4. Total de Zoé : 40.');

	await page.getByRole('button', { name: 'Annuler' }).click();
	await expect(total(page)).toHaveText('38');
	await page.getByRole('button', { name: 'Rétablir' }).click();
	await expect(total(page)).toHaveText('40');

	/* Max : 0 carte, une croix, donc un total négatif. */
	await suivant(page).click();
	await expect(page.locator('#joueur-actif')).toContainText('Max');
	await expect(total(page)).toHaveText('vide');
	await page.getByRole('button', { name: 'Ajouter une croix à Max' }).click();
	await expect(total(page)).toHaveText('−1');

	await suivant(page).click();
	await expect(page.getByRole('group', { name: 'Manche' }).locator('[aria-current]')).toContainText('Manche 2');
	await page.getByRole('button', { name: 'Ajouter une carte de zone à Zoé' }).click();
	await expect(total(page)).toHaveText('46');
	await sansDebordement(page);

	/* Correction d'une ancienne case depuis le tableau. */
	const versTableau = page.getByRole('button', { name: 'Tableau', exact: true });
	if (await versTableau.isVisible()) await versTableau.click();
	await page.getByRole('button', { name: /^Manche 1 de Max/ }).click();
	await expect(page.locator('#joueur-actif')).toContainText('Max');
	await page.getByRole('button', { name: 'Retirer une croix à Max' }).click();
	await expect(total(page)).toHaveText('0');

	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	/* Max n'a rien à la deuxième manche : on le dit avant de conclure. */
	await page.getByRole('button', { name: 'Voir le résultat quand même' }).click();
	await expect(page.getByText('Victoire de Zoé avec 46 points.')).toBeVisible();
	await page.getByRole('button', { name: 'Rejouer avec les mêmes joueurs' }).click();
	await expect(total(page)).toHaveText('vide');
	await expect(page.locator('.rack li')).toHaveCount(2);
});

test('un prénom écrit sans toucher « Ajouter » entre dans la partie', async ({ page }) => {
	await page.goto('nouvelle/?jeu=pixies');
	const champ = page.getByLabel('Ajouter un joueur');
	await champ.fill('Zoé');
	await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
	await expect(page.getByRole('checkbox', { name: 'Zoé' })).toBeChecked();

	/* Un nom déjà pris arrête le départ et le dit. */
	await champ.fill('zoé');
	await page.getByRole('button', { name: /^Commencer/ }).click();
	await expect(page.getByText('« zoé » existe déjà.')).toBeVisible();
	await expect(champ).toBeFocused();

	await champ.fill('Max');
	await page.getByRole('button', { name: /^Commencer/ }).click();
	await expect(page).toHaveURL(/partie\/\?id=/);
	await expect(page.locator('.rack li')).toHaveCount(2);
});

test('pavé numérique : négatif, remplacement, égalité et doublement au Skyjo', async ({ page }) => {
	await demarrer(page, 'skyjo', ['Ana', 'Bob']);
	const pave = page.locator('.keypad');
	await pave.getByRole('button', { name: '1', exact: true }).click();
	await pave.getByRole('button', { name: '2', exact: true }).click();
	await expect(total(page)).toHaveText('12');
	await pave.getByRole('button', { name: 'Nombre négatif' }).click();
	await expect(total(page)).toHaveText('−12');
	await pave.getByRole('button', { name: 'Nombre négatif' }).click();
	await page.getByRole('checkbox', { name: /A terminé la manche/ }).check();
	await suivant(page).click();
	await page.getByLabel('Points de la manche, de Bob').pressSequentially('12');
	await expect(page.locator('.rack li').first()).toContainText('24');
	/* Entrée passe au tour suivant. */
	await page.keyboard.press('Enter');
	await expect(page.getByRole('group', { name: 'Manche' }).locator('[aria-current]')).toContainText('Manche 2');
	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await expect(page.getByText('Victoire de Bob avec 12 points.')).toBeVisible();
});

test('ajouter et retirer un joueur en cours de partie', async ({ page }) => {
	await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
	await page.getByRole('button', { name: 'Options' }).click();
	const d = page.getByRole('dialog');
	await d.getByLabel('Ajouter un joueur').fill('Cléo');
	await d.getByRole('button', { name: 'Ajouter', exact: true }).click();
	await d.getByRole('button', { name: 'Retirer Ana de la partie' }).click();
	await d.getByLabel('Note').fill('Chez Bob');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: 'Options' })).toBeFocused();
	await expect(page.locator('.rack li')).toHaveCount(2);
	await expect(page.locator('.rack')).toContainText('Cléo');
	for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Annuler', exact: true }).click();
	await expect(page.locator('.rack')).toContainText('Ana');
});

test('reprendre après fermeture, puis sans réseau', async ({ page, context }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max', 'Lou']);
	await page.evaluate(async () => void (await navigator.serviceWorker.ready));
	await suivant(page).click();
	await page.getByRole('checkbox', { name: '9', exact: true }).click();
	await expect(total(page)).toHaveText('9');
	await page.close();

	await context.setOffline(true);
	const neuve = await context.newPage();
	await neuve.goto('');
	await neuve.getByRole('link', { name: /Reprendre Pixies/ }).click();
	await expect(neuve.locator('#joueur-actif')).toContainText('Max');
	await expect(total(neuve)).toHaveText('9');
	await neuve.getByRole('checkbox', { name: '8', exact: true }).click();
	await neuve.reload();
	await expect(total(neuve)).toHaveText('17');
	/* Un jeu jamais ouvert et les autres pages marchent aussi hors ligne. */
	await demarrer(neuve, 'yahtzee', ['Ida', 'Jo']);
	await neuve.goto('statistiques/');
	await expect(neuve.getByRole('heading', { name: 'Statistiques' })).toBeVisible();
});

test('historique, statistiques et suppression', async ({ page }) => {
	await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
	await page.locator('.keypad').getByRole('button', { name: '9', exact: true }).click();
	await suivant(page).click();
	await page.locator('.keypad').getByRole('button', { name: '9', exact: true }).click();
	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await page.goto('statistiques/');
	await expect(page.getByRole('row', { name: /Ana/ })).toContainText('50');
	await expect(page.getByText('Par Ana et Bob')).toBeVisible();
	await page.goto('historique/');
	await page.getByLabel('Jeu').selectOption({ label: 'Feuille libre' });
	await page.getByRole('link', { name: /Victoire partagée entre Ana et Bob/ }).click();
	await page.getByRole('button', { name: 'Options' }).click();
	await page.getByRole('button', { name: 'Supprimer la partie' }).click();
	await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
	await expect(page.getByText("Aucune partie pour l'instant")).toBeVisible();
});

test('créer une feuille, y jouer et la modifier sans toucher aux parties', async ({ page }) => {
	await page.goto('feuilles/creer/');
	await page.getByRole('button', { name: 'Enregistrer la feuille' }).click();
	await expect(page.getByLabel('Nom du jeu')).toBeFocused();
	await page.getByLabel('Nom du jeu').fill('Mon jeu <b>');
	await page.getByLabel('Catégorie 1', { exact: true }).fill('Plis');
	await page.getByLabel('Multiplié par, Plis').fill('3');
	await page.getByLabel('Saisie de Plis').selectOption('compteur');
	await page.getByRole('button', { name: 'Ajouter une catégorie' }).click();
	await page.getByLabel('Catégorie 2', { exact: true }).fill('Capot');
	await page.getByLabel('Saisie de Capot').selectOption('bonus');
	await page.getByLabel('Points du bonus, Capot').fill('100');
	await page.getByRole('button', { name: 'Ajouter un point à Plis à Exemple' }).click();
	await expect(page.locator('[data-trial]')).toHaveText('3');
	await sansDebordement(page);
	await page.getByRole('button', { name: 'Enregistrer la feuille' }).click();
	await page.getByRole('link', { name: 'Jouer à Mon jeu <b>' }).click();
	for (const n of ['Ana', 'Bob']) {
		await page.getByLabel('Ajouter un joueur').fill(n);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('checkbox', { name: n })).toBeChecked();
	}
	await page.getByRole('button', { name: 'Commencer à 2' }).click();
	await page.getByRole('checkbox', { name: /Capot/ }).check();
	await expect(total(page)).toHaveText('100');
	const partie = page.url();
	await page.goto('feuilles/');
	await page.getByRole('link', { name: 'Modifier Mon jeu <b>' }).click();
	await page.getByLabel('Points du bonus, Capot').fill('50');
	await page.getByRole('button', { name: 'Enregistrer la feuille' }).click();
	await expect(page.getByText('Les parties commencées gardent')).toBeVisible();
	await page.goto(partie);
	await expect(total(page)).toHaveText('100');
});

test('exporter puis importer sur un autre appareil, et CSV', async ({ page, browser }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max']);
	await page.getByRole('checkbox', { name: '9', exact: true }).click();
	await page.getByRole('button', { name: 'Options' }).click();
	const attenteCsv = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Exporter en CSV' }).click();
	const csv = await readFile(await (await attenteCsv).path(), 'utf8');
	expect(csv).toContain('Manche 1;Score;9;');
	await page.goto('reglages/');
	const attente = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Exporter mes données' }).click();
	const fichier = await (await attente).path();

	const autre = await browser.newContext({ baseURL: test.info().project.use.baseURL });
	const p2 = await autre.newPage();
	await p2.goto('reglages/');
	await expect(p2.getByLabel('Importer un export')).toBeEnabled();
	await p2.getByLabel('Importer un export').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
	await expect(p2.getByText("Ce fichier ne vient pas de Marquassin")).toBeVisible();
	await expect(p2.getByLabel('Importer un export')).toBeEnabled();
	await p2.getByLabel('Importer un export').setInputFiles(fichier);
	await expect(p2.getByText('3 éléments en plus')).toBeVisible();
	await p2.goto('');
	await p2.getByRole('link', { name: /Reprendre Pixies/ }).click();
	await expect(total(p2)).toHaveText('9');
	await autre.close();
});

test('imprimer une feuille vierge et une partie', async ({ page }) => {
	await page.goto('imprimer/?jeu=skyjo');
	await page.getByLabel('Papier').selectOption('A4');
	await page.getByLabel('Joueurs').selectOption('8');
	await expect(page.locator('.sheet thead th')).toHaveCount(9);
	await expect(page.getByLabel('Orientation')).toHaveValue('landscape');
	await page.getByLabel('Orientation').selectOption('portrait');
	await page.getByLabel('Papier').selectOption('A5');
	await sansDebordement(page);
	await page.emulateMedia({ media: 'print' });
	await expect(page.getByRole('button', { name: 'Imprimer' })).toBeHidden();
	await expect(page.locator('nav')).toBeHidden();
	const pdf = await page.pdf({ preferCSSPageSize: true });
	/* A5 portrait : 420 × 595 points. */
	expect(pdf.toString('latin1')).toMatch(/MediaBox \[0 0 4(19|20)[\d.]* 59[45]/);
	await page.emulateMedia({ media: 'screen' });
	await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
	await page.locator('.keypad').getByRole('button', { name: '7', exact: true }).click();
	await page.getByRole('button', { name: 'Options' }).click();
	await page.getByRole('link', { name: 'Imprimer' }).click();
	await expect(page.locator('.sheet .total')).toContainText('7');
});

test('quitter la page juste après une saisie ne perd rien', async ({ page }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max']);
	const adresse = page.url();
	let attendu = 0;
	for (const n of [9, 8, 7, 6, 5]) {
		await page.getByRole('checkbox', { name: String(n), exact: true }).click();
		attendu += n;
		await page.goto('');
		await page.goto(adresse);
		await expect(total(page)).toHaveText(String(attendu));
	}
});

test.describe('sans page hors ligne', () => {
	/* Installée à temps, elle fournirait le logo que le test bloque. */
	test.use({ serviceWorkers: 'block' });
	/* Files may still be on their way when a test ends. */
	test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

	test('le logo du jeu porte son nom, et le nom s\'écrit si le logo manque', async ({ page }) => {
		test.skip(!pack, "Le pack d'images n'est pas installé.");
		const titre = page.getByRole('heading', { level: 1 });
		await page.goto('nouvelle/?jeu=celestia');
		await expect(titre.getByRole('img', { name: 'Celestia' })).toBeVisible();
		await page.route(/-logo\.[^/]*webp$/, (r) => r.abort());
		await page.goto('nouvelle/?jeu=hanabi');
		await expect(titre).toHaveText('Hanabi');
		await expect(titre.getByRole('img')).toHaveCount(0);
	});
});

test('le nom d\'un joueur choisi se lit sur le fond de sa case', async ({ page }) => {
	await page.goto('nouvelle/?jeu=feuille-libre');
	await page.getByLabel('Ajouter un joueur').fill('Zoé');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('checkbox', { name: 'Zoé' })).toBeChecked();
	const nom = page.locator('.toggle .name', { hasText: 'Zoé' });
	await expect(nom).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('une couverture absente laisse place à la vignette', async ({ page }) => {
	test.skip(!pack, "Le pack d'images n'est pas installé.");
	await page.route(/-couverture\.[^/]*webp$/, (r) => r.abort());
	await page.goto('');
	await expect(page.locator('.games img').first()).toHaveAttribute('src', /-vignette\./);
});

test('imprimer une feuille à la taille de la boîte', async ({ page }) => {
	await page.goto('imprimer/?jeu=small-world');
	const fiches = page.locator('.box-sheet');
	await expect(fiches).toHaveCount(4);
	await expect(page.getByRole('status').filter({ hasText: 'par page A4' })).toBeVisible();
	await sansDebordement(page);
	/* Une boîte plus petite donne une feuille plus petite. */
	await page.getByLabel('Longueur, en mm').fill('120');
	await page.getByLabel('Largeur, en mm').fill('90');
	await page.emulateMedia({ media: 'print' });
	const taille = await fiches.first().evaluate((f) => [f.clientWidth, f.clientHeight].map((v) => v / 3.7796).sort((a, b) => b - a));
	expect(taille[0]).toBeLessThan(120);
	expect(taille[1]).toBeLessThan(90);
	const pdf = await page.pdf({ preferCSSPageSize: true });
	expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test('les manches à venir ont leur onglet, avec leur règle', async ({ page }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max']);
	const manches = page.getByRole('group', { name: 'Manche' });
	await expect(manches.getByRole('button')).toHaveCount(3);
	await manches.getByRole('button', { name: /Manche 3/ }).click();
	await expect(manches.locator('[aria-current]')).toContainText('Zone × 4');
	/* 2 cartes de zone, à 4 points chacune dans la troisième manche. */
	await page.getByRole('button', { name: 'Ajouter une carte de zone à Zoé' }).click();
	await expect(page.locator('[data-round]')).toHaveText('8 points');
	await expect(total(page)).toHaveText('8');
	await sansDebordement(page);
});

test('un compteur se règle avec − et +, ou au clavier', async ({ page }) => {
	await demarrer(page, 'pixies', ['Zoé', 'Max']);
	const spirales = page.getByRole('textbox', { name: 'Spirales, de Zoé' });
	const zone = page.getByRole('textbox', { name: 'Plus grande zone, de Zoé' });
	await spirales.click();
	/* Le clavier numérique du téléphone, pas le pavé du site. */
	await expect(spirales).toHaveAttribute('inputmode', 'numeric');
	await expect(page.locator('.keypad')).toHaveCount(0);
	await page.keyboard.type('12');
	await expect(total(page)).toHaveText('12');
	await page.getByRole('button', { name: 'Ajouter une spirale à Zoé' }).click();
	await expect(spirales).toHaveValue('13');
	/* Revenir sur la case : taper remplace la valeur. */
	await spirales.click();
	await page.keyboard.type('7');
	await expect(spirales).toHaveValue('7');
	await sansDebordement(page);

	/* Entrée passe au compteur suivant, puis au joueur suivant. */
	await page.keyboard.press('Enter');
	await page.keyboard.type('3');
	await expect(total(page)).toHaveText('4');
	await page.keyboard.press('Enter');
	await expect(zone).toBeFocused();
	/* Une zone d'une carte n'existe pas : elle est signalée, et + ou − en sortent. */
	await page.keyboard.type('1');
	await expect(page.getByText('Inhabituel : 1 ne fait pas partie des valeurs prévues.')).toBeVisible();
	await page.getByRole('button', { name: 'Ajouter une carte de zone à Zoé' }).click();
	await expect(zone).toHaveValue('2');
	await zone.fill('12');
	await page.getByRole('button', { name: 'Retirer une carte de zone à Zoé' }).click();
	await expect(zone).toHaveValue('9');
	await zone.press('Enter');
	await expect(page.locator('#joueur-actif')).toContainText('Max');
	await expect(page.getByRole('textbox', { name: 'Plus grande zone, de Max' })).not.toBeFocused();
});

test('toucher un nombre en bas de l\'écran amène le pavé au-dessus de la barre', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await demarrer(page, '7-wonders', ['Ana', 'Bob', 'Cléo']);
	const place = (s: string) => page.locator(s).evaluate((e) => { const { top, bottom } = e.getBoundingClientRect(); return { top, bottom }; });
	const barre = (await place('.bar')).top;
	/* Le dernier nombre visible. Un vrai toucher : click() ferait défiler la page avant d'appuyer. */
	const milieux = await page.locator('.number').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2, bas: r.bottom })));
	const bas = milieux.filter((m) => m.bas < barre).at(-1)!;
	expect(barre - bas.bas).toBeLessThan(200);
	await page.mouse.click(bas.x, bas.y);
	await expect.poll(async () => (await place('.keypad')).bottom - (await place('.bar')).top).toBeLessThanOrEqual(0);
	expect((await place('.number.active')).top).toBeGreaterThanOrEqual((await place('.slate')).bottom);
	await page.locator('.keypad').getByRole('button', { name: '7', exact: true }).click();
	await expect(page.locator('.number.active')).toHaveValue('7');
});

test.describe("installer sur l'écran d'accueil", () => {
	const carte = (page: Page) => page.locator('.install');
	const ouvrir = async (browser: Browser, baseURL: string | undefined, userAgent: string) => {
		const page = await (await browser.newContext({ baseURL, userAgent, viewport: { width: 360, height: 740 } })).newPage();
		/* Dans les réglages, la proposition est là dès le départ. */
		await page.goto('reglages/');
		return page;
	};
	const NAVIGATEURS: [string, string, RegExp | null][] = [
		['Safari iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', /Sur l'écran d'accueil/],
		['Firefox Android', 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', /menu de Firefox/],
		['Firefox Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0', /barre des tâches/],
		['Safari Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', /Ajouter au Dock/],
		['Firefox Linux', 'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0', null]
	];
	for (const [nom, agent, texte] of NAVIGATEURS)
		test(`les gestes de ${nom}`, async ({ browser, baseURL }) => {
			const page = await ouvrir(browser, baseURL, agent);
			if (!texte) return void (await expect(carte(page)).toBeHidden());
			await carte(page).getByRole('button', { name: 'Installer', exact: true }).click();
			await expect(page.getByRole('dialog')).toContainText(texte);
			await sansDebordement(page);
			await page.context().close();
		});

	test('Chrome ouvre sa fenêtre, et masquer dure', async ({ page }) => {
		await demarrer(page, 'feuille-libre', ['Ana', 'Bob']);
		await page.locator('.keypad').getByRole('button', { name: '9', exact: true }).click();
		await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
		await page.getByRole('button', { name: 'Voir le résultat quand même' }).click();
		await expect(page.locator('#titre-partie')).toContainText('résultat');
		await page.goto('');
		await expect(carte(page)).toBeVisible();
		await page.evaluate(() => {
			const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
				prompt: async () => ((document.title = 'invitation ouverte'), { outcome: 'dismissed' })
			});
			dispatchEvent(e);
		});
		await carte(page).getByRole('button', { name: 'Installer', exact: true }).click();
		await expect(page).toHaveTitle('invitation ouverte');
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await page.getByRole('button', { name: "Masquer la proposition d'installation" }).click();
		await expect(carte(page)).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Bibliothèque' })).toBeVisible();
		await expect(carte(page)).toBeHidden();
		await page.goto('reglages/');
		await expect(carte(page)).toBeVisible();
		await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
		await expect(carte(page)).toBeHidden();
	});
});

test('un nom ajouté avant que la page soit prête ne perd ni le nom, ni le jeu', async ({ page }) => {
	await page.route(/\/_app\/.*\.js$/, async (r) => {
		await new Promise((f) => setTimeout(f, 1500));
		await r.continue();
	});
	await page.goto('nouvelle/?jeu=yahtzee', { waitUntil: 'commit' });
	await page.getByLabel('Ajouter un joueur').fill('Ana');
	await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
	await expect(page.getByRole('checkbox', { name: 'Ana', exact: true })).toBeChecked();
	await expect(page).toHaveURL(/jeu=yahtzee/);
});

test.describe('look of a game', () => {
	/* The service worker would answer from its cache. */
	test.use({ serviceWorkers: 'block' });
	/* Files may still be on their way when a test ends. */
	test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));
	/** Holds back the file of a game, recognised by a sentence of its look. */
	async function holdGame(page: Page, sentence: string, then: 'late' | 'never') {
		const held = { asked: false };
		await page.route('**/_app/immutable/chunks/*.js', async (route) => {
			const r = await route.fetch();
			if (!(await r.text()).includes(sentence)) return route.fulfill({ response: r });
			held.asked = true;
			if (then === 'never') return route.abort();
			await new Promise((ok) => setTimeout(ok, 4000));
			return route.fulfill({ response: r }).catch(() => {});
		});
		return held;
	}
	test('a match opens without its look, which comes later', async ({ page }) => {
		await demarrer(page, 'pixies', ['Zoé', 'Max']);
		await expect(page.getByText('Touchez chaque chiffre validé')).toBeVisible();
		await holdGame(page, 'À vous de compter', 'late');
		await page.reload();
		await page.getByRole('checkbox', { name: '5', exact: true }).click();
		await expect(total(page)).toHaveText('5');
		await expect(page.getByText('Touchez chaque chiffre validé')).toBeHidden();
		await expect(page.getByText('Touchez chaque chiffre validé')).toBeVisible();
		await expect(total(page)).toHaveText('5');
	});
	test('a match opens without a network for its look', async ({ page }) => {
		await demarrer(page, 'pixies', ['Zoé', 'Max']);
		await holdGame(page, 'À vous de compter', 'never');
		await page.reload();
		await page.getByRole('checkbox', { name: '5', exact: true }).click();
		await expect(total(page)).toHaveText('5');
	});
	test('undoing while the look is on its way leaves no ghost in the history', async ({ page }) => {
		await demarrer(page, 'pixies', ['Zoé', 'Max']);
		await holdGame(page, 'À vous de compter', 'late');
		await page.reload();
		await page.getByRole('checkbox', { name: '5', exact: true }).click();
		await expect(total(page)).toHaveText('5');
		/* Long enough to be stored and read again, shorter than the wait for the look. */
		await page.waitForTimeout(600);
		await page.getByRole('button', { name: 'Annuler' }).click();
		await page.getByRole('checkbox', { name: '7', exact: true }).click();
		await expect(total(page)).toHaveText('7');
		await expect(page.getByText('Touchez chaque chiffre validé')).toBeVisible();
		await page.getByRole('button', { name: 'Annuler' }).click();
		await expect(total(page)).toHaveText('vide');
		await expect(page.getByRole('button', { name: 'Annuler' })).toBeDisabled();
	});
	test('a slow sheet to print does not replace the one chosen since', async ({ page }) => {
		const pixies = await holdGame(page, 'À vous de compter', 'late');
		const late = page.waitForResponse(async (r) => r.url().endsWith('.js') && (await r.text().catch(() => '')).includes('À vous de compter'));
		await page.goto('imprimer/?jeu=pixies');
		await expect.poll(() => pixies.asked).toBe(true);
		await page.getByLabel('Jeu', { exact: true }).selectOption('skyjo');
		await expect(page).toHaveTitle(/Imprimer Skyjo/);
		await late;
		await page.waitForTimeout(500);
		await expect(page).toHaveTitle(/Imprimer Skyjo/);
	});
});

test('a game is one file to download', async () => {
	const files = (await readdir('build/_app/immutable', { recursive: true })).filter((f) => f.endsWith('.js'));
	/* One per game, and about 75 for the code. */
	expect(files.length).toBeLessThan(catalogue.length + 120);
});
