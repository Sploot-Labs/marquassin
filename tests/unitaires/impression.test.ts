import { expect, test } from 'vitest';
import { readGames } from '../../scripts/games.ts';
import { innerSize, planLayout, sheetContent } from '../../src/lib/domains/print/model/layout.ts';

const dossiers = readGames();
const boites = Object.fromEntries(dossiers.map((g) => [g.id, g.box]));
const jeux = dossiers.map((g) => g.sheet);

test('chaque jeu a les dimensions de sa boîte et leur source', () => {
	for (const f of jeux.filter((f) => !f.id.startsWith('feuille-libre'))) {
		const b = boites[f.id]!;
		expect(b?.source, f.id).toMatch(/^https?:/);
		if (b.mm) expect(b.mm[0], f.id).toBeGreaterThanOrEqual(b.mm[1]!);
		else expect(b.certain, f.id).toBe(false);
	}
});

/* Parcourt tout le catalogue : le délai par défaut ne suffit plus sur une machine chargée. */
test('chaque feuille entre dans sa boîte, et ses copies dans la page', () => {
	for (const f of jeux) {
		const [longueur, largeur] = boites[f.id]?.mm ?? [400, 400];
		for (let n = 1; n <= Math.min(8, f.players.max); n++) {
			const contenu = sheetContent(f, n);
			const p = planLayout(contenu, [longueur!, largeur!]);
			expect(p, `${f.id} à ${n}`).not.toBeNull();
			const [a, b] = [p!.size[0] / p!.folds[0], p!.size[1] / p!.folds[1]].sort((x, y) => y - x);
			expect(a, f.id).toBeLessThanOrEqual(innerSize(longueur!));
			expect(b, f.id).toBeLessThanOrEqual(innerSize(largeur!));
			expect(p!.size[0] * p!.copies[0]).toBeLessThanOrEqual(p!.page[0]);
			expect(p!.size[1] * p!.copies[1]).toBeLessThanOrEqual(p!.page[1]);
			/* Aucune ligne du décompte ne se perd entre recto et verso. */
			const imprimees = p!.faces.flatMap((x) => x.lines);
			for (const l of [...contenu.lines, ...contenu.end]) expect(imprimees, `${f.id}, ${l.label}`).toContain(l);
		}
	}
}, 30_000);

test('une boîte minuscule ne donne pas de feuille illisible', () => {
	const f = jeux.find((f) => f.id === 'agricola')!;
	expect(planLayout(sheetContent(f, 20), [45, 45])).toBeNull();
});

test('un calcul interne compte sans être imprimé', () => {
	const f = jeux.find((f) => f.id === 'cascadia')!;
	const libelles = sheetContent(f, 3).lines.map((l) => l.label);
	expect(f.computations!.some((c) => c.id.startsWith('interne-'))).toBe(true);
	expect(libelles).toContain('Bonus des montagnes');
	expect(libelles.filter((l) => l.startsWith('En tête'))).toEqual([]);
});
