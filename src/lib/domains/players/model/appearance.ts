import type { Share } from '#lib/shared/model/document.ts';
import { AVATAR_NAMES, avatarOf } from './avatars.ts';
import type { Player } from './player.ts';

export const COLORS = [
	'rouge',
	'bleu',
	'vert',
	'orange',
	'violet',
	'turquoise',
	'rose',
	'jaune',
	'brun',
	'gris'
];

/** Least used colour and animal, to tell players apart at once. */
export function pickAppearance(existing: { couleur: string; symbole: string }[]) {
	const leastUsed = (list: string[], by: (j: { couleur: string; symbole: string }) => string) => {
		const count = (x: string) => existing.filter((j) => by(j) === x).length;
		return list.reduce((a, b) => (count(b) < count(a) ? b : a));
	};
	return {
		couleur: leastUsed(COLORS, (j) => j.couleur),
		symbole: leastUsed(AVATAR_NAMES, (j) => avatarOf(j.symbole))
	};
}

export function newPlayer(name: string, existing: Player[], id: string, share: Share): Player {
	const t = Date.now();
	return { id, nom: name, ...pickAppearance(existing), partage: share, creeLe: t, modifieLe: t };
}
