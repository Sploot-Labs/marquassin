import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { avec, exemples, jeu, jouerExemple, partie, participants } from './aides.ts';
import { parseSheet } from '../../src/lib/domains/games/model/sheet-schema.ts';
import type { Expr, Sheet, Value } from '../../src/lib/domains/games/model/sheet.ts';
import { createMatch, nextStep } from '../../src/lib/domains/match/model/play.ts';
import { computeScores } from '../../src/lib/domains/match/model/scoring.ts';
import { resultSentence } from '../../src/lib/domains/match/model/text.ts';

describe('exemples de chaque jeu', () => {
	for (const [id, cas] of Object.entries(exemples()))
		for (const ex of cas)
			it(`${id} : ${ex.nom}`, () => {
				const r = jouerExemple(id, ex);
				expect(r.totaux).toEqual(ex.totaux);
				if (ex.gagnants) expect(r.gagnants).toEqual(ex.gagnants);
			});
	it('une victoire désignée passe devant les points et clôt la partie', () => {
		const p = avec(partie('7-wonders-duel', 'Zoé', 'Max'), [0, 'Zoé', 'bleues', 30], [0, 'Max', 'militaire-immediate', true]);
		const r = computeScores(p);
		expect(r.endReached).toBe(true);
		expect(r.emptyCells).toBe(0);
		expect(r.ranking[0]?.participant.nom).toBe('Max');
		expect(resultSentence(p, r)).toBe('Victoire de Max : suprématie militaire.');
	});
	it('tous les fichiers de jeu sont valides et ont un exemple', () => {
		const ids = readdirSync(join(import.meta.dirname, '../../src/lib/jeux'))
			.filter((f) => f.endsWith('.json'))
			.map((f) => f.slice(0, -5));
		const connus = exemples();
		for (const id of ids) {
			expect(parseSheet(jeu(id)), id).toMatchObject({ ok: true });
			expect(connus[id]?.length, id).toBeGreaterThan(0);
		}
	});
});

describe('cases vides', () => {
	it('un bonus de majorité attend la saisie', () => {
		const r = computeScores(partie('cascadia', 'A', 'B', 'C'));
		expect(r.participants[0]!.rounds[0]!.computations['bonus-montagnes']).toBeNull();
	});
	it('distingue vide et zéro', () => {
		const p = partie('feuille-libre', 'A', 'B');
		expect(computeScores(p).participants[0]!.total).toBeNull();
		const zero = avec(p, [0, 'A', 'points', 0]);
		expect(computeScores(zero).participants[0]!.total).toBe(0);
		expect(computeScores(zero).emptyCells).toBe(1);
	});
	it('un participant sans score passe après un score négatif et ne gagne pas', () => {
		const r = computeScores(avec(partie('feuille-libre', 'A', 'B'), [0, 'B', 'points', -30]));
		expect(r.ranking.map((x) => x.participant.id)).toEqual(['B', 'A']);
		expect(r.ranking[1]!.winner).toBe(false);
	});
	it('compte un score partiel et signale ce qui manque', () => {
		const r = computeScores(avec(partie('pixies', 'A', 'B'), [0, 'A', 'cartes', [9, 8]]));
		expect(r.participants[0]!.rounds[0]).toMatchObject({
			score: 17,
			missing: ['spirales', 'croix', 'zone']
		});
	});
	it('effacer une case la rend vide, pas nulle', () => {
		const p = avec(partie('feuille-libre', 'A', 'B'), [0, 'A', 'points', 4], [0, 'A', 'points', null]);
		expect(computeScores(p).participants[0]!.total).toBeNull();
	});
	it("aucun gagnant tant que rien n'est saisi", () => {
		expect(computeScores(partie('pixies', 'A', 'B')).ranking.some((x) => x.winner)).toBe(false);
	});
});

describe('classement', () => {
	it('donne le même rang aux ex aequo et saute le suivant', () => {
		const p = avec(
			partie('feuille-libre', 'A', 'B', 'C', 'D'),
			[0, 'A', 'points', 5],
			[0, 'B', 'points', 9],
			[0, 'C', 'points', 5],
			[0, 'D', 'points', 1]
		);
		expect(computeScores(p).ranking.map((x) => [x.participant.id, x.rank, x.tied])).toEqual([
			['B', 1, false],
			['A', 2, true],
			['C', 2, true],
			['D', 4, false]
		]);
	});
	it('nomme le critère qui a départagé, et partage si tout est égal', () => {
		const base = avec(
			partie('7-wonders', 'A', 'B', 'C'),
			[0, 'A', 'pieces', 4],
			[0, 'B', 'pieces', 3],
			[0, 'C', 'pieces', 0]
		);
		expect(computeScores(base).tieBreak).toBe('Trésor');
		const egal = computeScores(avec(base, [0, 'B', 'pieces', 4]));
		expect(egal.tieBreak).toBeNull();
		expect(egal.ranking.filter((x) => x.winner)).toHaveLength(2);
	});
	it('ignore un participant retiré, y compris dans les comparaisons', () => {
		const p = avec(
			partie('skyjo', 'A', 'B', 'C'),
			[0, 'A', 'points', 10],
			[0, 'A', 'termine', true],
			[0, 'B', 'points', 2],
			[0, 'C', 'points', 20]
		);
		expect(computeScores(p).participants[0]!.total).toBe(20);
		p.participants[1]!.retire = true;
		const r = computeScores(p);
		expect(r.participants[0]!.total).toBe(10);
		expect(r.ranking).toHaveLength(2);
	});
});

