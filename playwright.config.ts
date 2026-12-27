import { defineConfig } from '@playwright/test';

/* Un port par lancement, pour exécuter plusieurs fichiers de tests en parallèle. */
const port = Number(process.env.PORT_E2E ?? 4174);
export default defineConfig({
	testDir: 'tests/e2e',
	outputDir: `test-results/${port}`,
	timeout: 30_000,
	fullyParallel: true,
	workers: 4,
	reporter: [['list']],
	use: { baseURL: `http://localhost:${port}/`, locale: 'fr-FR', screenshot: 'only-on-failure' },
	projects: [
		{ name: 'mobile-360', use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
		{ name: 'bureau-1280', use: { viewport: { width: 1280, height: 800 } } }
	],
	webServer: [
		{
			command: 'node serveur/index.ts',
			url: `http://localhost:${port}/api/etat`,
			env: { PORT: String(port), BASE_DONNEES: ':memory:' },
			reuseExistingServer: false
		},
		/* Le même serveur avec l'entrée par e-mail, et la boîte qui reçoit ses courriels. */
		{
			command: 'node serveur/index.ts',
			url: `http://localhost:${port + 1000}/api/etat`,
			env: { PORT: String(port + 1000), BASE_DONNEES: ':memory:', MANDATAIRE: '1', MAIL_LOCAL: `http://localhost:${port + 2000}`, MAIL_LIMITE: '1000' },
			reuseExistingServer: false
		},
		{
			command: 'node tests/e2e/boite.ts',
			url: `http://localhost:${port + 2000}/`,
			env: { PORT: String(port + 2000) },
			reuseExistingServer: false
		}
	]
});
