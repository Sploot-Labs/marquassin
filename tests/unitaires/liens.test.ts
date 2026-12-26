import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { creerApi } from '../../serveur/api.ts';
import { ETAPES, ouvrirBase } from '../../serveur/base.ts';
import { creerPartie, saisir, terminer } from '../../src/lib/moteur/partie.ts';
import type { Joueur, Partage, Partie } from '../../src/lib/moteur/types.ts';
import { partie as modele } from './aides.ts';

const ORIGINE = 'https://scores.test';
const id = (n: number) => n.toString(16).padStart(32, '0');
const [JULIEN, LEA, PAUL, MAMAN, EVE] = [1, 2, 3, 4, 5];
let base: DatabaseSync;
let api: ReturnType<typeof creerApi>;
let t: number;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Libre = any;
async function appel(n: number, methode: string, chemin: string, corps?: unknown) {
	const r = await api({ methode, chemin, corps, session: `s${n}`, origine: ORIGINE, ip: String(n) });
	return { statut: r.statut, corps: r.corps as Libre };
}
const synchro = async (n: number, documents: unknown[] = [], depuis = {}) => (await appel(n, 'POST', '/synchro', { documents, depuis, retraits: [] })).corps;
const compte = (n: number): Partage => ({ type: 'compte', id: id(n) });
/** Un joueur s'appelle ici d'après son propriétaire : `lea-maman` est la Maman de la liste de Léa. */
async function joueurs(n: number, ...ids: string[]) {
	await synchro(n, ids.map((x) => ({ type: 'joueur', contenu: { id: x, nom: x.split('-')[1]!, couleur: 'rouge', symbole: 'rond', partage: compte(n), creeLe: 1, modifieLe: 1 } satisfies Joueur })));
}
const feuille = modele('feuille-libre', 'A', 'B').feuille;
function jouee(auteur: number, scores: Record<string, number>): Partie {
	const ids = Object.keys(scores);
	let p = creerPartie(feuille, ids.map((x) => ({ id: x, nom: x.split('-')[1]!, couleur: 'rouge', symbole: 'rond', joueurs: [{ id: x, nom: x.split('-')[1]! }] })), compte(auteur));
	for (const [x, n] of Object.entries(scores)) p = saisir(p, 0, x, 'points', n);
	return terminer(p);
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
	base = ouvrirBase(':memory:');
	t = Date.now();
	api = creerApi(base, { origine: ORIGINE }, () => t);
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
		const p = creerPartie(feuille, jouee(LEA, { 'l-Lea': 0, 'l-Julien': 0 }).participants, compte(LEA));
		await synchro(LEA, [{ type: 'partie', contenu: p }]);
		const r = await synchro(JULIEN);
		await synchro(LEA, [{ type: 'partie', contenu: saisir(p, 0, 'l-Lea', 'points', 4) }]);
		const corrige = { ...saisir(p, 0, 'l-Julien', 'points', 7), partage: compte(JULIEN) };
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
		expect((await appel(LEA, 'POST', '/liens/lire', { code: code.toLowerCase() })).corps).toMatchObject({ de: 'Julien', cible: 'Lea', joueurs: [{ nom: 'Maman' }], aussi: [], moi: null });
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
		const corrige = saisir(avant, 0, 'l-Lea', 'points', 50);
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
		await synchro(JULIEN, [{ type: 'partie', contenu: saisir(p, 0, 'l-Lea', 'points', 50) }]);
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
	for (const e of ETAPES.slice(0, 3)) avant.exec(e);
	avant.exec(`PRAGMA user_version = 3; INSERT INTO comptes VALUES ('${id(1)}', 'Ana', 1)`);
	const p = jouee(1, { 'a-Ana': 1, 'a-Bob': 2 });
	avant.prepare("INSERT INTO documents VALUES ('partie', ?, ?, ?, ?, 0, 1)").run(p.id, `compte:${id(1)}`, id(1), JSON.stringify(p));
	avant.close();
	const apres = ouvrirBase(chemin);
	expect(apres.prepare('SELECT joueur FROM presences ORDER BY joueur').all().map((x) => x.joueur)).toEqual(['a-Ana', 'a-Bob']);
	apres.close();
	rmSync(dossier, { recursive: true });
});
