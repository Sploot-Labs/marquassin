import { describe, expect, it } from 'vitest';
import { modeleVide, verifierModele, versFeuille } from '../../src/lib/moteur/createur.ts';
import { lireFeuille } from '../../src/lib/moteur/schema.ts';
import { calculer } from '../../src/lib/moteur/calcul.ts';
import { creerPartie } from '../../src/lib/moteur/partie.ts';
import type { ModeleCreateur } from '../../src/lib/moteur/types.ts';
import { avec, participants } from './aides.ts';

const cat = (id: string, x = {}) => ({ id, nom: id, type: 'nombre' as const, points: 1, negatif: false, finDePartie: false, ...x });
const modele = (x: Partial<ModeleCreateur> = {}): ModeleCreateur => ({
	...modeleVide(),
	nom: 'Test',
	categories: [
		cat('plis', { type: 'compteur', points: 3 }),
		cat('fautes', { negatif: true, points: 2 }),
		cat('bonus', { type: 'bonus', points: 10 }),
		cat('tresor', { finDePartie: true, points: 5 })
	],
	...x
});

describe('créateur de feuille', () => {
	it('produit une feuille valide, avec multiplicateurs, malus, bonus et fin de partie', () => {
		const l = lireFeuille(versFeuille(modele(), 'x', 1));
		expect(l).toMatchObject({ ok: true });
		if (!l.ok) return;
		const p = avec(
			creerPartie(l.valeur, participants('A', 'B'), { type: 'appareil' }, 1),
			[0, 'A', 'plis', 4],
			[0, 'A', 'fautes', 3],
			[0, 'A', 'bonus', true],
			['F', 'A', 'tresor', 2],
			[0, 'B', 'fautes', 1]
		);
		expect(calculer(p).participants.map((x) => x.total)).toEqual([12 - 6 + 10 + 10, -2]);
	});
	it("transmet l'ambiance, et une ambiance inconnue ne casse rien", () => {
		expect(versFeuille(modele(), 'x', 1).ambiance).toBeUndefined();
		const f = versFeuille(modele({ ambiance: 'futur' }), 'x', 1);
		expect(f.ambiance).toBe('futur');
		expect(lireFeuille(f)).toMatchObject({ ok: true });
		expect(lireFeuille({ ...f, ambiance: "x'] { }" })).toMatchObject({ ok: false });
	});
	it('en une seule manche, tout se compte ensemble', () => {
		const f = versFeuille(modele({ manches: 1, seuil: 50 }), 'x', 1);
		expect(f.final).toBeUndefined();
		expect(f.seuilFin).toBeUndefined();
		expect(lireFeuille(f)).toMatchObject({ ok: true });
	});
	it('départage par une catégorie, additionnée sur toutes les manches', () => {
		const f = versFeuille(
			modele({ departage: { categorie: 'plis', sens: 'plus-bas' }, categories: [cat('a'), cat('plis')] }),
			'x',
			1
		);
		const p = avec(
			{ ...creerPartie(f, participants('A', 'B'), { type: 'appareil' }, 1), manches: 2 },
			[0, 'A', 'a', 5], [0, 'A', 'plis', 1], [1, 'A', 'plis', 1],
			[0, 'B', 'a', 6], [1, 'B', 'plis', 1]
		);
		const r = calculer(p);
		expect(r.participants.map((x) => x.total)).toEqual([7, 7]);
		expect(r.classement[0]!.participant.id).toBe('B');
		expect(r.departage).toBe('plis');
	});
	it('désigne chaque réglage à corriger', () => {
		const e = verifierModele(
			modele({ nom: ' ', min: 4, max: 2, manches: 0, seuil: NaN, categories: [cat('c1', { nom: '', points: 0, finDePartie: true })] })
		);
		expect(e.map((x) => x.champ)).toEqual(['nom', 'max', 'manches', 'seuil', 'c1-nom', 'c1-points', 'c1-fin']);
	});
});
