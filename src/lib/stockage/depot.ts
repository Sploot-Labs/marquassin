import type { Documents, TypeDocument } from '../moteur/types.ts';

export type { Documents, TypeDocument };
export const TYPES: TypeDocument[] = ['joueur', 'feuille', 'partie'];

/**
 * Seule porte d'accès aux données. Le reste du site ignore qu'il s'agit
 * d'IndexedDB, et la synchronisation passe par les mêmes méthodes.
 */
export interface Depot {
	/** Documents non supprimés, du plus récent au plus ancien. */
	lister<T extends TypeDocument>(type: T): Promise<Documents[T][]>;
	lire<T extends TypeDocument>(type: T, id: string): Promise<Documents[T] | null>;
	/** Fusionne avec la copie enregistrée et rend le résultat. */
	enregistrer<T extends TypeDocument>(type: T, doc: Documents[T]): Promise<Documents[T]>;
	/** Suppression définitive : il ne reste qu'une trace pour la synchronisation. */
	supprimer(type: TypeDocument, id: string): Promise<void>;
	/** Range un document venu du serveur, sans le remettre dans la file d'envoi. */
	recevoir<T extends TypeDocument>(type: T, doc: Documents[T], remplacer?: boolean): Promise<void>;
	/** Efface de l'appareil sans le signaler au serveur. */
	oublier(type: TypeDocument, id: string): Promise<void>;
	file(): Promise<Envoi[]>;
	/** Contenu à envoyer, trace de suppression comprise. */
	aEnvoyer(envoi: Envoi): Promise<Documents[TypeDocument] | null>;
	/** Retire de la file, sauf si le document a changé depuis. */
	envoye(envois: Envoi[]): Promise<void>;
	reglage<T>(cle: string): Promise<T | undefined>;
	regler(cle: string, valeur: unknown): Promise<void>;
	/** Documents illisibles, gardés de côté plutôt que perdus. */
	illisibles(): Promise<unknown[]>;
}

export interface Envoi {
	cle: string;
	type: TypeDocument;
	id: string;
	modifieLe: number;
}
