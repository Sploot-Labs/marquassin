import { describe, expect, it } from 'vitest';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { buildParticipants, setupError, teamOf } from '../../src/lib/domains/match/model/setup.ts';
import type { Player } from '../../src/lib/domains/players/model/player.ts';

const sheet = (mode: Sheet['mode'], min = 2, max = 4) => ({ mode, players: { min, max } }) as Sheet;
const player = (id: string): Player => ({ id, name: id.toUpperCase(), color: 'red', symbol: 'fox', share: { type: 'device' }, createdAt: 1, updatedAt: 1 });
const [a, b, c] = ['a', 'b', 'c'].map(player) as [Player, Player, Player];
const none = { choices: {}, count: 2 };

describe('teams', () => {
	it('deals players in turn, unless one was chosen', () => {
		expect([0, 1, 2].map((i) => teamOf(none, 'x', i))).toEqual([0, 1, 0]);
		expect(teamOf({ choices: { x: 1 }, count: 2 }, 'x', 0)).toBe(1);
	});
	it('forgets a team that no longer exists', () => expect(teamOf({ choices: { x: 3 }, count: 2 }, 'x', 1)).toBe(1));
	it('names each team after its players, and the team of the first player opens the turn', () => {
		const teams = buildParticipants(sheet('teams'), [a, b, c], { choices: { a: 1, b: 0, c: 1 }, count: 2 });
		expect(teams.map((t) => t.name)).toEqual(['A et C', 'B']);
		expect(teams[0]!.players).toEqual([{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }]);
		expect(new Set(teams.map((t) => t.color)).size).toBe(2);
	});
});

describe('participants', () => {
	it('is each player on their own, keys in the order used for merging', () => {
		const [first] = buildParticipants(sheet('individual'), [a, b], none);
		expect(JSON.stringify(first)).toBe('{"id":"a","name":"A","color":"red","symbol":"fox","players":[{"id":"a","name":"A"}]}');
	});
	it('is the whole group in cooperation', () => {
		const l = buildParticipants(sheet('cooperative'), [a, b], none);
		expect(l).toMatchObject([{ name: 'Le groupe', color: 'blue', symbol: 'boarlet', players: [{ id: 'a' }, { id: 'b' }] }]);
	});
});

describe('what prevents starting', () => {
	const error = (f: Sheet, l: Player[], teams = none) => setupError(f, l.length, buildParticipants(f, l, teams));
	it('is empty when all is well', () => expect(error(sheet('teams'), [a, b])).toBe(''));
	it('counts the missing players', () => {
		expect(error(sheet('teams'), [])).toBe('Il faut au moins 2 joueurs. Ajoutez-en 2.');
		expect(error(sheet('cooperative', 1), [])).toBe('Il faut au moins 1 joueur. Ajoutez-en 1.');
	});
	it('counts the players in excess', () =>
		expect(error(sheet('cooperative', 1, 2), [a, b, c])).toBe('Cette feuille accepte 2 joueurs au plus. Retirez-en 1.'));
	it('refuses an empty team', () =>
		expect(error(sheet('teams'), [a, b], { choices: { a: 0, b: 0 }, count: 2 } as never)).toBe('Une équipe est vide. Placez au moins un joueur dans chacune.'));
});
