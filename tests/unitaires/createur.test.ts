import { describe, expect, it } from 'vitest';
import { checkModel, emptyModel, toSheet } from '../../src/lib/domains/games/model/sheet-editor.ts';
import { parseSheet } from '../../src/lib/domains/games/model/sheet-schema.ts';
import type { EditorModel } from '../../src/lib/domains/games/model/sheet.ts';
import { createMatch } from '../../src/lib/domains/match/model/play.ts';
import { computeScores } from '../../src/lib/domains/match/model/scoring.ts';
import { avec, participants } from './aides.ts';

const cat = (id: string, x = {}) => ({ id, name: id, type: 'number' as const, points: 1, negative: false, endOfMatch: false, ...x });
const modele = (x: Partial<EditorModel> = {}): EditorModel => ({
	...emptyModel(),
	name: 'Test',
	categories: [
		cat('plis', { type: 'counter', points: 3 }),
		cat('fautes', { negative: true, points: 2 }),
		cat('bonus', { type: 'bonus', points: 10 }),
		cat('tresor', { endOfMatch: true, points: 5 })
	],
	...x
});

describe('créateur de feuille', () => {
	it('produit une feuille valide, avec multiplicateurs, malus, bonus et fin de partie', () => {
		const l = parseSheet(toSheet(modele(), 'x', 1));
		expect(l).toMatchObject({ ok: true });
		if (!l.ok) return;
		const p = avec(
			createMatch(l.value, participants('A', 'B'), { type: 'device' }, 1),
			[0, 'A', 'plis', 4],
			[0, 'A', 'fautes', 3],
			[0, 'A', 'bonus', true],
			['F', 'A', 'tresor', 2],
			[0, 'B', 'fautes', 1]
		);
		expect(computeScores(p).participants.map((x) => x.total)).toEqual([12 - 6 + 10 + 10, -2]);
	});
	it("transmet l'ambiance, et une ambiance inconnue ne casse rien", () => {
		expect(toSheet(modele(), 'x', 1).theme).toBeUndefined();
		const f = toSheet(modele({ theme: 'futur' }), 'x', 1);
		expect(f.theme).toBe('futur');
		expect(parseSheet(f)).toMatchObject({ ok: true });
		expect(parseSheet({ ...f, theme: "x'] { }" })).toMatchObject({ ok: false });
	});
	it('en une seule manche, tout se compte ensemble', () => {
		const f = toSheet(modele({ rounds: 1, threshold: 50 }), 'x', 1);
		expect(f.final).toBeUndefined();
		expect(f.endThreshold).toBeUndefined();
		expect(parseSheet(f)).toMatchObject({ ok: true });
	});
	it('départage par une catégorie, additionnée sur toutes les manches', () => {
		const f = toSheet(
			modele({ tieBreak: { category: 'plis', direction: 'lowest' }, categories: [cat('a'), cat('plis')] }),
			'x',
			1
		);
		const p = avec(
			{ ...createMatch(f, participants('A', 'B'), { type: 'device' }, 1), rounds: 2 },
			[0, 'A', 'a', 5], [0, 'A', 'plis', 1], [1, 'A', 'plis', 1],
			[0, 'B', 'a', 6], [1, 'B', 'plis', 1]
		);
		const r = computeScores(p);
		expect(r.participants.map((x) => x.total)).toEqual([7, 7]);
		expect(r.ranking[0]!.participant.id).toBe('B');
		expect(r.tieBreak).toBe('plis');
	});
	it('désigne chaque réglage à corriger', () => {
		const e = checkModel(
			modele({ name: ' ', min: 4, max: 2, rounds: 0, threshold: NaN, categories: [cat('c1', { name: '', points: 0, endOfMatch: true })] })
		);
		expect(e.map((x) => x.field)).toEqual(['name', 'max', 'rounds', 'threshold', 'c1-nom', 'c1-points', 'c1-fin']);
	});
});
