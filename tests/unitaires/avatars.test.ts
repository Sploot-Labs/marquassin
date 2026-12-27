import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AVATARS, avatarDe, RANGS_AVATARS, SYMBOLE_DE } from '../../src/lib/etat/avatars.ts';
import { apparence, COULEURS } from '../../src/lib/etat/outils.ts';

const planche = readFileSync('src/lib/composants/avatars.svg', 'utf8');
const ANCIENS = ['triangle', 'rond', 'carre', 'etoile', 'losange', 'coeur', 'lune', 'goutte', 'trefle', 'eclair', 'croix', 'hexagone'];

test('les 36 animaux ont chacun un dessin et un nom différents', () => {
	const dessins = [...planche.matchAll(/<g id="(\w+)">(<path.+)<\/g>/g)];
	expect(dessins.map((d) => d[1])).toEqual(RANGS_AVATARS);
	expect(new Set(dessins.map((d) => d[2])).size).toBe(36);
	expect(new Set(Object.values(AVATARS)).size).toBe(36);
});

test('chaque ancien symbole devient un animal différent', () => {
	expect(new Set(ANCIENS.map(avatarDe)).size).toBe(12);
	expect(avatarDe('panda')).toBe('panda');
	expect(avatarDe('inconnu')).toBe('marcassin');
	expect(avatarDe('constructor')).toBe('marcassin');
});

test('un nouveau joueur ne reprend pas un animal déjà pris, même sous son ancien symbole', () => {
	const pris = ANCIENS.map((symbole) => ({ couleur: 'rouge', symbole }));
	expect(pris.map((p) => avatarDe(p.symbole))).not.toContain(apparence(pris).symbole);
	const table: { couleur: string; symbole: string }[] = [];
	for (let i = 0; i < 36; i++) table.push(apparence(table));
	expect(new Set(table.map((j) => j.symbole)).size).toBe(36);
});

test('en mode daltonien, chaque couleur a son symbole', () => {
	expect(new Set(COULEURS.map((c) => SYMBOLE_DE[c])).size).toBe(COULEURS.length);
	expect(COULEURS.every((c) => SYMBOLE_DE[c])).toBe(true);
});
