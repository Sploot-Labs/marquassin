/** Signing in with a code received by e-mail, and managing the address of an account. */
import { randomInt } from 'node:crypto';
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import { hash, newId } from '../../shared/codes.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { ApiRequest, PrivateRoute, PublicRoutes } from '../../shared/routing.ts';
import { DAY, MINUTE } from '../../shared/time.ts';
import { addressChangedMail, codeMail, type Mail, type SendMail } from './mailer.ts';
import type { Sessions } from './sessions.ts';

export interface MailConfig {
	send: SendMail;
	/** Codes per day, for the whole site. */
	limit: number;
}
/** The ways into an account, as the site shows them. */
export interface AccessState {
	email: string | null;
	passkeys: number;
	recoveryCode: boolean;
}
type Usage = 'sign-in' | 'address';

const ATTEMPTS = 5;
const EXPIRED = 'Ce code ne marche plus. Demandez-en un nouveau.';
const TOO_MANY = 'Trop de codes demandés pour cette adresse. Réessayez plus tard, ou utilisez un autre moyen.';
const TOO_MANY_ON_SITE = 'Trop de codes demandés pour le moment. Réessayez plus tard, ou utilisez un autre moyen.';

/** An IPv6 subscriber gets a /64 block: the block is counted, not the address. */
export function networkBlock(ip: string): string {
	if (!ip.includes(':') || ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);
	const [start = '', end] = ip.split('%')[0]!.split('::');
	const a = start ? start.split(':') : [];
	const b = end ? end.split(':') : [];
	const zeros = end === undefined ? [] : Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0');
	return [...a, ...zeros, ...b].slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':');
}

