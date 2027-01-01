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
		run('DELETE FROM sessions WHERE expires_at < ?', now());
		run('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)', hash(token), account, now() + SESSION_DURATION);
		return token;
	}
	const accountOf = (session: string | undefined): string | undefined =>
		session
			? one<{ account: string }>('SELECT account FROM sessions WHERE hash = ? AND expires_at > ?', hash(session), now())?.account
			: undefined;

	/** Which site this device uses, and the day it last came. Written once a day at most. */
	function noteVisit(session: string, client: 'old' | 'waiting' | 'converted') {
		const day = new Date(now()).toISOString().slice(0, 10);
		run('UPDATE sessions SET client = ?1, seen_on = ?2 WHERE hash = ?3 AND (client IS NOT ?1 OR seen_on IS NOT ?2)', client, day, hash(session));
	}

	const closed = { session: null, body: { ok: true } };
	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/client$/,
			(r) => {
				/* The new site is there, and its data waits for the button. */
				noteVisit(r.session!, 'waiting');
				return { ok: true };
			}
		],
		[
			'POST',
			/^\/sign-out$/,
			(r) => {
				run('DELETE FROM sessions WHERE hash = ?', hash(r.session!));
				return closed;
			}
		],
		[
			'POST',
			/^\/sign-out\/everywhere$/,
			(_, account) => {
				run('DELETE FROM sessions WHERE account = ?', account);
				return closed;
			}
		]
	];
	return { open, accountOf, noteVisit, privateRoutes };
}
