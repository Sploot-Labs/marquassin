import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../../server/api.ts';
import { backupDatabase, openDatabase } from '../../server/shared/database.ts';
import { loadPhotoGames, ReadingFailure, type PhotoReader } from '../../server/domains/photo/reader.ts';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { changeShare, enterValue, finishMatch } from '../../src/lib/domains/match/model/play.ts';
import type { Player } from '../../src/lib/domains/players/model/player.ts';
import type { Share } from '../../src/lib/shared/model/document.ts';
import { avec, partie } from './aides.ts';

const ORIGINE = 'https://scores.test';
const id = (n: number) => n.toString(16).padStart(32, '0');
let base: ReturnType<typeof openDatabase>;
let api: ReturnType<typeof createApi>;
let maintenant: number;
beforeEach(() => {
	base = openDatabase(':memory:');
	maintenant = Date.now();
	api = createApi(base, { origin: ORIGINE }, () => maintenant);
	for (const [n, nom] of ['', 'Ana', 'Bob', 'Eve'].entries())
		if (n) {
			base.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(id(n), nom);
			base
				.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)')
				.run(createHash('sha256').update(`s${n}`).digest('hex'), id(n), maintenant + 1e9);
		}
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Libre = any;
async function appel(n: number, methode: string, chemin: string, corps?: unknown, origine = ORIGINE) {
	const r = await api({ method: methode, path: chemin, body: corps, session: n ? `s${n}` : undefined, origin: origine, ip: '1' });
	return { status: r.status, corps: r.body as Libre };
}
const synchro = async (n: number, documents: unknown[] = [], depuis = {}, retraits: unknown[] = []) =>
	(await appel(n, 'POST', '/sync', { documents, since: depuis, withdrawals: retraits })).corps;
const compte = (n: number): Share => ({ type: 'account', id: id(n) });
const envoi = (contenu: Match | Player) => ({ type: 'sheet' in contenu ? 'match' : 'player', content: contenu });
const jouee = (p: Share, a = 5, b = 3) =>
	changeShare(finishMatch(avec(partie('feuille-libre', 'A', 'B'), [0, 'A', 'points', a], [0, 'B', 'points', b])), p);
async function groupe(n: number, nom = 'Famille') {
	return (await appel(n, 'POST', '/groups', { name: nom })).corps.id as string;
}
async function rejoindre(admin: number, g: string, n: number) {
	const { code } = (await appel(admin, 'POST', `/groups/${g}/invitations`, { usage: 'member' })).corps;
	return appel(n, 'POST', '/invitations/accept', { code: code.toLowerCase().replaceAll('-', ' ') });
}

describe('accès', () => {
	it('refuse sans session, avec une session expirée ou depuis un autre site', async () => {
		expect((await appel(0, 'GET', '/me')).status).toBe(401);
		expect((await appel(1, 'POST', '/sync', {}, 'https://pirate.test')).status).toBe(403);
		maintenant += 2e9;
		expect((await appel(1, 'GET', '/me')).status).toBe(401);
	});
	it('déconnecte tous les appareils du compte, et eux seuls', async () => {
		base.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)').run(createHash('sha256').update('s4').digest('hex'), id(1), maintenant + 1e9);
		expect((await appel(4, 'GET', '/me')).corps.account.name).toBe('Ana');
		const r = await api({ method: 'POST', path: '/sign-out/everywhere', body: {}, session: 's1', origin: ORIGINE, ip: '1' });
		expect(r).toMatchObject({ status: 200, session: null });
		for (const n of [1, 4]) expect((await appel(n, 'GET', '/me')).status).toBe(401);
		expect((await appel(2, 'GET', '/me')).status).toBe(200);
	});
	it('freine les essais de code de secours', async () => {
		const statuts = [];
		for (let i = 0; i < 12; i++) statuts.push((await appel(0, 'POST', '/sign-in/recovery', { code: 'FAUX' })).status);
		expect(statuts.slice(0, 10)).toEqual(Array(10).fill(401));
		expect(statuts.at(-1)).toBe(429);
	});
	it('un code de secours ne sert qu’une fois', async () => {
		const { recoveryCode: secours } = (await appel(1, 'POST', '/recovery-code', {})).corps;
		const r = await appel(0, 'POST', '/sign-in/recovery', { code: secours });
		expect(r.corps.account.name).toBe('Ana');
		expect(r.corps.recoveryCode).not.toBe(secours);
		expect((await appel(0, 'POST', '/sign-in/recovery', { code: secours })).status).toBe(401);
	});
});

