import { describe, expect, it } from 'vitest';
import { drawRace, DURATION, integer, progressAt, split, startWith } from '../../src/lib/domains/draw/model/draw.ts';

const compter = (l: number[], n: number) => Array.from({ length: n }, (_, i) => l.filter((x) => x === i).length);
/* Environ sept écarts types : un échec par hasard n'arrivera pas. */
const equitable = (l: number[]) => {
	for (const x of l) expect(Math.abs(x - 2000)).toBeLessThan(280);
};

describe('tirage au sort', () => {
	it('donne la même chance à chacun', () => {
		equitable(compter(Array.from({ length: 8000 }, () => integer(4)), 4));
		equitable(compter(Array.from({ length: 8000 }, () => split(4, 4)[0]!), 4));
		equitable(compter(Array.from({ length: 8000 }, () => drawRace(4).winner), 4));
	});
	it('forme des groupes de même taille, à une personne près', () => {
		for (let n = 2; n <= 20; n++)
			for (let g = 2; g <= Math.min(4, n); g++) {
				const tailles = compter(split(n, g), g);
				expect(tailles.reduce((a, b) => a + b)).toBe(n);
				expect(Math.max(...tailles) - Math.min(...tailles)).toBeLessThanOrEqual(1);
			}
	});
	it("part du gagnant et garde l'ordre de la table", () => {
		expect(startWith(['Max', 'Léa', 'Zoé', 'Tom'], 2)).toEqual(['Zoé', 'Tom', 'Max', 'Léa']);
		expect(startWith(['Max', 'Léa'], 0)).toEqual(['Max', 'Léa']);
	});
});

describe('course', () => {
	it('fait gagner le joueur tiré, sans jamais reculer', () => {
		for (let n = 2; n <= 20; n++)
			for (let essai = 0; essai < 20; essai++) {
				const { winner: gagnant, runners: coureurs } = drawRace(n);
				expect(coureurs).toHaveLength(n);
				coureurs.forEach((c, i) => {
					if (i === gagnant) expect(c.finish).toBe(DURATION);
					else expect(c.finish).toBeGreaterThan(DURATION);
					expect(c.finish).toBeLessThan(DURATION + 2);
					let avant = 0;
					for (let t = 0; t < c.finish; t += 0.05) {
						const x = progressAt(c, t);
						if (x < avant || x >= 1) throw new Error(`recul ou arrivée trop tôt à ${t}`);
						avant = x;
					}
					expect(progressAt(c, c.finish)).toBeCloseTo(1);
				});
			}
	});
	it('laisse du suspense : la tête change plusieurs fois', () => {
		let changements = 0;
		for (let essai = 0; essai < 300; essai++) {
			const { runners: coureurs } = drawRace(4);
			let tete = -1;
			for (let t = 0.2; t < DURATION; t += 0.1) {
				const x = coureurs.map((c) => progressAt(c, t));
				const m = x.indexOf(Math.max(...x));
				if (tete >= 0 && m !== tete) changements++;
				tete = m;
			}
		}
		expect(changements / 300).toBeGreaterThan(2);
	});
});
