import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../server/api.ts';
import { toFrench } from '../../src/lib/shared/documents/convert.ts';
import { STEPS, openDatabase } from '../../server/shared/database.ts';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { createMatch, enterValue, finishMatch } from '../../src/lib/domains/match/model/play.ts';
import type { Player } from '../../src/lib/domains/players/model/player.ts';
import type { Share } from '../../src/lib/shared/model/document.ts';
import { partie as modele } from './aides.ts';

const ORIGINE = 'https://scores.test';
const id = (n: number) => n.toString(16).padStart(32, '0');
const [JULIEN, LEA, PAUL, MAMAN, EVE] = [1, 2, 3, 4, 5];
let base: DatabaseSync;
let api: ReturnType<typeof createApi>;
let t: number;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Libre = any;
async function appel(n: number, methode: string, chemin: string, corps?: unknown) {
	const r = await api({ method: methode, path: chemin, body: corps, session: `s${n}`, origin: ORIGINE, ip: String(n) });
	return { status: r.status, corps: r.body as Libre };
}
const synchro = async (n: number, documents: unknown[] = [], depuis = {}) => (await appel(n, 'POST', '/sync', { documents, since: depuis, withdrawals: [] })).corps;
const compte = (n: number): Share => ({ type: 'account', id: id(n) });
/** Un joueur s'appelle ici d'après son propriétaire : `lea-maman` est la Maman de la liste de Léa. */
async function joueurs(n: number, ...ids: string[]) {
	await synchro(n, ids.map((x) => ({ type: 'player', content: { id: x, name: x.split('-')[1]!, color: 'red', symbol: 'circle', share: compte(n), createdAt: 1, updatedAt: 1 } satisfies Player })));
}
const feuille = modele('feuille-libre', 'A', 'B').sheet;
function jouee(auteur: number, scores: Record<string, number>): Match {
	const ids = Object.keys(scores);
	let p = createMatch(feuille, ids.map((x) => ({ id: x, name: x.split('-')[1] ?? x, color: 'red', symbol: 'circle', players: [{ id: x, name: x.split('-')[1] ?? x }] })), compte(auteur));
	for (const [x, n] of Object.entries(scores)) p = enterValue(p, 0, x, 'points', n);
	return finishMatch(p);
}
const jouer = async (auteur: number, scores: Record<string, number>) => {
	const p = jouee(auteur, scores);
	expect((await synchro(auteur, [{ type: 'match', content: p }])).rejected).toEqual([]);
	return p;
};
const vues = async (n: number) => ((await synchro(n)).documents as Libre[]).filter((d) => d.type === 'match' && !d.content.deletedAt).map((d) => d.content.id as string);
const bilan = async (n: number, joueur: string) => (await appel(n, 'GET', '/records')).corps[joueur];

async function inviter(de: number, moi: string, joueur: string, partages: string[] = []) {
	const r = await appel(de, 'POST', '/links/request', { me: moi, player: joueur, players: partages });
	expect(r.corps.message).toBeUndefined();
	return r.corps.code as string;
}
/** Julien et Léa reliés, Maman partagée. */
async function famille() {
	await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman', 'j-Paul');
	await joueurs(LEA, 'l-Lea', 'l-Julien', 'l-Maman');
	const code = await inviter(JULIEN, 'j-Julien', 'j-Lea', ['j-Maman']);
	const r = await appel(LEA, 'POST', '/links/accept', { code, from: 'l-Julien', me: 'l-Lea', players: { 'j-Maman': 'l-Maman' } });
	expect(r.corps.message).toBeUndefined();
	return r.corps;
}
beforeEach(() => {
	base = openDatabase(':memory:');
	t = Date.now();
	api = createApi(base, { origin: ORIGINE }, () => t);
	for (const [n, nom] of [[JULIEN, 'Julien'], [LEA, 'Léa'], [PAUL, 'Paul'], [MAMAN, 'Maman'], [EVE, 'Ève']] as const) {
		base.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(id(n), nom);
		base.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)').run(createHash('sha256').update(`s${n}`).digest('hex'), id(n), t + 1e12);
	}
});

