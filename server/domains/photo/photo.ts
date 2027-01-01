/** Who may have a photo read, for which games and how many times a day. */
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { ReadingFailure, type PhotoGame, type PhotoReader } from './reader.ts';

export interface PhotoConfig {
	accounts: ReadonlySet<string>;
	/** Photos per day and per account. */
	limit: number;
	games: Map<string, PhotoGame>;
	read: PhotoReader;
}

/** Characters in base64, about 3.7 MB. The site sends much less. */
const PHOTO_SIZE = 5_000_000;

export type Photo = ReturnType<typeof createPhoto>;
export function createPhoto({ run, now }: Context, config: PhotoConfig | undefined) {
	/** Games this account can read from a photo, with the version of their sheet. `null`: the feature is off. */
	const gamesFor = (account: string): Record<string, number> | null =>
		!config
			? null
			: config.accounts.has(account)
				? Object.fromEntries([...config.games].map(([id, x]) => [id, x.sheet.version]))
				: {};

	async function readPhoto(account: string, body: unknown) {
		if (!config) throw new Refusal(404, 'Adresse inconnue.');
		if (!config.accounts.has(account))
			throw new Refusal(403, 'Ce compte ne peut pas lire de photo. Demandez à la personne qui gère ce site.');
		if (!isObject(body)) throw new Refusal(400, 'Demande incomplète.');
		const game = config.games.get(String(body.game));
		if (!game) throw new Refusal(404, 'Ce jeu ne se compte pas en photo.');
		if (body.version !== game.sheet.version)
			throw new Refusal(409, 'Cette partie suit une autre version de la feuille. Saisissez les points à la main.');
		const { image } = body;
		if (typeof image === 'string' && image.length > PHOTO_SIZE) throw new Refusal(413, 'Cette photo est trop lourde.');
		/* /9j/: how any JPEG starts in base64. */
		if (typeof image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)) throw new Refusal(400, 'Demande incomplète.');

		/* Counted before the call, in one statement: two requests at once do not exceed the limit. */
		const day = new Date(now()).toISOString().slice(0, 10);
		run('DELETE FROM photos WHERE account = ? AND day < ?', account, day);
		const taken = run(
			'INSERT INTO photos VALUES (?, ?, 1) ON CONFLICT (account, day) DO UPDATE SET n = n + 1 WHERE n < ?',
			account,
			day,
			config.limit
		);
		if (!taken.changes)
			throw new Refusal(429, 'La limite de photos du jour est atteinte. Réessayez demain, ou saisissez les points à la main.');
		try {
			return await config.read(game, image);
		} catch (e) {
			if (!(e instanceof ReadingFailure)) throw e;
			console.error(`Lecture de photo, ${e.reason} : ${e.message}`);
			throw e.reason === 'service'
				? new Refusal(503, 'La lecture des photos ne répond pas. Réessayez, ou saisissez les points à la main.')
				: new Refusal(502, "La photo n'a pas pu être lue. Reprenez-la, ou saisissez les points à la main.");
		}
	}

	const privateRoutes: PrivateRoute[] = [['POST', /^\/photo\/read$/, (r, account) => readPhoto(account, r.body)]];
	return { gamesFor, privateRoutes };
}