describe('synchronisation', () => {
	it('un second appareil reçoit la partie, puis seulement les nouveautés', async () => {
		const p = jouee(compte(1));
		await synchro(1, [envoi(p)]);
		const r = await synchro(1);
		expect(r.documents).toEqual([envoi(p)]);
		expect((await synchro(1, [], r.cursors)).documents).toEqual([]);
	});
	it('réunit les saisies de deux appareils coupés du réseau', async () => {
		const p = changeShare(partie('feuille-libre', 'A', 'B'), compte(1));
		await synchro(1, [envoi(p)]);
		await synchro(1, [envoi(enterValue(p, 0, 'A', 'points', 7))]);
		await synchro(1, [envoi(enterValue(p, 0, 'B', 'points', 8))]);
		const [d] = (await synchro(1)).documents;
		expect(Object.fromEntries(Object.entries(d.content.entries).map(([k, s]) => [k, (s as Libre).v]))).toEqual({
			'0|A|points': 7,
			'0|B|points': 8
		});
	});
	it('découpe les gros volumes sans rien sauter', async () => {
		const docs = Array.from({ length: 450 }, (_, i) => ({ type: 'player', content: { id: `j${i}`, name: `J${i}`, color: 'red', symbol: 'circle', share: compte(1), createdAt: 1, updatedAt: 1 } }));
		for (let i = 0; i < 450; i += 150) await synchro(1, docs.slice(i, i + 150));
		const vus = new Set();
		let curseurs = {};
		let tours = 0;
		for (let encore = true; encore; tours++) {
			const r = await synchro(1, [], curseurs);
			r.documents.forEach((d: Libre) => vus.add(d.content.id));
			({ cursors: curseurs, more: encore } = r);
		}
		expect(vus.size).toBe(450);
		expect(tours).toBe(3);
	});
	it('retirer du compte prévient les autres appareils', async () => {
		const p = jouee(compte(1));
		const { cursors: curseurs } = await synchro(1, [envoi(p)]);
		await synchro(1, [], {}, [{ type: 'match', id: p.id }]);
		const r = await synchro(1, [], curseurs);
		expect(r.withdrawals).toEqual([{ type: 'match', id: p.id, scope: `account:${id(1)}` }]);
		await synchro(1, [envoi(p)]);
		expect((await synchro(1, [], r.cursors)).withdrawals).toEqual([]);
	});
	it('refuse un document invalide, une horloge folle, et accepte le reste', async () => {
		const bon = jouee(compte(1));
		const fou = { ...jouee(compte(1)), updatedAt: maintenant + 1e9 };
		const r = await synchro(1, [envoi(bon), envoi(fou), { type: 'match', content: { id: 'x' } }, { type: 'autre', content: {} }, null]);
		expect(r.rejected.map((x: Libre) => x.reason)).toEqual(['clock', 'format', 'format', 'format']);
		expect(r.documents).toHaveLength(1);
	});
});

