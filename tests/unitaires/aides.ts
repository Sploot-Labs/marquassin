import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Feuille, Participant, Partie, Valeur } from '../../src/lib/moteur/types.ts';
import { creerPartie, saisir } from '../../src/lib/moteur/partie.ts';
import { calculer, type Manche } from '../../src/lib/moteur/calcul.ts';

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

/** `quoi` : un jeu fourni, ou une feuille qui n'est pas encore rangée. */
export function partie(quoi: string | Feuille, ...noms: string[]): Partie {
	return creerPartie(typeof quoi === 'string' ? jeu(quoi) : quoi, participants(...noms), { type: 'appareil' }, 1000);
}

export function avec(p: Partie, ...s: [Manche, string, string, number | number[] | boolean | null][]) {
	return s.reduce((x, [m, qui, champ, v]) => saisir(x, m, qui, champ, v), p);
}

/** Partie au résultat connu. Les manches se comptent depuis 0, « F » est la fin de partie. */
export interface Exemple {
	nom: string;
	manches: number;
	saisies: Record<string, Record<string, Record<string, Valeur>>>;
	totaux: Record<string, number | null>;
	gagnants?: string[];
}
const dossier = join(import.meta.dirname, 'exemples');
export const exemples = (): Record<string, Exemple[]> =>
	Object.fromEntries(
		readdirSync(dossier).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(dossier, f), 'utf8'))])
	);
export function jouerExemple(quoi: string | Feuille, ex: Exemple) {
	let p = { ...partie(quoi, ...Object.keys(ex.saisies)), manches: ex.manches };
	for (const [qui, manches] of Object.entries(ex.saisies))
		for (const [m, champs] of Object.entries(manches))
			for (const [c, v] of Object.entries(champs)) {
				if (!p.feuille.champs.some((x) => x.id === c)) throw new Error(`Champ inconnu : ${c}`);
				p = avec(p, [m === 'F' ? 'F' : Number(m), qui, c, v]);
			}
	const r = calculer(p);
	return {
		totaux: Object.fromEntries(r.participants.map((x) => [x.participant.id, x.total])),
		gagnants: r.participants.filter((x) => x.gagnant).map((x) => x.participant.id),
		manquants: r.casesVides
	};
}
