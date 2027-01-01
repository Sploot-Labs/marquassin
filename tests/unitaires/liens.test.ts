import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../../server/api.ts';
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
	return { statut: r.status, corps: r.body as Libre };
}
const synchro = async (n: number, documents: unknown[] = [], depuis = {}) => (await appel(n, 'POST', '/synchro', { documents, depuis, retraits: [] })).corps;
const compte = (n: number): Share => ({ type: 'compte', id: id(n) });
/** Un joueur s'appelle ici d'après son propriétaire : `lea-maman` est la Maman de la liste de Léa. */
async function joueurs(n: number, ...ids: string[]) {
	await synchro(n, ids.map((x) => ({ type: 'joueur', contenu: { id: x, nom: x.split('-')[1]!, couleur: 'rouge', symbole: 'rond', partage: compte(n), creeLe: 1, modifieLe: 1 } satisfies Player })));
}
const feuille = modele('feuille-libre', 'A', 'B').feuille;
function jouee(auteur: number, scores: Record<string, number>): Match {
	const ids = Object.keys(scores);
	let p = createMatch(feuille, ids.map((x) => ({ id: x, nom: x.split('-')[1] ?? x, couleur: 'rouge', symbole: 'rond', joueurs: [{ id: x, nom: x.split('-')[1] ?? x }] })), compte(auteur));
	for (const [x, n] of Object.entries(scores)) p = enterValue(p, 0, x, 'points', n);
	return finishMatch(p);
}
const jouer = async (auteur: number, scores: Record<string, number>) => {
	const p = jouee(auteur, scores);
	expect((await synchro(auteur, [{ type: 'partie', contenu: p }])).refuses).toEqual([]);
	return p;
};
const vues = async (n: number) => ((await synchro(n)).documents as Libre[]).filter((d) => d.type === 'partie' && !d.contenu.supprimeLe).map((d) => d.contenu.id as string);
const bilan = async (n: number, joueur: string) => (await appel(n, 'GET', '/bilans')).corps[joueur];