describe('étanchéité', () => {
	it('ne lit ni n’écrit les données d’un autre compte', async () => {
		const p = jouee(compte(1));
		await synchro(1, [envoi(p)]);
		expect((await synchro(2)).documents).toEqual([]);
		const vol = await synchro(2, [envoi({ ...p, share: compte(2) }), envoi(jouee(compte(1)))]);
		expect(vol.rejected.map((x: Libre) => x.reason)).toEqual(['access', 'access']);
		expect((await synchro(1)).documents).toEqual([envoi(p)]);
		await synchro(2, [], {}, [{ type: 'match', id: p.id }]);
		expect((await synchro(1)).documents).toHaveLength(1);
	});
	it('un groupe est invisible aux autres, même avec son identifiant', async () => {
		const g = await groupe(1);
		await synchro(1, [envoi(jouee({ type: 'group', id: g }))]);
		expect((await appel(2, 'GET', `/groups/${g}`)).status).toBe(404);
		expect((await synchro(2, [envoi(jouee({ type: 'group', id: g }))])).rejected[0].reason).toBe('access');
		expect((await synchro(2, [], { [`group:${g}`]: 0 })).documents).toEqual([]);
	});
	it('un membre lit le groupe, puis plus rien après son retrait', async () => {
		const g = await groupe(1);
		await synchro(1, [envoi(jouee({ type: 'group', id: g }))]);
		await rejoindre(1, g, 2);
		expect((await synchro(2)).documents).toHaveLength(1);
		expect((await appel(2, 'DELETE', `/groups/${g}/members/${id(1)}`)).status).toBe(403);
		await appel(1, 'DELETE', `/groups/${g}/members/${id(2)}`);
		expect((await synchro(2)).documents).toEqual([]);
		expect((await appel(2, 'GET', `/groups/${g}`)).status).toBe(404);
	});
	it('seuls l’auteur et un responsable suppriment une partie du groupe', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		await rejoindre(1, g, 3);
		const p = jouee({ type: 'group', id: g });
		await synchro(2, [envoi(p)]);
		const trace = { id: p.id, share: p.share, createdAt: 1, updatedAt: maintenant, deletedAt: maintenant };
		const r = await synchro(3, [{ type: 'match', content: trace }]);
		expect(r.rejected[0]).toMatchObject({ reason: 'deletion', content: { id: p.id } });
		await synchro(1, [{ type: 'match', content: trace }]);
		const [d] = (await synchro(3)).documents;
		expect(d.content.deletedAt).toBeTruthy();
		expect(d.content.entries).toBeUndefined();
	});
	it('seuls l’auteur et un responsable déplacent une partie du groupe', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		await rejoindre(1, g, 3);
		const p = jouee({ type: 'group', id: g });
		await synchro(2, [envoi(p)]);
		const autre = await groupe(3, 'Ailleurs');
		for (const vers of [compte(3), { type: 'group', id: autre } as Share]) {
			const r = await synchro(3, [envoi(changeShare(p, vers))]);
			expect(r.rejected[0]).toMatchObject({ reason: 'move', content: { id: p.id, share: p.share } });
		}
		expect((await synchro(1)).documents[0].content.share).toEqual(p.share);
		for (const n of [2, 1]) {
			const q = jouee({ type: 'group', id: g });
			await synchro(2, [envoi(q)]);
			expect((await synchro(n, [envoi(changeShare(q, compte(n)))])).rejected).toEqual([]);
			expect((await synchro(n)).documents.find((d: Libre) => d.content.id === q.id).content.share).toEqual(compte(n));
		}
	});
	it('un déplacement refusé garde les points saisis en même temps', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		const p = changeShare(partie('feuille-libre', 'A', 'B'), { type: 'group', id: g });
		await synchro(1, [envoi(p)]);
		const r = await synchro(2, [envoi(changeShare(enterValue(p, 0, 'A', 'points', 7), compte(2)))]);
		expect(r.rejected[0].content.entries['0|A|points'].v).toBe(7);
		const [d] = (await synchro(1)).documents;
		expect(d.content.share).toEqual(p.share);
		expect(d.content.entries['0|A|points'].v).toBe(7);
	});
	it('un simple membre ne déplace pas un joueur du groupe', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		const j: Player = { id: 'j1', name: 'Zoé', color: 'red', symbol: 'circle', share: { type: 'group', id: g }, createdAt: 1, updatedAt: 1 };
		await synchro(1, [envoi(j)]);
		const r = await synchro(2, [envoi({ ...j, name: 'Zo', share: compte(2), updatedAt: 2 })]);
		expect(r.rejected[0]).toMatchObject({ reason: 'move', content: { name: 'Zo', share: j.share } });
		expect((await synchro(1)).documents[0].content).toMatchObject({ name: 'Zo', share: j.share });
	});
	it('une invitation expire, et un simple membre ne peut pas inviter', async () => {
		const g = await groupe(1);
		const { code } = (await appel(1, 'POST', `/groups/${g}/invitations`, {})).corps;
		maintenant += 8 * 86_400_000;
		expect((await appel(2, 'POST', '/invitations/accept', { code })).status).toBe(404);
		await rejoindre(1, g, 2);
		expect((await appel(2, 'POST', `/groups/${g}/invitations`, {})).status).toBe(403);
	});
});

