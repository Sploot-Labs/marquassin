/** Habillage de la feuille de chaque jeu : des données, jamais de code propre à un jeu. */
import type { Manche } from './moteur/calcul.ts';
import type { Champ } from './moteur/types.ts';
import donnees from './presentations.json' with { type: 'json' };

export const TEINTES = ['rouge', 'bleu', 'vert', 'jaune', 'violet', 'orange', 'gris', 'brun', 'rose', 'turquoise', 'noir', 'blanc'];

export interface PresentationChamp {
	icone?: string;
	teinte?: string;
	/** Remplace l'aide de la feuille ; une liste suit les manches. */
	aide?: string | string[];
	/** Nom raccourci dans la saisie, quand le titre de la section dit le reste. */
	court?: string;
	/** Nom raccourci dans le tableau. */
	tableau?: string;
}
export interface Presentation {
	/** Phrase au-dessus du tableau. */
	titre?: string;
	/** Tuiles par rangée pour les nombres qui se suivent. */
	colonnes?: number;
	/** Ce qui change à chaque manche, sous son onglet. */
	regles?: string[];
	champs?: Record<string, PresentationChamp>;
}
const toutes = donnees as Record<string, Presentation>;
const SANS: Presentation = {};

export const presentationDe = (jeu: string): Presentation => (Object.hasOwn(toutes, jeu) ? toutes[jeu]! : SANS);

/** Pas de « : » ni de « ! » seuls en début de ligne. */
const insecables = (t?: string) => t?.replace(/ (?=[:;!?»])/g, '\u00a0').replace(/« /g, '«\u00a0');

export function champPresente(p: Presentation, c: Champ, manche: Manche): { icone?: string; teinte?: string; aide?: string; court: string; tableau: string } {
	const x = p.champs && Object.hasOwn(p.champs, c.id) ? p.champs[c.id]! : {};
	const aide = Array.isArray(x.aide) ? x.aide[manche === 'F' ? 0 : manche] : x.aide;
	return { icone: x.icone, teinte: x.teinte, aide: insecables(aide ?? c.aide), court: x.court ?? c.libelle, tableau: x.tableau ?? c.libelle };
}
