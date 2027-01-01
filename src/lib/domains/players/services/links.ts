import { callApi } from '#lib/shared/api.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import { sync } from '#lib/shared/sync/sync.svelte.ts';
import type { Links } from '../model/links.ts';
import type { Player } from '../model/player.ts';

/** The server only links players already in the account. */
export async function addToAccount(players: Player[]) {
	const store = await app.store();
	for (const j of players)
		if (j.share.type === 'device')
			await store.save('player', { ...j, share: { type: 'account', id: app.account!.id }, updatedAt: Math.max(Date.now(), j.updatedAt + 1) });
	await sync.launch();
	if (sync.status === 'error') throw new Error(sync.message);
}

export async function saveLinks(l: Links) {
	await app.setSetting('links', l);
	await sync.launch();
}

export async function mergePlayers(a: Player, b: Player) {
	await addToAccount([a, b]);
	await saveLinks(await callApi<Links>('POST', '/links/merge', { player: a.id, with: b.id }));
}
