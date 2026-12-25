import { migrerPartie } from '../moteur/migrations.ts';
import type { Partie } from '../moteur/types.ts';
import type { Depot } from '../stockage/depot.ts';

/*
 * IndexedDB écrit en différé : quitter la page juste après une saisie peut
 * l'interrompre. Une copie posée tout de suite ici couvre cet instant.
 */
const PREFIXE = 'secours:';
type Rangement = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function rangement(): Rangement | null {
	try {
		return localStorage;
	} catch {
		return null;
	}
}

/** Pose la copie. Rend de quoi la retirer, sans toucher à une copie plus récente. */
export function mettreDeCote(p: Partie, dans = rangement()): () => void {
	const cle = PREFIXE + p.id;
	const texte = JSON.stringify(p);
	try {
		dans?.setItem(cle, texte);
	} catch {
		/* Plus de place : l'écriture normale suit de toute façon. */
	}
	return () => {
		try {
			if (dans?.getItem(cle) === texte) dans.removeItem(cle);
		} catch {
			/* Rien à retirer. */
		}
	};
}

/** Au démarrage, fusionne les copies restées là avec les parties enregistrées. */
export async function reprendreSecours(depot: Depot, dans = rangement()): Promise<void> {
	if (!dans) return;
	const cles = Array.from({ length: dans.length }, (_, i) => dans.key(i)).filter((c) => c?.startsWith(PREFIXE));
	for (const cle of cles as string[]) {
		const texte = dans.getItem(cle);
		if (!texte) continue;
		try {
			await depot.enregistrer('partie', migrerPartie(JSON.parse(texte)) as unknown as Partie);
		} catch (erreur) {
			console.error('Copie de secours illisible', cle, erreur);
			continue;
		}
		if (dans.getItem(cle) === texte) dans.removeItem(cle);
	}
}
