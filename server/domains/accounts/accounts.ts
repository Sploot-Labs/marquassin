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
		['GET', /^\/moi$/, (_, account) => ({ ...me(account), photos: photo.gamesFor(account) })],
		[
			'GET',
			/^\/compte\/export$/,
			(_, account) => ({
				...me(account),
				acces: emailAccess.stateOf(account),
				liens: links.state(account),
				documents: all<{ type: string; portee: string; contenu: string }>(
					"SELECT * FROM documents WHERE portee = ?1 OR auteur = ?2 OR (type = 'partie' AND id IN (SELECT partie FROM vues WHERE compte = ?2 AND masquee = 0))",
					`compte:${account}`,
					account
				).map((d) => ({ type: d.type, portee: d.portee, contenu: JSON.parse(d.contenu) as unknown }))
			})
		],
		[
			'DELETE',
			/^\/compte$/,
			(_, account) =>
				transaction(() => {
					groups.leaveAll(account);
					links.bequeath(account);
					run('DELETE FROM documents WHERE portee = ?', `compte:${account}`);
					run('DELETE FROM retraits WHERE portee = ?', `compte:${account}`);
					run("UPDATE documents SET auteur = '' WHERE auteur = ?", account);
					run('DELETE FROM comptes WHERE id = ?', account);
					return { session: null, body: { ok: true } };
				})
		]
	];
	return { privateRoutes };
}
