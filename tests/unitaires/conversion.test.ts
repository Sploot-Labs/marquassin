/** From the French names of format 1 to the English ones, and back, without losing anything. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertSafely, isOldDocument, type OldType, toEnglish, toFrench } from '../../src/lib/shared/documents/convert.ts';
import { FormatTooRecent } from '../../src/lib/shared/documents/migrations.ts';
import { COLOR_NAMES, DOCUMENT_SHAPES, DOCUMENT_TYPES, type Shape, SYMBOL_NAMES, THEME_NAMES } from '../../src/lib/shared/documents/names.ts';
import { customSheetSchema } from '../../src/lib/domains/games/model/sheet-schema.ts';
import { matchSchema } from '../../src/lib/domains/match/model/schema.ts';
import { playerSchema } from '../../src/lib/domains/players/model/schema.ts';
import { jeu } from './aides.ts';
import { random, sample, vocabulary } from './schema-tools.ts';
import type { Raw } from '../../src/lib/shared/model/parse.ts';

const folder = join(import.meta.dirname, '../fixtures/format-1');
const read = (file: string) => JSON.parse(readFileSync(join(folder, file), 'utf8'));
const files = readdirSync(folder).filter((f) => f !== 'backup.json');
const documents: { file: string; type: OldType; document: Raw }[] = files.map((file) => ({ file, ...read(file) }));
const backup = read('backup.json') as { joueurs: Raw[]; feuilles: Raw[]; parties: Raw[] };
for (const [type, list] of [['joueur', backup.joueurs], ['feuille', backup.feuilles], ['partie', backup.parties]] as const)
	for (const document of list) documents.push({ file: `backup, ${type} ${String(document.id)}`, type, document });
/** The new names of a table. */
const names = (t: object) => Object.values(t);
const openLists: unknown[] = [COLOR_NAMES, SYMBOL_NAMES, THEME_NAMES];
const text = (d: unknown) => JSON.stringify(d);

/** Every shape, once. */
function* shapes(s: Shape, seen = new Set<Shape>()): Generator<Shape> {
	if (seen.has(s)) return;
	seen.add(s);
	yield s;
	if ('list' in s) yield* shapes(s.list, seen);
	else if ('record' in s) yield* shapes(s.record, seen);
	else if ('self' in s) yield* shapes(s.self(), seen);
	else if ('cases' in s) for (const x of [s.otherwise, ...Object.values(s.cases)]) yield* shapes(x, seen);
	else if ('fields' in s) for (const f of Object.values(s.fields)) if (typeof f !== 'string') yield* shapes(f[1], seen);
}
const all = Object.values(DOCUMENT_SHAPES).flatMap((s) => [...shapes(s)]);
const tables = [
	COLOR_NAMES, SYMBOL_NAMES, THEME_NAMES, DOCUMENT_TYPES,
	...all.flatMap((s) => ('words' in s ? [s.words] : 'fields' in s ? [Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, typeof f === 'string' ? f : f[0]]))] : []))
];

describe('the tables', () => {
	it('never give the same name twice', () => {
		for (const t of tables) expect(new Set(Object.values(t)).size, text(t)).toBe(Object.keys(t).length);
	});
	it('never use as a new name the old name of something else', () => {
		for (const t of tables)
			for (const [old, name] of Object.entries(t)) if (Object.hasOwn(t, name)) expect(old).toBe(name);
	});
});

