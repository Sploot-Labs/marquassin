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
	const origin = env.ORIGINE ?? `http://localhost:${port}`;
	/* Compared as is with the Origin header: the slightest difference would refuse every sign-in. */
	if (!/^https?:/.test(origin) || !URL.canParse(origin) || new URL(origin).origin !== origin)
		throw new Error('ORIGINE doit être une adresse sans chemin ni barre finale, par exemple https://scores.exemple.fr. Le sous-dossier se règle dans SOUS_DOSSIER.');
	const secure = origin.startsWith('https:');
	const database = env.BASE_DONNEES ?? join(import.meta.dirname, '../donnees/marquassin.db');
	return {
		port,
		origin,
		secure,
		prefix: (env.SOUS_DOSSIER ?? '').replace(/\/$/, ''),
		site: resolve(env.SITE ?? join(import.meta.dirname, '../build')),
		visuals: resolve(env.VISUELS ?? join(import.meta.dirname, '../visuels')),
		database: database === ':memory:' ? database : resolve(database),
		trustProxy: Boolean(env.MANDATAIRE),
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
	const limit = readLimit('PHOTO_LIMITE', env.PHOTO_LIMITE, 50);
	const accounts = new Set((env.PHOTO_COMPTES ?? '').split(',').map((c) => c.trim()).filter(Boolean));
	return { accounts, limit, games: loadPhotoGames(), read: createPhotoReader(new Anthropic({ apiKey })) };
}

/** Without a token, the page for requests points to GitHub. */
function readGameRequests(env: NodeJS.ProcessEnv): ApiConfig['gameRequests'] {
	const token = env.DEMANDES_JETON?.trim();
	if (!token) return undefined;
	const limit = readLimit('DEMANDES_LIMITE', env.DEMANDES_LIMITE, 10);
	const repository = env.DEMANDES_DEPOT || 'Sploot-Labs/marquassin';
	if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('DEMANDES_DEPOT doit ressembler à compte/depot.');
	return { limit, submit: createSubmitter(token, repository) };
}

/** Without Brevo or a local mailbox, one signs in with a passkey or a recovery code. */
function readMail(env: NodeJS.ProcessEnv, secure: boolean): ApiConfig['mail'] {
	const key = env.BREVO_CLE?.trim();
	const from = env.MAIL_DE?.trim();
	const local = env.MAIL_LOCAL?.trim();
	/* The local mailbox shows the codes to whoever opens it: never behind a public address. */
	if (local && secure) throw new Error('MAIL_LOCAL sert au développement, sur une adresse http.');
	if (local && key) throw new Error('Choisissez BREVO_CLE ou MAIL_LOCAL, pas les deux.');
	if (!local && Boolean(key) !== Boolean(from)) throw new Error('BREVO_CLE et MAIL_DE vont ensemble.');
	if (!local && !key) return undefined;
	const limit = readLimit('MAIL_LIMITE', env.MAIL_LIMITE, 250);
	return { limit, send: local ? createLocalMailbox(local, from || 'Marquassin <essai@exemple.fr>') : createBrevo(key!, from!) };
}
