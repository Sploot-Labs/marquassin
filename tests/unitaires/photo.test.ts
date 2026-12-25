import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { calculer, cle } from '../../src/lib/moteur/calcul.ts';
import { lireFiche, lireReponse, schemaReponse } from '../../src/lib/moteur/fiche.ts';
import { annuler, lireSaisie, saisirPhoto } from '../../src/lib/moteur/partie.ts';
import { aVerifier, erreurLigne, valeurLue, type LigneLue } from '../../src/lib/moteur/photo.ts';
import { lirePartie } from '../../src/lib/moteur/schema.ts';
import { avisLimites } from '../../src/lib/moteur/textes.ts';
import type { Feuille } from '../../src/lib/moteur/types.ts';
import { avec, jeu, partie } from './aides.ts';

const f = jeu('pixies');
const champ = (id: string) => f.champs.find((c) => c.id === id)!;
const [cartes, croix] = [champ('cartes'), champ('croix')];
const ligne = (...valeurs: number[]): LigneLue => ({
	lu: true,
	doute: '',
	elements: valeurs.map((valeur, i) => ({ libelle: `carte ${i + 1}`, valeur, sur: true }))
});
const lecture = (champs: Record<string, LigneLue>) => ({ lisible: true, probleme: '', champs });
const bonne = { cartes: ligne(1), spirales: ligne(), croix: ligne(), zone: ligne() };

describe('fusion des éléments', () => {
	test('le livret donne 40 points', () => {
		const lu: Record<string, LigneLue> = {
			cartes: ligne(1, 5, 7, 8),
			spirales: ligne(10, 5),
			croix: ligne(1, 1, 2),
			zone: ligne(1, 1, 1, 1)
		};
		const valeurs = Object.fromEntries(f.champs.map((c) => [c.id, valeurLue(c, lu[c.id]!)]));
		expect(valeurs).toEqual({ cartes: [1, 5, 7, 8], spirales: 15, croix: 4, zone: 4 });
		const p = saisirPhoto(partie('pixies', 'A', 'B'), 0, 'A', valeurs);
		expect(calculer(p).participants[0]!.manches[0]!.score).toBe(40);
	});
	test('une ligne lue mais vide vaut zéro', () => {
		expect(valeurLue(croix, ligne())).toBe(0);
		expect(valeurLue(cartes, ligne())).toEqual([]);
		expect(aVerifier(ligne())).toBe(false);
	});
	test('les cartes sont rangées', () => {
		expect(valeurLue(cartes, ligne(8, 1, 5))).toEqual([1, 5, 8]);
	});
	test('une ligne non lue reste vide et se signale', () => {
		expect(valeurLue(croix, { ...ligne(), lu: false })).toBeNull();
		expect(aVerifier({ ...ligne(), lu: false })).toBe(true);
	});
	test('un doute se signale, même sans élément', () => {
		expect(aVerifier({ ...ligne(), doute: 'Reflet sur la carte 3.' })).toBe(true);
		expect(aVerifier({ ...ligne(), elements: [{ libelle: 'carte 3', valeur: 2, sur: false }] })).toBe(true);
	});
	test('un doublon ou une carte impossible bloque', () => {
		expect(erreurLigne(cartes, ligne(5, 5))).toBe('5 est compté deux fois.');
		expect(erreurLigne(cartes, ligne(10))).toBe('10 ne fait pas partie des valeurs possibles.');
		expect(erreurLigne(cartes, ligne(1, 5))).toBeNull();
		expect(erreurLigne(croix, ligne(1, 1))).toBeNull();
	});
});

describe('enregistrement', () => {
	const avant = avec(partie('pixies', 'A', 'B'), [0, 'A', 'croix', 9]);
	const p = saisirPhoto(avant, 0, 'A', { cartes: [1], spirales: 2, croix: 0, zone: null });
	test('forme une seule action, marquée photo', () => {
		expect(p.journal).toHaveLength(avant.journal.length + 1);
		expect(p.journal.at(-1)!.libelle).toBe('Photo de A, manche 1');
		expect(p.saisies[cle(0, 'A', 'croix')]).toMatchObject({ v: 0, o: 'photo' });
		expect(lirePartie(p).ok).toBe(true);
	});
	test("s'annule d'un geste", () => {
		expect(lireSaisie(annuler(p), 0, 'A', 'croix')).toBe(9);
		expect(lireSaisie(annuler(p), 0, 'A', 'cartes')).toBeNull();
	});
	test('ne marque pas une case inchangée', () => {
		const q = saisirPhoto(avant, 0, 'A', { cartes: [1], croix: 9 });
		expect(q.saisies[cle(0, 'A', 'croix')]).toEqual(avant.saisies[cle(0, 'A', 'croix')]);
	});
	test('une ligne non lue vide la saisie précédente', () => {
		expect(lireSaisie(saisirPhoto(avant, 0, 'A', { croix: null }), 0, 'A', 'croix')).toBeNull();
	});
	test('ignore un joueur absent', () => {
		expect(saisirPhoto(avant, 0, 'absent', { croix: 1 })).toBe(avant);
	});
});

