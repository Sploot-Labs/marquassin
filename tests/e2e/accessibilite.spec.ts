import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { catalogue } from '../../src/lib/generated/catalogue.ts';
import { demarrer, sansDebordement, suivant, total } from './aides.ts';

async function controler(page: Page, ou: string) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
		.analyze();
	expect(
		violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`),
		ou
	).toEqual([]);
}
const PAGES = ['', 'nouvelle/?jeu=pixies', 'historique/', 'statistiques/', 'joueurs/', 'plus/', 'reglages/', 'feuilles/', 'feuilles/creer/', 'imprimer/?jeu=yahtzee', 'compte/', 'groupes/', 'plan/', 'demander/', 'tirage/', 'confidentialite/', 'accessibilite/', 'partie/?id=absente'];

for (const colorScheme of ['light', 'dark'] as const) {
	/* Trois lots, pour que chacun reste court. */
	for (const lot of [0, 1, 2])
	test(`axe, pages ${lot + 1}, ${colorScheme}`, async ({ page }) => {
		const pages = PAGES.filter((_, i) => i % 3 === lot);
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		const titres = new Set<string>();
		for (const p of pages) {
			await page.goto(p);
			await page.waitForLoadState('networkidle');
			await controler(page, p);
			await sansDebordement(page);
			await expect(page.locator('h1')).toHaveCount(1);
			titres.add(await page.title());
		}
		expect(titres.size, 'un titre propre à chaque page').toBe(pages.length);
	});
	test(`axe, partie, ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		await demarrer(page, 'skull-king', ['Ana', 'Bob']);
		await controler(page, 'saisie vide');
		await page.getByRole('button', { name: 'Ajouter un pli annoncé à Ana' }).click();
		await page.getByLabel('Bonus').click();
		await controler(page, 'pavé ouvert');
		const t = page.getByRole('button', { name: 'Tableau', exact: true });
		if (await t.isVisible()) await t.click();
		await controler(page, 'table');
		await page.getByRole('button', { name: 'Options' }).click();
		await controler(page, 'options');
		await page.keyboard.press('Escape');
		await page.reload();
		await expect(page.locator('.bar')).toBeVisible();
		if (await page.getByRole('button', { name: 'Saisie' }).isVisible()) await page.getByRole('button', { name: 'Saisie' }).click();
		await page.getByRole('button', { name: 'Terminer la partie maintenant' }).click();
		await controler(page, 'résultat');
		await page.goto('');
		await controler(page, 'accueil rempli');
		await page.goto('statistiques/');
		await controler(page, 'statistiques remplies');
		await page.goto('joueurs/');
		await page.getByRole('button', { name: 'Fiche de Ana' }).click();
		await controler(page, 'fiche');
		await page.getByRole('button', { name: "Changer le nom ou l'avatar" }).click();
		await controler(page, 'player');
		await demarrer(page, 'yahtzee', ['Ida', 'Jo']);
		await controler(page, 'yahtzee');
	});
}

