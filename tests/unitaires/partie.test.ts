import { describe, expect, it } from 'vitest';
import { avec, jeu, partie } from './aides.ts';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { mergeMatch } from '../../src/lib/domains/match/model/merge.ts';
import {
	addAndOpenRound,
	addRound,
	allRounds,
	changeNote,
	changeParticipants,
	changeShare,
	enterValue,
	finishMatch,
	moveTo,
	openRound,
	putFirst,
	redo,
	removeRound,
	reopenMatch,
	replayMatch,
	showChange,
	undo
} from '../../src/lib/domains/match/model/play.ts';
import { parseMatch } from '../../src/lib/domains/match/model/schema.ts';
import { computeScores } from '../../src/lib/domains/match/model/scoring.ts';
import { matchCsv, matchSummary, resultSentence } from '../../src/lib/domains/match/model/text.ts';
import { computeStatistics, league, rankPoints } from '../../src/lib/domains/stats/model/stats.ts';
import { toFrench } from '../../src/lib/shared/documents/convert.ts';
import { FormatTooRecent, migrate } from '../../src/lib/shared/documents/migrations.ts';
import { upgradeAny } from '../../src/lib/shared/documents/read.ts';
import { mergeDocument } from '../../src/lib/shared/model/merge.ts';

const contenu = ({ entries: saisies, participants, rounds: manches, note, status: statut }: Match) => ({
	entries: Object.fromEntries(
		Object.entries(saisies)
			.filter(([, s]) => s.v !== null)
			.map(([k, s]) => [k, s.v])
	),
	participants,
	rounds: manches,
	note,
	status: statut
});

describe('annuler et rétablir', () => {
	it('revient en arrière puis en avant sur chaque type d’action', () => {
		const etats: Match[] = [partie('feuille-libre', 'A', 'B')];
		const faire = (f: (p: Match) => Match) => etats.push(f(etats.at(-1)!));
		faire((p) => enterValue(p, 0, 'A', 'points', 12));
		faire((p) => enterValue(p, 0, 'A', 'points', null));
		faire(addRound);
		faire((p) => enterValue(p, 1, 'B', 'points', -3));
		faire(removeRound);
		faire((p) => changeNote(p, 'Belle partie', 'n1'));
		faire((p) =>
			changeParticipants(p, p.participants.map((x) => ({ ...x, removed: x.id === 'B' })), 'Retrait')
		);
		faire(finishMatch);
		faire(reopenMatch);
		let p = etats.at(-1)!;
		for (const attendu of etats.slice(0, -1).reverse()) {
			p = undo(p);
			expect(contenu(p)).toEqual(contenu(attendu));
		}
		expect(undo(p)).toBe(p);
		for (const attendu of etats.slice(1)) {
			p = redo(p);
			expect(contenu(p)).toEqual(contenu(attendu));
		}
		expect(redo(p)).toBe(p);
	});
	it('réunit la frappe de plusieurs chiffres', () => {
		let p = partie('feuille-libre', 'A');
		p = enterValue(p, 0, 'A', 'points', 1, 'pave');
		p = enterValue(p, 0, 'A', 'points', 12, 'pave');
		expect(p.log).toHaveLength(1);
		expect(contenu(undo(p)).entries).toEqual({});
	});
	it('une nouvelle saisie efface les actions à rétablir', () => {
		let p = undo(avec(partie('feuille-libre', 'A'), [0, 'A', 'points', 1]));
		p = enterValue(p, 0, 'A', 'points', 2);
		expect(p.redo).toEqual([]);
	});
	it('une case exclusive se déplace et s’annule d’un geste', () => {
		const p = avec(partie('skyjo', 'A', 'B'), [0, 'A', 'termine', true], [0, 'B', 'termine', true]);
		expect(contenu(p).entries).toEqual({ '0|A|termine': false, '0|B|termine': true });
		expect(contenu(undo(p)).entries).toEqual({ '0|A|termine': true });
	});
	it('ne dépasse pas le nombre de manches de la feuille', () => {
		let p = partie('pixies', 'A', 'B');
		for (let i = 0; i < 6; i++) p = addRound(p);
		expect(p.rounds).toBe(3);
	});
});

describe('feuille figée', () => {
	it('modifier la feuille ne change pas une partie commencée', () => {
		const f = jeu('pixies');
		const p = partie('pixies', 'A', 'B');
		f.score = 0;
		expect(p.sheet.score).not.toBe(0);
	});
	it('rejouer garde les participants actifs et repart à vide', () => {
		const p = avec(partie('pixies', 'A', 'B', 'C'), [0, 'A', 'croix', 1]);
		p.participants[2]!.removed = true;
		const n = replayMatch(p);
		expect(n.participants.map((x) => x.id)).toEqual(['A', 'B']);
		expect(n.entries).toEqual({});
		expect(n.id).not.toBe(p.id);
	});
	it("fait commencer un joueur sans changer l'ordre de la table, et s'annule", () => {
		const p = partie('pixies', 'A', 'B', 'C', 'D');
		p.participants[1]!.removed = true;
		const n = putFirst(p, 'C');
		expect(n.participants.map((x) => x.id)).toEqual(['C', 'D', 'A', 'B']);
		expect(n.position.participant).toBe('C');
		expect(undo(n).participants).toEqual(p.participants);
		/* Déjà en tête : rien à annuler. */
		expect(putFirst(p, 'A').log).toEqual([]);
		expect(putFirst(p, 'B')).toBe(p);
		expect(putFirst(p, 'inconnu')).toBe(p);
	});
});