describe('réponse de Claude', () => {
	test('accepte une réponse complète', () => {
		expect(lireReponse(lecture(bonne), f)).toEqual({ ok: true, valeur: lecture(bonne) });
	});
	test('refuse une valeur négative, qui inverserait les croix', () => {
		expect(lireReponse(lecture({ ...bonne, croix: ligne(-1) }), f).ok).toBe(false);
	});
	test('refuse un nombre à virgule, une ligne inconnue ou absente', () => {
		expect(lireReponse(lecture({ ...bonne, croix: ligne(1.5) }), f).ok).toBe(false);
		expect(lireReponse(lecture({ ...bonne, intrus: ligne() }), f).ok).toBe(false);
		const { zone: _, ...sansZone } = bonne;
		expect(lireReponse(lecture(sansZone), f).ok).toBe(false);
	});
	test('raccourcit une phrase trop longue sans perdre la lecture', () => {
		const r = lireReponse(lecture({ ...bonne, croix: { ...ligne(2), doute: 'a'.repeat(500) } }), f);
		if (!r.ok) throw new Error(r.message);
		expect(r.valeur.champs.croix!.doute).toBe('a'.repeat(199) + '…');
		expect(r.valeur.champs.croix!.elements).toEqual(ligne(2).elements);
	});
	test('laisse corriger un doublon', () => {
		expect(lireReponse(lecture({ ...bonne, cartes: ligne(5, 5) }), f).ok).toBe(true);
	});
	test('le schéma ferme chaque objet', () => {
		const s = schemaReponse(f) as { properties: { champs: { required: string[] } } };
		expect(s).toMatchObject({ type: 'object', additionalProperties: false, required: ['lisible', 'probleme', 'champs'] });
		expect(s.properties.champs.required).toEqual(['cartes', 'spirales', 'croix', 'zone']);
	});
});

describe('fiches', () => {
	const dossier = join(import.meta.dirname, '../../src/lib/photos');
	const pixies = () => JSON.parse(readFileSync(join(dossier, 'pixies.json'), 'utf8'));
	test('chaque fiche fournie est valide', () => {
		const fichiers = readdirSync(dossier);
		expect(fichiers).toContain('pixies.json');
		for (const x of fichiers) {
			const id = x.replace('.json', '');
			const r = lireFiche(JSON.parse(readFileSync(join(dossier, x), 'utf8')), jeu(id));
			expect(r, x).toMatchObject({ ok: true, valeur: { jeu: id } });
		}
	});
	test('refuse un champ oublié, inconnu, ou un autre jeu', () => {
		const { zone: _, ...champs } = pixies().champs;
		expect(lireFiche({ ...pixies(), champs }, f).ok).toBe(false);
		expect(lireFiche({ ...pixies(), champs: { ...pixies().champs, intrus: 'x' } }, f).ok).toBe(false);
		expect(lireFiche({ ...pixies(), jeu: 'uno' }, f).ok).toBe(false);
	});
	test('refuse une feuille dont un champ ne sait pas se lire', () => {
		const autre: Feuille = {
			...f,
			champs: f.champs.map((c) => (c.id === 'croix' ? { id: 'croix', libelle: 'Croix', type: 'case', points: 1 } : c))
		};
		expect(lireFiche(pixies(), autre).ok).toBe(false);
	});
});

test('une valeur hors limites se remarque, sans bloquer', () => {
	expect(avisLimites(croix, 3)).toBe('');
	expect(avisLimites(croix, null)).toBe('');
	expect(avisLimites(croix, 100)).toBe('Inhabituel : le maximum est 99.');
	expect(avisLimites(champ('zone'), 1)).toBe('Inhabituel : 1 ne fait pas partie des valeurs prévues.');
});
