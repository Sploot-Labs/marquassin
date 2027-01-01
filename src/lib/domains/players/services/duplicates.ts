import { sameName } from '#lib/shared/model/text.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import type { Player } from '../model/player.ts';

/** One card per person: merged duplicates are no longer shown. */
export const visibleCards = (l: Player[]): Player[] => l.filter((j) => !app.links?.alias[j.id]);

/** The first pair of cards with the same name that could be one person. */
export function findDuplicate(l: Player[], dismissed: readonly string[]): [Player, Player] | null {
	const accountOf = (j: Player) => app.links?.cards[j.id]?.account;
	for (const [i, a] of l.entries())
		for (const b of l.slice(i + 1))
			if (sameName(a.name, b.name) && !(accountOf(a) && accountOf(b)) && !dismissed.includes(pairKey(a, b))) return [a, b];
	return null;
}
export const pairKey = (a: Player, b: Player) => [a.id, b.id].sort().join(' ');
