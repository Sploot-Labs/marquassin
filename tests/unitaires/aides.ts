import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Feuille, Participant, Partie } from '../../src/lib/moteur/types.ts';
import { creerPartie, saisir } from '../../src/lib/moteur/partie.ts';
import type { Manche } from '../../src/lib/moteur/calcul.ts';

export const jeu = (id: string): Feuille =>
	JSON.parse(readFileSync(join(import.meta.dirname, `../../src/lib/jeux/${id}.json`), 'utf8'));

export const participants = (...noms: string[]): Participant[] =>
	noms.map((nom) => ({
		id: nom,
		nom,
		couleur: 'rouge',
		symbole: 'etoile',
		joueurs: [{ id: `j-${nom}`, nom }]
	}));

export function partie(id: string, ...noms: string[]): Partie {
	return creerPartie(jeu(id), participants(...noms), { type: 'appareil' }, 1000);
}

export function avec(p: Partie, ...s: [Manche, string, string, number | number[] | boolean | null][]) {
	return s.reduce((x, [m, qui, champ, v]) => saisir(x, m, qui, champ, v), p);
}