describe('fin de partie', () => {
	it('Skyjo : quand une manche complète atteint 100', () => {
		const p = avec(partie('skyjo', 'A', 'B'), [0, 'A', 'points', 101]);
		expect(computeScores(p).endReached).toBe(false);
		expect(computeScores(avec(p, [0, 'B', 'points', 3])).endReached).toBe(true);
	});
	it('Pixies : après la troisième manche complète', () => {
		const p = partie('pixies', 'A', 'B');
		p.position.participant = 'B';
		expect(nextStep(p)).toEqual({ type: 'nouvelle-manche', participant: 'A' });
		expect(nextStep({ ...p, manches: 3, position: { ...p.position, manche: 2 } })).toEqual({
			type: 'terminer'
		});
	});
	it('8 joueurs à Skull King : 8 cartes au plus', () => {
		const p = { ...partie('skull-king', ...'ABCDEFGH'), manches: 10 };
		expect(computeScores(p).participants[0]!.rounds[9]!.computations.cartes).toBe(8);
	});
});

describe('opérations', () => {
	const f = (score: Expr, final?: Expr): Sheet => ({
		...jeu('feuille-libre'),
		champs: [
			{ id: 'a', type: 'nombre', libelle: 'A' },
			{ id: 'b', type: 'nombre', libelle: 'B' },
			{ id: 'z', type: 'nombre', libelle: 'Z', portee: 'partie' }
		],
		score,
		final
	});
	const score = (e: Expr, a: number | null, b: number | null) =>
		computeScores(
			avec(
				createMatch(f(e), participants('A', 'B'), { type: 'appareil' }, 1),
				[0, 'A', 'a', a],
				[0, 'A', 'b', b]
			)
		).participants[0]!.rounds[0]!.score;
	it.each<[Expr, number | null, number | null, number | null]>([
		[{ somme: ['a', 'b'] }, 2, null, 2],
		[{ produit: ['a', 'b'] }, 2, null, null],
		[{ produit: ['a', 'b'] }, -2, 3, -6],
		[{ oppose: 'a' }, 0, null, 0],
		[{ difference: ['a', 'b'] }, 2, 5, -3],
		[{ absolu: 'a' }, -4, null, 4],
		[{ quotient: ['a', 'b'] }, 7, 2, 3],
		[{ quotient: ['a', 'b'] }, 7, 0, null],
		[{ min: ['a', 'b'] }, 7, 2, 2],
		[{ max: ['a', 'b'] }, 7, null, null],
		[{ siVide: ['b', 9] }, 1, null, 9],
		[{ table: { valeur: 'a', points: [0, 1, 4] } }, 8, null, 4],
		[{ table: { valeur: 'a', points: [0, 1, 4] } }, -1, null, 0],
		[{ paliers: { valeur: 'a', seuils: [[10, 5], [20, 9]] } }, 19, null, 5],
		[{ paliers: { valeur: 'a', seuils: [[10, 5], [20, 9]] } }, 9, null, 0],
		[{ si: { ou: [{ compare: ['a', '>', 0] }, { compare: ['b', '>', 0] }] }, alors: 1, sinon: 0 }, 1, null, 1],
		[{ si: { non: { compare: ['a', '=', 1] } }, alors: 1, sinon: 0 }, 1, null, 0],
		[{ si: { compare: ['b', '=', 1] }, alors: 1, sinon: 0 }, 1, null, null]
	])('%j avec a=%s, b=%s donne %s', (e, a, b, attendu) => {
		expect(score(e, a, b)).toBe(attendu);
	});
	it('ajoute les points de fin de partie au total', () => {
		const p = avec(
			createMatch(f('a', { produit: ['z', 2] }), participants('A'), { type: 'appareil' }, 1),
			[0, 'A', 'a', 10],
			['F', 'A', 'z', -3]
		);
		expect(computeScores(p).participants[0]!.total).toBe(4);
	});
});

describe('schéma', () => {
	const base = jeu('pixies');
	it.each<[string, unknown]>([
		['champ inconnu dans le calcul', { ...base, score: 'absent' }],
		['propriété inconnue', { ...base, script: 'alert(1)' }],
		['opération inconnue', { ...base, score: { eval: '1+1' } }],
		['nombre infini', { ...base, score: Infinity }],
		['identifiant en double', { ...base, champs: [base.champs[0], base.champs[0]] }],
		['minimum supérieur au maximum', { ...base, joueurs: { min: 5, max: 2 } }],
		['lien javascript', { ...base, source: { titre: 'x', url: 'javascript:alert(1)', consulteLe: '' } }],
		['texte', 'bonjour'],
		['rien', null]
	])('refuse : %s', (_, d) => {
		expect(parseSheet(d).ok).toBe(false);
	});
	it('refuse un calcul trop profond sans planter', () => {
		let e: unknown = 1;
		for (let i = 0; i < 5000; i++) e = { oppose: e };
		expect(parseSheet({ ...base, score: e }).ok).toBe(false);
	});
	it('refuse un calcul trop large', () => {
		const large = { somme: Array(40).fill({ somme: Array(40).fill(1) }) };
		expect(parseSheet({ ...base, score: large }).ok).toBe(false);
	});
	it("un calcul ne peut pas se citer lui-même", () => {
		const calculs = [{ id: 'x', libelle: 'X', valeur: 'x' }];
		expect(parseSheet({ ...base, calculs, score: 'x' }).ok).toBe(false);
	});
});