describe('suivre ses parties entre comptes', () => {
	it('lundi à deux, mardi à trois : chacun ses feuilles, et des statistiques complètes', async () => {
		await famille();
		const lundi = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const mardi = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 3, 'l-Maman': 8 });
		const sansMoi = await jouer(LEA, { 'l-Lea': 2, 'l-Maman': 4 });
		expect((await vues(JULIEN)).sort()).toEqual([lundi.id, mardi.id].sort());
		expect(await vues(LEA)).toHaveLength(3);
		expect(await bilan(JULIEN, 'j-Julien')).toMatchObject({ matches: 2, victories: 1 });
		expect(await bilan(JULIEN, 'j-Lea')).toMatchObject({ matches: 3, victories: 0 });
		expect(await bilan(JULIEN, 'j-Maman')).toMatchObject({ matches: 2, victories: 2, games: [{ matches: 2, record: { score: 8 } }] });
		expect(await vues(JULIEN)).not.toContain(sansMoi.id);
		expect((await synchro(JULIEN)).links.alias).toEqual({ 'l-Lea': 'j-Lea', 'l-Julien': 'j-Julien', 'l-Maman': 'j-Maman' });
	});
	it("les parties d'avant le lien arrivent aussi, dans les deux sens", async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman');
		await joueurs(LEA, 'l-Lea', 'l-Julien', 'l-Maman');
		const a = await jouer(JULIEN, { 'j-Julien': 1, 'j-Lea': 2 });
		const b = await jouer(LEA, { 'l-Lea': 1, 'l-Julien': 2, 'l-Maman': 3 });
		await famille();
		expect((await vues(JULIEN)).sort()).toEqual([a.id, b.id].sort());
		expect((await vues(LEA)).sort()).toEqual([a.id, b.id].sort());
	});
	it("deux cercles d'amis restent étanches", async () => {
		await famille();
		await joueurs(PAUL, 'p-Paul', 'p-Julien');
		const code = await inviter(JULIEN, 'j-Julien', 'j-Paul');
		await appel(PAUL, 'POST', '/links/accept', { code, from: 'p-Julien', me: 'p-Paul' });
		const f = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const amis = await jouer(PAUL, { 'p-Paul': 5, 'p-Julien': 9 });
		expect((await vues(JULIEN)).sort()).toEqual([f.id, amis.id].sort());
		expect(await vues(PAUL)).toEqual([amis.id]);
		expect(await vues(LEA)).toEqual([f.id]);
		/* Des chiffres seulement : aucun nom de l'autre cercle ne sort. */
		const b = (await appel(PAUL, 'GET', '/records')).corps;
		expect(b['p-Julien'].matches).toBe(2);
		expect(JSON.stringify(b)).not.toMatch(/Lea|Léa|l-|j-/);
		expect((await synchro(PAUL)).links.relatives.map((x: Libre) => x.name)).toEqual(['Julien']);
	});
	it("suit une partie en cours, corrigée des deux côtés, que seul l'auteur supprime", async () => {
		await famille();
		const p = createMatch(feuille, jouee(LEA, { 'l-Lea': 0, 'l-Julien': 0 }).participants, compte(LEA));
		await synchro(LEA, [{ type: 'match', content: p }]);
		const r = await synchro(JULIEN);
		await synchro(LEA, [{ type: 'match', content: enterValue(p, 0, 'l-Lea', 'points', 4) }]);
		const corrige = { ...enterValue(p, 0, 'l-Julien', 'points', 7), share: compte(JULIEN) };
		expect((await synchro(JULIEN, [{ type: 'match', content: corrige }])).rejected).toEqual([]);
		const [d] = (await synchro(JULIEN, [], r.cursors)).documents;
		expect(Object.values(d.content.entries).map((s) => (s as Libre).v).sort()).toEqual([4, 7]);
		expect(d.content.share).toEqual(compte(LEA));

		const trace = { id: p.id, share: compte(LEA), createdAt: 1, updatedAt: t, deletedAt: t };
		const s = await synchro(JULIEN, [{ type: 'match', content: trace }], r.cursors);
		expect(s.withdrawals).toEqual([{ type: 'match', id: p.id, scope: `received:${id(JULIEN)}` }]);
		expect(await vues(JULIEN)).toEqual([]);
		expect(await vues(LEA)).toEqual([p.id]);
		const q = await jouer(LEA, { 'l-Lea': 1, 'l-Julien': 2 });
		await synchro(LEA, [{ type: 'match', content: { ...trace, id: q.id } }]);
		expect(await vues(JULIEN)).toEqual([]);
	});
	it('un inconnu ne voit, ne corrige et ne supprime rien', async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		expect((await synchro(EVE, [{ type: 'match', content: p }])).rejected[0].reason).toBe('access');
		const trace = { id: p.id, share: compte(LEA), createdAt: 1, updatedAt: t, deletedAt: t };
		expect((await synchro(EVE, [{ type: 'match', content: trace }])).rejected[0].reason).toBe('access');
		/* Écrire le joueur d'un autre dans sa propre partie ne l'envoie pas chez lui et ne change pas ses chiffres. */
		await joueurs(EVE, 'e-Eve');
		await jouer(EVE, { 'e-Eve': 1, 'l-Julien': 999 });
		expect(await vues(JULIEN)).toEqual([p.id]);
		expect((await bilan(JULIEN, 'j-Julien')).matches).toBe(1);
	});
	it("un joueur retiré de la partie par erreur ne la reçoit plus", async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const sans = { ...p, participants: p.participants.map((x) => (x.id === 'l-Julien' ? { ...x, removed: true } : x)), dates: { ...p.dates, participants: t + 5 }, updatedAt: p.updatedAt + 5 };
		await synchro(LEA, [{ type: 'match', content: sans }]);
		expect(await vues(JULIEN)).toEqual([]);
	});
});

