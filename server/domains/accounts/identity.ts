import type { Context } from '../../shared/context.ts';
import type { Groups } from '../groups/groups.ts';

export type Identity = ReturnType<ReturnType<typeof createIdentity>>;
/** The account and its groups, as every sign-in and synchronisation returns them. */
export const createIdentity =
	({ one }: Context, groups: Groups) =>
	(account: string) => ({
		compte: one<{ id: string; nom: string }>('SELECT id, nom FROM comptes WHERE id = ?', account),
		groupes: groups.listFor(account)
	});
