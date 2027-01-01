/** Signing up and in with a passkey. The only part that knows WebAuthn. */
import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
	type AuthenticationResponseJSON,
	type RegistrationResponseJSON
} from '@simplewebauthn/server';
import { newId } from '../../shared/codes.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute, PublicRoutes } from '../../shared/routing.ts';
import { MINUTE } from '../../shared/time.ts';
import type { RecoveryCodes } from './recovery-codes.ts';
import type { Sessions } from './sessions.ts';

export function createPasskeys(
	ctx: Context,
	origin: string,
	sessions: Sessions,
	recoveryCodes: RecoveryCodes,
	me: (account: string) => object
) {
	const { one, all, run, now } = ctx;
	const rpID = new URL(origin).hostname;

	function saveChallenge(challenge: string, usage: string, account: string | null, name: string | null): string {
		run('DELETE FROM challenges WHERE expires_at < ?', now());
		const id = newId();
		run('INSERT INTO challenges VALUES (?, ?, ?, ?, ?, ?)', id, challenge, usage, account, name, now() + 5 * MINUTE);
		return id;
	}
	/** A challenge is used once. */
	function takeChallenge(body: unknown, usage: string) {
		const id = readText(body, 'challenge', 64, 'Demande incomplète.');
		const found = one<{ challenge: string; account: string | null; name: string | null; expires_at: number }>(
			'DELETE FROM challenges WHERE id = ? AND usage = ? RETURNING *',
			id,
			usage
		);
		if (!found || found.expires_at < now()) throw new Refusal(400, 'La demande a expiré. Recommencez.');
		return found;
	}

	async function registrationOptions(account: string, name: string) {
		const known = all<{ id: string }>('SELECT id FROM passkeys WHERE account = ?', account);
		return generateRegistrationOptions({
			rpName: 'Marquassin',
			rpID,
			userID: new TextEncoder().encode(account),
			userName: name,
			attestationType: 'none',
			excludeCredentials: known,
			authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
		});
	}
	async function verifyRegistration(body: unknown, challenge: string) {
		const v = await verifyRegistrationResponse({
			response: (body as { response: RegistrationResponseJSON }).response,
			expectedChallenge: challenge,
			expectedOrigin: origin,
			expectedRPID: rpID
		}).catch(() => null);
		if (!v?.verified) throw new Refusal(400, "La clé d'accès n'a pas pu être créée. Réessayez.");
		return v.registrationInfo.credential;
	}
	function savePasskey(account: string, key: { id: string; publicKey: Uint8Array; counter: number; transports?: string[] }) {
		run(
			'INSERT INTO passkeys VALUES (?, ?, ?, ?, ?, ?)',
			key.id,
			account,
			key.publicKey,
			key.counter,
			JSON.stringify(key.transports ?? []),
			now()
		);
	}

	const publicRoutes: PublicRoutes = {
		'POST /sign-up': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const name = readText(r.body, 'name', 40, 'Écrivez un nom de 40 caractères au plus.');
			const account = newId();
			const options = await registrationOptions(account, name);
			return { challenge: saveChallenge(options.challenge, 'sign-up', account, name), options };
		},
		'POST /sign-up/verify': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const challenge = takeChallenge(r.body, 'sign-up');
			const account = challenge.account!;
			const key = await verifyRegistration(r.body, challenge.challenge);
			return ctx.transaction(() => {
				run('INSERT INTO accounts VALUES (?, ?, ?)', account, challenge.name, now());
				savePasskey(account, key);
				const secours = recoveryCodes.renew(account);
				return { session: sessions.open(account), body: { ...me(account), recoveryCode: secours } };
			});
		},
		'POST /sign-in': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
			return { challenge: saveChallenge(options.challenge, 'sign-in', null, null), options };
		},
		'POST /sign-in/verify': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const challenge = takeChallenge(r.body, 'sign-in');
			const response = (r.body as { response: AuthenticationResponseJSON }).response;
			const key = one<{ id: string; account: string; public_key: Uint8Array; counter: number }>(
				'SELECT * FROM passkeys WHERE id = ?',
				String(response?.id)
			);
			if (!key) throw new Refusal(401, "Cette clé n'est plus reconnue. Utilisez votre code de secours.");
			const v = await verifyAuthenticationResponse({
				response,
				expectedChallenge: challenge.challenge,
				expectedOrigin: origin,
				expectedRPID: rpID,
				credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter }
			}).catch(() => null);
			if (!v?.verified) throw new Refusal(401, "La clé d'accès n'a pas été acceptée. Réessayez.");
			run('UPDATE passkeys SET counter = ? WHERE id = ?', v.authenticationInfo.newCounter, key.id);
			return { session: sessions.open(key.account), body: me(key.account) };
		}
	};
	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/passkeys$/,
			async (_, account) => {
				const { name } = one<{ name: string }>('SELECT name FROM accounts WHERE id = ?', account)!;
				const options = await registrationOptions(account, name);
				return { challenge: saveChallenge(options.challenge, 'passkey', account, null), options };
			}
		],
		[
			'POST',
			/^\/passkeys\/verify$/,
			async (r, account) => {
				const challenge = takeChallenge(r.body, 'passkey');
				if (challenge.account !== account) throw new Refusal(400, 'La demande a expiré. Recommencez.');
				savePasskey(account, await verifyRegistration(r.body, challenge.challenge));
				return { ok: true };
			}
		]
	];
	return { publicRoutes, privateRoutes };
}
