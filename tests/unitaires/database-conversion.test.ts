/** A database filled by the server before the English names, opened by the current one. */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApi } from '../../server/api.ts';
import { openDatabase, removeOldCopy, STEPS } from '../../server/shared/database.ts';
import { english } from '../../server/shared/steps/english.ts';
import { toEnglish, type OldType } from '../../src/lib/shared/documents/convert.ts';
import { DOCUMENT_TYPES } from '../../src/lib/shared/documents/names.ts';
import type { Raw } from '../../src/lib/shared/model/parse.ts';

const WITNESSES = join(import.meta.dirname, '../fixtures/format-1');
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const G = '9'.repeat(32);
const documents = readdirSync(WITNESSES)
	.filter((f) => f !== 'backup.json')
	.map((f) => JSON.parse(readFileSync(join(WITNESSES, f), 'utf8')) as { type: OldType; document: Raw });

let folder: string;
let path: string;
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'marquassin-'));
	path = join(folder, 'm.db');
	const db = new DatabaseSync(path);
	for (const step of STEPS.slice(0, STEPS.indexOf(english))) db.exec(step as string);
	db.exec(`PRAGMA user_version = ${STEPS.indexOf(english)};
		INSERT INTO comptes VALUES ('${A}', 'Ana', 1), ('${B}', 'Bob', 2);
		INSERT INTO cles VALUES ('k', '${A}', x'00', 3, '[]', 1);
		INSERT INTO secours VALUES ('${A}', 'h');
		INSERT INTO sessions VALUES ('s', '${A}', 9);
		INSERT INTO groupes VALUES ('${G}', 'Durand', 1);
		INSERT INTO membres VALUES ('${G}', '${B}', 'membre', 5), ('${G}', '${A}', 'admin', 4);
		INSERT INTO invitations VALUES ('i', 'ligue', '${G}', 7), ('j', 'membre', '${G}', 8);
		INSERT INTO compteurs VALUES ('jour:x', 2, 9), ('minutes:x', 1, 9);
		INSERT INTO codes VALUES ('d', 'c', 'a@exemple.fr', 'adresse', '${A}', 0, 9);
		INSERT INTO retraits VALUES ('compte:${A}', 'partie', 'gone', 40);
		INSERT INTO presences VALUES ('m', '${A}', 'j'), ('n', 'groupe:${G}', 'j');`);
	documents.forEach(({ type, document }, i) =>
		db.prepare('INSERT OR REPLACE INTO documents VALUES (?, ?, ?, ?, ?, ?, ?)').run(type, `${i}`, i % 2 ? `compte:${A}` : `groupe:${G}`, A, JSON.stringify(document), document.supprimeLe ? 1 : 0, 100 - i)
	);
	db.close();
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(folder, { recursive: true });
});
const rows = (db: DatabaseSync, sql: string) => db.prepare(sql).all().map((r) => ({ ...r }));

