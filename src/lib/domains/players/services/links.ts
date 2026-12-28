import { callApi } from '#lib/shared/api.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import { sync } from '#lib/shared/sync/sync.svelte.ts';
import type { Links } from '../model/links.ts';
import type { Player } from '../model/player.ts';

/** The server only links players already in the account. */
export async function addToAccount(players: Player[]) {
	const store = await app.store();
	for (const j of players)
		if (j.partage.type === 'appareil')
			await store.save('joueur', { ...j, partage: { type: 'compte', id: app.account!.id }, modifieLe: Math.max(Date.now(), j.modifieLe + 1) });
	await sync.launch();
	if (sync.status === 'erreur') throw new Error(sync.message);
}

export async function saveLinks(l: Links) {
	await app.setSetting('links', l);
	await sync.launch();
}

export async function mergePlayers(a: Player, b: Player) {
	await addToAccount([a, b]);
	await saveLinks(await callApi<Links>('POST', '/liens/reunir', { joueur: a.id, avec: b.id }));
}
