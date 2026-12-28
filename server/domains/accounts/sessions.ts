import { randomBytes } from 'node:crypto';
import { hash } from '../../shared/codes.ts';
import type { Context } from '../../shared/context.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { DAY } from '../../shared/time.ts';

export const SESSION_DURATION = 180 * DAY;

export type Sessions = ReturnType<typeof createSessions>;
export function createSessions({ one, run, now }: Context) {
	/** Only the hash is stored: a stolen database opens no account. */
	function open(account: string): string {
		const token = randomBytes(32).toString('base64url');
		run('DELETE FROM sessions WHERE expire_le < ?', now());
		run('INSERT INTO sessions VALUES (?, ?, ?)', hash(token), account, now() + SESSION_DURATION);
		return token;
	}
	const accountOf = (session: string | undefined): string | undefined =>
		session
			? one<{ compte: string }>('SELECT compte FROM sessions WHERE empreinte = ? AND expire_le > ?', hash(session), now())?.compte
			: undefined;

	const closed = { session: null, body: { ok: true } };
	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/deconnexion$/,
			(r) => {
				run('DELETE FROM sessions WHERE empreinte = ?', hash(r.session!));
				return closed;
			}
		],
		[
			'POST',
			/^\/deconnexion\/partout$/,
			(_, account) => {
				run('DELETE FROM sessions WHERE compte = ?', account);
				return closed;
			}
		]
	];
	return { open, accountOf, privateRoutes };
}
