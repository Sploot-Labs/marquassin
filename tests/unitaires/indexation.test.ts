import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const racine = join(import.meta.dirname, '../..');

/* La vitrine répond aux recherches. Les écrans de l'application sont vides pour un moteur. */
it("demande aux moteurs de ne pas indexer l'application", () => {
	expect(readFileSync(join(racine, 'src/app.html'), 'utf8')).toContain('<meta name="robots" content="noindex" />');
	/* Un blocage dans robots.txt empêcherait de lire la balise. */
	expect(existsSync(join(racine, 'static/robots.txt'))).toBe(false);
});
