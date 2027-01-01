import { app } from '#lib/shared/state/app.svelte.ts';
import type { Match } from '../model/match.ts';
import { renamePlayers } from '../model/play.ts';

/** The match comes from someone else's account. */
export const isReceived = (p: Match): boolean => p.share.type === 'account' && p.share.id !== app.account?.id;

export async function listMatches(): Promise<Match[]> {
	const store = await app.store();
	const matches = await store.list('match');
	const alias = app.links?.alias ?? {};
	if (!Object.keys(alias).length) return matches;
	const names = new Map((await store.list('player')).map((j) => [j.id, j.name]));
	return matches.map((p) => renamePlayers(p, alias, names));
}
