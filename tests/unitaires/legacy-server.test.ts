/** What a phone still on the site before the English names gets from the server. */
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import { createApi } from '../../server/api.ts';
import { countClients, report } from '../../server/legacy/clients.ts';
import { openDatabase } from '../../server/shared/database.ts';
import { toEnglish, toFrench } from '../../src/lib/shared/documents/convert.ts';
import type { Raw } from '../../src/lib/shared/model/parse.ts';
import witness from '../fixtures/format-1/match-every-computation.json' with { type: 'json' };

const ORIGIN = 'https://scores.exemple.fr';
const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const G = '9'.repeat(32);
const T = Date.parse('2026-12-20T12:00:00Z');
let t = T;
let db: DatabaseSync;
let api: ReturnType<typeof createApi>;
beforeEach(() => {
	t = T;
	db = openDatabase(':memory:');
	for (const [id, name] of [[A, 'Ana'], [B, 'Bob']] as const) {
		db.prepare('INSERT INTO accounts VALUES (?, ?, 1)').run(id, name);
		db.prepare('INSERT INTO sessions (hash, account, expires_at) VALUES (?, ?, ?)').run(createHash('sha256').update(name).digest('hex'), id, T + 1e12);
	}
	db.prepare('INSERT INTO groups VALUES (?, ?, 1)').run(G, 'Durand');
	db.prepare("INSERT INTO members VALUES (?, ?, 'admin', 1), (?, ?, 'member', 1)").run(G, A, G, B);
	api = createApi(db, { origin: ORIGIN }, () => t);
});
const call = async (session: string | undefined, method: string, path: string, body: unknown = {}) => {
	const r = await api({ method, path, body, session, origin: ORIGIN, ip: '192.0.2.1' });
	return { status: r.status, body: r.body as Record<string, unknown> };
};
const oldMatch = (id: string, type = 'compte', share = A, modifieLe = T): Raw => ({ ...(witness.document as Raw), id, partage: { type, id: share }, creeLe: T - 9, modifieLe, dates: { partage: modifieLe } });
const sync = (session: string, body: Raw) => call(session, 'POST', '/synchro', body);

