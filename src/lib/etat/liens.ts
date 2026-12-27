import type { Bilan } from '../moteur/stats.ts';
import { traduire } from '../moteur/partie.ts';
import type { Joueur, Partie } from '../moteur/types.ts';
import { appeler } from './api.ts';
import { app, type Liens } from './app.svelte.ts';
import { synchro } from './synchro.svelte.ts';

/** La partie vient du compte de quelqu'un d'autre. */
export const estRecue = (p: Partie): boolean => p.partage.type === 'compte' && p.partage.id !== app.compte?.id;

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
/** Une carte par personne : les doublons réunis ne se montrent plus. */
export const cartes = (l: Joueur[]): Joueur[] => l.filter((j) => !app.liens?.alias[j.id]);
/** Le premier couple de cartes au même nom qui pourrait être une seule personne. */
export function doublon(l: Joueur[], refus: readonly string[]): [Joueur, Joueur] | null {
	const compte = (j: Joueur) => app.liens?.fiches[j.id]?.compte;
	for (const [i, a] of l.entries())
		for (const b of l.slice(i + 1))
			if (memeNom(a.nom, b.nom) && !(compte(a) && compte(b)) && !refus.includes(cleCouple(a, b))) return [a, b];
	return null;
}
export const cleCouple = (a: Joueur, b: Joueur) => [a.id, b.id].sort().join(' ');
export async function reunir(a: Joueur, b: Joueur) {
	await mettreAuCompte([a, b]);
	await garderLiens(await appeler<Liens>('POST', '/liens/reunir', { joueur: a.id, avec: b.id }));
}

export const memeNom = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;
