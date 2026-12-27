import type { Bilan } from '../moteur/stats.ts';
import type { Joueur, Partie } from '../moteur/types.ts';
import { appeler } from './api.ts';
import { app, type Liens } from './app.svelte.ts';
import { synchro } from './synchro.svelte.ts';

/** La partie vient du compte de quelqu'un d'autre. */
export const estRecue = (p: Partie): boolean => p.partage.type === 'compte' && p.partage.id !== app.compte?.id;

/** Remplace les joueurs d'une autre liste par les miens, avec mes prénoms. Pour lire, jamais pour enregistrer. */
export function traduire(p: Partie, alias: Record<string, string>, noms: ReadonlyMap<string, string>): Partie {
	if (!p.participants.some((x) => x.joueurs.some((j) => alias[j.id]))) return p;
	return {
		...p,
		participants: p.participants.map((x) => {
			const joueurs = x.joueurs.map((j) => {
				const mien = alias[j.id];
				return mien ? { id: mien, nom: noms.get(mien) ?? j.nom } : j;
			});
			const seul = x.joueurs.length === 1 && x.nom === x.joueurs[0]!.nom;
			return { ...x, joueurs, nom: seul ? joueurs[0]!.nom : x.nom };
		})
	};
}
export async function listerParties(): Promise<Partie[]> {
	const depot = await app.depot();
	const parties = await depot.lister('partie');
	const alias = app.liens?.alias ?? {};
	if (!Object.keys(alias).length) return parties;
	const noms = new Map((await depot.lister('joueur')).map((j) => [j.id, j.nom]));
	return parties.map((p) => traduire(p, alias, noms));
}

/** Les derniers bilans reçus, puis ceux du serveur s'il répond. */
export async function lireBilans(montrer: (b: Record<string, Bilan>) => void) {
	const depot = await app.depot();
	if (!app.compte || !Object.keys({ ...app.liens?.fiches, ...app.liens?.alias }).length) return montrer({});
	const cle = `bilans:${app.compte.id}`;
	montrer((await depot.reglage<Record<string, Bilan>>(cle)) ?? {});
	const b = await appeler<Record<string, Bilan>>('GET', '/bilans').catch(() => null);
	if (!b) return;
	await depot.regler(cle, b);
	montrer(b);
}

/** Le serveur ne relie que des joueurs déjà dans le compte. */
export async function mettreAuCompte(joueurs: Joueur[]) {
	const depot = await app.depot();
	for (const j of joueurs)
		if (j.partage.type === 'appareil')
			await depot.enregistrer('joueur', { ...j, partage: { type: 'compte', id: app.compte!.id }, modifieLe: Math.max(Date.now(), j.modifieLe + 1) });
	await synchro.lancer();
	if (synchro.etat === 'erreur') throw new Error(synchro.message);
}
export async function garderLiens(l: Liens) {
	await app.regler('liens', l);
	await synchro.lancer();
}
export const memeNom = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
