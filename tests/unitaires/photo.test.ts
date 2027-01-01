import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { limitNotice } from '../../src/lib/domains/games/model/fields.ts';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { lineError, needsCheck, type ReadLine, readValue } from '../../src/lib/domains/match/model/photo-reading.ts';
import { parsePhotoSheet, parseReading, readingJsonSchema } from '../../src/lib/domains/match/model/photo-sheet.ts';
import { enterPhoto, readEntry, undo } from '../../src/lib/domains/match/model/play.ts';
import { parseMatch } from '../../src/lib/domains/match/model/schema.ts';
import { computeScores, entryKey } from '../../src/lib/domains/match/model/scoring.ts';
import { avec, jeu, partie } from './aides.ts';

const f = jeu('pixies');
const champ = (id: string) => f.fields.find((c) => c.id === id)!;
const [cartes, croix] = [champ('cartes'), champ('croix')];
const ligne = (...valeurs: number[]): ReadLine => ({
	read: true,
	doubt: '',
	items: valeurs.map((valeur, i) => ({ label: `carte ${i + 1}`, value: valeur, certain: true }))
});
const lecture = (champs: Record<string, ReadLine>) => ({ readable: true, problem: '', fields: champs });
const bonne = { cartes: ligne(1), spirales: ligne(), croix: ligne(), zone: ligne() };

describe('fusion des éléments', () => {
	test('le livret donne 40 points', () => {
		const lu: Record<string, ReadLine> = {
			cartes: ligne(1, 5, 7, 8),
			spirales: ligne(10, 5),
			croix: ligne(1, 1, 2),
			zone: ligne(1, 1, 1, 1)
		};
		const valeurs = Object.fromEntries(f.fields.map((c) => [c.id, readValue(c, lu[c.id]!)]));
		expect(valeurs).toEqual({ cartes: [1, 5, 7, 8], spirales: 15, croix: 4, zone: 4 });
		const p = enterPhoto(partie('pixies', 'A', 'B'), 0, 'A', valeurs);
		expect(computeScores(p).participants[0]!.rounds[0]!.score).toBe(40);
	});
	test('une ligne lue mais vide vaut zéro', () => {
		expect(readValue(croix, ligne())).toBe(0);
		expect(readValue(cartes, ligne())).toEqual([]);
		expect(needsCheck(ligne())).toBe(false);
	});
	test('les cartes sont rangées', () => {
		expect(readValue(cartes, ligne(8, 1, 5))).toEqual([1, 5, 8]);
	});
	test('une ligne non lue reste vide et se signale', () => {
		expect(readValue(croix, { ...ligne(), read: false })).toBeNull();
		expect(needsCheck({ ...ligne(), read: false })).toBe(true);
	});
	test('un doute se signale, même sans élément', () => {
		expect(needsCheck({ ...ligne(), doubt: 'Reflet sur la carte 3.' })).toBe(true);
		expect(needsCheck({ ...ligne(), items: [{ label: 'carte 3', value: 2, certain: false }] })).toBe(true);
	});
	test('un doublon ou une carte impossible bloque', () => {
		expect(lineError(cartes, ligne(5, 5))).toBe('5 est compté deux fois.');
		expect(lineError(cartes, ligne(10))).toBe('10 ne fait pas partie des valeurs possibles.');
		expect(lineError(cartes, ligne(1, 5))).toBeNull();
		expect(lineError(croix, ligne(1, 1))).toBeNull();
	});
});

describe('enregistrement', () => {
	const avant = avec(partie('pixies', 'A', 'B'), [0, 'A', 'croix', 9]);
	const p = enterPhoto(avant, 0, 'A', { cartes: [1], spirales: 2, croix: 0, zone: null });
	test('forme une seule action, marquée photo', () => {
		expect(p.log).toHaveLength(avant.log.length + 1);
		expect(p.log.at(-1)!.label).toBe('Photo de A, manche 1');
		expect(p.entries[entryKey(0, 'A', 'croix')]).toMatchObject({ v: 0, o: 'photo' });
		expect(parseMatch(p).ok).toBe(true);
	});
	test("s'annule d'un geste", () => {
		expect(readEntry(undo(p), 0, 'A', 'croix')).toBe(9);
		expect(readEntry(undo(p), 0, 'A', 'cartes')).toBeNull();
	});
	test('ne marque pas une case inchangée', () => {
		const q = enterPhoto(avant, 0, 'A', { cartes: [1], croix: 9 });
		expect(q.entries[entryKey(0, 'A', 'croix')]).toEqual(avant.entries[entryKey(0, 'A', 'croix')]);
	});
	test('une ligne non lue vide la saisie précédente', () => {
		expect(readEntry(enterPhoto(avant, 0, 'A', { croix: null }), 0, 'A', 'croix')).toBeNull();
	});
	test('ignore un joueur absent', () => {
		expect(enterPhoto(avant, 0, 'absent', { croix: 1 })).toBe(avant);
	});
});

