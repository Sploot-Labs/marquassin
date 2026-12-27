import { renameSync, rmSync } from 'node:fs';
import { backup, DatabaseSync } from 'node:sqlite';

/** Une étape par version. Ne jamais modifier une étape publiée. */
export const ETAPES = [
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
	/* Photos envoyées par jour et par compte, pour tenir la limite après un redémarrage. */
	`
	CREATE TABLE photos (
		compte TEXT NOT NULL REFERENCES comptes ON DELETE CASCADE,
		jour TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (compte, jour)
	) STRICT;
	`,
	/* Jeux demandés : une demande par nom, et la limite du jour tient après un redémarrage. */
	`
	CREATE TABLE demandes (
		cle TEXT PRIMARY KEY, le INTEGER NOT NULL, lien TEXT NOT NULL
	) STRICT;
	`,
	/* Entrer avec son e-mail. `preuves` : une adresse prouvée, en attente d'un nom ou d'un compte. */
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
	 * Joueurs reliés entre comptes. Une fiche dit quelle personne désigne un joueur d'une liste.
	 * `presences` : qui figure dans chaque partie d'un compte. `vues` : les parties d'autrui que voit un compte.
	 * `souvenirs` : après une séparation, qui était qui sur les feuilles déjà reçues.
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
	/* Un joueur de groupe désigne aussi une personne : une fiche appartient à un compte ou à un groupe. */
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
	`
];

export function ouvrirBase(chemin: string): DatabaseSync {
	const base = new DatabaseSync(chemin);
	base.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	const version = (base.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
	if (version > ETAPES.length) throw new Error('Base créée par une version plus récente du serveur.');
	for (let v = version; v < ETAPES.length; v++)
		transaction(base, () => {
			base.exec(ETAPES[v]!);
			base.exec(`PRAGMA user_version = ${v + 1}`);
		});
	return base;
}

/** Copie cohérente pendant que le serveur tourne. Le fichier final est toujours une base complète. */
export async function copierBase(base: DatabaseSync, destination: string): Promise<void> {
	const encours = `${destination}.encours`;
	rmSync(encours, { force: true });
	await backup(base, encours);
	renameSync(encours, destination);
}

export function transaction<T>(base: DatabaseSync, f: () => T): T {
	base.exec('BEGIN IMMEDIATE');
	try {
		const r = f();
		base.exec('COMMIT');
		return r;
	} catch (e) {
		base.exec('ROLLBACK');
		throw e;
	}
}