describe('documents of format 1', () => {
	it.each(documents)('$file comes back identical', ({ type, document }) => {
		const before = text(document);
		const english = toEnglish(type, document);
		expect(text(document)).toBe(before);
		expect(text(toFrench(type, english))).toBe(before);
		expect(isOldDocument(document)).toBe(true);
		expect(isOldDocument(english)).toBe(false);
	});
	it('the match keeps its keys in order, its ids and its texts', () => {
		const { document } = documents.find((d) => d.file === 'match-misleading-ids.json')!;
		const english = toEnglish('partie', document) as any;
		expect(Object.keys(english)).toEqual(['id', 'format', 'share', 'createdAt', 'updatedAt', 'sheet', 'participants', 'rounds', 'entries', 'note', 'status', 'finishedAt', 'dates', 'log', 'redo', 'position']);
		expect(english.format).toBe(2);
		expect(english.sheet).toMatchObject({
			format: 2, version: 1, id: 'noms-trompeurs', winner: 'highest', mode: 'individual', symbol: 'pencil',
			fields: [{ id: 'manches', type: 'number', label: 'manches' }, { id: 'partage' }, { id: 'somme' }],
			score: { sum: ['manches', 'partage', 'somme'] }
		});
		expect(Object.keys(english.entries)).toEqual(['0|a|manches', '0|a|partage', '0|a|somme']);
		expect(english.log[0]).toMatchObject({ label: 'manches de Alix, manche 1', changes: [{ c: 's:0|a|manches', before: null, after: 1 }] });
		expect(english).toMatchObject({ status: 'in-progress', share: { type: 'device' }, position: { view: 'entry', round: 0 } });
	});
	it('the log follows the property it changes', () => {
		const participant = { id: 'a', nom: 'rouge', couleur: 'rouge', symbole: 'etoile', joueurs: [], retire: true };
		const log = [{
			id: 'x', t: 1, libelle: 'statut',
			changements: [
				{ c: 'participants', avant: [], apres: [participant] },
				{ c: 'statut', avant: 'en-cours', apres: 'terminee' },
				{ c: 'note', avant: 'terminee', apres: 'en-cours' },
				{ c: 's:0|statut|manches', avant: null, apres: [1, 2] }
			]
		}];
		expect((toEnglish('partie', { modifieLe: 1, journal: log }) as any).log[0].changes).toEqual([
			{ c: 'participants', before: [], after: [{ id: 'a', name: 'rouge', color: 'red', symbol: 'star', players: [], removed: true }] },
			{ c: 'status', before: 'in-progress', after: 'finished' },
			{ c: 'note', before: 'terminee', after: 'en-cours' },
			{ c: 's:0|statut|manches', before: null, after: [1, 2] }
		]);
	});
	it('keeps what it does not know', () => {
		const d = { id: 'a', modifieLe: 1, couleur: 'fuchsia', symbole: 'licorne', inconnu: { partage: 'x' } };
		expect(toEnglish('joueur', d)).toEqual({ id: 'a', updatedAt: 1, color: 'fuchsia', symbol: 'licorne', inconnu: { partage: 'x' } });
	});
	it('keeps a key that looks like the prototype', () => {
		const d = JSON.parse('{"modifieLe":1,"saisies":{"__proto__":{"v":1,"t":2}},"constructor":3}');
		expect(text(toFrench('partie', toEnglish('partie', d)))).toBe(text(d));
	});
	it('refuses two fields that would get the same name', () => {
		expect(() => toEnglish('joueur', { modifieLe: 1, nom: 'a', name: 'b' })).toThrow();
	});
	it('refuses a format from the future', () => {
		expect(() => toEnglish('partie', { modifieLe: 1, format: 3 })).toThrow(FormatTooRecent);
		expect(() => toEnglish('partie', { modifieLe: 1, format: 1, feuille: { format: 3 } })).toThrow(FormatTooRecent);
	});
});

const schemas = { partie: matchSchema, feuille: customSheetSchema, joueur: playerSchema };
describe('the tables and the schemas', () => {
	const catalog = readdirSync(join(import.meta.dirname, '../../src/lib/domains/games/catalog'));
	it.each(Object.entries(schemas))('%s: every field and every word is in the tables, and nothing else', (type, schema) => {
		const known = vocabulary(schema);
		const own = [...shapes(DOCUMENT_SHAPES[type as OldType])];
		const inTables = (kind: 'fields' | 'words') =>
			new Set(own.flatMap((s) => (kind === 'words' ? ('words' in s && !('cases' in s) && !openLists.includes(s.words) ? names(s.words) : []) : 'fields' in s ? names(Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, typeof f === 'string' ? f : f[0]]))) : [])));
		expect([...known.fields].sort()).toEqual([...inTables('fields')].sort());
		const free = ['=', '!=', '<', '<=', '>', '>=', 'photo', 'F'];
		expect([...known.words].filter((w) => !free.includes(w)).sort()).toEqual([...inTables('words')].filter((w) => w !== 'share').sort());
	});
	it('the symbols and themes of every game are known', () => {
		for (const id of catalog) {
			const { symbol, theme } = jeu(id);
			expect(names(SYMBOL_NAMES), id).toContain(symbol);
			if (theme) expect(names(THEME_NAMES), id).toContain(theme);
		}
	});
	it('the sheet of every game comes back identical', () => {
		for (const id of catalog) {
			const d = { id: 'x', updatedAt: 1, sheet: jeu(id) };
			expect(text(toEnglish('feuille', toFrench('feuille', d))), id).toBe(text(d));
		}
	});
	it('so do a thousand random documents, whose texts and ids are names being translated', () => {
		const next = random(20261229);
		/* Without « compte », also the name of a pictogram: a word of the other language would not come back. */
		const texts = ['partage', 'share', 'manches', 'rounds', 'somme', 'sum', 'champs', 'fields', 'terminee', 'finished', 's', 'total'];
		for (const type of ['partie', 'feuille', 'joueur'] as const)
			for (let n = 0; n < 350; n++) {
				const d = sample(schemas[type], next, texts) as Raw;
				expect(text(toEnglish(type, toFrench(type, d))) === text(d), `${type} ${n}`).toBe(true);
			}
	});
});

describe('a safe conversion', () => {
	const player = { id: 'j', nom: 'Bob', couleur: 'rouge', symbole: 'renard', partage: { type: 'appareil' }, creeLe: 1, modifieLe: 1 };
	it('accepts a word already in English', () => expect(convertSafely('joueur', { ...player, couleur: 'red' })).toMatchObject({ color: 'red', name: 'Bob' }));
	it('refuses what it would damage', () => {
		expect(convertSafely('joueur', { ...player, name: 'Léa' })).toBeNull();
		expect(convertSafely('partie', { ...player, format: 9 })).toBeNull();
	});
});
