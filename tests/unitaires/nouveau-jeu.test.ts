import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CATALOG, readGames } from '../../scripts/games.ts';
import type Anthropic from '@anthropic-ai/sdk';
import { expect, test, vi } from 'vitest';
import { consigne, ecrire } from '../../scripts/game-request/write.ts';
import { aRelire, editeurConnu, preuveDans, store, verifier, type Proposition } from '../../scripts/game-request/proposal.ts';

const lire = (f: string) => JSON.parse(readFileSync(join(CATALOG, 'skyjo', `${f}.json`), 'utf8'));
/* Une vraie feuille sous un autre nom : elle passe tous les contrôles. */
function bonne() {
	const feuille = { ...lire('sheet'), id: 'jeu-d-essai', name: "Jeu d'essai" };
	feuille.source = { title: 'Livret', url: 'https://www.gigamic.com/livret.pdf', checkedOn: '2026-12-26' };
	return {
		sheet: feuille,
		examples: lire('examples'),
		look: (({ video: _, ...look }) => look)(lire('look')),
		emblem: (({ box: _, ...emblem }) => emblem)(lire('emblem')),
		box: lire('box'),
		quote: 'Exemple : Ana marque 20 points car elle double ses 10 points, Bob marque 24 points et Cléo 10 points.'
	};
}
type Bonne = ReturnType<typeof bonne>;
const defauts = (changer: (p: Bonne) => void) => {
	const p = bonne();
	changer(p);
	const r = verifier(p);
	return r.ok ? '' : r.defauts.join('\n');
};

test('une bonne feuille passe', () => {
	expect(verifier(bonne())).toMatchObject({ ok: true });
});
test.each<[string, (p: Bonne) => void, RegExp]>([
	['un jeu existant', (p) => (p.sheet.id = 'skyjo'), /existe déjà/],
	['un chemin dans le nom', (p) => (p.sheet.id = '../../serveur/index'), /sheet/],
	['un faux total', (p) => (p.examples[0].totals.A = 10), /totaux calculés/],
	['un faux gagnant', (p) => (p.examples[0].winners = ['B']), /gagnants calculés/],
	['du code dans une couleur', (p) => (p.emblem.slate = 'red;}body{display:none'), /couleur/],
	['du code dans un tracé', (p) => (p.emblem.accentShape = 'M0 0"/><script>'), /tracé/],
	['une clé en trop', (p) => Object.assign(p.emblem, { box: {} }), /box/],
	['un lien glissé dans un libellé', (p) => (p.sheet.fields[0].help = 'Voir www.pub.test'), /adresse/],
	['un retour à la ligne', (p) => (p.sheet.name = 'A\nstatut=pret'), /contrôle/],
	['une source sans https', (p) => (p.sheet.source.url = 'javascript:alert(1)'), /source/],
	['une icône inconnue', (p) => (p.look.fields.points.icon = 'licorne'), /icône/],
	['une boîte sûre sans dimensions', (p) => (p.box.mm = null), /box/],
	['un accent illisible', (p) => (p.emblem.accent = p.emblem.slate), /accent/]
])('refuse %s', (_, changer, attendu) => {
	expect(defauts(changer)).toMatch(attendu);
});