describe('réponse de Claude', () => {
	test('accepte une réponse complète', () => {
		expect(parseReading(lecture(bonne), f)).toEqual({ ok: true, value: lecture(bonne) });
	});
	test('refuse une valeur négative, qui inverserait les croix', () => {
		expect(parseReading(lecture({ ...bonne, croix: ligne(-1) }), f).ok).toBe(false);
	});
	test('refuse un nombre à virgule, une ligne inconnue ou absente', () => {
		expect(parseReading(lecture({ ...bonne, croix: ligne(1.5) }), f).ok).toBe(false);
		expect(parseReading(lecture({ ...bonne, intrus: ligne() }), f).ok).toBe(false);
		const { zone: _, ...sansZone } = bonne;
		expect(parseReading(lecture(sansZone), f).ok).toBe(false);
	});
	test('raccourcit une phrase trop longue sans perdre la lecture', () => {
		const r = parseReading(lecture({ ...bonne, croix: { ...ligne(2), doubt: 'a'.repeat(500) } }), f);
		if (!r.ok) throw new Error(r.message);
		expect(r.value.fields.croix!.doubt).toBe('a'.repeat(199) + '…');
		expect(r.value.fields.croix!.items).toEqual(ligne(2).items);
	});
	test('laisse corriger un doublon', () => {
		expect(parseReading(lecture({ ...bonne, cartes: ligne(5, 5) }), f).ok).toBe(true);
	});
	test('le schéma ferme chaque objet', () => {
		const s = readingJsonSchema(f) as { properties: { fields: { required: string[] } } };
		expect(s).toMatchObject({ type: 'object', additionalProperties: false, required: ['readable', 'problem', 'fields'] });
		expect(s.properties.fields.required).toEqual(['cartes', 'spirales', 'croix', 'zone']);
	});
});

describe('fiches', () => {
	const dossier = join(import.meta.dirname, '../../src/lib/domains/games/catalog');
	const pixies = () => JSON.parse(readFileSync(join(dossier, 'pixies/photo.json'), 'utf8'));
	test('chaque fiche fournie est valide', () => {
		const fichiers = readdirSync(dossier).filter((id) => existsSync(join(dossier, id, 'photo.json')));
		expect(fichiers).toContain('pixies');
		for (const id of fichiers) {
			const r = parsePhotoSheet(JSON.parse(readFileSync(join(dossier, id, 'photo.json'), 'utf8')), jeu(id));
			expect(r, id).toMatchObject({ ok: true, value: { game: id } });
		}
	});
	test('refuse un champ oublié, inconnu, ou un autre jeu', () => {
		const { zone: _, ...champs } = pixies().fields;
		expect(parsePhotoSheet({ ...pixies(), fields: champs }, f).ok).toBe(false);
		expect(parsePhotoSheet({ ...pixies(), fields: { ...pixies().fields, intrus: 'x' } }, f).ok).toBe(false);
		expect(parsePhotoSheet({ ...pixies(), game: 'uno' }, f).ok).toBe(false);
	});
	test('refuse une feuille dont un champ ne sait pas se lire', () => {
		const autre: Sheet = {
			...f,
			fields: f.fields.map((c) => (c.id === 'croix' ? { id: 'croix', label: 'Croix', type: 'check', points: 1 } : c))
		};
		expect(parsePhotoSheet(pixies(), autre).ok).toBe(false);
	});
});

test('une valeur hors limites se remarque, sans bloquer', () => {
	expect(limitNotice(croix, 3)).toBe('');
	expect(limitNotice(croix, null)).toBe('');
	expect(limitNotice(croix, 100)).toBe('Inhabituel : le maximum est 99.');
	expect(limitNotice(champ('zone'), 1)).toBe('Inhabituel : 1 ne fait pas partie des valeurs prévues.');
});
