/** Ce que Claude a compté sur une photo. Fonctions pures, partagées par le site et le serveur. */
import type { Champ, Valeur } from './types.ts';

/** Ce qu'il faut savoir d'un jeu pour lire une photo : des données, jamais de code. */
export interface Fiche {
	jeu: string;
	/** Ce que le joueur doit photographier. */
	consigne: string;
	/** Matériel, règles et pièges utiles à la lecture. */
	contexte: string;
	/** Pour chaque ligne de la feuille, ce qu'est un élément et sa valeur. */
	champs: Record<string, string>;
}
export interface ElementLu {
	libelle: string;
	valeur: number;
	sur: boolean;
}
export interface LigneLue {
	/** Faux : la ligne n'a pas pu être comptée. */
	lu: boolean;
	/** Vide si tout est sûr. */
	doute: string;
	elements: ElementLu[];
}
export interface LecturePhoto {
	lisible: boolean;
	probleme: string;
	champs: Record<string, LigneLue>;
}

/** `null` : ligne non lue, à laisser vide. Une case vide n'est pas un zéro. */
export function valeurLue(champ: Champ, ligne: LigneLue): Valeur | null {
	if (!ligne.lu) return null;
	const valeurs = ligne.elements.map((e) => e.valeur);
	return champ.type === 'cases' ? valeurs.sort((a, b) => a - b) : valeurs.reduce((a, b) => a + b, 0);
}

/** Message qui empêche d'enregistrer, ou `null`. */
export function erreurLigne(champ: Champ, ligne: LigneLue): string | null {
	if (champ.type !== 'cases' || !ligne.lu) return null;
	const vues = new Set<number>();
	for (const { valeur } of ligne.elements) {
		if (!champ.valeurs.includes(valeur)) return `${valeur} ne fait pas partie des valeurs possibles.`;
		if (vues.has(valeur)) return `${valeur} est compté deux fois.`;
		vues.add(valeur);
	}
	return null;
}

export const aVerifier = (ligne: LigneLue): boolean =>
	!ligne.lu || ligne.doute !== '' || ligne.elements.some((e) => !e.sur);
