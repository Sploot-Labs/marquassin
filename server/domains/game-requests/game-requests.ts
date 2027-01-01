/** Asking for a new game, without an account. */
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { ApiRequest, PublicRoutes } from '../../shared/routing.ts';
import { DAY, MINUTE } from '../../shared/time.ts';
import type { SubmitRequest } from './github.ts';

export interface GameRequestsConfig {
	/** Requests per day, for the whole site. */
	limit: number;
	submit: SubmitRequest;
}

export function createGameRequests(ctx: Context, config: GameRequestsConfig | undefined) {
	const { one, run } = ctx;

	/** The network address is only used by the brake, in memory. */
	async function request(r: ApiRequest) {
		if (!config) throw new Refusal(404, 'Ce site ne prend pas de demande de jeu.');
		const game = readText(r.body, 'game', 80, 'Écrivez le nom du jeu, en 80 caractères au plus.').replace(/\s+/g, ' ');
		const scoring = readText(r.body, 'scoring', 3000, 'Expliquez comment les points se comptent, en 3 000 caractères au plus.');
		const raw = isObject(r.body) ? r.body.link : '';
		const link = typeof raw === 'string' ? raw.trim() : '';
		if (link && (link.length > 500 || !/^https:\/\/[^\s]+$/.test(link) || !URL.canParse(link)))
			throw new Refusal(400, 'Le lien du livret doit commencer par https://');
		const key = game.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
		if (!key) throw new Refusal(400, 'Écrivez le nom du jeu.');

		const t = ctx.now();
		ctx.brake(`demande:${r.ip}`, 5, DAY, 'Vous avez déjà fait cinq demandes. Réessayez demain.');
		const known = one<{ requested_at: number; link: string }>('SELECT requested_at, link FROM game_requests WHERE key = ?', key);
		if (known?.link && known.requested_at > t - 90 * DAY) return { link: known.link, already: true };
		if (known && known.requested_at > t - MINUTE) throw new Refusal(409, 'Ce jeu est en cours de demande. Réessayez dans une minute.');
		const { n } = one<{ n: number }>('SELECT count(*) AS n FROM game_requests WHERE requested_at > ?', t - DAY)!;
		if (n >= config.limit) throw new Refusal(429, "Beaucoup de jeux ont été demandés aujourd'hui. Réessayez demain.");
		/* Noted before it is sent: two requests at once do not open two issues. */
		run('INSERT OR REPLACE INTO game_requests VALUES (?, ?, ?)', key, t, '');
		try {
			const address = await config.submit({ game, link, scoring });
			run('UPDATE game_requests SET link = ? WHERE key = ?', address, key);
			return { link: address, already: false };
		} catch (e) {
			run('DELETE FROM game_requests WHERE key = ?', key);
			console.error(`Demande de jeu impossible : ${(e as Error).message}`);
			throw new Refusal(503, "La demande n'est pas partie. Votre texte est toujours là, réessayez dans un moment.");
		}
	}

	const publicRoutes: PublicRoutes = {
		'GET /game-requests': () => ({ open: Boolean(config) }),
		'POST /game-requests': request
	};
	return { publicRoutes };
}
