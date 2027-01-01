import { callApi } from '#lib/shared/api.ts';
import { app } from '#lib/shared/state/app.svelte.ts';
import type { PlayerRecord } from '../model/stats.ts';

/** The last records received, then those of the server if it answers. */
export async function loadRecords(show: (b: Record<string, PlayerRecord>) => void) {
	const store = await app.store();
	if (!app.account || !Object.keys({ ...app.links?.fiches, ...app.links?.alias }).length) return show({});
	const key = `bilans:${app.account.id}`;
	show((await store.getSetting<Record<string, PlayerRecord>>(key)) ?? {});
	const b = await callApi<Record<string, PlayerRecord>>('GET', '/bilans').catch(() => null);
	if (!b) return;
	await store.setSetting(key, b);
	show(b);
}
