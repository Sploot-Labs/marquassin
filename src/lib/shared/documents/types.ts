import type { CustomSheet } from '#lib/domains/games/model/sheet.ts';
import type { Match } from '#lib/domains/match/model/match.ts';
import type { Player } from '#lib/domains/players/model/player.ts';

export interface Documents {
	match: Match;
	player: Player;
	sheet: CustomSheet;
}
export type DocumentType = keyof Documents;
export const TYPES: DocumentType[] = ['player', 'sheet', 'match'];