async function inviter(de: number, moi: string, joueur: string, partages: string[] = []) {
	const r = await appel(de, 'POST', '/liens/demander', { moi, joueur, joueurs: partages });
	expect(r.corps.message).toBeUndefined();
	return r.corps.code as string;
}
/** Julien et Léa reliés, Maman partagée. */
async function famille() {
	await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman', 'j-Paul');
	await joueurs(LEA, 'l-Lea', 'l-Julien', 'l-Maman');
	const code = await inviter(JULIEN, 'j-Julien', 'j-Lea', ['j-Maman']);
	const r = await appel(LEA, 'POST', '/liens/accepter', { code, de: 'l-Julien', moi: 'l-Lea', joueurs: { 'j-Maman': 'l-Maman' } });
	expect(r.corps.message).toBeUndefined();
	return r.corps;
}
beforeEach(() => {
	base = openDatabase(':memory:');
	t = Date.now();
	api = createApi(base, { origin: ORIGINE }, () => t);
	for (const [n, nom] of [[JULIEN, 'Julien'], [LEA, 'Léa'], [PAUL, 'Paul'], [MAMAN, 'Maman'], [EVE, 'Ève']] as const) {
		base.prepare('INSERT INTO comptes VALUES (?, ?, 1)').run(id(n), nom);
		base.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(createHash('sha256').update(`s${n}`).digest('hex'), id(n), t + 1e12);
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
		expect(await bilan(JULIEN, 'j-Julien')).toMatchObject({ parties: 2, victoires: 1 });
		expect(await bilan(JULIEN, 'j-Lea')).toMatchObject({ parties: 3, victoires: 0 });
		expect(await bilan(JULIEN, 'j-Maman')).toMatchObject({ parties: 2, victoires: 2, jeux: [{ parties: 2, record: { score: 8 } }] });
		expect(await vues(JULIEN)).not.toContain(sansMoi.id);
		expect((await synchro(JULIEN)).liens.alias).toEqual({ 'l-Lea': 'j-Lea', 'l-Julien': 'j-Julien', 'l-Maman': 'j-Maman' });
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
		await appel(PAUL, 'POST', '/liens/accepter', { code, de: 'p-Julien', moi: 'p-Paul' });
		const f = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const amis = await jouer(PAUL, { 'p-Paul': 5, 'p-Julien': 9 });
		expect((await vues(JULIEN)).sort()).toEqual([f.id, amis.id].sort());
		expect(await vues(PAUL)).toEqual([amis.id]);
		expect(await vues(LEA)).toEqual([f.id]);
		/* Des chiffres seulement : aucun nom de l'autre cercle ne sort. */
		const b = (await appel(PAUL, 'GET', '/bilans')).corps;
		expect(b['p-Julien'].parties).toBe(2);
		expect(JSON.stringify(b)).not.toMatch(/Lea|Léa|l-|j-/);
		expect((await synchro(PAUL)).liens.proches.map((x: Libre) => x.nom)).toEqual(['Julien']);
	});
	it("suit une partie en cours, corrigée des deux côtés, que seul l'auteur supprime", async () => {
		await famille();
		const p = createMatch(feuille, jouee(LEA, { 'l-Lea': 0, 'l-Julien': 0 }).participants, compte(LEA));
		await synchro(LEA, [{ type: 'partie', contenu: p }]);
		const r = await synchro(JULIEN);
		await synchro(LEA, [{ type: 'partie', contenu: enterValue(p, 0, 'l-Lea', 'points', 4) }]);
		const corrige = { ...enterValue(p, 0, 'l-Julien', 'points', 7), partage: compte(JULIEN) };
		expect((await synchro(JULIEN, [{ type: 'partie', contenu: corrige }])).refuses).toEqual([]);
		const [d] = (await synchro(JULIEN, [], r.curseurs)).documents;
		expect(Object.values(d.contenu.saisies).map((s) => (s as Libre).v).sort()).toEqual([4, 7]);
		expect(d.contenu.partage).toEqual(compte(LEA));

		const trace = { id: p.id, partage: compte(LEA), creeLe: 1, modifieLe: t, supprimeLe: t };
		const s = await synchro(JULIEN, [{ type: 'partie', contenu: trace }], r.curseurs);
		expect(s.retraits).toEqual([{ type: 'partie', id: p.id, portee: `recues:${id(JULIEN)}` }]);
		expect(await vues(JULIEN)).toEqual([]);
		expect(await vues(LEA)).toEqual([p.id]);
		const q = await jouer(LEA, { 'l-Lea': 1, 'l-Julien': 2 });
		await synchro(LEA, [{ type: 'partie', contenu: { ...trace, id: q.id } }]);
		expect(await vues(JULIEN)).toEqual([]);
	});
	it('un inconnu ne voit, ne corrige et ne supprime rien', async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		expect((await synchro(EVE, [{ type: 'partie', contenu: p }])).refuses[0].motif).toBe('acces');
		const trace = { id: p.id, partage: compte(LEA), creeLe: 1, modifieLe: t, supprimeLe: t };
		expect((await synchro(EVE, [{ type: 'partie', contenu: trace }])).refuses[0].motif).toBe('acces');
		/* Écrire le joueur d'un autre dans sa propre partie ne l'envoie pas chez lui et ne change pas ses chiffres. */
		await joueurs(EVE, 'e-Eve');
		await jouer(EVE, { 'e-Eve': 1, 'l-Julien': 999 });
		expect(await vues(JULIEN)).toEqual([p.id]);
		expect((await bilan(JULIEN, 'j-Julien')).parties).toBe(1);
	});
	it("un joueur retiré de la partie par erreur ne la reçoit plus", async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const sans = { ...p, participants: p.participants.map((x) => (x.id === 'l-Julien' ? { ...x, retire: true } : x)), dates: { ...p.dates, participants: t + 5 }, modifieLe: p.modifieLe + 5 };
		await synchro(LEA, [{ type: 'partie', contenu: sans }]);
		expect(await vues(JULIEN)).toEqual([]);
	});
});

