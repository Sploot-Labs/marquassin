import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { networkBlock } from '../../server/domains/accounts/email-access.ts';
import { createApi } from '../../server/api.ts';
import { STEPS, openDatabase } from '../../server/shared/database.ts';
import type { Mail } from '../../server/domains/accounts/mailer.ts';

const ORIGINE = 'https://scores.test';
const PERIME = 'Ce code ne marche plus. Demandez-en un nouveau.';
let base: DatabaseSync;
let api: ReturnType<typeof createApi>;
let t: number;
let boite: Mail[];
let panne: boolean;
let limite: number;
let nIp = 0;
const courriel = () => ({
	limit: limite,
	send: async (m: Mail) => {
		if (panne) throw new Error('Brevo répond 500');
		boite.push(m);
	}
});
const demarrer = () => (api = createApi(base, { origin: ORIGINE, mail: courriel() }, () => t));
beforeEach(() => {
	base = openDatabase(':memory:');
	t = Date.now();
	boite = [];
	panne = false;
	limite = 250;
	demarrer();
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Libre = any;
async function appel(session: string | null, methode: string, chemin: string, corps?: unknown, ip = `10.0.${++nIp >> 8}.${nIp & 255}`) {
	const r = await api({ method: methode, path: chemin, body: corps, session: session ?? undefined, origin: ORIGINE, ip });
	return { status: r.status, corps: r.body as Libre, session: r.session ?? null };
}
const codeRecu = () => /\d{6}/.exec(boite.filter((m) => m.kind === 'code').at(-1)!.subject)![0];
const demander = (email: string, plus = {}) => appel(null, 'POST', '/email-sign-in', { email, ...plus });
const verifier = (demande: string, code: string) => appel(null, 'POST', '/email-sign-in/verify', { request: demande, code });
async function entrer(email: string) {
	const { request: demande } = (await demander(email)).corps;
	return verifier(demande, codeRecu());
}
async function creer(email: string, nom: string) {
	const { proof: preuve } = (await entrer(email)).corps;
	const r = await appel(null, 'POST', '/email-sign-in/create', { proof: preuve, name: nom });
	return { id: r.corps.account.id as string, session: r.session! };
}
async function changer(session: string, email: string) {
	const { request: demande } = (await appel(session, 'POST', '/access/email', { email })).corps;
	return appel(session, 'POST', '/access/email/verify', { request: demande, code: codeRecu() });
}
const autreCode = (c: string) => (c === '000000' ? '111111' : '000000');

describe('entrer avec un code', () => {
	it('crée un compte, puis y revient, malgré majuscules et espaces', async () => {
		const d = await demander(' Ana@Exemple.FR ');
		expect(d.corps.email).toBe('ana@exemple.fr');
		const c = codeRecu();
		const v = await verifier(d.corps.request, ` ${c.slice(0, 3)} ${c.slice(3)}\n`);
		const n = await appel(null, 'POST', '/email-sign-in/create', { proof: v.corps.proof, name: 'Ana' });
		expect(n.corps.account.name).toBe('Ana');
		expect(n.corps.recoveryCode).toBeUndefined();
		expect((await entrer('ana@exemple.fr')).corps.account.id).toBe(n.corps.account.id);
	});
	it('répond pareil pour une adresse connue ou inconnue', async () => {
		await creer('ana@exemple.fr', 'Ana');
		boite = [];
		const [a, b] = [await demander('ana@exemple.fr'), await demander('bob@exemple.fr')];
		expect(Object.keys(a.corps)).toEqual(Object.keys(b.corps));
		expect([a.status, b.status, boite.length]).toEqual([200, 200, 2]);
	});
	it.each(['ana', 'ana@exemple', 'a b@exemple.fr', 'ana@exemple.fr, bob@exemple.fr', `${'a'.repeat(250)}@b.fr`])('refuse « %s »', async (e) => {
		expect((await demander(e)).corps.message).toBe('Vérifiez votre adresse e-mail.');
	});
	it('cinq essais, puis le bon code ne marche plus', async () => {
		const { request: demande } = (await demander('ana@exemple.fr')).corps;
		const bon = codeRecu();
		const messages = [];
		for (let i = 0; i < 5; i++) messages.push((await verifier(demande, autreCode(bon))).corps.message);
		expect(messages[0]).toBe("Ce code n'est pas le bon. Il reste 4 essais.");
		expect(messages[3]).toBe("Ce code n'est pas le bon. Il reste 1 essai.");
		expect(messages[4]).toBe(PERIME);
		expect((await verifier(demande, bon)).corps.message).toBe(PERIME);
	});
	it('un code expire, ne sert qu\'une fois, et le suivant annule le précédent', async () => {
		const a = (await demander('ana@exemple.fr')).corps.request;
		const ca = codeRecu();
		const b = (await demander('ana@exemple.fr', { request: a })).corps.request;
		const cb = codeRecu();
		expect((await verifier(a, ca)).corps.message).toBe(PERIME);
		expect((await verifier(b, cb)).status).toBe(200);
		expect((await verifier(b, cb)).corps.message).toBe(PERIME);
		const c = (await demander('ana@exemple.fr')).corps.request;
		t += 10 * 60_000 + 1;
		expect((await verifier(c, codeRecu())).corps.message).toBe(PERIME);
	});
	it('deux créations avec la même adresse ne font qu\'un compte', async () => {
		const p = [(await entrer('ana@exemple.fr')).corps.proof, (await entrer('ana@exemple.fr')).corps.proof];
		expect((await appel(null, 'POST', '/email-sign-in/create', { proof: p[0], name: 'Ana' })).status).toBe(200);
		expect((await appel(null, 'POST', '/email-sign-in/create', { proof: p[1], name: 'Ana' })).status).toBe(409);
		expect((await appel(null, 'POST', '/email-sign-in/create', { proof: p[0], name: 'Ana' })).status).toBe(400);
		expect(base.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({ n: 1 });
	});
	it('est éteinte sans envoi de courriel', async () => {
		expect((await appel(null, 'GET', '/status')).corps).toEqual({ ok: true, methods: { email: true } });
		api = createApi(base, { origin: ORIGINE }, () => t);
		expect((await appel(null, 'GET', '/status')).corps).toEqual({ ok: true, methods: { email: false } });
		expect((await demander('ana@exemple.fr')).status).toBe(404);
	});
});

describe("limites d'envoi", () => {
	it('3 codes par 10 minutes et 10 par jour pour une adresse, même après un redémarrage', async () => {
		for (let i = 0; i < 3; i++) expect((await demander('ana@exemple.fr')).status).toBe(200);
		demarrer();
		expect((await demander('ANA@exemple.fr')).status).toBe(429);
		expect((await demander('bob@exemple.fr')).status).toBe(200);
		for (let i = 0; i < 7; i++) {
			t += 10 * 60_000 + 1;
			expect((await demander('ana@exemple.fr')).status).toBe(200);
		}
		t += 10 * 60_000 + 1;
		expect((await demander('ana@exemple.fr')).status).toBe(429);
	});
	it('10 codes par heure pour un réseau, un bloc IPv6 comptant pour un', async () => {
		const statuts = [];
		for (let i = 0; i < 11; i++) statuts.push((await appel(null, 'POST', '/email-sign-in', { email: `a${i}@exemple.fr` }, `2001:db8:0:1::${i + 1}`)).status);
		expect(statuts).toEqual([...Array(10).fill(200), 429]);
		expect((await appel(null, 'POST', '/email-sign-in', { email: 'z@exemple.fr' }, '2001:db8:0:2::1')).status).toBe(200);
		expect([networkBlock('::ffff:1.2.3.4'), networkBlock('1.2.3.4'), networkBlock('::1')]).toEqual(['1.2.3.4', '1.2.3.4', '0:0:0:0']);
	});
	it('un plafond par jour pour le site, signalé dans le journal', async () => {
		const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
		limite = 2;
		demarrer();
		const statuts = [];
		for (const e of ['a', 'b', 'c']) statuts.push((await demander(`${e}@exemple.fr`)).status);
		expect(statuts).toEqual([200, 200, 429]);
		expect(journal.mock.calls.flat().join()).toContain("Plafond d'envoi du jour atteint");
		journal.mockRestore();
	});
	it("un envoi raté se dit, ne compte pas, et ne laisse rien fuir dans le journal", async () => {
		const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
		panne = true;
		for (let i = 0; i < 4; i++) expect((await demander('ana@exemple.fr')).corps.message).toBe("Le courriel n'est pas parti. Réessayez dans un moment.");
		panne = false;
		expect((await demander('ana@exemple.fr')).status).toBe(200);
		const lignes = journal.mock.calls.flat().join('\n');
		expect(lignes).toContain('exemple.fr');
		expect(lignes).not.toMatch(/ana|\d{6}/);
		journal.mockRestore();
	});
});

describe("l'adresse d'un compte", () => {
	it("se change : l'ancienne est prévenue et n'ouvre plus rien, les sessions restent", async () => {
		const ana = await creer('ana@exemple.fr', 'Ana');
		boite = [];
		expect((await changer(ana.session, 'ana@neuf.fr')).corps).toEqual({ email: 'ana@neuf.fr', passkeys: 0, recoveryCode: false });
		expect(boite.filter((m) => m.kind === 'avis').map((m) => m.to)).toEqual(['ana@exemple.fr']);
		expect((await entrer('ana@neuf.fr')).corps.account.id).toBe(ana.id);
		expect((await entrer('ana@exemple.fr')).corps.proof).toBeTruthy();
		expect((await appel(ana.session, 'GET', '/me')).status).toBe(200);
	});
	it("ne se prend pas à un autre compte, et un code reste au compte qui l'a demandé", async () => {
		const ana = await creer('ana@exemple.fr', 'Ana');
		const bob = await creer('bob@exemple.fr', 'Bob');
		expect((await changer(bob.session, 'ana@exemple.fr')).status).toBe(409);
		const { request: demande } = (await appel(ana.session, 'POST', '/access/email', { email: 'neuf@exemple.fr' })).corps;
		const corps = { request: demande, code: codeRecu() };
		expect((await appel(bob.session, 'POST', '/access/email/verify', corps)).status).toBe(400);
		expect((await appel(null, 'POST', '/email-sign-in/verify', corps)).status).toBe(400);
		expect((await appel(ana.session, 'POST', '/access/email/verify', corps)).status).toBe(200);
	});
	it('se rattache au compte ouvert, une seule fois, sans remplacer la sienne', async () => {
		const ana = await creer('ana@exemple.fr', 'Ana');
		base.prepare('DELETE FROM addresses').run();
		const { proof: preuve } = (await entrer('ana@neuf.fr')).corps;
		expect((await appel(ana.session, 'POST', '/access/attach', { proof: preuve })).corps.email).toBe('ana@neuf.fr');
		expect((await appel(ana.session, 'POST', '/access/attach', { proof: preuve })).status).toBe(400);
		const autre = (await entrer('ana@tiers.fr')).corps.proof;
		expect((await appel(ana.session, 'POST', '/access/attach', { proof: autre })).corps.email).toBe('ana@neuf.fr');
	});
	it("un avis raté n'empêche pas le changement", async () => {
		const journal = vi.spyOn(console, 'error').mockImplementation(() => {});
		const ana = await creer('ana@exemple.fr', 'Ana');
		const { request: demande } = (await appel(ana.session, 'POST', '/access/email', { email: 'ana@neuf.fr' })).corps;
		const code = codeRecu();
		panne = true;
		expect((await appel(ana.session, 'POST', '/access/email/verify', { request: demande, code })).corps.email).toBe('ana@neuf.fr');
		await vi.waitFor(() => expect(journal).toHaveBeenCalled());
		journal.mockRestore();
	});
	it("figure dans l'export et disparaît avec le compte", async () => {
		const ana = await creer('ana@exemple.fr', 'Ana');
		expect((await appel(ana.session, 'GET', '/account/export')).corps.access.email).toBe('ana@exemple.fr');
		await appel(ana.session, 'DELETE', '/account');
		expect((await creer('ana@exemple.fr', 'Ana')).id).not.toBe(ana.id);
	});
});

it('la mise à jour de la base garde comptes, clés et sessions', () => {
	const dossier = mkdtempSync(join(tmpdir(), 'marquassin-'));
	const chemin = join(dossier, 'a.db');
	const avant = new DatabaseSync(chemin);
	for (const e of STEPS.slice(0, 3)) avant.exec(e as string);
	avant.exec(`PRAGMA user_version = 3; INSERT INTO comptes VALUES ('c', 'Ana', 1); INSERT INTO sessions VALUES ('s', 'c', 9);
		INSERT INTO cles VALUES ('k', 'c', x'00', 0, '[]', 1);`);
	avant.close();
	const apres = openDatabase(chemin);
	for (const table of ['accounts', 'passkeys', 'sessions']) expect(apres.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 1 });
	apres.close();
	rmSync(dossier, { recursive: true });
});
