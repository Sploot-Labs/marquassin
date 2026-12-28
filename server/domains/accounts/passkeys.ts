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
		run('DELETE FROM defis WHERE expire_le < ?', now());
		const id = newId();
		run('INSERT INTO defis VALUES (?, ?, ?, ?, ?, ?)', id, challenge, usage, account, name, now() + 5 * MINUTE);
		return id;
	}
	/** A challenge is used once. */
	function takeChallenge(body: unknown, usage: string) {
		const id = readText(body, 'defi', 64, 'Demande incomplète.');
		const found = one<{ defi: string; compte: string | null; nom: string | null; expire_le: number }>(
			'DELETE FROM defis WHERE id = ? AND usage = ? RETURNING *',
			id,
			usage
		);
		if (!found || found.expire_le < now()) throw new Refusal(400, 'La demande a expiré. Recommencez.');
		return found;
	}

	async function registrationOptions(account: string, name: string) {
		const known = all<{ id: string }>('SELECT id FROM cles WHERE compte = ?', account);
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
			response: (body as { reponse: RegistrationResponseJSON }).reponse,
			expectedChallenge: challenge,
			expectedOrigin: origin,
			expectedRPID: rpID
		}).catch(() => null);
		if (!v?.verified) throw new Refusal(400, "La clé d'accès n'a pas pu être créée. Réessayez.");
		return v.registrationInfo.credential;
	}
	function savePasskey(account: string, key: { id: string; publicKey: Uint8Array; counter: number; transports?: string[] }) {
		run(
			'INSERT INTO cles VALUES (?, ?, ?, ?, ?, ?)',
			key.id,
			account,
			key.publicKey,
			key.counter,
			JSON.stringify(key.transports ?? []),
			now()
		);
	}

	const publicRoutes: PublicRoutes = {
		'POST /inscription': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const name = readText(r.body, 'nom', 40, 'Écrivez un nom de 40 caractères au plus.');
			const account = newId();
			const options = await registrationOptions(account, name);
			return { defi: saveChallenge(options.challenge, 'inscription', account, name), options };
		},
		'POST /inscription/verifier': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const challenge = takeChallenge(r.body, 'inscription');
			const account = challenge.compte!;
			const key = await verifyRegistration(r.body, challenge.defi);
			return ctx.transaction(() => {
				run('INSERT INTO comptes VALUES (?, ?, ?)', account, challenge.nom, now());
				savePasskey(account, key);
				const secours = recoveryCodes.renew(account);
				return { session: sessions.open(account), body: { ...me(account), secours } };
			});
		},
		'POST /connexion': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
			return { defi: saveChallenge(options.challenge, 'connexion', null, null), options };
		},
		'POST /connexion/verifier': async (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const challenge = takeChallenge(r.body, 'connexion');
			const response = (r.body as { reponse: AuthenticationResponseJSON }).reponse;
			const key = one<{ id: string; compte: string; publique: Uint8Array; compteur: number }>(
				'SELECT * FROM cles WHERE id = ?',
				String(response?.id)
			);
			if (!key) throw new Refusal(401, "Cette clé n'est plus reconnue. Utilisez votre code de secours.");
			const v = await verifyAuthenticationResponse({
				response,
				expectedChallenge: challenge.defi,
				expectedOrigin: origin,
				expectedRPID: rpID,
				credential: { id: key.id, publicKey: new Uint8Array(key.publique), counter: key.compteur }
			}).catch(() => null);
			if (!v?.verified) throw new Refusal(401, "La clé d'accès n'a pas été acceptée. Réessayez.");
			run('UPDATE cles SET compteur = ? WHERE id = ?', v.authenticationInfo.newCounter, key.id);
			return { session: sessions.open(key.compte), body: me(key.compte) };
		}
	};
	const privateRoutes: PrivateRoute[] = [
		[
			'POST',
			/^\/cles$/,
			async (_, account) => {
				const { nom } = one<{ nom: string }>('SELECT nom FROM comptes WHERE id = ?', account)!;
				const options = await registrationOptions(account, nom);
				return { defi: saveChallenge(options.challenge, 'cle', account, null), options };
			}
		],
		[
			'POST',
			/^\/cles\/verifier$/,
			async (r, account) => {
				const challenge = takeChallenge(r.body, 'cle');
				if (challenge.compte !== account) throw new Refusal(400, 'La demande a expiré. Recommencez.');
				savePasskey(account, await verifyRegistration(r.body, challenge.defi));
				return { ok: true };
			}
		]
	];
	return { publicRoutes, privateRoutes };
}
