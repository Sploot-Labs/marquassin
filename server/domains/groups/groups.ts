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
		all<{ id: string; name: string; role: string }>(
			'SELECT g.id, g.name, m.role FROM groups g JOIN members m ON m.group_id = g.id WHERE m.account = ? ORDER BY g.name',
			account
		);
	const role = (group: string, account: string) =>
		one<{ role: string }>('SELECT role FROM members WHERE group_id = ? AND account = ?', group, account)?.role;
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
		run('DELETE FROM members WHERE group_id = ? AND account = ?', group, account);
		const first = one<{ account: string }>(
			"SELECT account FROM members WHERE group_id = ? ORDER BY role = 'admin' DESC, since LIMIT 1",
			group
		);
		if (!first) {
			for (const table of ['documents', 'unconverted']) run(`DELETE FROM ${table} WHERE scope = ?`, `group:${group}`);
			run('DELETE FROM withdrawals WHERE scope = ?', `group:${group}`);
			run('DELETE FROM groups WHERE id = ?', group);
		} else run("UPDATE members SET role = 'admin' WHERE group_id = ? AND account = ?", group, first.account);
	}
	function leaveAll(account: string) {
		for (const g of all<{ group_id: string }>('SELECT group_id FROM members WHERE account = ?', account)) leave(g.group_id, account);
	}

	const matchesOf = (group: string): Match[] =>
		links.unify(
			group,
			all<{ content: string }>(
				"SELECT content FROM documents WHERE scope = ? AND type = 'match' AND deleted = 0",
				`group:${group}`
			).map((l) => JSON.parse(l.content) as Match)
		);

	function readInvitation(body: unknown) {
		const code = normalizeCode(readText(body, 'code', 40, "Écrivez le code d'invitation."));
		const found = one<{ usage: string; group_id: string; name: string }>(
			`SELECT i.usage, i.group_id, g.name FROM invitations i JOIN groups g ON g.id = i.group_id
			 WHERE i.hash = ? AND i.expires_at > ?`,
			hash(code),
			now()
		);
		if (!found) throw new Refusal(404, "Ce code n'existe pas ou a expiré. Demandez-en un nouveau.");
		return found;
	}

	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/groups$/,
			(r, account) => {
				const name = readText(r.body, 'name', 40, 'Écrivez un nom de 40 caractères au plus.');
				requireRoom(account);
				const id = newId();
				return ctx.transaction(() => {
					run('INSERT INTO groups VALUES (?, ?, ?)', id, name, now());
					run("INSERT INTO members VALUES (?, ?, 'admin', ?)", id, account, now());
					return { id, groups: listFor(account) };
				});
			}
		],
		[
			'GET',
			/^\/groups\/([0-9a-f]{32})$/,
			(_, account, [id]) => {
				requireMember(id!, account);
				const families = all<{ id: string; name: string }>(
					`SELECT id, name FROM groups WHERE id IN
					 (SELECT b FROM group_links WHERE a = ? UNION SELECT a FROM group_links WHERE b = ?) ORDER BY name`,
					id!,
					id!
				);
				const group = one<{ id: string; name: string }>('SELECT id, name FROM groups WHERE id = ?', id!)!;
				return {
					group: { ...group, role: role(id!, account) },
					members: all(
						'SELECT c.id, c.name, m.role FROM members m JOIN accounts c ON c.id = m.account WHERE m.group_id = ? ORDER BY m.since',
						id!
					),
					families,
					ranking: computeStatistics(matchesOf(id!)),
					league: families.length
						? league([group, ...families].map((x) => ({ id: x.id, matches: matchesOf(x.id) })))
						: null
				};
			}
		],
		[
			'POST',
			/^\/groups\/([0-9a-f]{32})\/invitations$/,
			(r, account, [group]) => {
				const usage = isObject(r.body) && r.body.usage === 'league' ? 'league' : 'member';
				requireMember(group!, account, true);
				run('DELETE FROM invitations WHERE expires_at < ?', now());
				const code = newCode(12);
				run('INSERT INTO invitations VALUES (?, ?, ?, ?)', hash(code), usage, group!, now() + INVITATION_DURATION);
				return { code: groupByFour(code), expiresAt: now() + INVITATION_DURATION };
			}
		],
		[
			'POST',
			/^\/invitations\/read$/,
			(r) => {
				ctx.brake(`code:${r.ip}`, 20);
				const invitation = readInvitation(r.body);
				return { usage: invitation.usage, group: invitation.name };
			}
		],
		[
			'POST',
			/^\/invitations\/accept$/,
			(r, account) => {
				ctx.brake(`code:${r.ip}`, 20);
				const invitation = readInvitation(r.body);
				if (invitation.usage === 'member') {
					requireRoom(account);
					run("INSERT OR IGNORE INTO members VALUES (?, ?, 'member', ?)", invitation.group_id, account, now());
					return { group: invitation.group_id, groups: listFor(account) };
				}
				const mine = readText(r.body, 'with', 32, 'Choisissez le groupe à relier.');
				requireMember(mine, account, true);
				if (mine === invitation.group_id) throw new Refusal(400, 'Un groupe ne peut pas se comparer à lui-même.');
				const [a, b] = [mine, invitation.group_id].sort();
				run('INSERT OR IGNORE INTO group_links VALUES (?, ?, ?)', a!, b!, now());
				return { group: mine, groups: listFor(account) };
			}
		],
		[
			'DELETE',
			/^\/groups\/([0-9a-f]{32})\/families\/([0-9a-f]{32})$/,
			(_, account, [group, other]) => {
				requireMember(group!, account, true);
				const [a, b] = [group!, other!].sort();
				run('DELETE FROM group_links WHERE a = ? AND b = ?', a!, b!);
				return { ok: true };
			}
		],
		[
			'DELETE',
			/^\/groups\/([0-9a-f]{32})\/members\/([0-9a-f]{32})$/,
			(_, account, [group, who]) => {
				requireMember(group!, account, who !== account);
				ctx.transaction(() => leave(group!, who!));
				return { groups: listFor(account) };
			}
		]
	];
	return { role, listFor, leaveAll, privateRoutes };
}
