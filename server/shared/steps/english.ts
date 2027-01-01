/** Published step: names, words and documents go from French to English. Never change it. */
import type { DatabaseSync } from 'node:sqlite';
import { convertSafely, type OldType } from '../../../src/lib/shared/documents/convert.ts';
import { DOCUMENT_TYPES } from '../../../src/lib/shared/documents/names.ts';
import type { Raw } from '../../../src/lib/shared/model/parse.ts';

/** Old table: new name, then its columns. */
const TABLES: Record<string, [name: string, columns: Record<string, string>]> = {
	comptes: ['accounts', { nom: 'name', cree_le: 'created_at' }],
	cles: ['passkeys', { compte: 'account', publique: 'public_key', compteur: 'counter', creee_le: 'created_at' }],
	secours: ['recovery_codes', { compte: 'account', empreinte: 'hash' }],
	sessions: ['sessions', { empreinte: 'hash', compte: 'account', expire_le: 'expires_at' }],
	defis: ['challenges', { defi: 'challenge', compte: 'account', nom: 'name', expire_le: 'expires_at' }],
	groupes: ['groups', { nom: 'name', cree_le: 'created_at' }],
	liens: ['group_links', { cree_le: 'created_at' }],
	documents: ['documents', { portee: 'scope', auteur: 'author', contenu: 'content', supprime: 'deleted' }],
	retraits: ['withdrawals', { portee: 'scope' }],
	photos: ['photos', { compte: 'account', jour: 'day' }],
	demandes: ['game_requests', { cle: 'key', le: 'requested_at', lien: 'link' }],
	adresses: ['addresses', { compte: 'account', verifiee_le: 'verified_at' }],
	codes: ['codes', { empreinte: 'hash', compte: 'account', essais: 'attempts', expire_le: 'expires_at' }],
	preuves: ['proofs', { expire_le: 'expires_at' }],
	compteurs: ['counters', { cle: 'key', fin: 'ends_at' }],
	identifiants: ['identifiers', { compte: 'account', cle: 'key', chiffres: 'digits' }],
	personnes: ['people', { compte: 'account' }],
	fiches: ['cards', { joueur: 'player', compte: 'account', groupe: 'group_id', personne: 'person' }],
	proches: ['relatives', { cree_le: 'created_at' }],
	propositions: [
		'proposals',
		{ de: 'sender', vers: 'recipient', empreinte: 'hash', cible: 'target', joueurs: 'players', ignoree: 'ignored', expire_le: 'expires_at' }
	],
	presences: ['presences', { partie: 'match_id', auteur: 'author', joueur: 'player' }],
	vues: ['views', { compte: 'account', partie: 'match_id', masquee: 'hidden' }],
	souvenirs: ['memories', { compte: 'account', joueur: 'player', mien: 'mine' }]
};
const INDEXES: [old: string, name: string, on: string][] = [
	['cles_compte', 'passkeys_account', 'passkeys (account)'],
	['documents_portee', 'documents_scope', 'documents (scope, seq)'],
	['fiches_personne', 'cards_person', 'cards (person)'],
	['fiches_compte', 'cards_account', 'cards (account)'],
	['fiches_groupe', 'cards_group', 'cards (group_id)'],
	['proches_b', 'relatives_b', 'relatives (b)'],
	['propositions_vers', 'proposals_recipient', 'proposals (recipient)'],
	['presences_joueur', 'presences_player', 'presences (player)'],
	['presences_auteur', 'presences_author', 'presences (author)'],
	['vues_partie', 'views_match', 'views (match_id)'],
	['vues_seq', 'views_seq', 'views (account, seq)']
];
const words = (column: string, list: Record<string, string>) =>
	`CASE ${column} ${Object.entries(list).map(([old, name]) => `WHEN '${old}' THEN '${name}'`).join(' ')} ELSE ${column} END`;
