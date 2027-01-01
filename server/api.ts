/** The API: puts the domains together, checks the session and answers. */
import type { DatabaseSync } from 'node:sqlite';
import { isObject } from '../src/lib/shared/model/parse.ts';
import { createAccounts } from './domains/accounts/accounts.ts';
import { createEmailAccess, type MailConfig } from './domains/accounts/email-access.ts';
import { createIdentity } from './domains/accounts/identity.ts';
import { createPasskeys } from './domains/accounts/passkeys.ts';
import { createRecoveryCodes } from './domains/accounts/recovery-codes.ts';
import { createSessions } from './domains/accounts/sessions.ts';
import { createGameRequests, type GameRequestsConfig } from './domains/game-requests/game-requests.ts';
import { createGroups } from './domains/groups/groups.ts';
import { createPhoto, type PhotoConfig } from './domains/photo/photo.ts';
import { createLinks } from './domains/players/links.ts';
import { createSync } from './domains/sync/sync.ts';
import { answerOldSite } from './legacy/routes.ts';
import { createContext } from './shared/context.ts';
import { Refusal } from './shared/refusal.ts';
import type { ApiRequest, ApiResponse, PrivateRoute, PublicRoutes } from './shared/routing.ts';

export interface ApiConfig {
	/** Public address of the site, for example https://scores.exemple.fr */
	origin: string;
	/** Reading photos. Without it, the feature is off. */
	photo?: PhotoConfig;
	/** Requests for new games. Without it, the page points to GitHub. */
	gameRequests?: GameRequestsConfig;
	/** Signing in by e-mail. Without it, passkeys and recovery codes remain. */
	mail?: MailConfig;
}

export function createApi(db: DatabaseSync, config: ApiConfig, now: () => number = Date.now) {
	const ctx = createContext(db, now);
	const links = createLinks(ctx);
	const groups = createGroups(ctx, links);
	const me = createIdentity(ctx, groups);
	const sync = createSync(ctx, groups, links, me);
	const photo = createPhoto(ctx, config.photo);
	const gameRequests = createGameRequests(ctx, config.gameRequests);
	const sessions = createSessions(ctx);
	const recoveryCodes = createRecoveryCodes(ctx, sessions, me);
	const passkeys = createPasskeys(ctx, config.origin, sessions, recoveryCodes, me);
	const emailAccess = createEmailAccess(ctx, config.mail, sessions, me);
	const accounts = createAccounts(ctx, groups, links, photo, emailAccess, me);

	const publicRoutes: PublicRoutes = {
		'GET /status': () => ({ ok: true, methods: { email: Boolean(config.mail) } }),
		...gameRequests.publicRoutes,
		...passkeys.publicRoutes,
		...recoveryCodes.publicRoutes,
		...emailAccess.publicRoutes
	};
	const privateRoutes: PrivateRoute[] = [
		sync, accounts, sessions, passkeys, recoveryCodes, emailAccess, groups, links, photo
	].flatMap((domain) => domain.privateRoutes);

	async function route(r: ApiRequest): Promise<unknown> {
		/* Browsers always send Origin when writing: other sites are refused. */
		if (r.method !== 'GET' && r.origin !== config.origin) throw new Refusal(403, 'Origine refusée.');
		const open = publicRoutes[`${r.method} ${r.path}`];
		if (open) return open(r);
		const found = privateRoutes.find(([method, path]) => method === r.method && path.test(r.path));
		if (!found) throw new Refusal(404, 'Adresse inconnue.');
		const account = sessions.accountOf(r.session);
		if (!account) throw new Refusal(401, 'Votre session a expiré. Reconnectez-vous.');
		ctx.brake(`account:${account}`, 300);
		if (r.client || r.path === '/sync') sessions.noteVisit(r.session!, r.client ?? 'converted');
		const [, path, handle] = found;
		return handle(r, account, path.exec(r.path)!.slice(1));
	}

	async function answerCurrent(r: ApiRequest): Promise<ApiResponse> {
		try {
			const result = await route(r);
			if (isObject(result) && 'session' in result)
				return { status: 200, body: result.body, session: result.session as string | null };
			return { status: 200, body: result };
		} catch (e) {
			if (e instanceof Refusal) return { status: e.status, body: { message: e.message } };
			console.error(e);
			return { status: 500, body: { message: 'Le serveur a rencontré une erreur. Réessayez plus tard.' } };
		}
	}
	const answer = async (r: ApiRequest): Promise<ApiResponse> => (await answerOldSite(r, answerCurrent)) ?? answerCurrent(r);
	return Object.assign(answer, { isSignedIn: (session: string | undefined) => sessions.accountOf(session) !== undefined });
}
