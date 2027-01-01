import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { loadSheet } from '#lib/domains/games/services/catalog.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import type { Match } from '../model/match.ts';
import { renamePlayers, replayMatch } from '../model/play.ts';

export async function startMatch(match: Match) {
	const store = await app.store();
	await store.save('match', match);
	void navigator.storage?.persist?.().catch(() => {});
	await goto(resolve(`/partie?id=${match.id}`));
}

/** One gesture: same game, same players, latest version of the sheet. */
export async function replay(match: Match) {
	const sheet = (await loadSheet(match.sheet.id).catch(() => null)) ?? match.sheet;
	/* From a friend's match, the new one is mine, with my players. */
	let base = match;
	if (app.account && match.share.type === 'account' && match.share.id !== app.account.id) {
		const names = new Map((await (await app.store()).list('player')).map((j) => [j.id, j.name]));
		base = { ...renamePlayers(match, app.links?.alias ?? {}, names), share: { type: 'account', id: app.account.id } };
	}
	await startMatch(replayMatch(base, sheet));
}
