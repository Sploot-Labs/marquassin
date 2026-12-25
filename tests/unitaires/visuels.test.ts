import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const lire = (chemin: string) => JSON.parse(readFileSync(chemin, 'utf8'));
const univers: Record<string, { visuel?: { logo: [number, number] | null } }> = lire('src/lib/univers.json');
const sources: Record<string, { logo?: { url?: string }; fond?: { url?: string } }> = lire('src/visuels/sources.json');

test('chaque jeu illustré a ses images et leur origine', () => {
	for (const [id, { visuel }] of Object.entries(univers)) {
		if (!visuel) continue;
		for (const image of ['fond', 'vignette', 'couverture', ...(visuel.logo ? ['logo'] : [])])
			expect(existsSync(`src/visuels/${id}-${image}.webp`), `${id}, ${image}`).toBe(true);
		expect(sources[id]?.fond, `origine de l'illustration de ${id}`).toBeTruthy();
		if (visuel.logo) expect(sources[id]?.logo, `origine du logo de ${id}`).toBeTruthy();
	}
});

test('aucune image ne reste sans jeu', () => {
	for (const f of readdirSync('src/visuels').filter((f) => f.endsWith('.webp')))
		expect(univers[f.replace(/-(logo|fond|vignette|couverture)\.webp$/, '')]?.visuel, f).toBeTruthy();
});
