import type { Share } from '../model/document.ts';
import { app } from './app.svelte.ts';

export function shareName(p: Share): string {
	if (p.type === 'device') return 'Cet appareil seulement';
	if (p.type === 'account') {
		if (!p.id || !app.account || p.id === app.account.id) return 'Mon compte';
		const by = app.links?.relatives.find((x) => x.id === p.id)?.name;
		return by ? `Saisie par ${by}` : "Saisie par quelqu'un d'autre";
	}
	return `Groupe ${app.group(p.id)?.name ?? 'quitté'}`;
}
