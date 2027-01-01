import { describe, expect, it } from 'vitest';
import { avec, partie } from './aides.ts';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { addRound, finishMatch, lastTable, renamePlayers } from '../../src/lib/domains/match/model/play.ts';
import { computeScores, findOmissions, noPoints, nothingEntered } from '../../src/lib/domains/match/model/scoring.ts';
import { computeStatistics } from '../../src/lib/domains/stats/model/stats.ts';

const oublis = (p: Match) => findOmissions(p, computeScores(p)).map((o) => [o.participant.name, o.round]);

describe('manches oubliées', () => {
	it('nomme le joueur resté vide dans une manche où un autre a des points', () => {
		const p = avec(addRound(partie('skyjo', 'Zoé', 'Max')), [0, 'Max', 'points', 20], [1, 'Zoé', 'points', 40], [1, 'Max', 'points', 10]);
		expect(oublis(p)).toEqual([['Zoé', 0]]);
	});
	it('ignore une manche que personne n’a commencée', () => {
		const p = avec(addRound(partie('skyjo', 'Zoé', 'Max')), [0, 'Zoé', 'points', 5], [0, 'Max', 'points', 20]);
		expect(oublis(p)).toEqual([]);
	});
	it('ne confond pas zéro et vide', () => {
		expect(oublis(avec(partie('skyjo', 'Zoé', 'Max'), [0, 'Zoé', 'points', 0], [0, 'Max', 'points', 20]))).toEqual([]);
	});
	it('ignore un joueur retiré', () => {
		const p = avec(partie('skyjo', 'Zoé', 'Max'), [0, 'Max', 'points', 20]);
		expect(oublis({ ...p, participants: p.participants.map((x) => (x.name === 'Zoé' ? { ...x, removed: true } : x)) })).toEqual([]);
	});
	it('n’attend plus rien après une victoire désignée', () => {
		const p = partie('7-wonders-duel', 'Zoé', 'Max');
		const champ = p.sheet.fields.find((c) => p.sheet.victories!.some((v) => JSON.stringify(v.value).includes(`"${c.id}"`)))!;
		expect(oublis(avec(p, [champ.scope === 'match' ? 'F' : 0, 'Zoé', champ.id, true]))).toEqual([]);
	});
});

describe('partie sans aucun point', () => {
	it('se reconnaît, et zéro compte comme un point saisi', () => {
		const p = partie('skyjo', 'Zoé', 'Max');
		expect(noPoints(computeScores(p))).toBe(true);
		expect(noPoints(computeScores(avec(p, [0, 'Zoé', 'points', 0])))).toBe(false);
	});
	it('reste différente d’une partie où quelque chose est déjà saisi', () => {
		const p = partie('skull-king', 'Zoé', 'Max');
		const champ = p.sheet.fields.find((c) => c.type === 'counter')!;
		const annoncee = avec(p, [0, 'Zoé', champ.id, 1]);
		expect(nothingEntered(p)).toBe(true);
		expect(noPoints(computeScores(annoncee))).toBe(true);
		expect(nothingEntered(annoncee)).toBe(false);
		expect(nothingEntered(avec(annoncee, [0, 'Zoé', champ.id, null]))).toBe(true);
	});
	it('n’entre pas dans les statistiques', () => {
		const s = computeStatistics([finishMatch(partie('skyjo', 'Zoé', 'Max'))]);
		expect(s).toEqual({ matches: 0, players: [], games: [] });
	});
});

describe('la tablée de la dernière fois', () => {
	const le = (creeLe: number, ...noms: string[]) => ({ ...partie('skyjo', ...noms), createdAt: creeLe });
	const connus = ['j-Zoé', 'j-Max', 'j-Lou'];
	it('reprend les joueurs de la partie la plus récente, dans leur ordre', () => {
		expect(lastTable([le(1, 'Lou', 'Max'), le(2, 'Max', 'Zoé')], connus, { min: 2, max: 8 })).toEqual(['j-Max', 'j-Zoé']);
	});
	it('passe une partie dont un joueur a été supprimé', () => {
		expect(lastTable([le(1, 'Lou', 'Max'), le(2, 'Max', 'Ida')], connus, { min: 2, max: 8 })).toEqual(['j-Lou', 'j-Max']);
	});
	it('retrouve les cartes réunies, et passe la partie où une personne en avait deux', () => {
		const lire = (p: Match) => renamePlayers(p, { 'j-Maxime': 'j-Max' }, new Map([['j-Max', 'Max']]));
		const parties = [le(1, 'Lou', 'Maxime'), le(2, 'Max', 'Maxime')].map(lire);
		expect(lastTable(parties, connus, { min: 2, max: 8 })).toEqual(['j-Lou', 'j-Max']);
	});
	it('ne propose pas une tablée que le jeu refuse', () => {
		expect(lastTable([le(1, 'Zoé', 'Max', 'Lou')], connus, { min: 2, max: 2 })).toEqual([]);
	});
});