it('every row is there, in the same order, in English', () => {
	const db = openDatabase(path);
	expect(rows(db, 'SELECT type, id, scope, author, content, deleted, seq FROM documents ORDER BY rowid')).toEqual(
		documents.map(({ type, document }, i) => ({
			type: DOCUMENT_TYPES[type], id: `${i}`, scope: i % 2 ? `account:${A}` : `group:${G}`, author: A,
			content: JSON.stringify(toEnglish(type, document)), deleted: document.supprimeLe ? 1 : 0, seq: 100 - i
		}))
	);
	expect(rows(db, 'SELECT * FROM members ORDER BY rowid')).toEqual([
		{ group_id: G, account: B, role: 'member', since: 5 },
		{ group_id: G, account: A, role: 'admin', since: 4 }
	]);
	expect(rows(db, 'SELECT usage FROM invitations ORDER BY rowid')).toEqual([{ usage: 'league' }, { usage: 'member' }]);
	expect(rows(db, 'SELECT key, n FROM counters')).toEqual([{ key: 'day:x', n: 2 }, { key: 'minutes:x', n: 1 }]);
	expect(rows(db, 'SELECT usage, attempts FROM codes')).toEqual([{ usage: 'address', attempts: 0 }]);
	expect(rows(db, 'SELECT * FROM withdrawals')).toEqual([{ scope: `account:${A}`, type: 'match', id: 'gone', seq: 40 }]);
	expect(rows(db, 'SELECT author FROM presences ORDER BY rowid')).toEqual([{ author: A }, { author: `group:${G}` }]);
	expect(rows(db, 'SELECT name, counter FROM passkeys JOIN accounts ON accounts.id = account')).toEqual([{ name: 'Ana', counter: 3 }]);
	expect(rows(db, 'SELECT * FROM unconverted')).toEqual([]);
	expect(rows(db, 'PRAGMA foreign_key_check')).toEqual([]);
	expect(rows(db, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
	db.close();
});
it('no French name is left in the schema', () => {
	const db = openDatabase(path);
	const schema = rows(db, "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL").map((r) => r.sql).join('\n');
	expect(schema).not.toMatch(/compte|groupe|membre|joueur|partie|portee|auteur|contenu|empreinte|\bcle|liens|retraits|_le\b|ligue/i);
	db.close();
});
it('deleting an account still deletes what belongs to it', () => {
	const db = openDatabase(path);
	db.prepare('DELETE FROM accounts WHERE id = ?').run(A);
	for (const t of ['passkeys', 'recovery_codes', 'sessions']) expect(rows(db, `SELECT 1 FROM ${t}`), t).toEqual([]);
	expect(rows(db, 'SELECT account FROM members')).toEqual([{ account: B }]);
	db.close();
});
it('a copy of the old database is kept a week, and a second start changes nothing', () => {
	openDatabase(path).close();
	const copy = new DatabaseSync(`${path}.format-1`, { readOnly: true });
	expect(rows(copy, 'SELECT nom FROM comptes ORDER BY id')).toEqual([{ nom: 'Ana' }, { nom: 'Bob' }]);
	expect(rows(copy, 'SELECT count(*) AS n FROM documents')).toEqual([{ n: documents.length }]);
	copy.close();
	const before = readFileSync(`${path}.format-1`);
	const db = openDatabase(path);
	expect(rows(db, 'SELECT count(*) AS n FROM documents')).toEqual([{ n: documents.length }]);
	db.close();
	expect(readFileSync(`${path}.format-1`).equals(before)).toBe(true);
	removeOldCopy(path);
	expect(existsSync(`${path}.format-1`)).toBe(true);
	const old = new Date(Date.now() - 8 * 86_400_000);
	utimesSync(`${path}.format-1`, old, old);
	removeOldCopy(path);
	expect(existsSync(`${path}.format-1`)).toBe(false);
});
it('without a copy, the server does not start and the database is intact', () => {
	/* A folder in the way: the copy cannot take its name. */
	mkdirSync(join(`${path}.format-1`, 'x'), { recursive: true });
	expect(() => openDatabase(path)).toThrow(/copie a échoué.*intacte/);
	rmSync(`${path}.format-1`, { recursive: true });
	openDatabase(path).close();
});
it('stopped in the middle, it starts again from untouched data', () => {
	const broken = join(folder, 'broken.db');
	copyFileSync(path, broken);
	const db = new DatabaseSync(broken);
	db.exec('BEGIN');
	english(db);
	/* The process dies here: nothing is committed. */
	db.close();
	const again = openDatabase(broken);
	expect(rows(again, 'SELECT count(*) AS n FROM documents')).toEqual([{ n: documents.length }]);
	again.close();
});
it('a document that cannot be converted is set aside, and said', () => {
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	const db = new DatabaseSync(path);
	db.prepare("UPDATE documents SET contenu = ? WHERE id = '0'").run('{abîmé');
	db.close();
	const after = openDatabase(path);
	expect(rows(after, 'SELECT id, content FROM unconverted')).toEqual([{ id: '0', content: '{abîmé' }]);
	expect(rows(after, 'SELECT count(*) AS n FROM documents')).toEqual([{ n: documents.length - 1 }]);
	expect(error).toHaveBeenCalledOnce();
	after.close();
});
it('what could not be converted is exported and leaves with its account or its group', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const before = new DatabaseSync(path);
	before.exec("UPDATE documents SET contenu = '{abîmé' WHERE id IN ('0', '1')");
	before.prepare('UPDATE sessions SET empreinte = ?, expire_le = ?').run(createHash('sha256').update('Ana').digest('hex'), Date.now() + 1e9);
	before.close();
	const db = openDatabase(path);
	const origin = 'https://scores.exemple.fr';
	const api = createApi(db, { origin });
	const call = (method: string, where: string) => api({ method, path: where, body: {}, session: 'Ana', origin, ip: '192.0.2.1' });
	expect(rows(db, 'SELECT type, scope FROM unconverted ORDER BY id')).toEqual([0, 1].map((i) => ({ type: DOCUMENT_TYPES[documents[i]!.type], scope: i ? `account:${A}` : `group:${G}` })));
	expect((await call('GET', '/account/export')).body).toMatchObject({ unconverted: [{ content: '{abîmé' }, { content: '{abîmé' }] });
	expect((await call('DELETE', '/account')).status).toBe(200);
	expect(rows(db, 'SELECT id, author FROM unconverted')).toEqual([{ id: '0', author: '' }]);
	db.prepare('UPDATE sessions SET account = ?').run(B);
	db.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)').run(createHash('sha256').update('Ana').digest('hex'), B, Date.now() + 1e9);
	expect((await call('DELETE', `/groups/${G}/members/${B}`)).status).toBe(200);
	expect(rows(db, 'SELECT id FROM unconverted')).toEqual([]);
	db.close();
});
