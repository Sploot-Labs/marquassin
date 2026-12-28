import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { contraste } from '../../outils/contraste.ts';
import { lookOf, TINTS } from '../../src/lib/domains/games/model/look.ts';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';

const lire = (f: string) => readFileSync(f, 'utf8');
const jeux: Sheet[] = readdirSync('src/lib/jeux').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(lire(`src/lib/jeux/${f}`)));
const dessins = lire('src/lib/domains/games/components/Pictogram.svelte') + lire('src/lib/shared/components/Icon.svelte');
const emblemes = lire('src/lib/emblemes.svg');

test('chaque jeu a sa phrase, et chaque ligne son pictogramme et sa couleur', () => {
	for (const f of jeux.filter((f) => !f.id.startsWith('feuille-libre'))) {
		const p = lookOf(f.id);
		expect(p.titre, f.id).toBeTruthy();
		expect(emblemes, `emblème de ${f.id}`).toMatch(new RegExp(`id="${f.id}" viewBox="0 0 48 48"><path`));
		expect(Object.keys(p.champs ?? {}).sort(), f.id).toEqual(f.champs.map((c) => c.id).sort());
		if (p.regles) expect(p.regles, f.id).toHaveLength(f.manches!);
		for (const [id, c] of Object.entries(p.champs!)) {
			expect(TINTS, `${f.id}, ${id}`).toContain(c.teinte);
			expect(dessins, `${f.id}, ${id}, ${c.icone}`).toMatch(new RegExp(`\\b${c.icone}: ['\\[]`));
		}
	}
});

test('chaque feuille libre a son emblème et sa couverture', () => {
	for (const { id } of jeux.filter((f) => f.id.startsWith('feuille-libre'))) {
		expect(emblemes, id).toMatch(new RegExp(`id="${id}" viewBox="0 0 48 48"><path`));
		expect(lire(`static/couvertures/${id}.svg`), id).toMatch(/^<svg /);
	}
});

test('le texte posé sur une couleur de ligne reste lisible', () => {
	const css = lire('src/app.css');
	for (const t of TINTS) {
		const [, fond, encre] = css.match(new RegExp(`data-teinte='${t}'\\] \\{ --t: (#\\w+); --t-encre: (#\\w+)`))!;
		const long = (c: string) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
		expect(contraste(long(fond!), long(encre!)), t).toBeGreaterThanOrEqual(4.5);
	}
});