describe('relier et partager', () => {
	it("l'invitation se lit, sert une fois, expire, et ne s'accepte pas soi-même", async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman');
		await joueurs(LEA, 'l-Lea', 'l-Julien');
		const code = await inviter(JULIEN, 'j-Julien', 'j-Lea', ['j-Maman']);
		expect((await appel(JULIEN, 'POST', '/liens/lire', { code })).corps.message).toMatch(/propre invitation/);
		expect((await appel(LEA, 'POST', '/liens/lire', { code: code.toLowerCase() })).corps).toMatchObject({ de: 'Julien', cible: 'Lea', joueurs: [{ nom: 'Maman' }], aussi: [], moi: null, visages: [{ nom: 'Julien', couleur: 'rouge' }, { nom: 'Lea' }] });
		const choix = { code, de: 'l-Julien', moi: 'l-Lea' };
		expect((await appel(LEA, 'POST', '/liens/accepter', { ...choix, moi: 'l-Julien' })).statut).toBe(400);
		expect((await appel(LEA, 'POST', '/liens/accepter', choix)).statut).toBe(200);
		expect((await appel(LEA, 'POST', '/liens/accepter', choix)).statut).toBe(404);
		expect((await appel(JULIEN, 'POST', '/liens/demander', { joueur: 'j-Lea' })).statut).toBe(409);
		const autre = await inviter(JULIEN, 'j-Julien', 'j-Maman');
		t += 7 * 86_400_000 + 1;
		expect((await appel(MAMAN, 'POST', '/liens/lire', { code: autre })).statut).toBe(404);
	});
	it('un identifiant se dicte, sans dire s\'il existe, et ignorer bloque la suite', async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman');
		const { identifiant } = (await synchro(LEA)).liens;
		expect(identifiant).toMatch(/^Léa#\d{4}$/);
		const demander = (x: string) => appel(JULIEN, 'POST', '/liens/demander', { moi: 'j-Julien', joueur: 'j-Lea', identifiant: x });
		const vrai = await demander(` lea # ${identifiant.split('#')[1]}`);
		const faux = await demander('Personne#0000');
		expect([vrai.statut, vrai.corps]).toEqual([faux.statut, faux.corps]);
		await demander(identifiant);
		const { demandes } = (await synchro(LEA)).liens;
		expect(demandes).toEqual([{ id: expect.any(String), de: 'Julien', relier: true }]);
		expect((await appel(EVE, 'POST', '/liens/lire', { id: demandes[0].id })).statut).toBe(404);
		await appel(LEA, 'POST', '/liens/ignorer', { id: demandes[0].id });
		expect((await demander(identifiant)).corps).toEqual({ ok: true });
		expect((await synchro(LEA)).liens.demandes).toEqual([]);
		expect((await demander('Léa')).statut).toBe(400);
		expect((await demander((await synchro(JULIEN)).liens.identifiant)).corps.message).toMatch(/propre identifiant/);
	});
	it("l'identifiant suit le nom du compte, et une invitation sans son joueur se dit périmée", async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea');
		await synchro(LEA);
		base.prepare('UPDATE comptes SET nom = ? WHERE id = ?').run('Lily', id(LEA));
		const { identifiant } = (await synchro(LEA)).liens;
		expect(identifiant).toMatch(/^Lily#/);
		await appel(JULIEN, 'POST', '/liens/demander', { moi: 'j-Julien', joueur: 'j-Lea', identifiant });
		expect((await synchro(LEA)).liens.demandes).toHaveLength(1);
		const code = await inviter(JULIEN, 'j-Julien', 'j-Lea');
		await synchro(JULIEN, [{ type: 'joueur', contenu: { id: 'j-Lea', partage: compte(JULIEN), creeLe: 1, modifieLe: t, supprimeLe: t } }]);
		expect((await appel(LEA, 'POST', '/liens/lire', { code })).statut).toBe(404);
	});
	it('deux Maman déjà partagées chacune de son côté se réunissent', async () => {
		await joueurs(JULIEN, 'j-Julien', 'j-Lea', 'j-Maman', 'j-Paul');
		await joueurs(PAUL, 'p-Paul', 'p-Julien', 'p-Yvette');
		await joueurs(LEA, 'l-Lea', 'l-Julien', 'l-Maman');
		await appel(PAUL, 'POST', '/liens/accepter', { code: await inviter(JULIEN, 'j-Julien', 'j-Paul', ['j-Maman']), de: 'p-Julien', moi: 'p-Paul', joueurs: { 'j-Maman': 'p-Yvette' } });
		await jouer(PAUL, { 'p-Paul': 1, 'p-Yvette': 2 });
		await jouer(LEA, { 'l-Lea': 1, 'l-Maman': 2 });
		await appel(LEA, 'POST', '/liens/accepter', { code: await inviter(JULIEN, 'j-Julien', 'j-Lea'), de: 'l-Julien', moi: 'l-Lea' });
		expect((await appel(LEA, 'POST', '/liens/partager', { joueur: 'l-Maman', avec: id(PAUL) })).statut).toBe(404);
		await appel(LEA, 'POST', '/liens/partager', { joueur: 'l-Maman', avec: id(JULIEN) });
		const [d] = (await synchro(JULIEN)).liens.demandes;
		expect(d).toMatchObject({ de: 'Léa', relier: false });
		expect((await appel(JULIEN, 'POST', '/liens/accepter', { id: d.id, joueurs: { 'l-Maman': 'j-Maman' } })).corps.fiches['j-Maman'].avec).toEqual(['Léa', 'Paul']);
		for (const [n, j] of [[JULIEN, 'j-Maman'], [LEA, 'l-Maman'], [PAUL, 'p-Yvette']] as const) expect((await bilan(n, j)).parties).toBe(2);
	});
	it('Maman prend un compte : ses parties passées arrivent, chez Léa comme chez Julien', async () => {
		await famille();
		const a = await jouer(LEA, { 'l-Lea': 1, 'l-Maman': 2 });
		const b = await jouer(JULIEN, { 'j-Julien': 1, 'j-Maman': 2 });
		await joueurs(MAMAN, 'm-Moi', 'm-Lea');
		const code = await inviter(LEA, 'l-Lea', 'l-Maman');
		expect((await appel(MAMAN, 'POST', '/liens/lire', { code })).corps.aussi).toEqual(['Julien']);
		expect((await appel(MAMAN, 'POST', '/liens/accepter', { code, de: 'm-Lea', moi: 'm-Moi' })).statut).toBe(200);
		expect((await vues(MAMAN)).sort()).toEqual([a.id, b.id].sort());
		expect((await bilan(MAMAN, 'm-Moi')).parties).toBe(2);
		expect((await bilan(JULIEN, 'j-Maman')).parties).toBe(2);
		expect((await synchro(JULIEN)).liens.fiches['j-Maman'].compte).toBe(id(MAMAN));
		expect((await appel(JULIEN, 'POST', '/liens/partager', { joueur: 'j-Maman', avec: id(LEA) })).statut).toBe(409);
	});
});

