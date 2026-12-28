import type { Share } from '../model/document.ts';
import { app } from './app.svelte.ts';

export function shareName(p: Share): string {
	if (p.type === 'appareil') return 'Cet appareil seulement';
	if (p.type === 'compte') {
		if (!p.id || !app.account || p.id === app.account.id) return 'Mon compte';
		const by = app.links?.proches.find((x) => x.id === p.id)?.nom;
		return by ? `Saisie par ${by}` : "Saisie par quelqu'un d'autre";
	}
	return `Groupe ${app.group(p.id)?.nom ?? 'quitté'}`;
}
