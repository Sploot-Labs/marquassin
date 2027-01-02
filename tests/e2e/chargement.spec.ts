/* What the home page and the colours of a game download, and what stays without a network. */
import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { catalogue } from '../../src/lib/generated/catalogue.ts';
import { demarrer } from './aides.ts';

const pack = existsSync('visuels/visuels.json');
const wood = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--wood').trim());
const ready = (page: Page) => page.evaluate(async () => void (await navigator.serviceWorker.ready));

test('the home page starts short, then shows every game', async ({ page, request }) => {
	const html = await (await request.get('')).text();
	expect(html.split('data-cover=').length - 1).toBe(24);
	await page.goto('');
	await expect(page.locator('.games li')).toHaveCount(catalogue.length);
	await page.getByLabel('Chercher un jeu').fill('zooloretto');
	await expect(page.locator('.games li')).toHaveCount(1);
});

test('reloading or coming back keeps the place in the library', async ({ page }) => {
	await page.goto('');
	const game = page.locator('.games li', { hasText: 'Wingspan' });
	await game.scrollIntoViewIfNeeded();
	const before = await page.evaluate(() => scrollY);
	expect(before).toBeGreaterThan(5000);
	await page.reload();
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before - 50);
	await game.getByRole('link').click();
	await expect(page).toHaveURL(/nouvelle/);
	await page.goBack();
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before - 400);
});

test('a game wears the colours of its box, and a reloaded match has them at once', async ({ page }) => {
	await demarrer(page, 'wingspan', ['Zoé', 'Max']);
	const colour = await wood(page);
	expect(colour).toContain('#bd4b3e');
	/* Without the app: only what is read before the first paint. */
	await page.route(/_app\/.*\.js$/, (r) => r.abort());
	await page.reload();
	expect(await wood(page)).toBe(colour);
	await page.unroute(/_app\/.*\.js$/);
	/* Another game does not keep them. */
	await page.goto('nouvelle/?jeu=cascadia');
	await expect.poll(() => page.evaluate(() => document.documentElement.dataset.game)).toBe('cascadia');
	await expect.poll(() => wood(page)).not.toBe(colour);
});

test('offline, a game never opened has its sheet and its colours', async ({ page, context }) => {
	await page.goto('');
	await ready(page);
	await page.reload();
	await context.setOffline(true);
	await page.goto('nouvelle/?jeu=wingspan');
	await expect(page.getByLabel('Ajouter un joueur')).toBeVisible();
	await expect.poll(() => wood(page)).toContain('#bd4b3e');
});

test('the images already seen stay apart from the versions of the app', async ({ page, context }) => {
	test.skip(!pack, "Le pack d'images n'est pas installé.");
	await page.goto('');
	await ready(page);
	await page.reload();
	const kept = () => page.evaluate(async () => (await (await caches.open('marquassin-artwork')).keys()).filter((r) => r.url.endsWith('-couverture.webp')).length);
	await expect.poll(kept).toBeGreaterThan(3);
	await context.setOffline(true);
	await page.reload();
	await expect(page.locator('.games img').first()).toHaveAttribute('src', /-couverture\./);
	await expect.poll(() => page.locator('.games img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

test('no icon is empty', async ({ page }) => {
	const empty = () => page.evaluate(() => [...document.querySelectorAll('svg path:not([d]), svg path[d=""]')].map((x) => x.closest('a, button, li')?.textContent?.trim() || 'icon'));
	for (const path of ['', 'plus/', 'joueurs/', 'historique/', 'statistiques/', 'reglages/', 'compte/', 'groupes/', 'feuilles/', 'feuilles/creer/', 'demander/', 'imprimer/?jeu=skyjo', 'tirage/', 'nouvelle/?jeu=wingspan']) {
		await page.goto(path);
		await expect(page.locator('h1').first()).toBeAttached();
		await page.waitForTimeout(200);
		expect(await empty(), path || 'accueil').toEqual([]);
	}
	await demarrer(page, 'wingspan', ['Zoé', 'Max']);
	expect(await empty(), 'partie').toEqual([]);
});
