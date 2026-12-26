import { local } from './app.svelte.ts';

/*
 * Étape en cours d'une entrée par e-mail. Sur iPhone, l'application se recharge souvent
 * quand on la quitte pour lire le courriel : sans cette copie, il faudrait tout refaire.
 */
interface Etapes {
	/** Un code est parti. Une étape par usage : entrer, ou changer d'adresse. */
	'/entrer': { demande: string; email: string; envoyeLe: number; expireLe: number };
	'/acces/email': { demande: string; email: string; envoyeLe: number; expireLe: number };
	/** L'adresse est prouvée, il manque un nom ou un compte. */
	preuve: { preuve: string; email: string; expireLe: number };
}
export type Etape<K extends keyof Etapes> = Etapes[K];

export function lireEtape<K extends keyof Etapes>(k: K): Etapes[K] | null {
	try {
		const e = JSON.parse(local(`entree:${k}`) || 'null') as Etapes[K] | null;
		return e && e.expireLe > Date.now() ? e : null;
	} catch {
		return null;
	}
}
export const garderEtape = <K extends keyof Etapes>(k: K, e: Etapes[K] | null) => void local(`entree:${k}`, e ? JSON.stringify(e) : '');
