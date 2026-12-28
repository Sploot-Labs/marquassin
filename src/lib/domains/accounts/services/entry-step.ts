import { localSetting } from '#lib/shared/storage/local.ts';

/*
 * Current step of a sign-in by e-mail. On iPhone, the app often reloads when it is left to
 * read the e-mail: without this copy, everything would have to be done again.
 */
interface Steps {
	/** A code was sent. One step per use: signing in, or changing address. */
	'/entrer': { demande: string; email: string; envoyeLe: number; expireLe: number };
	'/acces/email': { demande: string; email: string; envoyeLe: number; expireLe: number };
	/** The address is proven, a name or an account is missing. */
	preuve: { preuve: string; email: string; expireLe: number };
}
export type Step<K extends keyof Steps> = Steps[K];

export function readStep<K extends keyof Steps>(k: K): Steps[K] | null {
	try {
		const step = JSON.parse(localSetting(`entree:${k}`) || 'null') as Steps[K] | null;
		return step && step.expireLe > Date.now() ? step : null;
	} catch {
		return null;
	}
}
export const saveStep = <K extends keyof Steps>(k: K, step: Steps[K] | null) => void localSetting(`entree:${k}`, step ? JSON.stringify(step) : '');
