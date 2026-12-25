import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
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
	/* Les visuels restent des fichiers : en base64 ils alourdiraient chaque page. */
	build: { assetsInlineLimit: (f) => (f.endsWith('.webp') ? false : undefined) },
	server: { proxy: { '/api': 'http://localhost:4173' } },
	test: { include: ['tests/unitaires/**/*.test.ts'] }
});
