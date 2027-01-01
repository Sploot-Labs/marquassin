import type { Share } from '#lib/shared/model/document.ts';
import { AVATAR_NAMES, avatarOf } from './avatars.ts';
import type { Player } from './player.ts';

export const COLORS = [
	'red',
	'blue',
	'green',
	'orange',
	'purple',
	'turquoise',
	'pink',
	'yellow',
	'brown',
	'gray'
];

/** Least used colour and animal, to tell players apart at once. */
export function pickAppearance(existing: { color: string; symbol: string }[]) {
	const leastUsed = (list: string[], by: (j: { color: string; symbol: string }) => string) => {
		const count = (x: string) => existing.filter((j) => by(j) === x).length;
		return list.reduce((a, b) => (count(b) < count(a) ? b : a));
	};
	return {
		color: leastUsed(COLORS, (j) => j.color),
		symbol: leastUsed(AVATAR_NAMES, (j) => avatarOf(j.symbol))
	};
}

export function newPlayer(name: string, existing: Player[], id: string, share: Share): Player {
	const t = Date.now();
	return { id, name, ...pickAppearance(existing), share, createdAt: t, updatedAt: t };
}