test('reconnaît un éditeur sans se laisser imiter', () => {
	expect(editeurConnu('https://cdn.svc.asmodee.net/x.pdf')).toBe(true);
	for (const u of ['https://fauxasmodee.net/x', 'https://asmodee.net.pirate.test/x', 'http://asmodee.net/x', 'https://asmodee.net:8443/x', 'https://asmodee.net@pirate.test/x', 'x'])
		expect(editeurConnu(u), u).toBe(false);
});
test("la preuve doit être dans le livret, avec tous les totaux", () => {
	const p = bonne() as unknown as Proposition;
	const livret = `Fin\u00a0de manche.\n${p.quote.replace(' car', '\n car')} Suite.`;
	expect(preuveDans(livret, p)).toBeNull();
	expect(preuveDans('Autre livret', p)).toMatch(/pas dans le livret/);
	expect(preuveDans(livret, { ...p, quote: '' })).toMatch(/ne donne pas/);
	const sans24 = { ...p, quote: p.quote.replace('24', '240') };
	expect(preuveDans(sans24.quote, sans24)).toMatch(/tous les totaux/);
});
test('une feuille sans preuve attend une relecture', async () => {
	const p = bonne() as unknown as Proposition;
	const page = (texte: string, url = '') => async () => Object.defineProperty(new Response(texte), 'url', { value: url });
	expect(await aRelire(p, page(`<p>${p.quote}</p>`))).toBeNull();
	expect(await aRelire(p, page(`<p>${p.quote}</p>`, 'https://pirate.test/x'))).toMatch(/autre site/);
	expect(await aRelire(p, async () => { throw new Error('réseau'); })).toMatch(/relu/);
	const chercher = vi.fn();
	p.sheet.source!.url = 'https://blog.test/x.pdf';
	expect(await aRelire(p, chercher)).toMatch(/liste/);
	expect(chercher).not.toHaveBeenCalled();
});
test('storing a game creates one complete folder and touches nothing else', () => {
	const catalog = mkdtempSync(join(tmpdir(), 'catalog-'));
	try {
		cpSync(join(CATALOG, 'skyjo'), join(catalog, 'skyjo'), { recursive: true });
		const v = verifier(bonne());
		if (!v.ok) throw new Error(v.defauts.join());
		store(v.value, catalog);
		expect(readdirSync(catalog)).toEqual(['jeu-d-essai', 'skyjo']);
		/* The same list as in .github/workflows/nouveau-jeu.yml, which refuses anything else. */
		expect(readdirSync(join(catalog, 'jeu-d-essai'))).toEqual(['box.json', 'emblem.json', 'examples.json', 'look.json', 'sheet.json']);
		expect(readFileSync('.github/workflows/nouveau-jeu.yml', 'utf8')).toContain('catalog/$ID/%s.json\\n" box emblem examples look sheet |');
		expect(readGames(catalog).map((g) => g.id)).toEqual(['jeu-d-essai', 'skyjo']);
		expect(() => store(v.value, catalog)).toThrow();
	} finally {
		rmSync(catalog, { recursive: true });
	}
});

/* Un faux Claude, qui rejoue des réponses. */
function claude(...reponses: { stop_reason: string; content?: unknown[] }[]) {
	const recus: { messages: unknown[] }[] = [];
	const stream = (corps: { messages: unknown[] }) => {
		recus.push({ ...corps, messages: [...corps.messages] });
		const r = reponses[recus.length - 1]!;
		return { finalMessage: async () => ({ usage: { input_tokens: 1, output_tokens: 1 }, content: [], ...r }) };
	};
	return { recus, client: { beta: { messages: { stream } } } as unknown as Pick<Anthropic, 'beta'> };
}
const appel = (name: string, input: unknown) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't', name, input }] });
const rendu = (p: Bonne) => {
	const { quote, ...reste } = p;
	return appel('rendre_feuille', { ...Object.fromEntries(Object.entries(reste).map(([k, x]) => [k, JSON.stringify(x)])), quote });
};
test('reprend une pause, jette une sortie hors format et renvoie les défauts à Claude', async () => {
	const fausse = bonne();
	fausse.examples[0].totals.A = 10;
	const { client, recus } = claude({ stop_reason: 'pause_turn', content: [{ type: 'text', text: 'x' }] }, { stop_reason: 'schema_enforcement_failed' }, rendu(fausse), rendu(bonne()));
	expect(await ecrire(client, 'Un jeu')).toMatchObject({ status: 'pret', proposition: { sheet: { id: 'jeu-d-essai' } } });
	expect(recus.map((r) => r.messages.length)).toEqual([1, 2, 2, 4]);
	expect(JSON.stringify(recus[3]!.messages.at(-1))).toContain('totaux calculés');
});
test('une question, un refus et des échecs répétés arrêtent le travail', async () => {
	expect(await ecrire(claude(appel('poser_question', { question: 'Quelle édition ?' })).client, 'x')).toEqual({ status: 'question', question: 'Quelle édition ?' });
	expect(await ecrire(claude({ stop_reason: 'refusal' }).client, 'x')).toMatchObject({ status: 'echec' });
	const fausse = appel('rendre_feuille', { sheet: '{', quote: '' });
	expect(await ecrire(claude(...Array(6).fill(fausse)).client, 'x')).toMatchObject({ status: 'echec' });
});
test('la consigne donne le format et ne contient aucune demande', () => {
	expect(consigne()).toContain('sheetSchema');
	expect(consigne().length).toBeLessThan(150_000);
});

test('the instructions give the whole format of a sheet, as the code checks it', () => {
	const text = consigne();
	const [types, schema] = ['types', 'schema'].map((t) => text.slice(text.indexOf(`<${t}>`), text.indexOf(`</${t}>`)));
	for (const name of ['interface Sheet', 'type Expr', 'type Condition', 'type Field']) expect(types).toContain(name);
	for (const operation of ['sum', 'product', 'negate', 'perRound', 'table', 'tiers', 'if']) expect(types).toContain(operation);
	for (const name of ['sheetSchema', 'findInconsistency', 'const identifier', 'const list']) expect(schema).toContain(name);
});
