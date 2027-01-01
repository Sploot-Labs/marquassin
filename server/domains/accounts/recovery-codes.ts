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
			'INSERT INTO recovery_codes VALUES (?, ?) ON CONFLICT (account) DO UPDATE SET hash = excluded.hash',
			account,
			hash(code)
		);
		return groupByFour(code);
	}

	const publicRoutes: PublicRoutes = {
		'POST /sign-in/recovery': (r) => {
			ctx.brake(`draft:${r.ip}`, 10);
			const code = normalizeCode(readText(r.body, 'code', 60, 'Écrivez votre code de secours.'));
			return ctx.transaction(() => {
				/* It works once: a new one replaces it at once. */
				const used = one<{ account: string }>('DELETE FROM recovery_codes WHERE hash = ? RETURNING account', hash(code));
				if (!used) throw new Refusal(401, "Ce code n'est pas reconnu. Vérifiez-le, puis réessayez.");
				const secours = renew(used.account);
				return { session: sessions.open(used.account), body: { ...me(used.account), recoveryCode: secours } };
			});
		}
	};
	const privateRoutes: PrivateRoute[] = [['POST', /^\/recovery-code$/, (_, account) => ({ recoveryCode: renew(account) })]];
	return { renew, publicRoutes, privateRoutes };
}