describe('arrêter', () => {
	it('les feuilles reçues restent, les nouvelles ne passent plus, les chiffres non plus', async () => {
		await famille();
		const avant = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		const e = (await appel(JULIEN, 'DELETE', '/liens/joueurs/j-Lea')).corps;
		expect(e.proches).toEqual([]);
		await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9 });
		expect(await vues(JULIEN)).toEqual([avant.id]);
		/* La seule partie gardée compte encore, pas la nouvelle. */
		expect((await bilan(JULIEN, 'j-Lea')).parties).toBe(1);
		const corrige = enterValue(avant, 0, 'l-Lea', 'points', 50);
		expect((await synchro(JULIEN, [{ type: 'partie', contenu: corrige }])).refuses[0].motif).toBe('acces');
	});
	it('après une séparation, les feuilles gardées comptent toujours pour soi, et Maman ne passe plus', async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		await appel(JULIEN, 'DELETE', '/liens/joueurs/j-Lea');
		await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		const r = await synchro(JULIEN);
		expect(r.liens.alias).toEqual({ 'l-Lea': 'j-Lea', 'l-Julien': 'j-Julien', 'l-Maman': 'j-Maman' });
		expect(r.liens.fiches['j-Maman']).toBeUndefined();
		const b = (await appel(JULIEN, 'GET', '/bilans')).corps;
		expect(b['j-Julien']).toMatchObject({ parties: 1, victoires: 1 });
		expect(b['j-Maman']).toMatchObject({ parties: 1, victoires: 0 });
		expect(b['j-Lea']).toMatchObject({ parties: 1, victoires: 0 });
		/* Une correction refusée reste sur l'appareil : la feuille du serveur s'efface, pour ne pas compter deux fois. */
		await synchro(JULIEN, [{ type: 'partie', contenu: enterValue(p, 0, 'l-Lea', 'points', 50) }]);
		expect(await vues(JULIEN)).toEqual([]);
		expect((await appel(JULIEN, 'GET', '/bilans')).corps['j-Julien'].parties).toBe(0);
	});
	it("un compte supprimé : un troisième joueur se reconnaît encore sur la feuille", async () => {
		await famille();
		await joueurs(LEA, 'l-Paul');
		await joueurs(PAUL, 'p-Paul', 'p-Lea');
		await appel(PAUL, 'POST', '/liens/accepter', { code: await inviter(LEA, 'l-Lea', 'l-Paul'), de: 'p-Lea', moi: 'p-Paul' });
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Paul': 1 });
		await appel(LEA, 'DELETE', '/compte');
		for (const [n, moi] of [[JULIEN, 'j-Julien'], [PAUL, 'p-Paul']] as const) {
			expect(await vues(n)).toEqual([p.id]);
			expect((await bilan(n, moi)).parties).toBe(1);
		}
	});
	it('quitter le partage de Maman ne la retire pas aux autres', async () => {
		await famille();
		await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		await synchro(JULIEN, [{ type: 'joueur', contenu: { id: 'j-Maman', partage: compte(JULIEN), creeLe: 1, modifieLe: t, supprimeLe: t } }]);
		expect((await synchro(JULIEN)).liens.fiches['j-Maman']).toBeUndefined();
		expect((await bilan(LEA, 'l-Maman')).parties).toBe(1);
	});
	it("un compte supprimé laisse ses parties à ceux qui les voyaient, sous leurs noms de joueurs", async () => {
		await famille();
		const p = await jouer(LEA, { 'l-Lea': 5, 'l-Julien': 9, 'l-Maman': 1 });
		const seule = await jouer(LEA, { 'l-Lea': 5, 'l-Maman': 9 });
		expect((await appel(LEA, 'DELETE', '/compte')).statut).toBe(200);
		const docs = (await synchro(JULIEN)).documents.filter((d: Libre) => d.type === 'partie');
		expect(docs.map((d: Libre) => d.contenu.id)).toEqual([p.id]);
		expect(docs[0].contenu.partage).toEqual(compte(JULIEN));
		expect(await bilan(JULIEN, 'j-Julien')).toMatchObject({ parties: 1, victoires: 1 });
		expect(base.prepare('SELECT count(*) AS n FROM documents WHERE id = ?').get(seule.id)).toEqual({ n: 0 });
	});
});