describe('relier et partager', () => {
	it("l'invitation se lit, sert une fois, expire, et ne s'accepte pas soi-même", async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman');
		await joueurs(LEA, 'l-Lea', 'l-Julien');
		const code = await inviter(JULIEN, 'j-Julien', 'j-Lea', ['j-Maman']);
		expect((await appel(JULIEN, 'POST', '/links/read', { code })).corps.message).toMatch(/propre invitation/);
		expect((await appel(LEA, 'POST', '/links/read', { code: code.toLowerCase() })).corps).toMatchObject({ from: 'Julien', target: 'Lea', players: [{ name: 'Maman' }], alsoLinked: [], me: null, faces: [{ name: 'Julien', color: 'red' }, { name: 'Lea' }] });
		const choix = { code, from: 'l-Julien', me: 'l-Lea' };
		expect((await appel(LEA, 'POST', '/links/accept', { ...choix, me: 'l-Julien' })).status).toBe(400);
		expect((await appel(LEA, 'POST', '/links/accept', choix)).status).toBe(200);
		expect((await appel(LEA, 'POST', '/links/accept', choix)).status).toBe(404);
		expect((await appel(JULIEN, 'POST', '/links/request', { player: 'j-Lea' })).status).toBe(409);
		const autre = await inviter(JULIEN, 'j-Julien', 'j-Maman');
		t += 7 * 86_400_000 + 1;
		expect((await appel(MAMAN, 'POST', '/links/read', { code: autre })).status).toBe(404);
	});
	it('un identifiant se dicte, sans dire s\'il existe, et ignorer bloque la suite', async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman');
		const { identifier: identifiant } = (await synchro(LEA)).links;
		expect(identifiant).toMatch(/^Léa#\d{4}$/);
		const demander = (x: string) => appel(JULIEN, 'POST', '/links/request', { me: 'j-Julien', player: 'j-Lea', identifier: x });
		const vrai = await demander(` lea # ${identifiant.split('#')[1]}`);
		const faux = await demander('Personne#0000');
		expect([vrai.status, vrai.corps]).toEqual([faux.status, faux.corps]);
		await demander(identifiant);
		const { requests: demandes } = (await synchro(LEA)).links;
		expect(demandes).toEqual([{ id: expect.any(String), from: 'Julien', link: true }]);
		expect((await appel(EVE, 'POST', '/links/read', { id: demandes[0].id })).status).toBe(404);
		await appel(LEA, 'POST', '/links/ignore', { id: demandes[0].id });
		expect((await demander(identifiant)).corps).toEqual({ ok: true });
		expect((await synchro(LEA)).links.requests).toEqual([]);
		expect((await demander('Léa')).status).toBe(400);
		expect((await demander((await synchro(JULIEN)).links.identifier)).corps.message).toMatch(/propre identifiant/);
	});
	it("l'identifiant suit le nom du compte, et une invitation sans son joueur se dit périmée", async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea');
		await synchro(LEA);
		base.prepare('UPDATE accounts SET name = ? WHERE id = ?').run('Lily', id(LEA));
		const { identifier: identifiant } = (await synchro(LEA)).links;
		expect(identifiant).toMatch(/^Lily#/);
		await appel(JULIEN, 'POST', '/links/request', { me: 'j-Julien', player: 'j-Lea', identifier: identifiant });
		expect((await synchro(LEA)).links.requests).toHaveLength(1);
		const code = await inviter(JULIEN, 'j-Julien', 'j-Lea');
		await synchro(JULIEN, [{ type: 'player', content: { id: 'j-Lea', share: compte(JULIEN), createdAt: 1, updatedAt: t, deletedAt: t } }]);
		expect((await appel(LEA, 'POST', '/links/read', { code })).status).toBe(404);
	});
	it('deux Maman déjà partagées chacune de son côté se réunissent', async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman', 'j-Paul');
		await joueurs(PAUL, 'p-Paul', 'p-Julien', 'p-Yvette');
		await joueurs(LEA, 'l-Lea', 'l-Julien', 'l-Maman');
		await appel(PAUL, 'POST', '/links/accept', { code: await inviter(JULIEN, 'j-Julien', 'j-Paul', ['j-Maman']), from: 'p-Julien', me: 'p-Paul', players: { 'j-Maman': 'p-Yvette' } });
		await jouer(PAUL, { 'p-Paul': 1, 'p-Yvette': 2 });
		await jouer(LEA, { 'l-Lea': 1, 'l-Maman': 2 });
		await appel(LEA, 'POST', '/links/accept', { code: await inviter(JULIEN, 'j-Julien', 'j-Lea'), from: 'l-Julien', me: 'l-Lea' });
		expect((await appel(LEA, 'POST', '/links/share', { player: 'l-Maman', with: id(PAUL) })).status).toBe(404);
		await appel(LEA, 'POST', '/links/share', { player: 'l-Maman', with: id(JULIEN) });
		const [d] = (await synchro(JULIEN)).links.requests;
		expect(d).toMatchObject({ from: 'Léa', link: false });
		expect((await appel(JULIEN, 'POST', '/links/accept', { id: d.id, players: { 'l-Maman': 'j-Maman' } })).corps.cards['j-Maman'].with).toEqual(['Léa', 'Paul']);
		for (const [n, j] of [[JULIEN, 'j-Maman'], [LEA, 'l-Maman'], [PAUL, 'p-Yvette']] as const) expect((await bilan(n, j)).matches).toBe(2);
	});
	it('Maman prend un compte : ses parties passées arrivent, chez Léa comme chez Julien', async () => {
		await famille();
		const a = await jouer(LEA, { 'l-Lea': 1, 'l-Maman': 2 });
		const b = await jouer(JULIEN, { 'j-Julien': 1, 'j-Maman': 2 });
		await joueurs(MAMAN, 'm-Moi', 'm-Lea');
		const code = await inviter(LEA, 'l-Lea', 'l-Maman');
		expect((await appel(MAMAN, 'POST', '/links/read', { code })).corps.alsoLinked).toEqual(['Julien']);
		expect((await appel(MAMAN, 'POST', '/links/accept', { code, from: 'm-Lea', me: 'm-Moi' })).status).toBe(200);
		expect((await vues(MAMAN)).sort()).toEqual([a.id, b.id].sort());
		expect((await bilan(MAMAN, 'm-Moi')).matches).toBe(2);
		expect((await bilan(JULIEN, 'j-Maman')).matches).toBe(2);
		expect((await synchro(JULIEN)).links.cards['j-Maman'].account).toBe(id(MAMAN));
		expect((await appel(JULIEN, 'POST', '/links/share', { player: 'j-Maman', with: id(LEA) })).status).toBe(409);
	});
});

