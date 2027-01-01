/** What phones and hosted databases rely on, whatever the shape of the code behind it. */
import { createHash } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { createApi } from '../../server/api.ts';
import { STEPS, openDatabase } from '../../server/shared/database.ts';

const ORIGIN = 'https://scores.exemple.fr';
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);

/* A database already in use has run these steps: add new ones, never edit them. */
const FROZEN_STEPS = [
	'27620e90139443a8bb8a5016bbd8d204d6e025f4e8aa46b2122c62d65b4047a7',
	'8817e53b61f835d491075382d316a2bff22b5ccc6b2e1b945fa71605fb35523b',
	'b27fd1f7644178a1dd83f5db13a53db04c9421216b76cdf1f385349eb9b3b9c8',
	'8634ee274081ffb3f5da2e8cc42c5ff6c4e82ef15079f337aa175be61c627861',
	'a580a17a0d5e2faac42dd60b6b3cb808a58eff93f54e3fde53b65a0941d35e7e',
	'ae165769af563603bb0f503d9df145c6fde11826477deb358a4b8cccc13fd61f'
];
const PUBLIC_ROUTES = [
	['GET', '/etat'],
	['GET', '/demandes'],
	['POST', '/demandes'],
	['POST', '/inscription'],
	['POST', '/inscription/verifier'],
	['POST', '/connexion'],
	['POST', '/connexion/verifier'],
	['POST', '/connexion/secours'],
	['POST', '/entrer'],
	['POST', '/entrer/verifier'],
	['POST', '/entrer/creer']
];
const PRIVATE_ROUTES = [
	['GET', '/moi'],
	['POST', '/photo'],
	['POST', '/deconnexion'],
	['POST', '/deconnexion/partout'],
	['POST', '/cles'],
	['POST', '/cles/verifier'],
	['POST', '/secours'],
	['GET', '/compte/export'],
	['DELETE', '/compte'],
	['POST', '/synchro'],
	['POST', '/groupes'],
	['GET', `/groupes/${A}`],
	['POST', `/groupes/${A}/invitations`],
	['POST', '/invitations/lire'],
	['POST', '/invitations/accepter'],
	['DELETE', `/groupes/${A}/familles/${B}`],
	['DELETE', `/groupes/${A}/membres/${B}`],
	['GET', '/acces'],
	['POST', '/acces/email'],
	['POST', '/acces/email/verifier'],
	['POST', '/acces/rattacher'],
	['GET', '/liens'],
	['GET', '/bilans'],
	['POST', '/liens/demander'],
	['POST', '/liens/partager'],
	['POST', '/liens/lire'],
	['POST', '/liens/accepter'],
	['POST', '/liens/ignorer'],
	['POST', '/liens/moi'],
	['POST', '/liens/reunir'],
	['POST', '/liens/separer'],
	['POST', '/liens/groupe'],
	['DELETE', '/liens/joueurs/j-1']
];

let api: ReturnType<typeof createApi>;
beforeEach(() => {
	api = createApi(openDatabase(':memory:'), { origin: ORIGIN });
});
const call = async (method: string, path: string) => {
	const r = await api({ method, path, origin: ORIGIN, ip: '192.0.2.1', body: {} });
	return { statut: r.status, corps: r.body };
};

it('published SQL steps never change', () => {
	expect(STEPS.map((s) => createHash('sha256').update(s).digest('hex'))).toEqual(FROZEN_STEPS);
});
it.each(PRIVATE_ROUTES)('%s %s asks for a session', async (methode, chemin) => {
	expect((await call(methode!, chemin!)).statut).toBe(401);
});
it.each(PUBLIC_ROUTES)('%s %s exists', async (methode, chemin) => {
	expect((await call(methode!, chemin!)).corps).not.toEqual({ message: 'Adresse inconnue.' });
});
it('an unknown address is refused', async () => {
	expect(await call('POST', '/inconnue')).toEqual({ statut: 404, corps: { message: 'Adresse inconnue.' } });
});
it('passkeys and e-mail codes share one brake', async () => {
	for (let i = 0; i < 30; i++) expect((await call('POST', '/connexion')).statut).toBe(200);
	expect((await call('POST', '/entrer/creer')).statut).toBe(429);
});
