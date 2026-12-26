import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect as attendu, test } from '@playwright/test';
import { demarrer, total } from './aides.ts';

/* Deux installations hors ligne : au-delà de 5 s quand toute la suite tourne. */
const expect = attendu.configure({ timeout: 20_000 });

/* Un serveur à part, dont on remplace le site pendant une partie. */
test("une mise à jour n'interrompt pas la partie", async ({ browser }, info) => {
	test.setTimeout(90_000);
	const dossier = await mkdtemp(join(tmpdir(), 'marquassin-'));
	await cp('build', dossier, { recursive: true });
	const port = Number(process.env.PORT_E2E ?? 4174) + 100 + info.parallelIndex;
	const serveur = spawn('node', ['serveur/index.ts'], {
		env: { ...process.env, PORT: String(port), SITE: dossier, BASE_DONNEES: ':memory:' }
	});
	try {
		const baseURL = `http://localhost:${port}/`;
		await expect.poll(() => fetch(`${baseURL}api/etat`).then((r) => r.ok, () => false), { timeout: 20_000 }).toBe(true);
		const contexte = await browser.newContext({ baseURL, viewport: info.project.use.viewport });
		const page = await contexte.newPage();
		await demarrer(page, 'pixies', ['Zoé', 'Max']);
		await page.evaluate(async () => void (await navigator.serviceWorker.ready));
		await page.getByRole('checkbox', { name: '9', exact: true }).click();

		const { version } = JSON.parse(await readFile(join(dossier, '_app/version.json'), 'utf8')) as { version: string };
		const sw = join(dossier, 'service-worker.js');
		const code = await readFile(sw, 'utf8');
		expect(code).toContain(version);
		await writeFile(sw, code.replaceAll(version, 'suivante'));
		for (const x of ['.br', '.gz']) await rm(sw + x, { force: true });

		let rechargee = false;
		page.on('load', () => (rechargee = true));
		await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));
		await expect
			.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)))
			.toBe(true);
		await page.getByRole('checkbox', { name: '8', exact: true }).click();
		await expect(total(page)).toHaveText('17');
		expect(rechargee).toBe(false);

		/* La mise à jour se propose hors d'une partie, et la partie survit. */
		await page.goto('');
		await page.getByRole('button', { name: /[Mm]ettre à jour/ }).click();
		await expect
			.poll(() => page.evaluate(() => caches.keys()).catch(() => []))
			.toContain('marquassin-suivante');
		await expect
			.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)).catch(() => true))
			.toBe(false);
		await page.goto('');
		await page.getByRole('link', { name: /Reprendre Pixies/ }).click();
		await expect(total(page)).toHaveText('17');
		await contexte.close();
	} finally {
		serveur.kill();
		await rm(dossier, { recursive: true, force: true });
	}
});
