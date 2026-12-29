import { describe, expect, it } from 'vitest';
import type { CounterField, Field } from '../../src/lib/domains/games/model/sheet.ts';
import { nextAllowed, parseTyped, sectionsOf, tileKind } from '../../src/lib/domains/match/model/entry.ts';

const field = (id: string, type: Field['type'], section?: string) => ({ id, type, libelle: id, section }) as Field;
const counter = (limits: Partial<CounterField>) => ({ id: 'c', type: 'compteur', libelle: 'C', ...limits }) as CounterField;

describe('sections', () => {
	it('groups the fields that follow each other under the same title', () => {
		const l = [field('a', 'nombre', 'X'), field('b', 'nombre', 'X'), field('c', 'nombre'), field('d', 'nombre', 'X')];
		expect(sectionsOf(l).map((s) => [s.name, s.fields.map((c) => c.id)])).toEqual([['X', ['a', 'b']], ['', ['c']], ['X', ['d']]]);
	});
	it('has none without a field', () => expect(sectionsOf([])).toEqual([]));
});

describe('tiles', () => {
	const l = [field('a', 'nombre'), field('b', 'nombre'), field('c', 'nombre'), field('d', 'case'), field('e', 'nombre')];
	const kinds = (columns: number) => l.map((_, i) => tileKind(l, i, columns));
	it('puts numbers that follow each other side by side, the odd one takes the row', () =>
		expect(kinds(2)).toEqual(['simple', 'simple', 'alone', false, false]));
	it('counts the columns from the first number, not from the first field', () => {
		const after = [field('a', 'case'), field('b', 'nombre'), field('c', 'nombre'), field('d', 'nombre')];
		expect(after.map((_, i) => tileKind(after, i, 2))).toEqual([false, 'simple', 'simple', 'alone']);
	});
	it('fills three columns', () => expect(kinds(3)).toEqual(['simple', 'simple', 'simple', false, false]));
	it('has no tile in one column', () => expect(kinds(1)).toEqual([false, false, false, false, false]));
});

it.each([
	['12', 12],
	['-3', -3],
	['\u22123', -3],
	['\u20133', -3],
	['1 000', 1000],
	['1\u202f000', 1000],
	['007', 7],
	['', null],
	['-', null],
	['12345678', undefined],
	['1,5', undefined],
	['a', undefined]
])('reads « %s » as %s', (text, value) => expect(parseTyped(text)).toBe(value));

describe('counter', () => {
	it('starts at one, never below empty', () => {
		expect(nextAllowed(counter({}), null, 1)).toBe(1);
		expect(nextAllowed(counter({}), null, -1)).toBeNull();
		expect(nextAllowed(counter({ min: 3 }), null, 1)).toBe(3);
	});
	it('follows the allowed values', () => {
		const c = counter({ valeurs: [0, 2, 5] });
		expect(nextAllowed(c, null, 1)).toBe(2);
		expect(nextAllowed(c, 2, 1)).toBe(5);
		expect(nextAllowed(c, 5, 1)).toBeNull();
		expect(nextAllowed(c, 3, -1)).toBe(2);
		expect(nextAllowed(c, 0, -1)).toBeNull();
	});
	it('comes back inside the limits from a typed value', () => {
		const c = counter({ min: 1, max: 4 });
		expect(nextAllowed(c, 9, -1)).toBe(4);
		expect(nextAllowed(c, -5, 1)).toBe(1);
		expect(nextAllowed(c, 4, 1)).toBeNull();
		expect(nextAllowed(c, 1, -1)).toBeNull();
	});
	it('can go below zero without a limit', () => expect(nextAllowed(counter({}), 0, -1)).toBe(-1));
});
