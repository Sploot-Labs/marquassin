import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { creerApi } from '../../serveur/api.ts';
import { copierBase, ouvrirBase } from '../../serveur/base.ts';
import { saisir, terminer, changerPartage } from '../../src/lib/moteur/partie.ts';
import type { Joueur, Partage, Partie } from '../../src/lib/moteur/types.ts';
import { avec, partie } from './aides.ts';

const ORIGINE = 'https://scores.test';
const id = (n: number) => n.toString(16).padStart(32, '0');
let base: ReturnType<typeof ouvrirBase>;
let api: ReturnType<typeof creerApi>;
let maintenant: number;
beforeEach(() => {
	base = ouvrirBase(':memory:');
	maintenant = Date.now();
	api = creerApi(base, { origine: ORIGINE }, () => maintenant);
	for (const [n, nom] of ['', 'Ana', 'Bob', 'Eve'].entries())
		if (n) {
			base.prepare('INSERT INTO comptes VALUES (?, ?, 1)').run(id(n), nom);
			base
				.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
				.run(createHash('sha256').update(`s${n}`).digest('hex'), id(n), maintenant + 1e9);
		}
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Libre = any;
async function appel(n: number, methode: string, chemin: string, corps?: unknown, origine = ORIGINE) {
	const r = await api({ methode, chemin, corps, session: n ? `s${n}` : undefined, origine, ip: '1' });
	return { statut: r.statut, corps: r.corps as Libre };
}
const synchro = async (n: number, documents: unknown[] = [], depuis = {}, retraits: unknown[] = []) =>
	(await appel(n, 'POST', '/synchro', { documents, depuis, retraits })).corps;
const compte = (n: number): Partage => ({ type: 'compte', id: id(n) });
const envoi = (contenu: Partie | Joueur) => ({ type: 'feuille' in contenu ? 'partie' : 'joueur', contenu });
const jouee = (p: Partage, a = 5, b = 3) =>
	changerPartage(terminer(avec(partie('feuille-libre', 'A', 'B'), [0, 'A', 'points', a], [0, 'B', 'points', b])), p);
async function groupe(n: number, nom = 'Famille') {
	return (await appel(n, 'POST', '/groupes', { nom })).corps.id as string;
}
async function rejoindre(admin: number, g: string, n: number) {
	const { code } = (await appel(admin, 'POST', `/groupes/${g}/invitations`, { usage: 'membre' })).corps;
	return appel(n, 'POST', '/invitations/accepter', { code: code.toLowerCase().replaceAll('-', ' ') });
}

describe('accès', () => {
	it('refuse sans session, avec une session expirée ou depuis un autre site', async () => {
		expect((await appel(0, 'GET', '/moi')).statut).toBe(401);
		expect((await appel(1, 'POST', '/synchro', {}, 'https://pirate.test')).statut).toBe(403);
		maintenant += 2e9;
		expect((await appel(1, 'GET', '/moi')).statut).toBe(401);
	});
	it('freine les essais de code de secours', async () => {
		const statuts = [];
		for (let i = 0; i < 12; i++) statuts.push((await appel(0, 'POST', '/connexion/secours', { code: 'FAUX' })).statut);
		expect(statuts.slice(0, 10)).toEqual(Array(10).fill(401));
		expect(statuts.at(-1)).toBe(429);
	});
	it('un code de secours ne sert qu’une fois', async () => {
		const { secours } = (await appel(1, 'POST', '/secours', {})).corps;
		const r = await appel(0, 'POST', '/connexion/secours', { code: secours });
		expect(r.corps.compte.nom).toBe('Ana');
		expect(r.corps.secours).not.toBe(secours);
		expect((await appel(0, 'POST', '/connexion/secours', { code: secours })).statut).toBe(401);
	});
});

describe('synchronisation', () => {
	it('un second appareil reçoit la partie, puis seulement les nouveautés', async () => {
		const p = jouee(compte(1));
		await synchro(1, [envoi(p)]);
		const r = await synchro(1);
		expect(r.documents).toEqual([envoi(p)]);
		expect((await synchro(1, [], r.curseurs)).documents).toEqual([]);
	});
	it('réunit les saisies de deux appareils coupés du réseau', async () => {
		const p = changerPartage(partie('feuille-libre', 'A', 'B'), compte(1));
		await synchro(1, [envoi(p)]);
		await synchro(1, [envoi(saisir(p, 0, 'A', 'points', 7))]);
		await synchro(1, [envoi(saisir(p, 0, 'B', 'points', 8))]);
		const [d] = (await synchro(1)).documents;
		expect(Object.fromEntries(Object.entries(d.contenu.saisies).map(([k, s]) => [k, (s as Libre).v]))).toEqual({
			'0|A|points': 7,
			'0|B|points': 8
		});
	});
	it('découpe les gros volumes sans rien sauter', async () => {
		const docs = Array.from({ length: 450 }, (_, i) => ({ type: 'joueur', contenu: { id: `j${i}`, nom: `J${i}`, couleur: 'rouge', symbole: 'rond', partage: compte(1), creeLe: 1, modifieLe: 1 } }));
		for (let i = 0; i < 450; i += 150) await synchro(1, docs.slice(i, i + 150));
		const vus = new Set();
		let curseurs = {};
		let tours = 0;
		for (let encore = true; encore; tours++) {
			const r = await synchro(1, [], curseurs);
			r.documents.forEach((d: Libre) => vus.add(d.contenu.id));
			({ curseurs, encore } = r);
		}
		expect(vus.size).toBe(450);
		expect(tours).toBe(3);
	});
	it('retirer du compte prévient les autres appareils', async () => {
		const p = jouee(compte(1));
		const { curseurs } = await synchro(1, [envoi(p)]);
		await synchro(1, [], {}, [{ type: 'partie', id: p.id }]);
		const r = await synchro(1, [], curseurs);
		expect(r.retraits).toEqual([{ type: 'partie', id: p.id, portee: `compte:${id(1)}` }]);
		await synchro(1, [envoi(p)]);
		expect((await synchro(1, [], r.curseurs)).retraits).toEqual([]);
	});
	it('refuse un document invalide, une horloge folle, et accepte le reste', async () => {
		const bon = jouee(compte(1));
		const fou = { ...jouee(compte(1)), modifieLe: maintenant + 1e9 };
		const r = await synchro(1, [envoi(bon), envoi(fou), { type: 'partie', contenu: { id: 'x' } }, { type: 'autre', contenu: {} }, null]);
		expect(r.refuses.map((x: Libre) => x.motif)).toEqual(['horloge', 'format', 'format', 'format']);
		expect(r.documents).toHaveLength(1);
	});
});

describe('étanchéité', () => {
	it('ne lit ni n’écrit les données d’un autre compte', async () => {
		const p = jouee(compte(1));
		await synchro(1, [envoi(p)]);
		expect((await synchro(2)).documents).toEqual([]);
		const vol = await synchro(2, [envoi({ ...p, partage: compte(2) }), envoi(jouee(compte(1)))]);
		expect(vol.refuses.map((x: Libre) => x.motif)).toEqual(['acces', 'acces']);
		expect((await synchro(1)).documents).toEqual([envoi(p)]);
		await synchro(2, [], {}, [{ type: 'partie', id: p.id }]);
		expect((await synchro(1)).documents).toHaveLength(1);
	});
	it('un groupe est invisible aux autres, même avec son identifiant', async () => {
		const g = await groupe(1);
		await synchro(1, [envoi(jouee({ type: 'groupe', id: g }))]);
		expect((await appel(2, 'GET', `/groupes/${g}`)).statut).toBe(404);
		expect((await synchro(2, [envoi(jouee({ type: 'groupe', id: g }))])).refuses[0].motif).toBe('acces');
		expect((await synchro(2, [], { [`groupe:${g}`]: 0 })).documents).toEqual([]);
	});
	it('un membre lit le groupe, puis plus rien après son retrait', async () => {
		const g = await groupe(1);
		await synchro(1, [envoi(jouee({ type: 'groupe', id: g }))]);
		await rejoindre(1, g, 2);
		expect((await synchro(2)).documents).toHaveLength(1);
		expect((await appel(2, 'DELETE', `/groupes/${g}/membres/${id(1)}`)).statut).toBe(403);
		await appel(1, 'DELETE', `/groupes/${g}/membres/${id(2)}`);
		expect((await synchro(2)).documents).toEqual([]);
		expect((await appel(2, 'GET', `/groupes/${g}`)).statut).toBe(404);
	});
	it('seuls l’auteur et un responsable suppriment une partie du groupe', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		await rejoindre(1, g, 3);
		const p = jouee({ type: 'groupe', id: g });
		await synchro(2, [envoi(p)]);
		const trace = { id: p.id, partage: p.partage, creeLe: 1, modifieLe: maintenant, supprimeLe: maintenant };
		const r = await synchro(3, [{ type: 'partie', contenu: trace }]);
		expect(r.refuses[0]).toMatchObject({ motif: 'suppression', contenu: { id: p.id } });
		await synchro(1, [{ type: 'partie', contenu: trace }]);
		const [d] = (await synchro(3)).documents;
		expect(d.contenu.supprimeLe).toBeTruthy();
		expect(d.contenu.saisies).toBeUndefined();
	});
	it('une invitation expire, et un simple membre ne peut pas inviter', async () => {
		const g = await groupe(1);
		const { code } = (await appel(1, 'POST', `/groupes/${g}/invitations`, {})).corps;
		maintenant += 8 * 86_400_000;
		expect((await appel(2, 'POST', '/invitations/accepter', { code })).statut).toBe(404);
		await rejoindre(1, g, 2);
		expect((await appel(2, 'POST', `/groupes/${g}/invitations`, {})).statut).toBe(403);
	});
});

describe('classements', () => {
	it('classe les joueurs du groupe et compare deux familles sans nom de joueur', async () => {
		const [g1, g2] = [await groupe(1, 'Nord'), await groupe(2, 'Sud')];
		await synchro(1, [envoi(jouee({ type: 'groupe', id: g1 }, 50, 3))]);
		await synchro(2, [envoi(jouee({ type: 'groupe', id: g2 }, 20, 40))]);
		expect((await appel(1, 'GET', `/groupes/${g1}`)).corps.ligue).toBeNull();
		const { code } = (await appel(1, 'POST', `/groupes/${g1}/invitations`, { usage: 'ligue' })).corps;
		expect((await appel(2, 'POST', '/invitations/lire', { code })).corps).toEqual({ usage: 'ligue', groupe: 'Nord' });
		expect((await appel(3, 'POST', '/invitations/accepter', { code, avec: g2 })).statut).toBe(404);
		expect((await appel(2, 'POST', '/invitations/accepter', { code, avec: g2 })).statut).toBe(200);
		const d = (await appel(2, 'GET', `/groupes/${g2}`)).corps;
		expect(d.classement.joueurs[0]).toMatchObject({ nom: 'B', victoires: 1 });
		expect(d.familles).toEqual([{ id: g1, nom: 'Nord' }]);
		expect(d.ligue.classement.map((x: Libre) => [x.groupe, x.rang])).toEqual([[g1, 1], [g2, 2]]);
		expect(JSON.stringify(d.ligue)).not.toMatch(/"(A|B)"/);
		await appel(1, 'DELETE', `/groupes/${g1}/familles/${g2}`);
		expect((await appel(2, 'GET', `/groupes/${g2}`)).corps.ligue).toBeNull();
	});
	it('le départ du responsable en nomme un autre, le dernier départ efface tout', async () => {
		const g = await groupe(1);
		await rejoindre(1, g, 2);
		await synchro(2, [envoi(jouee({ type: 'groupe', id: g }))]);
		await appel(1, 'DELETE', '/compte');
		expect((await appel(1, 'GET', '/moi')).statut).toBe(401);
		expect((await appel(2, 'GET', `/groupes/${g}`)).corps.groupe.role).toBe('admin');
		await appel(2, 'DELETE', `/groupes/${g}/membres/${id(2)}`);
		expect(base.prepare('SELECT count(*) AS n FROM documents').get()).toEqual({ n: 0 });
	});
});

it('la copie de sauvegarde est une base complète, remplacée à chaque fois', async () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const destination = join(dossier, 'base.copie');
	await copierBase(base, destination);
	base.prepare('INSERT INTO comptes VALUES (?, ?, 1)').run(id(9), 'Zoé');
	await copierBase(base, destination);
	expect(readdirSync(dossier)).toEqual(['base.copie']);
	const copie = ouvrirBase(destination);
	expect(copie.prepare('SELECT count(*) AS n FROM comptes').get()).toEqual({ n: 4 });
	copie.close();
	rmSync(dossier, { recursive: true });
});
