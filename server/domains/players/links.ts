/**
 * Players linked between accounts. Each account keeps its own list of players, and a card says which
 * person a player stands for. This file puts the parts together and holds their routes.
 */
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { createAliases } from './aliases.ts';
import { ALREADY_LINKED, createPeople } from './people.ts';
import { createProposals, readKey } from './proposals.ts';
import { createRelatives } from './relatives.ts';
import { createSeparation } from './separation.ts';
import { createVisibility } from './visibility.ts';

export type Links = ReturnType<typeof createLinks>;
export function createLinks(ctx: Context) {
	const { all, run, transaction } = ctx;
	const relatives = createRelatives(ctx);
	const people = createPeople(ctx);
	const visibility = createVisibility(ctx, relatives, people);
	const aliases = createAliases(ctx, relatives, people);
	const separation = createSeparation(ctx, people, visibility, aliases);
	const proposals = createProposals(ctx, relatives, people, visibility);

	/** Sent with every synchronisation. */
	const state = (account: string) => ({
		identifier: relatives.identifierOf(account),
		me: people.selfIn(account),
		relatives: relatives.listOf(account),
		cards: Object.fromEntries(
			people.cardsOf(account).map((f) => [
				f.player,
				{
					account: f.account,
					/* Who this player without an account is shared with. */
					with: f.account ? [] : all<{ name: string }>(
						`SELECT DISTINCT c.name FROM cards f JOIN accounts c ON c.id = f.account WHERE f.person = ?1 AND f.account <> ?2
							 AND EXISTS (SELECT 1 FROM cards m WHERE m.person = ?1 AND m.account = ?2) ORDER BY c.name`,
						f.person, account
					).map((x) => x.name)
				}
			])
		),
		alias: aliases.aliasesOf(account),
		requests: proposals.pendingFor(account)
	});

	/** "This player is me." */
	function claim(account: string, player: string) {
		const known = people.personOf(player);
		if (known?.account && known.account !== account) throw new Refusal(409, ALREADY_LINKED);
		const self = people.personOfAccount(account);
		if (self) people.attach(account, player, self);
		else run('UPDATE people SET account = ? WHERE id = ?', account, people.designate(account, player).id);
		people.removeUnused();
		relatives.linkWithinGroups(account);
		visibility.redistribute(people.around(account));
	}
	/** "These two players are the same person." */
	function unite(account: string, a: string, b: string) {
		const x = people.designate(account, a);
		const y = people.designate(account, b);
		if (x.account && y.account && x.account !== y.account) throw new Refusal(409, 'Ces deux joueurs ont chacun leur compte : ce sont deux personnes.');
		const person = people.merge(x, y);
		if (person.account === account) relatives.linkWithinGroups(account);
		visibility.redistribute(person.account === account ? people.around(account) : [person.id]);
	}
	/** Runs a change in one transaction, then returns the new state. */
	const changing = (account: string, change: () => void) =>
		transaction(() => {
			change();
			return state(account);
		});

	const privateRoutes: PrivateRoute[] = [
		['GET', /^\/links$/, (_, account) => state(account)],
		[
			'GET',
			/^\/records$/,
			(_, account) => {
				ctx.brake(`bilans:${account}`, 30);
				return aliases.recordsOf(account);
			}
		],
		['POST', /^\/links\/request$/, (r, account) => proposals.invite(account, r.body)],
		['POST', /^\/links\/share$/, (r, account) => proposals.share(account, r.body)],
		[
			'POST',
			/^\/links\/read$/,
			(r, account) => {
				ctx.brake(`code:${r.ip}`, 20);
				return proposals.read(account, r.body);
			}
		],
		[
			'POST',
			/^\/links\/accept$/,
			(r, account) => {
				ctx.brake(`code:${r.ip}`, 20);
				return changing(account, () => proposals.accept(account, r.body));
			}
		],
		[
			'POST',
			/^\/links\/ignore$/,
			(r, account) => {
				proposals.ignore(account, r.body);
				return state(account);
			}
		],
		[
			'POST',
			/^\/links\/me$/,
			(r, account) => {
				const player = readKey(r.body, 'player');
				return changing(account, () => claim(account, player));
			}
		],
		[
			'POST',
			/^\/links\/merge$/,
			(r, account) => {
				const [a, b] = [readKey(r.body, 'player'), readKey(r.body, 'with')];
				return changing(account, () => unite(account, a, b));
			}
		],
		['POST', /^\/links\/detach$/, (r, account) => changing(account, () => separation.detach(account, readKey(r.body, 'player')))],
		[
			'POST',
			/^\/links\/group$/,
			(r, account) => {
				const group = readKey(r.body, 'group');
				if (!people.isMember(group, account)) throw new Refusal(404, "Ce groupe n'existe pas, ou vous n'en faites pas partie.");
				return changing(account, () => {
					const player = readKey(r.body, 'player');
					people.requirePlayer(account, player);
					visibility.copyToGroup(account, group, player);
				});
			}
		],
		['DELETE', /^\/links\/players\/([\w-]{1,64})$/, (_, account, [player]) => changing(account, () => separation.stop(account, player!))]
	];
	return {
		state,
		unify: aliases.unify,
		receivedScope: visibility.receivedScope,
		matchChanged: visibility.matchChanged,
		canEdit: visibility.canEdit,
		hide: visibility.hide,
		release: visibility.release,
		move: separation.move,
		playerDeleted: separation.playerDeleted,
		bequeath: separation.bequeath,
		privateRoutes
	};
}
