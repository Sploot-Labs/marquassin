import { migrerFeuille, migrerPartie } from './migrations.ts';
import { lireFeuillePerso, lireJoueur, lirePartie, type Lecture } from './schema.ts';
import type { Documents, TypeDocument } from './types.ts';

type Brut = Record<string, unknown>;
export const objet = (d: unknown): d is Brut =>
	typeof d === 'object' && d !== null && !Array.isArray(d);

/** Migre puis valide un document non fiable : fichier importé ou envoi réseau. */
export function lireDocument(type: TypeDocument, d: unknown): Lecture<Documents[TypeDocument]> {
	if (!objet(d)) return { ok: false, message: 'Format inattendu.' };
	try {
		if (type === 'joueur') return lireJoueur(d);
		if (type === 'partie') return lirePartie(migrerPartie(d));
		return lireFeuillePerso({ ...d, feuille: objet(d.feuille) ? migrerFeuille(d.feuille) : null });
	} catch (e) {
		return { ok: false, message: e instanceof Error ? e.message : 'Format inattendu.' };
	}
}
