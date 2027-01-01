import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { demarrer, sansDebordement, suivant } from './aides.ts';

/* Les doigts demandent un écran tactile, même en grand. */
test.use({ hasTouch: true });

const PLACES = [[80, 200], [270, 230], [90, 470], [260, 500], [180, 350]] as const;
/** De vrais doigts, suivis un par un par le navigateur. */
async function mains(page: Page) {
	/* La page suit les doigts dès que son dessin a pris la taille de l'écran. */
	await expect.poll(() => page.locator('canvas').first().evaluate((c: HTMLCanvasElement) => c.width)).not.toBe(300);
	const cdp = await page.context().newCDPSession(page);
	const envoyer = (type: 'touchStart' | 'touchEnd' | 'touchCancel', ids: number[]) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ids.map((id) => ({ x: PLACES[id]![0], y: PLACES[id]![1], id })) });
	return {
		poser: (...ids: number[]) => envoyer('touchStart', ids),
		lever: (...ids: number[]) => envoyer('touchEnd', ids),
		lacher: () => envoyer('touchCancel', [])
	};
}
const message = (page: Page) => page.locator('.message[role=status]');
async function preparer(page: Page, jeu: string, noms: string[]) {
	await page.goto(`nouvelle/?jeu=${jeu}`);
	for (const nom of noms) {
		await page.getByLabel('Ajouter un joueur').fill(nom);
		await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
		await expect(page.getByRole('checkbox', { name: nom, exact: true })).toBeChecked();
	}
}
const ordre = (page: Page) => page.locator('.ordre li .place > span:last-child').allTextContents();
async function axe(page: Page) {
	/* Une carte en plein fondu fausserait le contraste. */
	await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished)));
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

test("les doigts, de l'accueil au premier joueur", async ({ page }) => {
	await page.goto('');
	await page.getByRole('link', { name: 'Tirer au sort' }).click();
	await expect(message(page)).toHaveText('Posez chacun un doigt');
	const m = await mains(page);
	await m.poser(0);
	await expect(message(page)).toHaveText('Il en faut au moins deux');
	await m.poser(0, 1, 2);
	await expect(message(page)).toHaveText('On ne bouge plus');
	await expect(message(page)).toHaveText('Et c\'est…');
	/* Un doigt levé pendant le suspense : on recommence avec les autres. */
	await m.lever(2);
	await expect(message(page)).toHaveText('On ne bouge plus');
	await expect(message(page)).toHaveText('À toi de commencer !', { timeout: 12_000 });
	await m.lever(0, 1);
	await expect(message(page)).toHaveText('À toi de commencer !');
	await page.getByRole('button', { name: 'Recommencer' }).click();
	await expect(message(page)).toHaveText('Posez chacun un doigt');
});

test('les doigts forment des groupes', async ({ page }) => {
	await page.goto('tirage/');
	await page.getByRole('radio', { name: '3 groupes' }).check();
	const m = await mains(page);
	await m.poser(0, 1);
	await expect(message(page)).toHaveText('Il en faut au moins trois');
	await m.poser(0, 1, 2, 3, 4);
	await expect(message(page)).toHaveText('Les groupes sont faits', { timeout: 12_000 });
	await expect(page.getByRole('button', { name: 'Recommencer' })).toBeVisible();
	await axe(page);
});

/** Note chaque vibration demandée, dans l'ordre. */
async function noterVibrations(page: Page) {
	await page.addInitScript(() => {
		const notes: unknown[] = [];
		Object.assign(window, { notes });
		navigator.vibrate = (motif) => (notes.push(motif), true);
	});
	return () => page.evaluate(() => (window as unknown as { notes: (number | number[])[] }).notes);
}
const BATTEMENT = [18, 50, 28];

test('le téléphone vibre avec le tirage du premier joueur', async ({ page }) => {
	const notes = await noterVibrations(page);
	await page.goto('tirage/');
	const m = await mains(page);
	await m.poser(0);
	await m.poser(0, 1);
	await expect.poll(async () => (await notes()).some((n) => Array.isArray(n))).toBe(true);
	/* Un doigt levé coupe le battement. */
	await m.lever(1);
	await expect(message(page)).toHaveText('Il en faut au moins deux');
	expect((await notes()).at(-1)).toBe(0);
	await m.poser(0, 1);
	await expect(message(page)).toHaveText('À toi de commencer !', { timeout: 12_000 });
	const tout = await notes();
	expect(tout.at(-1)).toEqual([40, 50, 400]);
	expect(tout.filter((n) => n === 35).length).toBeGreaterThanOrEqual(3);
	/* Après le dernier battement, les coups de la lumière se renforcent. */
	const coups = tout.slice(tout.findLastIndex((n) => Array.isArray(n) && n.length === 3 && n[0] === 18) + 1, -1) as number[];
	expect(coups.length).toBeGreaterThan(5);
	expect(coups).toEqual([...coups].sort((a, b) => a - b));
	expect(coups.at(-1)).toBe(45);
});