describe('classements', () => {
	it('classe les joueurs du groupe et compare deux familles sans nom de joueur', async () => {
		const [g1, g2] = [await groupe(1, 'Nord'), await groupe(2, 'Sud')];
		await synchro(1, [envoi(jouee({ type: 'group', id: g1 }, 50, 3))]);
		await synchro(2, [envoi(jouee({ type: 'group', id: g2 }, 20, 40))]);
		expect((await appel(1, 'GET', `/groups/${g1}`)).corps.league).toBeNull();
		const { code } = (await appel(1, 'POST', `/groups/${g1}/invitations`, { usage: 'league' })).corps;
		expect((await appel(2, 'POST', '/invitations/read', { code })).corps).toEqual({ usage: 'league', group: 'Nord' });
		expect((await appel(3, 'POST', '/invitations/accept', { code, with: g2 })).status).toBe(404);
		expect((await appel(2, 'POST', '/invitations/accept', { code, with: g2 })).status).toBe(200);
		const d = (await appel(2, 'GET', `/groups/${g2}`)).corps;
		expect(d.ranking.players[0]).toMatchObject({ name: 'B', victories: 1 });
		expect(d.families).toEqual([{ id: g1, name: 'Nord' }]);
		expect(d.league.ranking.map((x: Libre) => [x.group, x.rank])).toEqual([[g1, 1], [g2, 2]]);
		expect(JSON.stringify(d.league)).not.toMatch(/"(A|B)"/);
		await appel(1, 'DELETE', `/groups/${g1}/families/${g2}`);
		expect((await appel(2, 'GET', `/groups/${g2}`)).corps.league).toBeNull();
	});
	it('le départ du responsable en nomme un autre, le dernier départ efface tout', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		await synchro(2, [envoi(jouee({ type: 'group', id: g }))]);
		await appel(1, 'DELETE', '/account');
		expect((await appel(1, 'GET', '/me')).status).toBe(401);
		expect((await appel(2, 'GET', `/groups/${g}`)).corps.group.role).toBe('admin');
		await appel(2, 'DELETE', `/groups/${g}/members/${id(2)}`);
		expect(base.prepare('SELECT count(*) AS n FROM documents').get()).toEqual({ n: 0 });
	});
});

it('la copie de sauvegarde est une base complète, remplacée à chaque fois', async () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const destination = join(dossier, 'base.copie');
	await backupDatabase(base, destination);
	base.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(id(9), 'Zoé');
	await backupDatabase(base, destination);
	expect(readdirSync(dossier)).toEqual(['base.copie']);
	const copie = openDatabase(destination);
	expect(copie.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 4 });
	copie.close();
	rmSync(dossier, { recursive: true });
});

it('sends any number of withdrawals at once', async () => {
	base.prepare(
		`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200000)
		 INSERT INTO withdrawals SELECT ?, 'match', 'p' || i, i FROM n`
	).run(`account:${id(1)}`);
	expect((await synchro(1)).withdrawals).toHaveLength(200_000);
});

