import type { Context } from '../../shared/context.ts';
import type { Groups } from '../groups/groups.ts';

export type Identity = ReturnType<ReturnType<typeof createIdentity>>;
/** The account and its groups, as every sign-in and synchronisation returns them. */
export const createIdentity =
	({ one }: Context, groups: Groups) =>
	(account: string) => ({
		account: one<{ id: string; name: string }>('SELECT id, name FROM accounts WHERE id = ?', account),
		groups: groups.listFor(account)
	});