test('le téléphone vibre une fois par groupe', async ({ page }) => {
	const notes = await noterVibrations(page);
	await page.goto('tirage/');
	await page.getByRole('radio', { name: '3 groupes' }).check();
	const m = await mains(page);
	await m.poser(0, 1, 2, 3);
	await expect(message(page)).toHaveText('Les groupes sont faits', { timeout: 12_000 });
	const tout = await notes();
	expect(tout).toContainEqual(BATTEMENT);
	expect(tout).toContain(45);
	expect(tout.at(-1)).toEqual([90, 90, 90, 90, 90]);
});

test('sans animation, seuls la pose et le résultat vibrent', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const notes = await noterVibrations(page);
	await page.goto('tirage/');
	const m = await mains(page);
	await m.poser(0, 1);
	await expect(message(page)).toHaveText('À toi de commencer !', { timeout: 12_000 });
	expect((await notes()).filter((n) => n !== 0)).toEqual([35, 35, [40, 50, 400]]);
});

test('le téléphone lâche les doigts : la page explique', async ({ page }) => {
	await page.goto('tirage/');
	const m = await mains(page);
	await m.poser(0, 1);
	await expect(message(page)).toHaveText('On ne bouge plus');
	await m.lacher();
	await expect(message(page)).toHaveText('Posez chacun un doigt');
	await expect(page.getByText("n'en suivent que cinq à la fois")).toBeVisible();
});

test('tirer sans les doigts, au clavier', async ({ page }) => {
	await page.goto('tirage/');
	await page.getByRole('radio', { name: '2 groupes' }).check();
	await page.getByRole('button', { name: 'Tirer sans les doigts' }).focus();
	await page.keyboard.press('Enter');
	await page.getByLabel('Nombre de joueurs').selectOption('5');
	await page.getByRole('button', { name: 'Tirer au sort' }).focus();
	await page.keyboard.press('Enter');
	const lignes = await page.locator('dialog [role=status] p').allTextContents();
	expect(lignes).toHaveLength(2);
	expect(lignes.join(' ').match(/\d+(?=[ ,.])(?! :)/g)?.map(Number).sort()).toEqual([1, 2, 3, 4, 5]);
	await axe(page);
	await sansDebordement(page);
});

