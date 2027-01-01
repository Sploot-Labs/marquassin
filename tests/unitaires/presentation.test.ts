import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { contraste } from '../../scripts/contrast.ts';
import { readGames } from '../../scripts/games.ts';
import { TINTS } from '../../src/lib/domains/games/model/look.ts';

const lire = (f: string) => readFileSync(f, 'utf8');
const jeux = readGames();
const dessins = lire('src/lib/domains/games/components/Pictogram.svelte') + lire('src/lib/shared/components/Icon.svelte');
const emblemes = lire('src/lib/generated/emblems.svg');

test('chaque jeu a sa phrase, et chaque ligne son pictogramme et sa couleur', () => {
	for (const { sheet: f, look } of jeux.filter((f) => !f.id.startsWith('feuille-libre'))) {
		const p = look!;
		expect(p.title, f.id).toBeTruthy();
		expect(emblemes, `emblème de ${f.id}`).toMatch(new RegExp(`id="${f.id}" viewBox="0 0 48 48"><path`));
		expect(Object.keys(p.fields ?? {}).sort(), f.id).toEqual(f.fields.map((c) => c.id).sort());
		if (p.rules) expect(p.rules, f.id).toHaveLength(f.rounds!);
		for (const [id, c] of Object.entries(p.fields!)) {
			expect(TINTS, `${f.id}, ${id}`).toContain(c.tint);
			expect(dessins, `${f.id}, ${id}, ${c.icon}`).toMatch(new RegExp(`\\b${c.icon}'?: ['\\[]`));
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
		const [, fond, encre] = css.match(new RegExp(`data-tint='${t}'\\] \\{ --t: (#\\w+); --t-ink: (#\\w+)`))!;
		const long = (c: string) => (c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c);
		expect(contraste(long(fond!), long(encre!)), t).toBeGreaterThanOrEqual(4.5);
	}
});