it("la mise à jour d'une base en service retrouve qui a joué", async () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const chemin = join(dossier, 'a.db');
	const avant = new DatabaseSync(chemin);
	for (const e of STEPS.slice(0, 3)) avant.exec(e);
	avant.exec(`PRAGMA user_version = 3; INSERT INTO comptes VALUES ('${id(1)}', 'Ana', 1)`);
	const p = jouee(1, { 'a-Ana': 1, 'a-Bob': 2 });
	avant.prepare("INSERT INTO documents VALUES ('partie', ?, ?, ?, ?, 0, 1)").run(p.id, `compte:${id(1)}`, id(1), JSON.stringify(p));
	avant.close();
	const apres = openDatabase(chemin);
	expect(apres.prepare('SELECT joueur FROM presences ORDER BY joueur').all().map((x) => x.joueur)).toEqual(['a-Ana', 'a-Bob']);
	apres.close();
	rmSync(dossier, { recursive: true });
});

describe('les joueurs de groupe', () => {
	const G = id(77);
	const enGroupe: Share = { type: 'groupe', id: G };
	/** Un groupe de Julien et Léa, avec ses joueurs. */
	async function groupe(...ids: string[]) {
		base.prepare('INSERT INTO groupes VALUES (?, ?, 1)').run(G, 'Durand');
		for (const n of [JULIEN, LEA]) base.prepare("INSERT INTO membres VALUES (?, ?, 'membre', 1)").run(G, id(n));
		await synchro(JULIEN, ids.map((x) => ({ type: 'joueur', contenu: { id: x, nom: x.split('-')[1]!, couleur: 'rouge', symbole: 'rond', partage: enGroupe, creeLe: 1, modifieLe: 1 } })));
	}
	const jouerEnGroupe = async (n: number, scores: Record<string, number>) => {
		const p = { ...jouee(n, scores), partage: enGroupe };
		expect((await synchro(n, [{ type: 'partie', contenu: p }])).refuses).toEqual([]);
		return p;
	};
	const poster = async (n: number, route: string, corps: unknown) => appel(n, 'POST', `/liens/${route}`, corps);
	const joueursDuGroupe = async (n: number) => ((await synchro(n)).documents as Libre[]).filter((d) => d.type === 'joueur' && d.contenu.partage.type === 'groupe').map((d) => d.contenu.nom).sort();

	it("« C'est moi » sur un joueur du groupe, puis chacun retrouve ses parties", async () => {
		await groupe('g-Julien', 'g-Lea', 'g-Maman');
		await jouerEnGroupe(LEA, { 'g-Lea': 1, 'g-Julien': 4 });
		const seul = (await poster(JULIEN, 'moi', { joueur: 'g-Julien' })).corps;
		expect(seul).toMatchObject({ moi: 'g-Julien', proches: [] });
		expect((await bilan(JULIEN, 'g-Julien')).parties).toBe(1);
		expect((await poster(LEA, 'moi', { joueur: 'g-Julien' })).statut).toBe(409);
		const e = (await poster(LEA, 'moi', { joueur: 'g-Lea' })).corps;
		expect(e.proches.map((p: Libre) => p.nom)).toEqual(['Julien']);
		/* Hors du groupe aussi, avec les mêmes cartes. */
		const p = await jouer(LEA, { 'g-Lea': 5, 'g-Julien': 9 });
		expect(await vues(JULIEN)).toContain(p.id);
		expect((await bilan(JULIEN, 'g-Julien')).parties).toBe(2);
		expect((await poster(EVE, 'moi', { joueur: 'g-Maman' })).statut).toBe(400);
	});
	it('réunit ma liste et le groupe en une carte, sans perdre de partie, et sait les séparer', async () => {
		await groupe('g-Julien', 'g-Maman');
		await joueurs(JULIEN, 'j-Julien', 'j-Maman');
		await jouer(JULIEN, { 'j-Julien': 1, 'j-Maman': 2 });
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'g-Maman': 2 });
		await poster(JULIEN, 'moi', { joueur: 'j-Julien' });
		await poster(JULIEN, 'moi', { joueur: 'g-Julien' });
		const e = (await poster(JULIEN, 'reunir', { joueur: 'g-Maman', avec: 'j-Maman' })).corps;
		expect(e.alias).toEqual({ 'g-Julien': 'j-Julien', 'g-Maman': 'j-Maman' });
		expect(e.moi).toBe('j-Julien');
		const b = (await appel(JULIEN, 'GET', '/bilans')).corps;
		expect(b['j-Julien'].parties).toBe(2);
		expect(b['j-Maman']).toMatchObject({ parties: 2, victoires: 2 });
		/* Léa ne connaît Maman que par le groupe : elle n'apprend rien des autres parties. */
		expect((await bilan(LEA, 'g-Maman')).parties).toBe(1);
		expect((await poster(JULIEN, 'reunir', { joueur: 'g-Maman', avec: 'l-Inconnu' })).statut).toBe(400);
		expect((await poster(JULIEN, 'separer', { joueur: 'g-Maman' })).corps.alias).toEqual({ 'g-Julien': 'j-Julien' });
		expect((await bilan(JULIEN, 'j-Maman')).parties).toBe(1);
	});
	it('un joueur de ma liste joue en groupe : il y entre une seule fois', async () => {
		await groupe('g-Julien');
		await joueurs(JULIEN, 'j-Maman');
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'j-Maman': 2 });
		await jouerEnGroupe(JULIEN, { 'g-Julien': 1, 'j-Maman': 5 });
		expect(await joueursDuGroupe(LEA)).toEqual(['Julien', 'Maman']);
		const { alias } = (await synchro(LEA)).liens;
		await jouerEnGroupe(LEA, { 'g-Julien': 7, [alias['j-Maman']]: 3 });
		const { classement } = (await appel(LEA, 'GET', `/groupes/${G}`)).corps;
		expect(classement.joueurs).toHaveLength(2);
		expect((await bilan(JULIEN, 'j-Maman')).parties).toBe(3);
	});
	it("on relie quelqu'un depuis sa carte de groupe, et on accepte avec une carte de groupe", async () => {
		await groupe('g-Julien', 'g-Lea');
		const code = await inviter(JULIEN, 'g-Julien', 'g-Lea');
		const e = (await poster(LEA, 'accepter', { code, de: 'g-Julien', moi: 'g-Lea' })).corps;
		expect(e.message).toBeUndefined();
		expect(e.moi).toBe('g-Lea');
		expect(e.alias).toEqual({});
		await poster(JULIEN, 'demander', {});
		expect((await appel(JULIEN, 'DELETE', '/liens/joueurs/g-Lea')).corps.proches).toEqual([]);
		expect((await synchro(LEA)).liens.moi).toBe('g-Lea');
		expect((await poster(JULIEN, 'separer', { joueur: 'g-Lea' })).statut).toBe(403);
		expect((await poster(LEA, 'separer', { joueur: 'g-Lea' })).corps.moi).toBeNull();
	});
	it("supprimer la carte en trop garde le lien, et quitter le groupe garde ma liste", async () => {
		await famille();
		await groupe('g-Lea');
		await poster(JULIEN, 'reunir', { joueur: 'g-Lea', avec: 'j-Lea' });
		await synchro(JULIEN, [{ type: 'joueur', contenu: { id: 'j-Lea', partage: compte(JULIEN), creeLe: 1, modifieLe: t, supprimeLe: t } }]);
		const e = (await synchro(JULIEN)).liens;
		expect(e.proches).toHaveLength(1);
		expect(e.fiches['g-Lea'].compte).toBe(id(LEA));
		await appel(JULIEN, 'DELETE', `/groupes/${G}/membres/${id(JULIEN)}`);
		expect((await synchro(JULIEN)).liens.moi).toBe('j-Julien');
	});
});