test('la course place le gagnant en tête', async ({ page }) => {
	test.slow();
	await preparer(page, 'feuille-libre', ['Max', 'Léa', 'Zoé', 'Tom']);
	await page.getByRole('button', { name: 'Qui commence ?' }).click();
	/* Échap ferme sans rien changer. */
	await expect(page.getByRole('button', { name: 'Passer la course' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(page.locator('dialog[open]')).toHaveCount(0);
	expect(await ordre(page)).toEqual(['Max', 'Léa', 'Zoé', 'Tom']);

	/* Une course entière, sans la passer. */
	const debut = Date.now();
	await page.getByRole('button', { name: 'Qui commence ?' }).click();
	const titre = page.getByRole('heading', { name: / commence !$/ });
	await expect(titre).toBeFocused({ timeout: 20_000 });
	const duree = (Date.now() - debut) / 1000;
	expect(duree).toBeGreaterThan(10);
	expect(duree).toBeLessThan(18);
	await axe(page);

	await page.getByRole('button', { name: 'Refaire la course' }).click();
	await page.getByRole('button', { name: 'Passer la course' }).click();
	const gagnant = (await titre.textContent())!.replace(' commence !', '');
	await page.getByRole('button', { name: 'Garder cet ordre' }).click();
	const noms = ['Max', 'Léa', 'Zoé', 'Tom'];
	const i = noms.indexOf(gagnant);
	const attendu = [...noms.slice(i), ...noms.slice(0, i)];
	expect(await ordre(page)).toEqual(attendu);
	await page.getByRole('button', { name: 'Commencer à 4' }).click();
	await expect(page.locator('#joueur-actif')).toContainText(gagnant);
});

test('en équipes, la course ne change pas les équipes', async ({ page }) => {
	const noms = ['Ana', 'Bob', 'Cléo', 'Dan', 'Eve'];
	await preparer(page, 'feuille-libre-equipes', noms);
	await page.getByLabel("Nombre d'équipes").selectOption('3');
	const equipes = async () => Object.fromEntries(await Promise.all(noms.map(async (n) => [n, await page.getByLabel(`Équipe de ${n}`).inputValue()])));
	const avant = await equipes();
	/* Jusqu'à ce que l'ordre change : une fois sur cinq, le premier gagne. */
	let gagnant = 'Ana';
	for (let k = 0; k < 15 && gagnant === 'Ana'; k++) {
		await page.getByRole('button', { name: 'Qui commence ?' }).click();
		await page.getByRole('button', { name: 'Passer la course' }).click();
		gagnant = (await page.getByRole('heading', { name: / commence !$/ }).textContent())!.replace(' commence !', '');
		await page.getByRole('button', { name: 'Garder cet ordre' }).click();
	}
	expect(gagnant).not.toBe('Ana');
	expect(await equipes()).toEqual(avant);
	/* Moins d'équipes ensuite : personne ne disparaît, et l'équipe du gagnant ouvre le tour. */
	await page.getByLabel("Nombre d'équipes").selectOption('2');
	for (const v of Object.values(await equipes())) expect(['0', '1']).toContain(v);
	await page.getByRole('button', { name: 'Commencer à 5' }).click();
	await expect(page.locator('#joueur-actif')).toContainText(gagnant);
});

test('les deux tirages marchent sans réseau, et sans animation', async ({ page, context }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await preparer(page, 'pixies', ['Zoé', 'Max']);
	await page.evaluate(async () => void (await navigator.serviceWorker.ready));
	await page.reload();
	await context.setOffline(true);
	for (const nom of ['Zoé', 'Max']) await page.locator('.tuile', { hasText: nom }).click();
	await page.getByRole('button', { name: 'Qui commence ?' }).click();
	/* Le résultat vient tout de suite. */
	await expect(page.getByRole('heading', { name: / commence !$/ })).toBeVisible({ timeout: 3000 });
	await page.goto('tirage/');
	await expect(message(page)).toHaveText('Posez chacun un doigt');
});

test('une partie relancée propose « Qui commence ? » sous la main', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const noms = ['Zoé', 'Max', 'Lou'];
	await demarrer(page, 'skyjo', noms);
	const bouton = page.getByRole('button', { name: 'Qui commence ?' });
	const pave = page.locator('.pave');
	await pave.getByRole('button', { name: '8', exact: true }).click();
	/* Dès la première action, « Annuler » reprend sa place. */
	await expect(bouton).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
	await page.getByRole('button', { name: 'Voir le résultat quand même' }).click();
	await page.getByRole('button', { name: 'Rejouer avec les mêmes joueurs' }).click();

	await expect(bouton).toBeInViewport({ ratio: 1 });
	await axe(page);
	await sansDebordement(page);
	/* Jusqu'à ce que l'ordre change : une fois sur trois, le premier gagne. */
	const titre = page.getByRole('heading', { name: / commence !$/ });
	await bouton.click();
	for (let k = 0; k < 25 && (await titre.textContent()) === 'Zoé commence !'; k++) {
		await page.getByRole('button', { name: 'Refaire la course' }).click();
		await expect(titre).toBeVisible();
	}
	const gagnant = (await titre.textContent())!.replace(' commence !', '');
	expect(gagnant).not.toBe('Zoé');
	await page.getByRole('button', { name: 'Garder cet ordre' }).click();
	await expect(page.locator('#joueur-actif')).toContainText(gagnant);
	await expect(page.locator('#joueur-actif')).toBeFocused();
	const i = noms.indexOf(gagnant);
	const attendu = [...noms.slice(i), ...noms.slice(0, i)];
	await expect(page.locator('.ratelier .petit-nom')).toHaveText(attendu);
	await expect(bouton).toHaveCount(0);
	await page.reload();
	await expect(page.locator('.ratelier .petit-nom')).toHaveText(attendu);
	await suivant(page).click();
	await expect(page.locator('#joueur-actif')).toContainText(attendu[1]!);
});

test('dans la feuille, les équipes courent ensemble', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await demarrer(page, 'feuille-libre-equipes', ['Ana', 'Bob', 'Cléo', 'Dan']);
	await page.getByRole('button', { name: 'Qui commence ?' }).click();
	const titre = page.getByRole('heading', { name: / commencent !$/ });
	const gagnant = (await titre.textContent())!.replace(' commencent !', '');
	expect(['Ana et Cléo', 'Bob et Dan']).toContain(gagnant);
	await page.getByRole('button', { name: 'Garder cet ordre' }).click();
	await expect(page.locator('#joueur-actif')).toContainText(gagnant);
	await expect(page.locator('.ratelier .petit-nom').first()).toHaveText(gagnant);
});
