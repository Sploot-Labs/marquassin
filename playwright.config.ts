import { defineConfig } from '@playwright/test';

const port = 4174;
export default defineConfig({
	testDir: 'tests/e2e',
	timeout: 30_000,
	fullyParallel: true,
	workers: 4,
	reporter: [['list']],
	use: { baseURL: `http://localhost:${port}/`, locale: 'fr-FR', trace: 'retain-on-failure' },
	projects: [
		{ name: 'mobile-360', use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
		{ name: 'bureau-1280', use: { viewport: { width: 1280, height: 800 } } }
	],
	webServer: {
		command: 'node serveur/index.ts',
		url: `http://localhost:${port}/api/etat`,
		env: { PORT: String(port), BASE_DONNEES: ':memory:' },
		reuseExistingServer: false
	}
});
