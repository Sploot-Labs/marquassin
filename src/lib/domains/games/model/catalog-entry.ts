import type { Direction, GameMode, Sheet } from './sheet.ts';

export interface CatalogEntry {
	id: string;
	nom: string;
	symbole: string;
	ambiance?: string;
	motsCles: string[];
	joueurs: { min: number; max: number };
	mode: GameMode;
	gagnant: Direction;
	manches: number | null;
}

export function catalogEntry(f: Sheet): CatalogEntry {
	const { id, nom, symbole, ambiance, joueurs, mode, gagnant, manches, motsCles = [] } = f;
	return { id, nom, symbole, ambiance, joueurs, mode, gagnant, manches, motsCles };
}
