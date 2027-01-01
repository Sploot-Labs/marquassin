import { resolve } from '$app/paths';

export class ApiError extends Error {
	/** 0: the server did not answer. */
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export async function callApi<T>(method: string, path: string, body?: unknown): Promise<T> {
	let r: Response;
	try {
		r = await fetch(`${resolve('/').replace(/\/$/, '')}/api${path}`, {
			method: method,
			credentials: 'same-origin',
			headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch {
		throw new ApiError(0, 'Pas de réseau. Vos parties restent sur cet appareil, réessayez une fois connecté.');
	}
	if (!r.headers.get('content-type')?.includes('application/json'))
		throw new ApiError(501, "Ce site est publié sans serveur de comptes. Les parties restent sur l'appareil.");
	const d = (await r.json()) as T & { message?: string };
	if (!r.ok) throw new ApiError(r.status, d.message ?? 'Le serveur a refusé la demande. Réessayez.');
	return d;
}
export const errorText = (e: unknown): string =>
	e instanceof Error && e.message ? e.message : 'Une erreur est survenue. Réessayez.';
