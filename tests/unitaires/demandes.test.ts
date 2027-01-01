import { beforeEach, expect, test, vi } from 'vitest';
import { createApi } from '../../server/api.ts';
import { openDatabase } from '../../server/shared/database.ts';
import { createSubmitter, issue, type GameRequest } from '../../server/domains/game-requests/github.ts';

const ORIGINE = 'https://scores.test';
const LIEN = 'https://github.com/a/b/issues/7';
let maintenant: number;
let base: ReturnType<typeof openDatabase>;
const deposer = vi.fn<(d: GameRequest) => Promise<string>>();
let api: ReturnType<typeof createApi>;
beforeEach(() => {
	maintenant = Date.now();
	base = openDatabase(':memory:');
	deposer.mockReset().mockResolvedValue(LIEN);
	api = createApi(base, { origin: ORIGINE, gameRequests: { limit: 7, submit: deposer } }, () => maintenant);
});
const demander = async (plus = {}, ip = '1', origine = ORIGINE) => {
	const r = await api({ method: 'POST', path: '/demandes', body: { jeu: 'Wingspan', decompte: 'Des œufs.', ...plus }, origin: origine, ip });
	return { statut: r.status, corps: r.body };
};

test('une demande part sans compte et rend son lien', async () => {
	expect(await demander({ jeu: '  Wingspan\n 2 ' })).toMatchObject({ statut: 200, corps: { lien: LIEN, deja: false } });
	expect(deposer).toHaveBeenCalledWith({ game: 'Wingspan 2', link: '', scoring: 'Des œufs.' });
});
test("le même jeu n'ouvre qu'une issue, même en deux envois simultanés", async () => {
	const [a, b] = await Promise.all([demander(), demander({ jeu: 'WINGSPÂN !' }, '2')]);
	expect([a.statut, b.statut]).toEqual([200, 409]);
	expect((await demander({ jeu: 'wingspan' }, '3')).corps).toEqual({ lien: LIEN, deja: true });
	expect(deposer).toHaveBeenCalledTimes(1);
});
test('refuse un lien douteux, un texte vide ou trop long, et un autre site', async () => {
	for (const x of [{ lien: 'javascript:alert(1)' }, { lien: 'http://a.fr' }, { lien: 'https://a b' }, { jeu: ' ' }, { jeu: '!!!' }, { jeu: 'x'.repeat(81) }, { decompte: '' }, { decompte: 'x'.repeat(3001) }])
		expect((await demander(x)).statut, JSON.stringify(x).slice(0, 40)).toBe(400);
	expect((await demander({}, '1', 'https://pirate.test')).statut).toBe(403);
	expect(deposer).not.toHaveBeenCalled();
});
test('limite les demandes par personne et par jour', async () => {
	const statuts: number[] = [];
	for (let i = 0; i < 6; i++) statuts.push((await demander({ jeu: `Jeu ${i}` })).statut);
	expect(statuts).toEqual([200, 200, 200, 200, 200, 429]);
	for (const i of [6, 7, 8]) statuts.push((await demander({ jeu: `Jeu ${i}` }, `${i}`)).statut);
	expect(statuts.slice(6)).toEqual([200, 200, 429]);
	maintenant += 25 * 3_600_000;
	expect((await demander({ jeu: 'Jeu 9' })).statut).toBe(200);
});
test("un envoi raté se recommence et n'expose pas l'erreur", async () => {
	const muet = vi.spyOn(console, 'error').mockImplementation(() => {});
	deposer.mockRejectedValueOnce(new Error('GitHub répond 401'));
	const r = await demander();
	expect(r.statut).toBe(503);
	expect(JSON.stringify(r.corps)).not.toContain('401');
	expect((await demander()).statut).toBe(200);
	muet.mockRestore();
});
test('sans jeton, la fonction est éteinte', async () => {
	api = createApi(base, { origin: ORIGINE });
	expect((await demander()).statut).toBe(404);
	expect((await api({ method: 'GET', path: '/demandes', ip: '1' })).body).toEqual({ ouvert: false });
});
test("le texte ne peut pas sortir de son bloc", () => {
	const { body, labels } = issue({ game: 'X', link: '', scoring: 'a\n````\n@quelquun ![x](https://a.fr)' });
	expect(labels).toEqual(['jeu']);
	expect(body).toContain('`````text\na\n````\n@quelquun ![x](https://a.fr)\n`````');
});
test('le dépôt envoie le jeton à GitHub seulement, et refuse un lien étranger', async () => {
	const envoyer = vi.fn(async (..._: Parameters<typeof fetch>) => Response.json({ html_url: LIEN }));
	const d = { game: 'X', link: '', scoring: 'y' };
	expect(await createSubmitter('secret', 'a/b', envoyer)(d)).toBe(LIEN);
	expect(envoyer.mock.calls[0]![0]).toBe('https://api.github.com/repos/a/b/issues');
	await expect(createSubmitter('secret', 'c/d', envoyer)(d)).rejects.toThrow('lien');
});