describe('arrêter', () => {
	it('les feuilles reçues restent, les nouvelles ne passent plus, les chiffres non plus', async () => {
		await famille();
		const avant = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const e = (await appel(JULIEN, 'DELETE', '/links/players/j-Lea')).corps;
		expect(e.relatives).toEqual([]);
		await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		expect(await vues(JULIEN)).toEqual([avant.id]);
		/* La seule partie gardée compte encore, pas la nouvelle. */
		expect((await bilan(JULIEN, 'j-Lea')).matches).toBe(1);
		const corrige = enterValue(avant, 0, 'l-Lea', 'points', 50);
		expect((await synchro(JULIEN, [{ type: 'match', content: corrige }])).rejected[0].reason).toBe('access');
	});
	it('après une séparation, les feuilles gardées comptent toujours pour soi, et Maman ne passe plus', async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		await appel(JULIEN, 'DELETE', '/links/players/j-Lea');
		await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		const r = await synchro(JULIEN);
		expect(r.links.alias).toEqual({ 'l-Lea': 'j-Lea', 'l-Julien': 'j-Julien', 'l-Maman': 'j-Maman' });
		expect(r.links.cards['j-Maman']).toBeUndefined();
		const b = (await appel(JULIEN, 'GET', '/records')).corps;
		expect(b['j-Julien']).toMatchObject({ matches: 1, victories: 1 });
		expect(b['j-Maman']).toMatchObject({ matches: 1, victories: 0 });
		expect(b['j-Lea']).toMatchObject({ matches: 1, victories: 0 });
		/* Une correction refusée reste sur l'appareil : la feuille du serveur s'efface, pour ne pas compter deux fois. */
		await synchro(JULIEN, [{ type: 'match', content: enterValue(p, 0, 'l-Lea', 'points', 50) }]);
		expect(await vues(JULIEN)).toEqual([]);
		expect((await appel(JULIEN, 'GET', '/records')).corps['j-Julien'].matches).toBe(0);
	});
	it("un compte supprimé : un troisième joueur se reconnaît encore sur la feuille", async () => {
		await famille();
		await joueurs(LEA, 'l-Paul');
		await joueurs(PAUL, 'p-Paul', 'p-Lea');
		await appel(PAUL, 'POST', '/links/accept', { code: await inviter(LEA, 'l-Lea', 'l-Paul'), from: 'p-Lea', me: 'p-Paul' });
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Paul': 1 });
		await appel(LEA, 'DELETE', '/account');
		for (const [n, moi] of [[JULIEN, 'j-Julien'], [PAUL, 'p-Paul']] as const) {
			expect(await vues(n)).toEqual([p.id]);
			expect((await bilan(n, moi)).matches).toBe(1);
		}
	});
	it('quitter le partage de Maman ne la retire pas aux autres', async () => {
		await famille();
		await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		await synchro(JULIEN, [{ type: 'player', content: { id: 'j-Maman', share: compte(JULIEN), createdAt: 1, updatedAt: t, deletedAt: t } }]);
		expect((await synchro(JULIEN)).links.cards['j-Maman']).toBeUndefined();
		expect((await bilan(LEA, 'l-Maman')).matches).toBe(1);
	});
	it("un compte supprimé laisse ses parties à ceux qui les voyaient, sous leurs noms de joueurs", async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		const seule = await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		expect((await appel(LEA, 'DELETE', '/account')).status).toBe(200);
		const docs = (await synchro(JULIEN)).documents.filter((d: Libre) => d.type === 'match');
		expect(docs.map((d: Libre) => d.content.id)).toEqual([p.id]);
		expect(docs[0].content.share).toEqual(compte(JULIEN));
		expect(await bilan(JULIEN, 'j-Julien')).toMatchObject({ matches: 1, victories: 1 });
		expect(base.prepare('SELECT count(*) AS n FROM documents WHERE id = ?').get(seule.id)).toEqual({ n: 0 });
	});
});