for (const colorScheme of ['light', 'dark'] as const)
	test(`axe, ambiances, ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
		for (const [jeu, ambiance] of [['pixies', 'undergrowth'], ['skyjo', 'mosaic'], ['7-wonders', 'antiquity'], ['skull-king', 'high-seas']] as const) {
			await demarrer(page, jeu, ['A', 'B', 'C'].map((x) => `${x} ${jeu}`));
			await expect(page.locator('html')).toHaveAttribute('data-mood', ambiance);
			await controler(page, jeu);
			await sansDebordement(page);
		}
		/* Rechargée, la partie garde ses couleurs. Ailleurs, la table neutre revient. */
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-mood', 'high-seas');
		await page.getByRole('link', { name: /Quitter la partie/ }).click();
		await expect(page.locator('html')).not.toHaveAttribute('data-mood');
		await controler(page, 'accueil, partie à reprendre');
	});

/** Avance avec Tab jusqu'à l'élément voulu, et vérifie que le focus se voit. */
async function atteindre(page: Page, nom: string | RegExp) {
	/* Deux arrêts par jeu sur l'accueil : la limite suit la taille du catalogue. */
	const limite = 200 + 2 * catalogue.length;
	for (let i = 0; i < limite; i++) {
		await page.keyboard.press('Tab');
		const f = await page.evaluate(() => {
			const e = document.activeElement as HTMLElement;
			if (e === document.body) return { name: '', visible: true, degage: true };
			const visible = (x: Element | null) => x !== null && getComputedStyle(x).outlineStyle !== 'none';
			const r = e.getBoundingClientRect();
			const x = Math.min(Math.max(r.x + r.width / 2, 1), innerWidth - 1);
			const y = Math.min(Math.max(r.y + r.height / 2, 1), innerHeight - 1);
			const dessus = document.elementFromPoint(x, y);
			return {
				name: e.getAttribute('aria-label') ?? ((e as HTMLInputElement).labels?.[0]?.textContent || e.textContent || '').trim(),
				visible: visible(e) || visible(e.nextElementSibling) || visible(e.parentElement),
				degage: e.contains(dessus) || Boolean(dessus?.contains(e)) || dessus === e.nextElementSibling
			};
		});
		if (f.name) {
			expect(f.visible, `focus visible sur « ${f.name} »`).toBe(true);
			expect(f.degage, `focus non masqué sur « ${f.name} »`).toBe(true);
		}
		if (typeof nom === 'string' ? f.name === nom : nom.test(f.name)) return;
	}
	throw new Error(`Jamais atteint au clavier : ${nom}`);
}

test('une partie entière au clavier', async ({ page }) => {
	await page.goto('');
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
	await page.keyboard.press('Enter');
	await atteindre(page, /^Feuille libre, le plus bas gagne/);
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
	for (const n of ['Ana', 'Bob']) {
		await page.getByLabel('Ajouter un joueur').focus();
		await page.keyboard.type(n);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('checkbox', { name: n })).toBeChecked();
	}
	await atteindre(page, 'Commencer à 2');
	await page.keyboard.press('Enter');
	await atteindre(page, /^Points/);
	await page.keyboard.type('-5');
	await expect(total(page)).toHaveText('−5');
	await page.keyboard.press('Enter');
	await expect(page.locator('#joueur-actif')).toContainText('Bob');
	await page.getByLabel('Points, de Bob').focus();
	await page.keyboard.type('3');
	await page.keyboard.press('Control+z');
	await expect(total(page)).toHaveText('vide');
	await page.keyboard.press('Control+Shift+z');
	await expect(total(page)).toHaveText('3');
	await atteindre(page, 'Terminer la partie maintenant');
	await page.keyboard.press('Enter');
	await expect(page.getByText('Victoire de Ana avec −5 points.')).toBeVisible();
	await atteindre(page, 'Rejouer avec les mêmes joueurs');
	await page.keyboard.press('Enter');
	await expect(total(page)).toHaveText('vide');
});

const LONGS = ['Maximilien-Alexandre de la Tour', 'Anne-Charlotte Bonnefoy-Durand', 'Jean-Christophe Vandenbroucke', 'Léopoldine', 'Wilhelmina Oosterhuis-van Dam', 'Bob', 'Marie-Antoinette Rochambeau', 'Constantin Papadopoulos'];
test('8 joueurs aux noms longs : 320 px, paysage et texte à 200 %', async ({ page, context }) => {
	await demarrer(page, 'skull-king', LONGS);
	/* Le réglage de taille du navigateur, celui qui agit aussi sur les media queries en rem. */
	const cdp = await context.newCDPSession(page);
	const vues = [[320, 640], [640, 320], [360, 740], [1280, 800]] as const;
	for (const standard of [16, 32]) {
		await cdp.send('Page.setFontSizes', { fontSizes: { standard } });
		await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(`${standard}px`);
		for (const [width, height] of vues) {
			await page.setViewportSize({ width, height });
			await sansDebordement(page);
			await expect(total(page)).toBeInViewport();
			const petites = await page.evaluate(() =>
				[...document.querySelectorAll<HTMLElement>('button, a[href], select, input')]
					.map((e) => ({ e, r: (e.closest('label') ?? e).getBoundingClientRect() }))
					.filter(({ e, r }) => r.width > 0 && (r.width < 43.5 || r.height < 43.5) && !e.classList.contains('skip-link'))
					.map(({ e, r }) => `${e.getAttribute('aria-label') ?? e.textContent?.trim()} ${Math.round(r.width)}×${Math.round(r.height)}`)
			);
			expect(petites, `cibles trop petites en ${width}×${height}`).toEqual([]);
		}
	}
	await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
	await page.setViewportSize({ width: 320, height: 640 });
	await page.getByRole('button', { name: 'Tableau', exact: true }).click();
	await sansDebordement(page);
	await expect(page.getByRole('columnheader')).toHaveCount(9);
	await expect(suivant(page)).toBeInViewport();
});
