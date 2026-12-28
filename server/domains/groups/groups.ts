/** Groups, their members, their invitations and the families they are compared with. */
import type { Match } from '../../../src/lib/domains/match/model/match.ts';
import { computeStatistics, league } from '../../../src/lib/domains/stats/model/stats.ts';
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import { groupByFour, hash, newCode, newId, normalizeCode } from '../../shared/codes.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { DAY } from '../../shared/time.ts';
import type { Links } from '../players/links.ts';

const INVITATION_DURATION = 7 * DAY;
const GROUPS_MAX = 20;

export type Groups = ReturnType<typeof createGroups>;
export function createGroups(ctx: Context, links: Links) {
	const { one, all, run, now } = ctx;

	const listFor = (account: string) =>
		all<{ id: string; nom: string; role: string }>(
			'SELECT g.id, g.nom, m.role FROM groupes g JOIN membres m ON m.groupe = g.id WHERE m.compte = ? ORDER BY g.nom',
			account
		);
	const role = (group: string, account: string) =>
		one<{ role: string }>('SELECT role FROM membres WHERE groupe = ? AND compte = ?', group, account)?.role;
	function requireMember(group: string, account: string, admin = false) {
		const r = role(group, account);
		/* Same answer for a missing group and a forbidden one. */
		if (!r) throw new Refusal(404, "Ce groupe n'existe pas, ou vous n'en faites pas partie.");
		if (admin && r !== 'admin') throw new Refusal(403, "Seul un responsable du groupe peut faire cela.");
	}
	function requireRoom(account: string) {
		if (listFor(account).length >= GROUPS_MAX) throw new Refusal(400, 'Vous avez déjà 20 groupes.');
	}

	/** The last member takes the group away; otherwise someone always runs it. */
	function leave(group: string, account: string) {
		run('DELETE FROM membres WHERE groupe = ? AND compte = ?', group, account);
		const first = one<{ compte: string }>(
			"SELECT compte FROM membres WHERE groupe = ? ORDER BY role = 'admin' DESC, depuis LIMIT 1",
			group
		);
		if (!first) {
			run('DELETE FROM documents WHERE portee = ?', `groupe:${group}`);
			run('DELETE FROM retraits WHERE portee = ?', `groupe:${group}`);
			run('DELETE FROM groupes WHERE id = ?', group);
		} else run("UPDATE membres SET role = 'admin' WHERE groupe = ? AND compte = ?", group, first.compte);
	}
	function leaveAll(account: string) {
		for (const g of all<{ groupe: string }>('SELECT groupe FROM membres WHERE compte = ?', account)) leave(g.groupe, account);
	}

	const matchesOf = (group: string): Match[] =>
		links.unify(
			group,
			all<{ contenu: string }>(
				"SELECT contenu FROM documents WHERE portee = ? AND type = 'partie' AND supprime = 0",
				`groupe:${group}`
			).map((l) => JSON.parse(l.contenu) as Match)
		);

	function readInvitation(body: unknown) {
		const code = normalizeCode(readText(body, 'code', 40, "Écrivez le code d'invitation."));
		const found = one<{ usage: string; groupe: string; nom: string }>(
			`SELECT i.usage, i.groupe, g.nom FROM invitations i JOIN groupes g ON g.id = i.groupe
			 WHERE i.empreinte = ? AND i.expire_le > ?`,
			hash(code),
			now()
		);
		if (!found) throw new Refusal(404, "Ce code n'existe pas ou a expiré. Demandez-en un nouveau.");
		return found;
	}

	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/groupes$/,
			(r, account) => {
				const name = readText(r.body, 'nom', 40, 'Écrivez un nom de 40 caractères au plus.');
				requireRoom(account);
				const id = newId();
				return ctx.transaction(() => {
					run('INSERT INTO groupes VALUES (?, ?, ?)', id, name, now());
					run("INSERT INTO membres VALUES (?, ?, 'admin', ?)", id, account, now());
					return { id, groupes: listFor(account) };
				});
			}
		],
		[
			'GET',
			/^\/groupes\/([0-9a-f]{32})$/,
			(_, account, [id]) => {
				requireMember(id!, account);
				const families = all<{ id: string; nom: string }>(
					`SELECT id, nom FROM groupes WHERE id IN
					 (SELECT b FROM liens WHERE a = ? UNION SELECT a FROM liens WHERE b = ?) ORDER BY nom`,
					id!,
					id!
				);
				const group = one<{ id: string; nom: string }>('SELECT id, nom FROM groupes WHERE id = ?', id!)!;
				return {
					groupe: { ...group, role: role(id!, account) },
					membres: all(
						'SELECT c.id, c.nom, m.role FROM membres m JOIN comptes c ON c.id = m.compte WHERE m.groupe = ? ORDER BY m.depuis',
						id!
					),
					familles: families,
					classement: computeStatistics(matchesOf(id!)),
					ligue: families.length
						? league([group, ...families].map((x) => ({ id: x.id, parties: matchesOf(x.id) })))
						: null
				};
			}
		],
		[
			'POST',
			/^\/groupes\/([0-9a-f]{32})\/invitations$/,
			(r, account, [group]) => {
				const usage = isObject(r.body) && r.body.usage === 'ligue' ? 'ligue' : 'membre';
				requireMember(group!, account, true);
				run('DELETE FROM invitations WHERE expire_le < ?', now());
				const code = newCode(12);
				run('INSERT INTO invitations VALUES (?, ?, ?, ?)', hash(code), usage, group!, now() + INVITATION_DURATION);
				return { code: groupByFour(code), expireLe: now() + INVITATION_DURATION };
			}
		],
		[
			'POST',
			/^\/invitations\/lire$/,
			(r) => {
				ctx.brake(`code:${r.ip}`, 20);
				const invitation = readInvitation(r.body);
				return { usage: invitation.usage, groupe: invitation.nom };
			}
		],
		[
			'POST',
			/^\/invitations\/accepter$/,
			(r, account) => {
				ctx.brake(`code:${r.ip}`, 20);
				const invitation = readInvitation(r.body);
				if (invitation.usage === 'membre') {
					requireRoom(account);
					run("INSERT OR IGNORE INTO membres VALUES (?, ?, 'membre', ?)", invitation.groupe, account, now());
					return { groupe: invitation.groupe, groupes: listFor(account) };
				}
				const mine = readText(r.body, 'avec', 32, 'Choisissez le groupe à relier.');
				requireMember(mine, account, true);
				if (mine === invitation.groupe) throw new Refusal(400, 'Un groupe ne peut pas se comparer à lui-même.');
				const [a, b] = [mine, invitation.groupe].sort();
				run('INSERT OR IGNORE INTO liens VALUES (?, ?, ?)', a!, b!, now());
				return { groupe: mine, groupes: listFor(account) };
			}
		],
		[
			'DELETE',
			/^\/groupes\/([0-9a-f]{32})\/familles\/([0-9a-f]{32})$/,
			(_, account, [group, other]) => {
				requireMember(group!, account, true);
				const [a, b] = [group!, other!].sort();
				run('DELETE FROM liens WHERE a = ? AND b = ?', a!, b!);
				return { ok: true };
			}
		],
		[
			'DELETE',
			/^\/groupes\/([0-9a-f]{32})\/membres\/([0-9a-f]{32})$/,
			(_, account, [group, who]) => {
				requireMember(group!, account, who !== account);
				ctx.transaction(() => leave(group!, who!));
				return { groupes: listFor(account) };
			}
		]
	];
	return { role, listFor, leaveAll, privateRoutes };
}