describe('photo', () => {
	const vide = { read: true, doubt: '', items: [] };
	const lecture = { readable: true, problem: '', fields: { cartes: vide, spirales: vide, croix: vide, zone: vide } };
	const lire = vi.fn<PhotoReader>();
	const jeux = loadPhotoGames();
	const envoyer = (n: number, plus = {}) => appel(n, 'POST', '/photo/read', { game: 'pixies', version: 1, image: '/9j/AAAA', ...plus });
	beforeEach(() => {
		lire.mockReset().mockResolvedValue(lecture);
		api = createApi(base, { origin: ORIGINE, photo: { accounts: new Set([id(1)]), limit: 2, games: jeux, read: lire } }, () => maintenant);
	});
	const comptees = () => (base.prepare('SELECT coalesce(sum(n), 0) AS n FROM photos').get() as { n: number }).n;

	it('/moi annonce les jeux lisibles aux seuls comptes autorisés', async () => {
		expect((await appel(1, 'GET', '/me')).corps.photos).toEqual({ pixies: 1 });
		expect((await appel(2, 'GET', '/me')).corps.photos).toEqual({});
	});
	it('rend la lecture en ne transmettant que le jeu et la photo', async () => {
		expect(await envoyer(1)).toEqual({ status: 200, corps: lecture });
		expect(lire).toHaveBeenCalledExactlyOnceWith(jeux.get('pixies'), '/9j/AAAA');
	});
	it('refuse avant tout envoi, sans compter la demande', async () => {
		expect((await envoyer(0)).status).toBe(401);
		expect((await envoyer(2)).status).toBe(403);
		expect((await envoyer(1, { game: 'uno' })).status).toBe(404);
		expect((await envoyer(1, { version: 2 })).status).toBe(409);
		expect((await envoyer(1, { image: undefined })).status).toBe(400);
		expect((await envoyer(1, { image: 'iVBORw0KGgo=' })).status).toBe(400);
		expect((await envoyer(1, { image: '/9j/<script>' })).status).toBe(400);
		expect((await envoyer(1, { image: '/9j/' + 'A'.repeat(5_000_000) })).status).toBe(413);
		expect(lire).not.toHaveBeenCalled();
		expect(comptees()).toBe(0);
	});
	it('est éteinte sans configuration', async () => {
		api = createApi(base, { origin: ORIGINE }, () => maintenant);
		expect((await envoyer(1)).status).toBe(404);
		expect((await appel(1, 'GET', '/me')).corps.photos).toBeNull();
	});
	it('tient la limite du jour, même en parallèle', async () => {
		const r = await Promise.all([envoyer(1), envoyer(1), envoyer(1)]);
		expect(r.map((x) => x.status).sort()).toEqual([200, 200, 429]);
		expect(lire).toHaveBeenCalledTimes(2);
		maintenant += 86_400_000;
		expect((await envoyer(1)).status).toBe(200);
		expect(comptees()).toBe(1);
	});
	it('compte un échec, et ne journalise que sa nature', async () => {
		const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
		lire.mockRejectedValueOnce(new ReadingFailure('service', 'RateLimitError 429'));
		expect((await envoyer(1)).status).toBe(503);
		lire.mockRejectedValueOnce(new ReadingFailure('response', 'fin : refusal'));
		expect((await envoyer(1)).status).toBe(502);
		expect(comptees()).toBe(2);
		expect(journal.mock.calls).toEqual([
			['Lecture de photo, service : RateLimitError 429'],
			['Lecture de photo, response : fin : refusal']
		]);
		journal.mockRestore();
	});
	it('supprimer le compte efface son quota', async () => {
		await envoyer(1);
		base.prepare('DELETE FROM accounts WHERE id = ?').run(id(1));
		expect(comptees()).toBe(0);
	});
});
