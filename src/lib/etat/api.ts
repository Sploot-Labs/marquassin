import { resolve } from '$app/paths';

export class ErreurApi extends Error {
	/** 0 : le serveur n'a pas répondu. */
	statut: number;
	constructor(statut: number, message: string) {
		super(message);
		this.statut = statut;
	}
}

export async function appeler<T>(methode: string, chemin: string, corps?: unknown): Promise<T> {
	let r: Response;
	try {
		r = await fetch(`${resolve('/').replace(/\/$/, '')}/api${chemin}`, {
			method: methode,
			credentials: 'same-origin',
			headers: corps === undefined ? {} : { 'Content-Type': 'application/json' },
			body: corps === undefined ? undefined : JSON.stringify(corps)
		});
	} catch {
		throw new ErreurApi(0, 'Pas de réseau. Vos parties restent sur cet appareil, réessayez une fois connecté.');
	}
	if (!r.headers.get('content-type')?.includes('application/json'))
		throw new ErreurApi(501, "Ce site est publié sans serveur de comptes. Les parties restent sur l'appareil.");
	const d = (await r.json()) as T & { message?: string };
	if (!r.ok) throw new ErreurApi(r.status, d.message ?? 'Le serveur a refusé la demande. Réessayez.');
	return d;
}
export const direErreur = (e: unknown): string =>
	e instanceof Error && e.message ? e.message : 'Une erreur est survenue. Réessayez.';