const prefix = (column: string, list: Record<string, string>) =>
	`CASE ${Object.entries(list).map(([old, name]) => `WHEN ${column} LIKE '${old}:%' THEN '${name}:' || substr(${column}, ${old.length + 2})`).join(' ')} ELSE ${column} END`;
const SCOPES = { compte: 'account', groupe: 'group', recues: 'received' };

function convertContent(type: OldType, content: string): string | null {
	try {
		const english = convertSafely(type, JSON.parse(content) as Raw);
		return english && JSON.stringify(english);
	} catch {
		return null;
	}
}

export function english(db: DatabaseSync): void {
	for (const [table, [name, columns]] of Object.entries(TABLES)) {
		for (const [old, column] of Object.entries(columns)) db.exec(`ALTER TABLE ${table} RENAME COLUMN ${old} TO ${column}`);
		if (name !== table) db.exec(`ALTER TABLE ${table} RENAME TO ${name}`);
	}
	for (const [old, name, on] of INDEXES) db.exec(`DROP INDEX ${old}; CREATE INDEX ${name} ON ${on}`);
	/* A constraint names the French words: these two tables are written again. */
	db.exec(`
		CREATE TABLE members (
			group_id TEXT NOT NULL REFERENCES groups ON DELETE CASCADE,
			account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
			role TEXT NOT NULL CHECK (role IN ('admin', 'member')), since INTEGER NOT NULL,
			PRIMARY KEY (group_id, account)
		) STRICT;
		INSERT INTO members SELECT groupe, compte, ${words('role', { membre: 'member' })}, depuis FROM membres ORDER BY rowid;
		DROP TABLE membres;
		CREATE INDEX members_account ON members (account);
		CREATE TABLE invitations_7 (
			hash TEXT PRIMARY KEY, usage TEXT NOT NULL CHECK (usage IN ('member', 'league')),
			group_id TEXT NOT NULL REFERENCES groups ON DELETE CASCADE, expires_at INTEGER NOT NULL
		) STRICT;
		INSERT INTO invitations_7 SELECT empreinte, ${words('usage', { membre: 'member', ligue: 'league' })}, groupe, expire_le FROM invitations ORDER BY rowid;
		DROP TABLE invitations;
		ALTER TABLE invitations_7 RENAME TO invitations;

		UPDATE challenges SET usage = ${words('usage', { inscription: 'sign-up', connexion: 'sign-in', cle: 'passkey' })};
		UPDATE codes SET usage = ${words('usage', { entrer: 'sign-in', adresse: 'address' })};
		UPDATE counters SET key = ${prefix('key', { jour: 'day' })};
		UPDATE presences SET author = ${prefix('author', SCOPES)};
		UPDATE withdrawals SET scope = ${prefix('scope', SCOPES)}, type = ${words('type', DOCUMENT_TYPES)};
		CREATE TABLE unconverted (type TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, author TEXT NOT NULL,
			content TEXT NOT NULL, deleted INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (type, id)) STRICT;
	`);
	const read = db.prepare('SELECT type, content FROM documents WHERE rowid = ?');
	const write = db.prepare('UPDATE documents SET content = ? WHERE rowid = ?');
	/* One at a time: the whole table might not fit in memory. */
	for (const { rowid } of db.prepare('SELECT rowid FROM documents').all() as { rowid: number }[]) {
		const { type, content } = read.get(rowid) as { type: OldType; content: string };
		const converted = Object.hasOwn(DOCUMENT_TYPES, type) ? convertContent(type, content) : null;
		if (converted !== null) {
			write.run(converted, rowid);
			continue;
		}
		db.prepare('INSERT INTO unconverted SELECT * FROM documents WHERE rowid = ?').run(rowid);
		db.prepare('DELETE FROM documents WHERE rowid = ?').run(rowid);
		console.error(`Document non converti, gardé dans la table unconverted : ligne ${rowid}, ${type}`);
	}
	for (const table of ['documents', 'unconverted']) db.exec(`UPDATE ${table} SET type = ${words('type', DOCUMENT_TYPES)}, scope = ${prefix('scope', SCOPES)}`);
}
