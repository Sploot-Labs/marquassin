import { existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { backup, DatabaseSync } from 'node:sqlite';
import { english } from './steps/english.ts';
import { DAY } from './time.ts';

/** One step per version. Never change a published step. */
export const STEPS: (string | ((db: DatabaseSync) => void))[] = [
	`
	CREATE TABLE comptes (id TEXT PRIMARY KEY, nom TEXT NOT NULL, cree_le INTEGER NOT NULL) STRICT;
	CREATE TABLE cles (
		id TEXT PRIMARY KEY,
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		publique BLOB NOT NULL, compteur INTEGER NOT NULL, transports TEXT NOT NULL, creee_le INTEGER NOT NULL
	) STRICT;
	CREATE INDEX cles_compte ON cles (compte);
	CREATE TABLE secours (
		compte TEXT PRIMARY KEY REFERENCES comptes ON DELETE CASCADE, empreinte TEXT NOT NULL UNIQUE
	) STRICT;
	CREATE TABLE sessions (
		empreinte TEXT PRIMARY KEY,
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE, expire_le INTEGER NOT NULL
	) STRICT;
	CREATE TABLE defis (
		id TEXT PRIMARY KEY, defi TEXT NOT NULL, usage TEXT NOT NULL,
		compte TEXT, nom TEXT, expire_le INTEGER NOT NULL
	) STRICT;
	CREATE TABLE groupes (id TEXT PRIMARY KEY, nom TEXT NOT NULL, cree_le INTEGER NOT NULL) STRICT;
	CREATE TABLE membres (
		groupe TEXT NOT NULL REFERENCES groupes ON DELETE CASCADE,
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		role TEXT NOT NULL CHECK (role IN ('admin', 'membre')), depuis INTEGER NOT NULL,
		PRIMARY KEY (groupe, compte)
	) STRICT;
	CREATE INDEX membres_compte ON membres (compte);
	CREATE TABLE invitations (
		empreinte TEXT PRIMARY KEY, usage TEXT NOT NULL CHECK (usage IN ('membre', 'ligue')),
		groupe TEXT NOT NULL REFERENCES groupes ON DELETE CASCADE, expire_le INTEGER NOT NULL
	) STRICT;
	CREATE TABLE liens (
		a TEXT NOT NULL REFERENCES groupes ON DELETE CASCADE,
		b TEXT NOT NULL REFERENCES groupes ON DELETE CASCADE,
		cree_le INTEGER NOT NULL, PRIMARY KEY (a, b), CHECK (a < b)
	) STRICT;
	CREATE TABLE sequence (n INTEGER NOT NULL) STRICT;
	INSERT INTO sequence VALUES (0);
	CREATE TABLE documents (
		type TEXT NOT NULL, id TEXT NOT NULL, portee TEXT NOT NULL, auteur TEXT NOT NULL,
		contenu TEXT NOT NULL, supprime INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (type, id)
	) STRICT;
	CREATE INDEX documents_portee ON documents (portee, seq);
	CREATE TABLE retraits (
		portee TEXT NOT NULL, type TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL,
		PRIMARY KEY (portee, type, id)
	) STRICT;
	`,
	/* Photos sent per day and per account, so that the limit survives a restart. */
	`
	CREATE TABLE photos (
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		jour TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (compte, jour)
	) STRICT;
	`,
	/* Requested games: one request per name, and the daily limit survives a restart. */
	`
	CREATE TABLE demandes (
		cle TEXT PRIMARY KEY, le INTEGER NOT NULL, lien TEXT NOT NULL
	) STRICT;
	`,
	/* Signing in by e-mail. `preuves`: a proven address, waiting for a name or an account. */
	`
	CREATE TABLE adresses (
		compte TEXT PRIMARY KEY REFERENCES comptes ON DELETE CASCADE,
		email TEXT NOT NULL UNIQUE, verifiee_le INTEGER NOT NULL
	) STRICT;
	CREATE TABLE codes (
		id TEXT PRIMARY KEY, empreinte TEXT NOT NULL, email TEXT NOT NULL, usage TEXT NOT NULL,
		compte TEXT REFERENCES comptes ON DELETE CASCADE, essais INTEGER NOT NULL, expire_le INTEGER NOT NULL
	) STRICT;
	CREATE TABLE preuves (id TEXT PRIMARY KEY, email TEXT NOT NULL, expire_le INTEGER NOT NULL) STRICT;
	CREATE TABLE compteurs (cle TEXT PRIMARY KEY, n INTEGER NOT NULL, fin INTEGER NOT NULL) STRICT;
	`,
	/*
	 * Players linked between accounts. A card (`fiches`) says which person a player of a list stands for.
	 * `presences`: who plays in each match of an account. `vues`: the matches of others an account sees.
	 * `souvenirs`: after a separation, who was who on the matches already received.
	 */
	`
	CREATE TABLE identifiants (
		compte TEXT PRIMARY KEY REFERENCES comptes ON DELETE CASCADE,
		cle TEXT NOT NULL, chiffres TEXT NOT NULL, UNIQUE (cle, chiffres)
	) STRICT;
	CREATE TABLE personnes (id TEXT PRIMARY KEY, compte TEXT UNIQUE REFERENCES comptes ON DELETE SET NULL) STRICT;
	CREATE TABLE fiches (
		joueur TEXT PRIMARY KEY, compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		personne TEXT NOT NULL REFERENCES personnes ON DELETE CASCADE
	) STRICT;
	CREATE INDEX fiches_personne ON fiches (personne);
	CREATE INDEX fiches_compte ON fiches (compte);
	CREATE TABLE proches (
		a TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		b TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		cree_le INTEGER NOT NULL, PRIMARY KEY (a, b), CHECK (a < b)
	) STRICT;
	CREATE INDEX proches_b ON proches (b);
	CREATE TABLE propositions (
		id TEXT PRIMARY KEY, de TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		vers TEXT REFERENCES comptes ON DELETE CASCADE, empreinte TEXT UNIQUE,
		cible TEXT, joueurs TEXT NOT NULL, ignoree INTEGER NOT NULL, expire_le INTEGER NOT NULL
	) STRICT;
	CREATE INDEX propositions_vers ON propositions (vers);
	CREATE TABLE presences (
		partie TEXT NOT NULL, auteur TEXT NOT NULL, joueur TEXT NOT NULL, PRIMARY KEY (partie, joueur)
	) STRICT;
	CREATE INDEX presences_joueur ON presences (joueur);
	CREATE INDEX presences_auteur ON presences (auteur);
	INSERT OR IGNORE INTO presences
		SELECT d.id, substr(d.portee, 8), json_extract(j.value, '$.id')
		FROM documents d, json_each(d.contenu, '$.participants') p, json_each(p.value, '$.joueurs') j
		WHERE d.type = 'partie' AND d.supprime = 0 AND d.portee LIKE 'compte:%' AND json_extract(p.value, '$.retire') IS NOT 1;
	CREATE TABLE vues (
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE, partie TEXT NOT NULL,
		masquee INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (compte, partie)
	) STRICT;
	CREATE INDEX vues_partie ON vues (partie);
	CREATE INDEX vues_seq ON vues (compte, seq);
	CREATE TABLE souvenirs (
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE, joueur TEXT NOT NULL, mien TEXT NOT NULL,
		PRIMARY KEY (compte, joueur)
	) STRICT;
	`,
	/* A player of a group stands for a person too: a card belongs to an account or to a group. */
	`
	CREATE TABLE fiches_6 (
		joueur TEXT PRIMARY KEY, compte TEXT REFERENCES comptes ON DELETE CASCADE,
		groupe TEXT REFERENCES groupes ON DELETE CASCADE,
		personne TEXT NOT NULL REFERENCES personnes ON DELETE CASCADE, CHECK ((compte IS NULL) <> (groupe IS NULL))
	) STRICT;
	INSERT INTO fiches_6 SELECT joueur, compte, NULL, personne FROM fiches ORDER BY rowid;
	DROP TABLE fiches;
	ALTER TABLE fiches_6 RENAME TO fiches;
	CREATE INDEX fiches_personne ON fiches (personne);
	CREATE INDEX fiches_compte ON fiches (compte);
	CREATE INDEX fiches_groupe ON fiches (groupe);
	INSERT OR IGNORE INTO presences
		SELECT d.id, d.portee, json_extract(j.value, '$.id')
		FROM documents d, json_each(d.contenu, '$.participants') p, json_each(p.value, '$.joueurs') j
		WHERE d.type = 'partie' AND d.supprime = 0 AND d.portee LIKE 'groupe:%' AND json_extract(p.value, '$.retire') IS NOT 1;
	`,
	english,
	/* Which site each device uses, and the last day it came: to know when the old one is no longer used. */
	`
	ALTER TABLE sessions ADD COLUMN client TEXT;
	ALTER TABLE sessions ADD COLUMN seen_on TEXT;
	`
];
const FRENCH = STEPS.indexOf(english);
/** What the database was before its names changed. Kept a week. */
const beforeEnglish = (path: string) => `${path}.format-1`;
const KEPT = 7 * DAY;

export function openDatabase(path: string): DatabaseSync {
	const db = new DatabaseSync(path);
	db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
	if (version > STEPS.length) throw new Error('Base créée par une version plus récente du serveur.');
	/* A database already used is copied first. Without a sound copy, the server does not start. */
	if (path !== ':memory:' && version > 0 && version <= FRENCH) copyBeforeEnglish(db, path, version);
	for (let v = version; v < STEPS.length; v++)
		transaction(db, () => {
			const step = STEPS[v]!;
			if (typeof step === 'string') db.exec(step);
			else step(db);
			db.exec(`PRAGMA user_version = ${v + 1}`);
		});
	return db;
}

function copyBeforeEnglish(db: DatabaseSync, path: string, version: number): void {
	const partial = `${beforeEnglish(path)}.partial`;
	try {
		rmSync(partial, { force: true });
		db.prepare('VACUUM INTO ?').run(partial);
		const copy = new DatabaseSync(partial, { readOnly: true });
		try {
			const read = <T>(sql: string) => copy.prepare(sql).get() as T;
			const count = 'SELECT count(*) AS n FROM sqlite_schema';
			if (
				read<{ integrity_check: string }>('PRAGMA integrity_check').integrity_check !== 'ok' ||
				read<{ user_version: number }>('PRAGMA user_version').user_version !== version ||
				read<{ n: number }>(count).n !== (db.prepare(count).get() as { n: number }).n
			)
				throw new Error('la copie est abîmée');
		} finally {
			copy.close();
		}
		renameSync(partial, beforeEnglish(path));
	} catch (e) {
		rmSync(partial, { force: true });
		db.close();
		throw new Error(`La base doit être copiée avant sa conversion, et la copie a échoué : ${(e as Error).message}. La base est intacte.`, { cause: e });
	}
}
/** Erases, after a week, the copy made before the conversion. */
export function removeOldCopy(path: string, now = Date.now()): void {
	const copy = beforeEnglish(path);
	if (existsSync(copy) && now - statSync(copy).mtimeMs > KEPT) rmSync(copy);
}

/** Consistent copy while the server runs. The final file is always a complete database. */
export async function backupDatabase(db: DatabaseSync, destination: string): Promise<void> {
	const partial = `${destination}.partial`;
	rmSync(partial, { force: true });
	await backup(db, partial);
	renameSync(partial, destination);
}

export function transaction<T>(db: DatabaseSync, f: () => T): T {
	db.exec('BEGIN IMMEDIATE');
	try {
		const result = f();
		db.exec('COMMIT');
		return result;
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
}