describe('fusion de deux appareils', () => {
	const base = avec(partie('feuille-libre', 'A', 'B'), [0, 'A', 'points', 1]);
	const t = base.updatedAt;
	const a = enterValue(enterValue(base, 0, 'A', 'points', 5, undefined, t + 10), 1, 'A', 'points', 7, undefined, t + 11);
	const b = changeNote(enterValue(base, 0, 'A', 'points', 6, undefined, t + 20), 'Note', 'n', t + 21);

	it('garde les cases des deux côtés, la dernière saisie l’emporte', () => {
		const f = mergeMatch(a, b);
		expect(contenu(f)).toMatchObject({ entries: { '0|A|points': 6, '1|A|points': 7 }, note: 'Note' });
	});
	it('la valeur écartée reste dans le journal', () => {
		const valeurs = mergeMatch(a, b).log.flatMap((x) => x.changes.map((c) => c.after));
		expect(valeurs).toEqual(expect.arrayContaining([5, 6, 7]));
	});
	it('ne dépend ni de l’ordre ni des répétitions', () => {
		const f = mergeMatch(a, b);
		expect(mergeMatch(b, a)).toEqual(f);
		expect(mergeMatch(f, a)).toEqual(f);
		expect(mergeMatch(f, f)).toEqual(f);
	});
	it('à la même milliseconde, les deux appareils choisissent pareil', () => {
		const x = enterValue(base, 0, 'B', 'points', 1, undefined, t + 50);
		const y = enterValue(base, 0, 'B', 'points', 2, undefined, t + 50);
		expect(mergeMatch(x, y).entries).toEqual(mergeMatch(y, x).entries);
	});
	it('une annulation se propage', () => {
		const annulee = undo(a, t + 30);
		const f = mergeMatch(a, annulee);
		expect(contenu(f).entries).toEqual({ '0|A|points': 5 });
		expect(f.redo).toHaveLength(1);
	});
	it('une suppression l’emporte sur une modification', () => {
		const s = { ...a, deletedAt: t + 5 };
		expect(mergeMatch(s, b).deletedAt).toBe(t + 5);
		expect(mergeDocument({ id: 'x', updatedAt: 9 }, { id: 'x', updatedAt: 1, deletedAt: 1 }).deletedAt).toBe(1);
	});
	it('un changement de partage récent est gardé', () => {
		const g = changeShare(a, { type: 'group', id: 'g' }, t + 99);
		expect(mergeMatch(b, g).share).toEqual({ type: 'group', id: 'g' });
	});
});

describe('format et migrations', () => {
	it('une partie au format 1 se relit à l’identique', async () => {
		const { default: fige } = await import('./partie-format-1.json', { with: { type: 'json' } });
		const r = parseMatch(upgradeAny('match', structuredClone(fige)));
		expect(r.ok && toFrench('partie', { ...r.value })).toEqual(fige);
		if (r.ok) expect(computeScores(r.value).participants.map((x) => x.total)).toEqual([40, -1]);
	});
	it('enchaîne les migrations sans toucher à l’original', () => {
		const m = { 1: (d: object) => ({ ...d, b: 1 }), 2: (d: object) => ({ ...d, c: 2 }) };
		const original = { format: 1, a: 0 };
		expect(migrate(original, m, 3)).toEqual({ format: 3, a: 0, b: 1, c: 2 });
		expect(original).toEqual({ format: 1, a: 0 });
	});
	it('refuse un format inconnu au lieu de l’abîmer', () => {
		expect(() => migrate({ format: 9 }, {}, 1)).toThrow(FormatTooRecent);
		expect(() => migrate({ format: 1 }, {}, 2)).toThrow('Migration manquante');
	});
	it('toute partie produite par le moteur est valide pour le schéma', () => {
		let p = avec(partie('skyjo', 'A', 'B'), [0, 'A', 'points', -2], [0, 'A', 'termine', true]);
		p = finishMatch(changeNote(undo(p), 'x', 'n'));
		expect(parseMatch(JSON.parse(JSON.stringify(p)))).toMatchObject({ ok: true });
	});
	it('refuse une clé de saisie étrange', () => {
		const p = JSON.parse(JSON.stringify(partie('skyjo', 'A')));
		p.entries['constructor'] = { v: 1, t: 1 };
		const r = parseMatch(p);
		expect(r.ok && Object.keys(r.value.entries)).toEqual([]);
		p.entries['n importe quoi'] = { v: 1, t: 1 };
		expect(parseMatch(p).ok).toBe(false);
	});
});

const finie = (id: string, scores: Record<string, number>, t = 5000) => {
	let p = partie(id, ...Object.keys(scores));
	for (const [qui, n] of Object.entries(scores)) p = avec(p, [0, qui, 'points', n]);
	return finishMatch(p, t);
};

