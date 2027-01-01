import { execFileSync } from 'node:child_process';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

/** The published image gives it. From a copy of the repository, Git knows it, for example 0.16.0-3-g1b735ae. */
function appVersion(): string {
	if (process.env.VERSION) return process.env.VERSION;
	try {
		return execFileSync('git', ['describe', '--tags', '--match', 'v*'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().replace(/^v/, '');
	} catch {
		return '';
	}
}

export default defineConfig({
	define: { __APP_VERSION__: JSON.stringify(appVersion()) },
	plugins: [
		sveltekit({
			adapter: adapter({ precompress: true }),
			/* Chemins relatifs : le même export marche à la racine ou dans un sous-dossier. */
			paths: { relative: true },
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self'],
					/* SvelteKit pose un attribut style sur sa zone d'annonce. */
					'style-src-attr': ['unsafe-inline'],
					'img-src': ['self', 'data:'],
					'object-src': ['none'],
					'base-uri': ['none'],
					'form-action': ['self']
				}
			},
			version: { pollInterval: 0 }
		})
	],
	server: { proxy: { '/api': 'http://localhost:4173', '/visuels': 'http://localhost:4173' } },
	test: { include: ['tests/unitaires/**/*.test.ts'] }
});
