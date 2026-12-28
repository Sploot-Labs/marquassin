import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Feuille, Participant, Partie, Valeur } from '../../src/lib/moteur/types.ts';
import { creerPartie, saisir } from '../../src/lib/moteur/partie.ts';
import { calculer, type Manche, type ResultatCase } from '../../src/lib/moteur/calcul.ts';
import { phraseResultat } from '../../src/lib/moteur/textes.ts';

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
export function partieExemple(quoi: string | Feuille, ex: Exemple): Partie {
	let p = { ...partie(quoi, ...Object.keys(ex.saisies)), manches: ex.manches };
	for (const [qui, manches] of Object.entries(ex.saisies))
		for (const [m, champs] of Object.entries(manches))
			for (const [c, v] of Object.entries(champs)) {
				if (!p.feuille.champs.some((x) => x.id === c)) throw new Error(`Champ inconnu : ${c}`);
				p = avec(p, [m === 'F' ? 'F' : Number(m), qui, c, v]);
			}
	return p;
}
export function jouerExemple(quoi: string | Feuille, ex: Exemple) {
	const r = calculer(partieExemple(quoi, ex));
	return {
		totaux: Object.fromEntries(r.participants.map((x) => [x.participant.id, x.total])),
		gagnants: r.participants.filter((x) => x.gagnant).map((x) => x.participant.id),
		manquants: r.casesVides
	};
}

/** Everything a match computes, under keys that do not follow the names used in the code. */
export function summary(p: Partie) {
	const r = calculer(p);
	const perPlayer = <T>(f: (x: (typeof r.participants)[number]) => T) =>
		Object.fromEntries(r.participants.map((x) => [x.participant.id, f(x)]));
	const box = (c: ResultatCase) => ({ score: c.score, values: c.calculs, missing: c.manquants });
	return {
		totals: perPlayer((x) => x.total),
		ranks: perPlayer((x) => x.rang),
		winners: r.participants.filter((x) => x.gagnant).map((x) => x.participant.id),
		rounds: perPlayer((x) => x.manches.map(box)),
		final: perPlayer((x) => x.finale && box(x.finale)),
		tieBreaks: perPlayer((x) => x.departages),
		tieBreak: r.departage,
		victories: perPlayer((x) => x.victoire),
		ended: r.finAtteinte,
		empty: r.casesVides,
		sentence: phraseResultat(p, r)
	};
}
