import { describe, expect, it } from 'vitest';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { buildParticipants, setupError, teamOf } from '../../src/lib/domains/match/model/setup.ts';
import type { Player } from '../../src/lib/domains/players/model/player.ts';

const sheet = (mode: Sheet['mode'], min = 2, max = 4) => ({ mode, joueurs: { min, max } }) as Sheet;
const player = (id: string): Player => ({ id, nom: id.toUpperCase(), couleur: 'rouge', symbole: 'renard', partage: { type: 'appareil' }, creeLe: 1, modifieLe: 1 });
const [a, b, c] = ['a', 'b', 'c'].map(player) as [Player, Player, Player];
const none = { choices: {}, count: 2 };

describe('teams', () => {
	it('deals players in turn, unless one was chosen', () => {
		expect([0, 1, 2].map((i) => teamOf(none, 'x', i))).toEqual([0, 1, 0]);
		expect(teamOf({ choices: { x: 1 }, count: 2 }, 'x', 0)).toBe(1);
	});
	it('forgets a team that no longer exists', () => expect(teamOf({ choices: { x: 3 }, count: 2 }, 'x', 1)).toBe(1));
	it('names each team after its players, and the team of the first player opens the turn', () => {
		const teams = buildParticipants(sheet('equipes'), [a, b, c], { choices: { a: 1, b: 0, c: 1 }, count: 2 });
		expect(teams.map((t) => t.nom)).toEqual(['A et C', 'B']);
		expect(teams[0]!.joueurs).toEqual([{ id: 'a', nom: 'A' }, { id: 'c', nom: 'C' }]);
		expect(new Set(teams.map((t) => t.couleur)).size).toBe(2);
	});
});

describe('participants', () => {
	it('is each player on their own, keys in the order used for merging', () => {
		const [first] = buildParticipants(sheet('individuel'), [a, b], none);
		expect(JSON.stringify(first)).toBe('{"id":"a","nom":"A","couleur":"rouge","symbole":"renard","joueurs":[{"id":"a","nom":"A"}]}');
	});
	it('is the whole group in cooperation', () => {
		const l = buildParticipants(sheet('cooperatif'), [a, b], none);
		expect(l).toMatchObject([{ nom: 'Le groupe', couleur: 'bleu', symbole: 'marcassin', joueurs: [{ id: 'a' }, { id: 'b' }] }]);
	});
});

describe('what prevents starting', () => {
	const error = (f: Sheet, l: Player[], teams = none) => setupError(f, l.length, buildParticipants(f, l, teams));
	it('is empty when all is well', () => expect(error(sheet('equipes'), [a, b])).toBe(''));
	it('counts the missing players', () => {
		expect(error(sheet('equipes'), [])).toBe('Il faut au moins 2 joueurs. Ajoutez-en 2.');
		expect(error(sheet('cooperatif', 1), [])).toBe('Il faut au moins 1 joueur. Ajoutez-en 1.');
	});
	it('counts the players in excess', () =>
		expect(error(sheet('cooperatif', 1, 2), [a, b, c])).toBe('Cette feuille accepte 2 joueurs au plus. Retirez-en 1.'));
	it('refuses an empty team', () =>
		expect(error(sheet('equipes'), [a, b], { choices: { a: 0, b: 0 }, count: 2 } as never)).toBe('Une équipe est vide. Placez au moins un joueur dans chacune.'));
});
