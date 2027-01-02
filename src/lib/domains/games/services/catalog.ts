import { catalogue } from '#lib/generated/catalogue.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import type { Box, GameFile } from '../model/game-file.ts';
import type { Look } from '../model/look.ts';
import { REPLACED } from '../model/replaced.ts';
import type { Sheet } from '../model/sheet.ts';

/** Everything a screen shows of a game, in one file downloaded when the game is first opened. */
const games = import.meta.glob<GameFile>('../../../generated/games/*.ts');
const fileOf = async (id: string): Promise<GameFile | undefined> => games[`../../../generated/games/${REPLACED[id] ?? id}.ts`]?.();

export const loadGame = async (id: string): Promise<Sheet | null> => (await fileOf(id))?.sheet ?? null;
export const loadLookFile = async (id: string): Promise<Look | null> => (await fileOf(id))?.look ?? null;
export const loadBox = async (id: string): Promise<Box | null> => (await fileOf(id))?.box ?? null;
export const loadColors = async (id: string): Promise<string | null> => (await fileOf(id))?.colors ?? null;

/** The sheet of a game we provide, or one made by the user. */
export async function loadSheet(id: string): Promise<Sheet | null> {
	const game = await loadGame(id);
	if (game) return game;
	return (await (await app.store()).get('sheet', id))?.sheet ?? null;
}

/** Matches started before themes existed take the one of the game in the catalogue. */
export function themeOf(f: Pick<Sheet, 'id' | 'theme'>): string {
	return f.theme ?? catalogue.find((j) => j.id === f.id)?.theme ?? 'table';
}
