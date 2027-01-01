import type { Look } from '../model/look.ts';
import { loadLookFile } from './catalog.ts';

const NONE: Look = {};
let looks = $state.raw<Record<string, Look>>({});

/** Look of a game, plain until it is loaded: what shows it changes when it arrives. */
export const lookOf = (game: string): Look => (Object.hasOwn(looks, game) ? looks[game]! : NONE);

/** Never fails: without a network, the sheet keeps its plain look. */
export async function loadLook(game: string): Promise<void> {
	if (Object.hasOwn(looks, game)) return;
	const look = await loadLookFile(game).catch(() => null);
	if (look) looks = { ...looks, [game]: look };
}
