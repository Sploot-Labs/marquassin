import type { Direction, GameMode, Sheet } from './sheet.ts';

export interface CatalogEntry {
	id: string;
	name: string;
	symbol: string;
	theme?: string;
	keywords: string[];
	players: { min: number; max: number };
	mode: GameMode;
	winner: Direction;
	rounds: number | null;
}

export function catalogEntry(f: Sheet): CatalogEntry {
	const { id, name, symbol, theme, players, mode, winner, rounds, keywords = [] } = f;
	return { id, name, symbol, theme, players, mode, winner, rounds, keywords };
}
