import { startWith } from '#lib/domains/draw/model/draw.ts';
import type { Sheet } from '#lib/domains/games/model/sheet.ts';
import { pickAppearance } from '#lib/domains/players/model/appearance.ts';
import type { Player } from '#lib/domains/players/model/player.ts';
import { newId } from '#lib/shared/model/id.ts';
import type { Participant } from './match.ts';

export interface Teams {
	/** Team chosen for a player, by id. */
	choices: Record<string, number>;
	count: number;
}

/** The chosen team, otherwise each in turn. A choice that no longer exists does not count. */
export function teamOf({ choices, count }: Teams, player: string, rank: number): number {
	const chosen = choices[player];
	return chosen !== undefined && chosen < count ? chosen : rank % count;
}

/** Who scores: each player, each team, or the whole group. `players` is in the order of the turn. */
export function buildParticipants(sheet: Pick<Sheet, 'mode'>, players: Player[], teams: Teams): Participant[] {
	const members = (l: Player[]) => l.map((j) => ({ id: j.id, name: j.name }));
	if (sheet.mode === 'cooperative')
		return [{ id: newId(), name: 'Le groupe', color: 'blue', symbol: 'boarlet', players: members(players) }];
	if (sheet.mode === 'teams') {
		const list: Participant[] = [];
		for (let n = 0; n < teams.count; n++) {
			const l = players.filter((j, i) => teamOf(teams, j.id, i) === n);
			list.push({
				id: newId(),
				name: l.map((j) => j.name).join(' et ').slice(0, 40) || `Équipe ${n + 1}`,
				...pickAppearance(list),
				players: members(l)
			});
		}
		/* The team of the first player opens the turn. */
		return players[0] ? startWith(list, teamOf(teams, players[0].id, 0)) : list;
	}
	return players.map(({ id, name, color, symbol }) => ({ id, name, color, symbol, players: [{ id, name }] }));
}

/** What prevents the match from starting, in words for the screen. Empty if all is well. */
export function setupError(sheet: Pick<Sheet, 'players'>, count: number, participants: Participant[]): string {
	const { min, max } = sheet.players;
	if (count < min) return `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}. Ajoutez-en ${min - count}.`;
	if (count > max) return `Cette feuille accepte ${max} joueurs au plus. Retirez-en ${count - max}.`;
	return participants.some((p) => p.players.length === 0) ? 'Une équipe est vide. Placez au moins un joueur dans chacune.' : '';
}
