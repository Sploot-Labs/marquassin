import type { Fiche } from '../moteur/photo.ts';

/** Au-delà, le modèle réduit lui-même l'image : l'envoi serait plus long pour rien. */
export const COTE_MAX = 2576;

const fiches = import.meta.glob<Fiche>('../photos/*.json', { import: 'default' });
const chemin = (jeu: string) => `../photos/${jeu}.json`;
export const aUneFiche = (jeu: string): boolean => Object.hasOwn(fiches, chemin(jeu));
export async function chargerFiche(jeu: string): Promise<Fiche | null> {
	return aUneFiche(jeu) ? await fiches[chemin(jeu)]!() : null;
}

export function dimensions(l: number, h: number, max = COTE_MAX): { l: number; h: number } {
	const r = Math.min(1, max / Math.max(l, h));
	return { l: Math.max(1, Math.round(l * r)), h: Math.max(1, Math.round(h * r)) };
}

/**
 * Réduit la photo et la rend en JPEG base64, sans préfixe. Redessiner l'image
 * retire aussi la position et les autres renseignements de l'appareil.
 */
export async function preparer(fichier: Blob): Promise<string> {
	try {
		const image = await createImageBitmap(fichier);
		const { l, h } = dimensions(image.width, image.height);
		const toile = document.createElement('canvas');
		toile.width = l;
		toile.height = h;
		toile.getContext('2d')!.drawImage(image, 0, 0, l, h);
		image.close();
		const [tete, donnees] = toile.toDataURL('image/jpeg', 0.85).split(',');
		if (tete !== 'data:image/jpeg;base64' || !donnees) throw new Error('JPEG impossible');
		return donnees;
	} catch (e) {
		throw new Error("Cette image ne s'ouvre pas ici. Essayez une photo au format JPEG.", { cause: e });
	}
}