it("la base de la version 0.6 garde ses liens, et compte les parties de groupe", () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const chemin = join(dossier, 'a.db');
	const avant = new DatabaseSync(chemin);
	for (const e of STEPS.slice(0, 5)) avant.exec(e);
	const p = { ...jouee(1, { 'g-Ana': 1, 'g-Bob': 2 }), partage: { type: 'groupe', id: id(9) } };
	avant.exec(`PRAGMA user_version = 5; INSERT INTO comptes VALUES ('${id(1)}', 'Ana', 1); INSERT INTO groupes VALUES ('${id(9)}', 'G', 1);
		INSERT INTO personnes VALUES ('p', '${id(1)}'); INSERT INTO fiches VALUES ('a-Ana', '${id(1)}', 'p')`);
	avant.prepare("INSERT INTO documents VALUES ('partie', ?, ?, ?, ?, 0, 1)").run(p.id, `groupe:${id(9)}`, id(1), JSON.stringify(p));
	avant.close();
	const apres = openDatabase(chemin);
	expect(apres.prepare('SELECT * FROM fiches').all().map((x) => ({ ...x }))).toEqual([{ joueur: 'a-Ana', compte: id(1), groupe: null, personne: 'p' }]);
	expect(apres.prepare('SELECT count(*) AS n FROM presences WHERE auteur = ?').get(`groupe:${id(9)}`)).toEqual({ n: 2 });
	apres.close();
	rmSync(dossier, { recursive: true });
});
