/** A code that opens the account once, when nothing else does. */
import { groupByFour, hash, newCode, normalizeCode } from '../../shared/codes.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute, PublicRoutes } from '../../shared/routing.ts';
import type { Sessions } from './sessions.ts';

export type RecoveryCodes = ReturnType<typeof createRecoveryCodes>;
export function createRecoveryCodes(ctx: Context, sessions: Sessions, me: (account: string) => object) {
	const { one, run } = ctx;

	/** Replaces the previous code. */
	function renew(account: string): string {
		const code = newCode(24);
		run(
			'INSERT INTO secours VALUES (?, ?) ON CONFLICT (compte) DO UPDATE SET empreinte = excluded.empreinte',
			account,
			hash(code)
		);
		return groupByFour(code);
	}

	const publicRoutes: PublicRoutes = {
		'POST /connexion/secours': (r) => {
			ctx.brake(`secours:${r.ip}`, 10);
			const code = normalizeCode(readText(r.body, 'code', 60, 'Écrivez votre code de secours.'));
			return ctx.transaction(() => {
				/* It works once: a new one replaces it at once. */
				const used = one<{ compte: string }>('DELETE FROM secours WHERE empreinte = ? RETURNING compte', hash(code));
				if (!used) throw new Refusal(401, "Ce code n'est pas reconnu. Vérifiez-le, puis réessayez.");
				const secours = renew(used.compte);
				return { session: sessions.open(used.compte), body: { ...me(used.compte), secours } };
			});
		}
	};
	const privateRoutes: PrivateRoute[] = [['POST', /^\/secours$/, (_, account) => ({ secours: renew(account) })]];
	return { renew, publicRoutes, privateRoutes };
}
