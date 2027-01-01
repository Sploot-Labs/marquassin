/** Reads the settings of the server from the environment. An invalid one stops the start. */
import { join, resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import type { ApiConfig } from './api.ts';
import { createBrevo, createLocalMailbox } from './domains/accounts/mailer.ts';
import { createSubmitter } from './domains/game-requests/github.ts';
import { createPhotoReader, loadPhotoGames } from './domains/photo/reader.ts';

export interface Settings {
	port: number;
	/** Public address, without a path. */
	origin: string;
	secure: boolean;
	/** Public subfolder, for example /scores. Empty at the root of a domain. */
	prefix: string;
	/** Folder of the built site. */
	site: string;
	/** Optional pack of images, served in place of the empty folder of the site. */
	visuals: string;
	/** SQLite file, or `:memory:`. */
	database: string;
	/** Reads the visitor's address given by the proxy. */
	trustProxy: boolean;
	api: ApiConfig;
}

export function readSettings(env: NodeJS.ProcessEnv): Settings {
	const port = Number(env.PORT ?? 4173);
	const origin = env.ORIGIN ?? `http://localhost:${port}`;
	/* Compared as is with the Origin header: the slightest difference would refuse every sign-in. */
	if (!/^https?:/.test(origin) || !URL.canParse(origin) || new URL(origin).origin !== origin)
		throw new Error('ORIGIN doit être une adresse sans chemin ni barre finale, par exemple https://scores.exemple.fr. Le sous-dossier se règle dans SUBFOLDER.');
	const secure = origin.startsWith('https:');
	const database = env.DATABASE ?? join(import.meta.dirname, '../donnees/marquassin.db');
	return {
		port,
		origin,
		secure,
		prefix: (env.SUBFOLDER ?? '').replace(/\/$/, ''),
		site: resolve(env.SITE ?? join(import.meta.dirname, '../build')),
		visuals: resolve(env.VISUALS ?? join(import.meta.dirname, '../visuels')),
		database: database === ':memory:' ? database : resolve(database),
		trustProxy: Boolean(env.TRUST_PROXY),
		api: { origin, photo: readPhoto(env), gameRequests: readGameRequests(env), mail: readMail(env, secure) }
	};
}

function readLimit(name: string, value: string | undefined, usual: number): number {
	const limit = Number(value || usual);
	if (!Number.isInteger(limit) || limit < 1) throw new Error(`${name} doit être un nombre entier, 1 au moins.`);
	return limit;
}

/** Without a key, reading photos is off and nothing goes to Anthropic. */
function readPhoto(env: NodeJS.ProcessEnv): ApiConfig['photo'] {
	const apiKey = env.ANTHROPIC_API_KEY?.trim();
	if (!apiKey) return undefined;
	const limit = readLimit('PHOTO_LIMIT', env.PHOTO_LIMIT, 50);
	const accounts = new Set((env.PHOTO_ACCOUNTS ?? '').split(',').map((c) => c.trim()).filter(Boolean));
	return { accounts, limit, games: loadPhotoGames(), read: createPhotoReader(new Anthropic({ apiKey })) };
}

/** Without a token, the page for requests points to GitHub. */
function readGameRequests(env: NodeJS.ProcessEnv): ApiConfig['gameRequests'] {
	const token = env.REQUESTS_TOKEN?.trim();
	if (!token) return undefined;
	const limit = readLimit('REQUESTS_LIMIT', env.REQUESTS_LIMIT, 10);
	const repository = env.REQUESTS_REPOSITORY || 'Sploot-Labs/marquassin';
	if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('REQUESTS_REPOSITORY doit ressembler à compte/depot.');
	return { limit, submit: createSubmitter(token, repository) };
}

/** Without Brevo or a local mailbox, one signs in with a passkey or a recovery code. */
function readMail(env: NodeJS.ProcessEnv, secure: boolean): ApiConfig['mail'] {
	const key = env.BREVO_KEY?.trim();
	const from = env.MAIL_FROM?.trim();
	const local = env.MAIL_LOCAL?.trim();
	/* The local mailbox shows the codes to whoever opens it: never behind a public address. */
	if (local && secure) throw new Error('MAIL_LOCAL sert au développement, sur une adresse http.');
	if (local && key) throw new Error('Choisissez BREVO_KEY ou MAIL_LOCAL, pas les deux.');
	if (!local && Boolean(key) !== Boolean(from)) throw new Error('BREVO_KEY et MAIL_FROM vont ensemble.');
	if (!local && !key) return undefined;
	const limit = readLimit('MAIL_LIMIT', env.MAIL_LIMIT, 250);
	return { limit, send: local ? createLocalMailbox(local, from || 'Marquassin <essai@exemple.fr>') : createBrevo(key!, from!) };
}
