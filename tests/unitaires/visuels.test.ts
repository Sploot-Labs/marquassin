import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

/* Le pack d'images n'est pas dans le dépôt public. */
const pack = existsSync('visuels/visuels.json');
const lire = (chemin: string) => JSON.parse(readFileSync(chemin, 'utf8'));

test.runIf(pack)('chaque jeu du pack a ses images, leur origine et ses couleurs', () => {
	const visuels: Record<string, { logo: [number, number] | null }> = lire('visuels/visuels.json');
	const sources: Record<string, { logo?: object; fond?: object }> = lire('visuels/sources.json');
	const univers: Record<string, { boite?: object }> = lire('src/lib/univers.json');
	for (const [id, { logo }] of Object.entries(visuels)) {
		for (const image of ['fond', 'vignette', 'couverture', ...(logo ? ['logo'] : [])])
			expect(existsSync(`visuels/${id}-${image}.webp`), `${id}, ${image}`).toBe(true);
		expect(univers[id]?.boite, `couleurs de ${id}`).toBeTruthy();
		expect(sources[id]?.fond, `origine de l'illustration de ${id}`).toBeTruthy();
		if (logo) expect(sources[id]?.logo, `origine du logo de ${id}`).toBeTruthy();
	}
	for (const f of readdirSync('visuels').filter((f) => f.endsWith('.webp')))
		expect(visuels[f.replace(/-(logo|fond|vignette|couverture)\.webp$/, '')], f).toBeTruthy();
});

test('les fichiers publics ne citent aucune image du pack', () => {
	for (const f of ['src/ambiances.css', 'src/lib/emblemes.svg', 'src/lib/univers.json', 'static/visuels/visuels.js'])
		expect(readFileSync(f, 'utf8'), f).not.toMatch(/\.webp|visuels\//);
});