export type EmailAccess = ReturnType<typeof createEmailAccess>;
export function createEmailAccess(
	ctx: Context,
	config: MailConfig | undefined,
	sessions: Sessions,
	me: (account: string) => object
) {
	const { one, run, now } = ctx;

	function readEmail(body: unknown): string {
		const email = readText(body, 'email', 254, 'Vérifiez votre adresse e-mail.').toLowerCase();
		if (!/^[^\s@<>"(),:;\\]+@[^\s@<>"(),:;\\]+\.[^\s@.<>"(),:;\\]+$/.test(email)) throw new Refusal(400, 'Vérifiez votre adresse e-mail.');
		return email;
	}

	/* Counters kept in the database: they survive a restart. The key is a hash. */
	const counted = (key: string) =>
		one<{ n: number }>('SELECT n FROM counters WHERE key = ? AND ends_at > ?', key, now())?.n ?? 0;
	const count = (key: string, duration: number) =>
		run(
			`INSERT INTO counters VALUES (?1, 1, ?2 + ?3) ON CONFLICT (key) DO UPDATE
			 SET n = CASE WHEN ends_at > ?2 THEN n + 1 ELSE 1 END, ends_at = CASE WHEN ends_at > ?2 THEN ends_at ELSE excluded.ends_at END`,
			key,
			now(),
			duration
		);

	async function send(mail: Mail) {
		try {
			await config!.send(mail);
		} catch (e) {
			console.error(`Courriel non envoyé (${mail.kind}, ${mail.to.split('@')[1]}) : ${(e as Error).message}`);
			throw e;
		}
	}

	async function sendCode(r: ApiRequest, usage: Usage, account: string | null) {
		if (!config) throw new Refusal(404, "Ce site n'envoie pas de courriel.");
		const email = readEmail(r.body);
		const t = now();
		for (const table of ['codes', 'proofs']) run(`DELETE FROM ${table} WHERE expires_at < ?`, t);
		run('DELETE FROM counters WHERE ends_at < ?', t);

		const keys = [`minutes:${hash(email)}`, `day:${hash(email)}`] as const;
		if (counted(keys[0]) >= 3 || counted(keys[1]) >= 10) throw new Refusal(429, TOO_MANY);
		if (counted('site') >= config.limit) {
			console.error("Plafond d'envoi du jour atteint.");
			throw new Refusal(429, TOO_MANY_ON_SITE);
		}
		const block = networkBlock(r.ip);
		ctx.brake(`courriel-jour:${block}`, 30, DAY, TOO_MANY_ON_SITE);
		ctx.brake(`courriel-heure:${block}`, 10, 60 * MINUTE, TOO_MANY_ON_SITE);
		/* Counted before sending: requests at the same time do not exceed the limit. */
		count(keys[0], 10 * MINUTE);
		count(keys[1], DAY);
		count('site', DAY);

		const id = newId();
		const code = String(randomInt(1_000_000)).padStart(6, '0');
		run(
			'INSERT INTO codes VALUES (?, ?, ?, ?, ?, 0, ?)',
			id, hash(id + code), email, usage, account, t + 10 * MINUTE
		);
		try {
			await send(codeMail(email, code));
		} catch {
			run('DELETE FROM codes WHERE id = ?', id);
			for (const key of keys) run('UPDATE counters SET n = n - 1 WHERE key = ? AND n > 0', key);
			throw new Refusal(503, "Le courriel n'est pas parti. Réessayez dans un moment.");
		}
		const previous = isObject(r.body) ? r.body.request : undefined;
		if (typeof previous === 'string') run('DELETE FROM codes WHERE id = ? AND usage = ? AND account IS ?', previous, usage, account);
		return { request: id, email };
	}

	/** Returns the proven address. An attempt is counted before comparing. */
	function checkCode(r: ApiRequest, usage: Usage, account: string | null): string {
		ctx.brake(`auth:${r.ip}`, 30);
		const id = readText(r.body, 'request', 64, 'Demande incomplète.');
		const code = readText(r.body, 'code', 40, 'Écrivez le code reçu par e-mail.').replace(/\D/g, '');
		if (code.length !== 6) throw new Refusal(400, 'Le code compte 6 chiffres.');
		const x = one<{ hash: string; email: string; attempts: number }>(
			`UPDATE codes SET attempts = attempts + 1
			 WHERE id = ? AND usage = ? AND account IS ? AND attempts < ? AND expires_at > ? RETURNING hash, email, attempts`,
			id, usage, account, ATTEMPTS, now()
		);
		if (!x) throw new Refusal(400, EXPIRED);
		if (x.hash !== hash(id + code)) {
			const left = ATTEMPTS - x.attempts;
			throw new Refusal(400, left ? `Ce code n'est pas le bon. Il reste ${left} essai${left > 1 ? 's' : ''}.` : EXPIRED);
		}
		run('DELETE FROM codes WHERE id = ?', id);
		return x.email;
	}

	const ownerOf = (email: string) => one<{ account: string }>('SELECT account FROM addresses WHERE email = ?', email)?.account;
	const addressOf = (account: string) => one<{ email: string }>('SELECT email FROM addresses WHERE account = ?', account)?.email ?? null;
	const stateOf = (account: string): AccessState => ({
		email: addressOf(account),
		passkeys: one<{ n: number }>('SELECT count(*) AS n FROM passkeys WHERE account = ?', account)!.n,
		recoveryCode: Boolean(one('SELECT 1 FROM recovery_codes WHERE account = ?', account))
	});
	/** An address proven by a code, waiting for a name or an account. Used once. */
	function takeProof(body: unknown): string {
		const x = one<{ email: string; expires_at: number }>(
			'DELETE FROM proofs WHERE id = ? RETURNING *',
			readText(body, 'proof', 64, 'Demande incomplète.')
		);
		if (!x || x.expires_at < now()) throw new Refusal(400, 'La demande a expiré. Demandez un nouveau code.');
		return x.email;
	}

	const publicRoutes: PublicRoutes = {
		/* Same answer for a known address and an unknown one. */
		'POST /email-sign-in': (r) => sendCode(r, 'sign-in', null),
		'POST /email-sign-in/verify': (r) => {
			const email = checkCode(r, 'sign-in', null);
			const account = ownerOf(email);
			if (account) return { session: sessions.open(account), body: me(account) };
			const preuve = newId();
			run('INSERT INTO proofs VALUES (?, ?, ?)', preuve, email, now() + 30 * MINUTE);
			return { proof: preuve };
		},
		'POST /email-sign-in/create': (r) => {
			ctx.brake(`auth:${r.ip}`, 30);
			const name = readText(r.body, 'name', 40, 'Écrivez un nom de 40 caractères au plus.');
			return ctx.transaction(() => {
				const email = takeProof(r.body);
				if (ownerOf(email)) throw new Refusal(409, 'Cette adresse a déjà un compte. Demandez un nouveau code pour y entrer.');
				const account = newId();
				run('INSERT INTO accounts VALUES (?, ?, ?)', account, name, now());
				run('INSERT INTO addresses VALUES (?, ?, ?)', account, email, now());
				return { session: sessions.open(account), body: me(account) };
			});
		}
	};

	const privateRoutes: PrivateRoute[] = [
		['GET', /^\/access$/, (_, account) => stateOf(account)],
		['POST', /^\/access\/email$/, (r, account) => sendCode(r, 'address', account)],
		[
			'POST',
			/^\/access\/email\/verify$/,
			(r, account) => {
				const email = checkCode(r, 'address', account);
				const owner = ownerOf(email);
				if (owner && owner !== account)
					throw new Refusal(409, 'Cette adresse appartient à un autre compte. Entrez dans celui-ci avec elle, ou choisissez-en une autre.');
				const previous = addressOf(account);
				run(
					`INSERT INTO addresses VALUES (?, ?, ?) ON CONFLICT (account) DO UPDATE
					 SET email = excluded.email, verified_at = excluded.verified_at`,
					account, email, now()
				);
				/* The notice leaves without making anyone wait; a failure is logged. */
				if (previous && previous !== email) send(addressChangedMail(previous)).catch(() => {});
				return stateOf(account);
			}
		],
		[
			'POST',
			/^\/access\/attach$/,
			(r, account) =>
				ctx.transaction(() => {
					const email = takeProof(r.body);
					const owner = ownerOf(email);
					if (owner && owner !== account) throw new Refusal(409, 'Cette adresse appartient à un autre compte.');
					run('INSERT OR IGNORE INTO addresses VALUES (?, ?, ?)', account, email, now());
					return stateOf(account);
				})
		]
	];
	return { publicRoutes, privateRoutes, stateOf };
}