it("la mise à jour d'une base en service retrouve qui a joué", async () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const chemin = join(dossier, 'a.db');
	const avant = new DatabaseSync(chemin);
	for (const e of STEPS.slice(0, 3)) avant.exec(e as string);
	avant.exec(`PRAGMA user_version = 3; INSERT INTO comptes VALUES ('${id(1)}', 'Ana', 1)`);
	const p = jouee(1, { 'a-Ana': 1, 'a-Bob': 2 });
	avant.prepare("INSERT INTO documents VALUES ('partie', ?, ?, ?, ?, 0, 1)").run(p.id, `compte:${id(1)}`, id(1), JSON.stringify(toFrench('partie', { ...p })));
	avant.close();
	const apres = openDatabase(chemin);
	expect(apres.prepare('SELECT player FROM presences ORDER BY player').all().map((x) => x.player)).toEqual(['a-Ana', 'a-Bob']);
	apres.close();
	rmSync(dossier, { recursive: true });
});

describe('les joueurs de groupe', () => {
	const G = id(77);
	const enGroupe: Share = { type: 'group', id: G };
	/** Un groupe de Julien et Léa, avec ses joueurs. */
	async function groupe(...ids: string[]) {
		base.prepare('INSERT INTO groups VALUES (?, ?, 1)').run(G, 'Durand');
		for (const n of [JULIEN, LEA]) base.prepare("INSERT INTO members VALUES (?, ?, 'member', 1)").run(G, id(n));
		await synchro(JULIEN, ids.map((x) => ({ type: 'player', content: { id: x, name: x.split('-')[1]!, color: 'red', symbol: 'circle', share: enGroupe, createdAt: 1, updatedAt: 1 } })));
	}
	const jouerEnGroupe = async (n: number, scores: Record<string, number>) => {
		const p = { ...jouee(n, scores), share: enGroupe };
		expect((await synchro(n, [{ type: 'match', content: p }])).rejected).toEqual([]);
		return p;
	};
	const poster = async (n: number, route: string, corps: unknown) => appel(n, 'POST', `/links/${route}`, corps);
	const joueursDuGroupe = async (n: number) => ((await synchro(n)).documents as Libre[]).filter((d) => d.type === 'player' && d.content.share.type === 'group').map((d) => d.content.name).sort();

	it("« C'est moi » sur un joueur du groupe, puis chacun retrouve ses parties", async () => {
		await groupe('g-Julien', 'g-Lea', 'g-Maman');
		await jouerEnGroupe(LEA, { 'g-Lea': 1, 'g-Julien': 4 });
		const seul = (await poster(JULIEN, 'me', { player: 'g-Julien' })).corps;
		expect(seul).toMatchObject({ me: 'g-Julien', relatives: [] });
		expect((await bilan(JULIEN, 'g-Julien')).matches).toBe(1);
		expect((await poster(LEA, 'me', { player: 'g-Julien' })).status).toBe(409);
		const e = (await poster(LEA, 'me', { player: 'g-Lea' })).corps;
		expect(e.relatives.map((p: Libre) => p.name)).toEqual(['Julien']);
		/* Hors du groupe aussi, avec les mêmes cartes. */
		const p = await jouer(LEA, { 'g-Lea': 5, 'g-Julien': 9 });
		expect(await vues(JULIEN)).toContain(p.id);
		expect((await bilan(JULIEN, 'g-Julien')).matches).toBe(2);
		expect((await poster(EVE, 'me', { player: 'g-Maman' })).status).toBe(400);
	});
	it('réunit ma liste et le groupe en une carte, sans perdre de partie, et sait les séparer', async () => {
		await groupe('g-Julien', 'g-Maman');
		await joueurs(JULIEN, 'j-Julien', 'j-Maman');
		await jouer(JULIEN, { 'j-Julien': 1, 'j-Maman': 2 });
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'g-Maman': 2 });
		await poster(JULIEN, 'me', { player: 'j-Julien' });
		await poster(JULIEN, 'me', { player: 'g-Julien' });
		const e = (await poster(JULIEN, 'merge', { player: 'g-Maman', with: 'j-Maman' })).corps;
		expect(e.alias).toEqual({ 'g-Julien': 'j-Julien', 'g-Maman': 'j-Maman' });
		expect(e.me).toBe('j-Julien');
		const b = (await appel(JULIEN, 'GET', '/records')).corps;
		expect(b['j-Julien'].matches).toBe(2);
		expect(b['j-Maman']).toMatchObject({ matches: 2, victories: 2 });
		/* Léa ne connaît Maman que par le groupe : elle n'apprend rien des autres parties. */
		expect((await bilan(LEA, 'g-Maman')).matches).toBe(1);
		expect((await poster(JULIEN, 'merge', { player: 'g-Maman', with: 'l-Inconnu' })).status).toBe(400);
		expect((await poster(JULIEN, 'detach', { player: 'g-Maman' })).corps.alias).toEqual({ 'g-Julien': 'j-Julien' });
		expect((await bilan(JULIEN, 'j-Maman')).matches).toBe(1);
	});
	it('un joueur de ma liste joue en groupe : il y entre une seule fois', async () => {
		await groupe('g-Julien');
		await joueurs(JULIEN, 'j-Maman');
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'j-Maman': 2 });
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'j-Maman': 5 });
		expect(await joueursDuGroupe(LEA)).toEqual(['Julien', 'Maman']);
		const { alias } = (await synchro(LEA)).links;
		await jouerEnGroupe(LEA, { 'g-Julien': 7, [alias['j-Maman']]: 3 });
		const { ranking: classement } = (await appel(LEA, 'GET', `/groups/${G}`)).corps;
		expect(classement.players).toHaveLength(2);
		expect((await bilan(JULIEN, 'j-Maman')).matches).toBe(3);
	});
	it("on relie quelqu'un depuis sa carte de groupe, et on accepte avec une carte de groupe", async () => {
		await groupe('g-Julien', 'g-Lea');
		const code = await inviter(JULIEN, 'g-Julien', 'g-Lea');
		const e = (await poster(LEA, 'accept', { code, from: 'g-Julien', me: 'g-Lea' })).corps;
		expect(e.message).toBeUndefined();
		expect(e.me).toBe('g-Lea');
		expect(e.alias).toEqual({});
		await poster(JULIEN, 'request', {});
		expect((await appel(JULIEN, 'DELETE', '/links/players/g-Lea')).corps.relatives).toEqual([]);
		expect((await synchro(LEA)).links.me).toBe('g-Lea');
		expect((await poster(JULIEN, 'detach', { player: 'g-Lea' })).status).toBe(403);
		expect((await poster(LEA, 'detach', { player: 'g-Lea' })).corps.me).toBeNull();
	});
	it("supprimer la carte en trop garde le lien, et quitter le groupe garde ma liste", async () => {
		await famille();
		await groupe('g-Lea');
		await poster(JULIEN, 'merge', { player: 'g-Lea', with: 'j-Lea' });
		await synchro(JULIEN, [{ type: 'player', content: { id: 'j-Lea', share: compte(JULIEN), createdAt: 1, updatedAt: t, deletedAt: t } }]);
		const e = (await synchro(JULIEN)).links;
		expect(e.relatives).toHaveLength(1);
		expect(e.cards['g-Lea'].account).toBe(id(LEA));
		await appel(JULIEN, 'DELETE', `/groups/${G}/members/${id(JULIEN)}`);
		expect((await synchro(JULIEN)).links.me).toBe('j-Julien');
	});
});

