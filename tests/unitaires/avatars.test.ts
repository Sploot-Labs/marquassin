import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { COLORS, pickAppearance } from '../../src/lib/domains/players/model/appearance.ts';
import { AVATAR_NAMES, avatarOf, AVATARS, COLOR_SYMBOLS } from '../../src/lib/domains/players/model/avatars.ts';

const planche = readFileSync('src/lib/domains/players/components/avatars.svg', 'utf8');
const ANCIENS = ['triangle', 'rond', 'carre', 'etoile', 'losange', 'coeur', 'lune', 'goutte', 'trefle', 'eclair', 'croix', 'hexagone'];

test('les 36 animaux ont chacun un dessin et un nom différents', () => {
	const dessins = [...planche.matchAll(/<g id="(\w+)">(<path.+)<\/g>/g)];
	expect(dessins.map((d) => d[1])).toEqual(AVATAR_NAMES);
	expect(new Set(dessins.map((d) => d[2])).size).toBe(36);
	expect(new Set(Object.values(AVATARS)).size).toBe(36);
});

test('chaque ancien symbole devient un animal différent', () => {
	expect(new Set(ANCIENS.map(avatarOf)).size).toBe(12);
	expect(avatarOf('panda')).toBe('panda');
	expect(avatarOf('inconnu')).toBe('marcassin');
	expect(avatarOf('constructor')).toBe('marcassin');
});

test('un nouveau joueur ne reprend pas un animal déjà pris, même sous son ancien symbole', () => {
	const pris = ANCIENS.map((symbole) => ({ couleur: 'rouge', symbole }));
	expect(pris.map((p) => avatarOf(p.symbole))).not.toContain(pickAppearance(pris).symbole);
	const table: { couleur: string; symbole: string }[] = [];
	for (let i = 0; i < 36; i++) table.push(pickAppearance(table));
	expect(new Set(table.map((j) => j.symbole)).size).toBe(36);
});

test('en mode daltonien, chaque couleur a son symbole', () => {
	expect(new Set(COLORS.map((c) => COLOR_SYMBOLS[c])).size).toBe(COLORS.length);
	expect(COLORS.every((c) => COLOR_SYMBOLS[c])).toBe(true);
});
