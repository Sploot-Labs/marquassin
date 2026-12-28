import { catalogue } from '#lib/jeux/catalogue.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import type { Sheet } from '../model/sheet.ts';

/* One file per game, downloaded when first opened. */
const files = import.meta.glob<Sheet>('../../../jeux/*.json', { import: 'default' });

export async function loadGame(id: string): Promise<Sheet | null> {
	return (await files[`../../../jeux/${id}.json`]?.()) ?? null;
}

/** The sheet of a game we provide, or one made by the user. */
export async function loadSheet(id: string): Promise<Sheet | null> {
	const game = await loadGame(id);
	if (game) return game;
	return (await (await app.store()).get('feuille', id))?.feuille ?? null;
}

/** Matches started before themes existed take the one of the game in the catalogue. */
export function themeOf(f: Pick<Sheet, 'id' | 'ambiance'>): string {
	return f.ambiance ?? catalogue.find((j) => j.id === f.id)?.ambiance ?? 'table';
}
