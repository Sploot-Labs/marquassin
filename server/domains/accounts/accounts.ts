/** Reading, exporting and deleting an account. */
import type { Context } from '../../shared/context.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import type { Groups } from '../groups/groups.ts';
import type { Photo } from '../photo/photo.ts';
import type { Links } from '../players/links.ts';
import type { EmailAccess } from './email-access.ts';

export function createAccounts(
	{ all, run, transaction }: Context,
	groups: Groups,
	links: Links,
	photo: Photo,
	emailAccess: EmailAccess,
	me: (account: string) => object
) {
	const privateRoutes: PrivateRoute[] = [
		['GET', /^\/me$/, (_, account) => ({ ...me(account), photos: photo.gamesFor(account) })],
		[
			'GET',
			/^\/account\/export$/,
			(_, account) => ({
				...me(account),
				access: emailAccess.stateOf(account),
				links: links.state(account),
				documents: all<{ type: string; scope: string; content: string }>(
					"SELECT * FROM documents WHERE scope = ?1 OR author = ?2 OR (type = 'match' AND id IN (SELECT match_id FROM views WHERE account = ?2 AND hidden = 0))",
					`account:${account}`,
					account
				).map((d) => ({ type: d.type, scope: d.scope, content: JSON.parse(d.content) as unknown })),
				/* As they were: the server could not read them when the names changed. */
				unconverted: all<{ type: string; scope: string; content: string }>(
					'SELECT type, scope, content FROM unconverted WHERE scope = ? OR author = ?',
					`account:${account}`,
					account
				).map((d) => ({ ...d }))
			})
		],
		[
			'DELETE',
			/^\/account$/,
			(_, account) =>
				transaction(() => {
					groups.leaveAll(account);
					links.bequeath(account);
					for (const table of ['documents', 'unconverted']) {
						run(`DELETE FROM ${table} WHERE scope = ?`, `account:${account}`);
						run(`UPDATE ${table} SET author = '' WHERE author = ?`, account);
					}
					run('DELETE FROM withdrawals WHERE scope = ?', `account:${account}`);
					run('DELETE FROM accounts WHERE id = ?', account);
					return { session: null, body: { ok: true } };
				})
		]
	];
	return { privateRoutes };
}