it("la base de la version 0.6 garde ses liens, et compte les parties de groupe", () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const chemin = join(dossier, 'a.db');
	const avant = new DatabaseSync(chemin);
	for (const e of STEPS.slice(0, 5)) avant.exec(e as string);
	const p = { ...jouee(1, { 'g-Ana': 1, 'g-Bob': 2 }), share: { type: 'group' as const, id: id(9) } };
	avant.exec(`PRAGMA user_version = 5; INSERT INTO comptes VALUES ('${id(1)}', 'Ana', 1); INSERT INTO groupes VALUES ('${id(9)}', 'G', 1);
		INSERT INTO personnes VALUES ('p', '${id(1)}'); INSERT INTO fiches VALUES ('a-Ana', '${id(1)}', 'p')`);
	avant.prepare("INSERT INTO documents VALUES ('partie', ?, ?, ?, ?, 0, 1)").run(p.id, `groupe:${id(9)}`, id(1), JSON.stringify(toFrench('partie', { ...p })));
	avant.close();
	const apres = openDatabase(chemin);
	expect(apres.prepare('SELECT * FROM cards').all().map((x) => ({ ...x }))).toEqual([{ player: 'a-Ana', account: id(1), group_id: null, person: 'p' }]);
	expect(apres.prepare('SELECT count(*) AS n FROM presences WHERE author = ?').get(`group:${id(9)}`)).toEqual({ n: 2 });
	apres.close();
	rmSync(dossier, { recursive: true });
});