describe('statistiques', () => {
	it('points de place indépendants du nombre de joueurs, ex aequo partagés', () => {
		const { ranking: classement } = computeScores(finie('feuille-libre', { A: 9, B: 9, C: 1 }));
		expect(classement.map((r) => rankPoints(r, classement))).toEqual([0.75, 0.75, 0]);
	});
	it('records selon le sens du jeu, parties en cours et supprimées exclues', () => {
		const s = computeStatistics([
			finie('feuille-libre', { A: 10, B: 4 }),
			finie('feuille-libre', { A: 2, B: 12 }),
			finie('feuille-libre-bas', { A: 7, B: 3 }),
			{ ...finie('feuille-libre', { A: 999 }), deletedAt: 1 },
			avec(partie('feuille-libre', 'A'), [0, 'A', 'points', 500])
		]);
		expect(s.matches).toBe(3);
		expect(s.games.map((j) => [j.id, j.record?.score, j.average])).toEqual([
			['feuille-libre', 12, 7],
			['feuille-libre-bas', 3, 5]
		]);
		expect(s.players.find((j) => j.name === 'B')).toMatchObject({ victories: 2, matches: 3, place: 67 });
	});
	it('ligue : seulement les jeux communs, records comparés dans le bon sens', () => {
		const l = league([
			{ id: 'g1', matches: [finie('feuille-libre-bas', { A: 7, B: 3 }), finie('feuille-libre', { A: 1, B: 2 })] },
			{ id: 'g2', matches: [finie('feuille-libre-bas', { C: 5, D: 6 })] }
		]);
		expect(l.games.map((j) => j.id)).toEqual(['feuille-libre-bas']);
		expect(l.ranking).toEqual([
			{ group: 'g1', place: 100, games: 1, rank: 1 },
			{ group: 'g2', place: 0, games: 1, rank: 2 }
		]);
	});
});

describe('rounds on screen', () => {
	const libre = () => partie('feuille-libre', 'A', 'B');
	it('shows every tab of a game with a known number of rounds, and the end', () => {
		expect(allRounds(partie('7-wonders', 'A', 'B', 'C'))).toEqual([0]);
		expect(allRounds(partie('pixies', 'A', 'B'))).toEqual([0, 1, 2]);
		expect(allRounds(addRound(libre()))).toEqual([0, 1]);
		expect(allRounds(partie('arcs', 'A', 'B')).at(-1)).toBe('F');
	});
	it('opens the rounds up to the one touched, never beyond the last', () => {
		const p = openRound(partie('pixies', 'A', 'B'), 2);
		expect(p.rounds).toBe(3);
		expect(openRound(p, 9).rounds).toBe(3);
		expect(openRound(p, 'F')).toBe(p);
		expect(p.position.round).toBe(0);
	});
	it('adds a round and goes there, for the same player or another', () => {
		expect(addAndOpenRound(libre()).position).toEqual({ view: 'entry', participant: 'A', round: 1 });
		expect(addAndOpenRound(libre(), 'B').position).toEqual({ view: 'entry', participant: 'B', round: 1 });
	});
	it('shows the cell that was undone', () => {
		const p = moveTo(avec(openRound(libre(), 1), [1, 'B', 'points', 5]), { round: 0 });
		expect(showChange(undo(p), p.log.at(-1)!).position).toMatchObject({ participant: 'B', round: 1 });
	});
	it('leaves a round that no longer exists', () => {
		const p = addAndOpenRound(libre());
		expect(showChange(undo(p), p.log.at(-1)!).position).toMatchObject({ participant: 'A', round: 0 });
	});
	it('goes to the end of the match when its cell was undone', () => {
		const action = { id: 'x', t: 1, label: '', changes: [{ c: 's:F|B|points', before: null, after: 1 }] };
		expect(showChange(libre(), action).position).toMatchObject({ participant: 'B', round: 'F' });
	});
});

describe('textes et CSV', () => {
	it('phrases de résultat', () => {
		expect(resultSentence(finie('feuille-libre', { A: 9, B: 1 }))).toBe('Victoire de A avec 9 points.');
		expect(resultSentence(finie('feuille-libre', { A: 9, B: 9, C: 9 }))).toBe(
			'Victoire partagée entre A, B et C avec 9 points.'
		);
		expect(resultSentence(partie('pixies', 'A', 'B'))).toBe('Aucun score saisi.');
	});
	it('résumé copié', () => {
		const texte = matchSummary(finie('feuille-libre', { A: 9, B: -1 }));
		expect(texte).toContain('1. A : 9\n2. B : −1');
	});
	it('CSV : vide distinct de zéro, texte échappé, pas de formule', () => {
		const p = avec(partie('feuille-libre', '=1+1', 'B;"x"', 'C'), [0, '=1+1', 'points', -4], [0, 'C', 'points', 0]);
		const lignes = matchCsv(p).split('\r\n');
		expect(lignes[0]).toBe(`\ufeffManche;Catégorie;'=1+1;"B;""x""";C`);
		expect(lignes[1]).toBe('Manche 1;Points;-4;;0');
	});
});