it('an old phone sends and receives its matches in French', async () => {
	const match = oldMatch('m1');
	const sent = await sync('Ana', { depuis: {}, documents: [{ type: 'partie', contenu: match }], retraits: [] });
	expect(sent.status).toBe(200);
	expect(Object.keys(sent.body)).toEqual(['compte', 'groupes', 'liens', 'documents', 'retraits', 'curseurs', 'encore', 'refuses']);
	expect(sent.body).toMatchObject({
		compte: { id: A, nom: 'Ana' },
		groupes: [{ id: G, nom: 'Durand', role: 'admin' }],
		liens: { moi: null, proches: [], fiches: {}, alias: {}, demandes: [] },
		documents: [{ type: 'partie', contenu: match }],
		encore: false,
		refuses: []
	});
	const cursors = sent.body.curseurs as Record<string, number>;
	expect(Object.keys(cursors)).toEqual([`compte:${A}`, `groupe:${G}`, `recues:${A}`]);
	expect((await sync('Ana', { depuis: cursors, documents: [], retraits: [] })).body.documents).toEqual([]);
});
it('an old and a new phone in one group end with the same match', async () => {
	await sync('Ana', { depuis: {}, documents: [{ type: 'partie', contenu: oldMatch('m2', 'groupe', G) }], retraits: [] });
	const seen = (await call('Bob', 'POST', '/sync', { since: {}, documents: [], withdrawals: [] })).body.documents as { type: string; content: Raw }[];
	expect(seen).toEqual([{ type: 'match', content: toEnglish('partie', oldMatch('m2', 'groupe', G)) }]);
	t += 1000;
	const note = { ...seen[0]!.content, note: 'revanche', updatedAt: t, dates: { ...(seen[0]!.content.dates as object), note: t } };
	expect((await call('Bob', 'POST', '/sync', { since: {}, documents: [{ type: 'match', content: note }], withdrawals: [] })).body.rejected).toEqual([]);
	const back = (await sync('Ana', { depuis: {}, documents: [], retraits: [] })).body.documents as { contenu: Raw }[];
	expect(back[0]!.contenu).toEqual(toFrench('partie', note));
});
it('withdrawals and refusals keep their French words', async () => {
	await sync('Ana', { depuis: {}, documents: [{ type: 'partie', contenu: oldMatch('m3') }], retraits: [] });
	const gone = await sync('Ana', { depuis: {}, documents: [], retraits: [{ type: 'partie', id: 'm3' }] });
	expect(gone.body.retraits).toEqual([{ type: 'partie', id: 'm3', portee: `compte:${A}` }]);
	const refused = await sync('Ana', {
		depuis: {},
		documents: [
			{ type: 'partie', contenu: { ...oldMatch('m4'), saisies: 'x' } },
			{ type: 'partie', contenu: oldMatch('m5', 'groupe', '8'.repeat(32)) },
			{ type: 'partie', contenu: oldMatch('m6', 'compte', A, T + 1e10) },
			{ type: 'inconnu', contenu: {} },
			null
		],
		retraits: []
	});
	expect((refused.body.refuses as { motif: string }[]).map((r) => r.motif)).toEqual(['format', 'acces', 'horloge', 'format', 'format']);
	expect(Object.keys((refused.body.refuses as object[])[0]!)).toEqual(expect.arrayContaining(['motif', 'type', 'id', 'raison']));
	expect(refused.body.refuses).toMatchObject([{ type: 'partie', id: 'm4' }, { type: 'partie', id: 'm5' }, { type: 'partie' }, {}, {}]);
});
it('the other useful addresses answer as before', async () => {
	expect(await call(undefined, 'GET', '/etat')).toEqual({ status: 200, body: { ok: true, moyens: expect.any(Object) } });
	expect((await call('Ana', 'GET', '/moi')).body).toMatchObject({ compte: { id: A, nom: 'Ana' }, groupes: [{ nom: 'Durand' }] });
	expect((await call(undefined, 'POST', '/synchro')).status).toBe(401);
	expect((await call(undefined, 'GET', '/moi')).status).toBe(401);
	expect((await call('Ana', 'POST', '/deconnexion')).status).toBe(200);
	expect((await call('Ana', 'GET', '/moi')).status).toBe(401);
	expect((await call('Bob', 'POST', '/deconnexion/partout')).status).toBe(200);
});
it.each([
	['POST', '/entrer'], ['POST', '/entrer/verifier'], ['POST', '/connexion'], ['POST', '/inscription'], ['POST', '/groupes'], ['GET', `/groupes/${A}`],
	['POST', '/invitations/lire'], ['POST', '/liens/accepter'], ['GET', '/liens'], ['GET', '/bilans'], ['POST', '/photo'], ['GET', '/acces'], ['POST', '/secours'],
	['POST', '/cles'], ['GET', '/compte/export'], ['DELETE', '/compte'], ['GET', '/demandes']
])('%s %s asks to update the site', async (method, path) => {
	const r = await call('Ana', method, path);
	expect(r.status).toBe(426);
	expect(r.body.message).toMatch(/nouvelle version/);
});
it('counts devices per version, without a name', async () => {
	await sync('Ana', { depuis: {}, documents: [], retraits: [] });
	await call('Bob', 'POST', '/client');
	expect(countClients(db, 7, t)).toEqual({ old: 1, waiting: 1, converted: 0 });
	await call('Bob', 'POST', '/sync', { since: {}, documents: [], withdrawals: [] });
	expect(countClients(db, 7, t)).toEqual({ old: 1, waiting: 0, converted: 1 });
	expect(countClients(db, 7, t + 8 * 86_400_000)).toEqual({ old: 0, waiting: 0, converted: 0 });
	expect(countClients(db, 30, t + 8 * 86_400_000)).toEqual({ old: 1, waiting: 0, converted: 1 });
	expect(report(db, t)).toMatch(/sur 7 jours : 1 ancien site, 0 en attente du bouton, 1 à jour/);
	expect(db.prepare('SELECT seen_on FROM sessions ORDER BY account').all().map((r) => r.seen_on)).toEqual(['2026-12-20', '2026-12-20']);
});
it('a body that mixes both formats is refused, not a failure', async () => {
	expect(await sync('Ana', { depuis: {}, since: {} })).toMatchObject({ status: 400 });
	expect(await call(undefined, 'POST', '/synchro', { depuis: {}, since: {} })).toMatchObject({ status: 400 });
});
