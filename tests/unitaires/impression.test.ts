import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { innerSize, planLayout, sheetContent } from '../../src/lib/domains/print/model/layout.ts';

const lire = (chemin: string) => JSON.parse(readFileSync(chemin, 'utf8'));
const boites: Record<string, { mm: number[] | null; sur: boolean; source: string }> = lire('src/lib/boites.json');
const jeux: Sheet[] = readdirSync('src/lib/jeux').filter((f) => f.endsWith('.json')).map((f) => lire(`src/lib/jeux/${f}`));

test('chaque jeu a les dimensions de sa boîte et leur source', () => {
	for (const f of jeux.filter((f) => !f.id.startsWith('feuille-libre'))) {
		const b = boites[f.id]!;
		expect(b?.source, f.id).toMatch(/^https?:/);
		if (b.mm) expect(b.mm[0], f.id).toBeGreaterThanOrEqual(b.mm[1]!);
		else expect(b.sur, f.id).toBe(false);
	}
});

/* Parcourt tout le catalogue : le délai par défaut ne suffit plus sur une machine chargée. */
test('chaque feuille entre dans sa boîte, et ses copies dans la page', () => {
	for (const f of jeux) {
		const [longueur, largeur] = boites[f.id]?.mm ?? [400, 400];
		for (let n = 1; n <= Math.min(8, f.joueurs.max); n++) {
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
	expect(f.calculs!.some((c) => c.id.startsWith('interne-'))).toBe(true);
	expect(libelles).toContain('Bonus des montagnes');
	expect(libelles.filter((l) => l.startsWith('En tête'))).toEqual([]);
});
