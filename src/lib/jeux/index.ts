import type { Feuille, ModeJeu, Sens } from '../moteur/types.ts';
import { catalogue } from './catalogue.ts';

export interface EntreeCatalogue {
	id: string;
	nom: string;
	symbole: string;
	ambiance?: string;
	motsCles: string[];
	joueurs: { min: number; max: number };
	mode: ModeJeu;
	gagnant: Sens;
	manches: number | null;
}
export { catalogue };

/* Un fichier par jeu, téléchargé à la première ouverture. */
const fichiers = import.meta.glob<Feuille>('./*.json', { import: 'default' });

export async function chargerJeu(id: string): Promise<Feuille | null> {
	return (await fichiers[`./${id}.json`]?.()) ?? null;
}

export function entree(f: Feuille): EntreeCatalogue {
	const { id, nom, symbole, ambiance, joueurs, mode, gagnant, manches } = f;
	return { id, nom, symbole, ambiance, joueurs, mode, gagnant, manches, motsCles: f.motsCles ?? [] };
}

/** Les parties commencées avant les ambiances prennent celle du jeu au catalogue. */
export function ambianceDe(f: Pick<Feuille, 'id' | 'ambiance'>): string {
	return f.ambiance ?? catalogue.find((j) => j.id === f.id)?.ambiance ?? 'table';
}

export function normaliser(texte: string): string {
	return texte
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(/[^a-z0-9]+/gi, ' ')
		.trim()
		.toLowerCase();
}
