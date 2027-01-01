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
	const r = await api({ method: 'POST', path: '/game-requests', body: { game: 'Wingspan', scoring: 'Des œufs.', ...plus }, origin: origine, ip });
	return { status: r.status, corps: r.body };
};

test('une demande part sans compte et rend son lien', async () => {
	expect(await demander({ game: '  Wingspan\n 2 ' })).toMatchObject({ status: 200, corps: { link: LIEN, already: false } });
	expect(deposer).toHaveBeenCalledWith({ game: 'Wingspan 2', link: '', scoring: 'Des œufs.' });
});
test("le même jeu n'ouvre qu'une issue, même en deux envois simultanés", async () => {
	const [a, b] = await Promise.all([demander(), demander({ game: 'WINGSPÂN !' }, '2')]);
	expect([a.status, b.status]).toEqual([200, 409]);
	expect((await demander({ game: 'wingspan' }, '3')).corps).toEqual({ link: LIEN, already: true });
	expect(deposer).toHaveBeenCalledTimes(1);
});
test('refuse un lien douteux, un texte vide ou trop long, et un autre site', async () => {
	for (const x of [{ link: 'javascript:alert(1)' }, { link: 'http://a.fr' }, { link: 'https://a b' }, { game: ' ' }, { game: '!!!' }, { game: 'x'.repeat(81) }, { scoring: '' }, { scoring: 'x'.repeat(3001) }])
		expect((await demander(x)).status, JSON.stringify(x).slice(0, 40)).toBe(400);
	expect((await demander({}, '1', 'https://pirate.test')).status).toBe(403);
	expect(deposer).not.toHaveBeenCalled();
});
test('limite les demandes par personne et par jour', async () => {
	const statuts: number[] = [];
	for (let i = 0; i < 6; i++) statuts.push((await demander({ game: `Jeu ${i}` })).status);
	expect(statuts).toEqual([200, 200, 200, 200, 200, 429]);
	for (const i of [6, 7, 8]) statuts.push((await demander({ game: `Jeu ${i}` }, `${i}`)).status);
	expect(statuts.slice(6)).toEqual([200, 200, 429]);
	maintenant += 25 * 3_600_000;
	expect((await demander({ game: 'Jeu 9' })).status).toBe(200);
});
test("un envoi raté se recommence et n'expose pas l'erreur", async () => {
	const muet = vi.spyOn(console, 'error').mockImplementation(() => {});
	deposer.mockRejectedValueOnce(new Error('GitHub répond 401'));
	const r = await demander();
	expect(r.status).toBe(503);
	expect(JSON.stringify(r.corps)).not.toContain('401');
	expect((await demander()).status).toBe(200);
	muet.mockRestore();
});
test('sans jeton, la fonction est éteinte', async () => {
	api = createApi(base, { origin: ORIGINE });
	expect((await demander()).status).toBe(404);
	expect((await api({ method: 'GET', path: '/game-requests', ip: '1' })).body).toEqual({ open: false });
});
test("le texte ne peut pas sortir de son bloc", () => {
	const { body, labels } = issue({ game: 'X', link: '', scoring: 'a\n````\n@quelquun ![x](https://a.fr)' });
	/* The workflow and the issue template use this label. */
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
