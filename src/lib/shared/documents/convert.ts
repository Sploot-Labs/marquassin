/** Renames a document between format 1, in French, and format 2. Pure, and the order of the keys is kept. */
import { isObject, type Raw } from '../model/raw.ts';
import { FormatTooRecent } from './migrations.ts';
import { DOCUMENT_SHAPES, type DOCUMENT_TYPES, type Shape, type Words } from './names.ts';

export type OldType = keyof typeof DOCUMENT_TYPES;
type Way = 'english' | 'french';

const inverses = new WeakMap<Words, Map<string, string>>();
function inverse(words: Words): Map<string, string> {
	let map = inverses.get(words);
	if (!map) inverses.set(words, (map = new Map(Object.entries(words).map(([old, name]) => [name, old]))));
	return map;
}
/** The other name of a word, or the word itself when it is not in the list. */
export function rename(words: Words, word: string, way: Way): string {
	if (way === 'french') return inverse(words).get(word) ?? word;
	return Object.hasOwn(words, word) ? words[word]! : word;
}

type Fields = Extract<Shape, { fields: unknown }>['fields'];
const fieldNames = new WeakMap<Fields, Words>();
function namesOf(fields: Fields): Words {
	let names = fieldNames.get(fields);
	if (!names)
		fieldNames.set(fields, (names = Object.fromEntries(Object.entries(fields).map(([old, f]) => [old, typeof f === 'string' ? f : f[0]]))));
	return names;
}

export function convert(shape: Shape, value: unknown, way: Way): unknown {
	if ('self' in shape) return convert(shape.self(), value, way);
	if ('cases' in shape) {
		if (!isObject(value)) return value;
		const word = value[shape.by];
		const old = typeof word === 'string' && way === 'french' ? rename(shape.words, word, way) : word;
		const chosen = typeof old === 'string' && Object.hasOwn(shape.cases, old) ? shape.cases[old]! : shape.otherwise;
		return convert(chosen, value, way);
	}
	if ('words' in shape) return typeof value === 'string' ? rename(shape.words, value, way) : value;
	if ('list' in shape) return Array.isArray(value) ? value.map((x) => convert(shape.list, x, way)) : value;
	if (!isObject(value)) return value;
	if ('record' in shape)
		return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, convert(shape.record, x, way)]));

	const names = namesOf(shape.fields);
	const seen = new Set<string>();
	return Object.fromEntries(
		Object.entries(value).map(([key, x]) => {
			const name = rename(names, key, way);
			if (seen.has(name)) throw new Error(`Champ en double : ${name}`);
			seen.add(name);
			const old = way === 'english' ? key : name;
			const field = Object.hasOwn(shape.fields, old) ? shape.fields[old]! : old;
			return [name, typeof field === 'string' ? x : convert(field[1], x, way)];
		})
	);
}

const withFormat = (d: Raw, from: number, to: number): Raw => {
	if (typeof d.format === 'number' && d.format !== from) throw new FormatTooRecent();
	return d.format === from ? { ...d, format: to } : d;
};
/** A match has its own format, and so does the sheet it contains. */
function convertDocument(type: OldType, d: Raw, way: Way): Raw {
	const [from, to] = way === 'english' ? [1, 2] : [2, 1];
	const sheet = way === 'english' ? 'sheet' : 'feuille';
	const renamed = convert(DOCUMENT_SHAPES[type], d, way) as Raw;
	const out = type === 'partie' ? withFormat(renamed, from, to) : renamed;
	const inner = out[sheet];
	return type !== 'joueur' && isObject(inner) ? { ...out, [sheet]: withFormat(inner, from, to) } : out;
}

export const toEnglish = (type: OldType, d: Raw): Raw => convertDocument(type, d, 'english');
export const toFrench = (type: OldType, d: Raw): Raw => convertDocument(type, d, 'french');
/**
 * A saved document in English, or `null` when going back to French would not give it again. A word already
 * in English, from a file changed by hand, is accepted as it is.
 */
export function convertSafely(type: OldType, d: Raw): Raw | null {
	try {
		const english = toEnglish(type, d);
		const french = toFrench(type, english);
		return JSON.stringify(french) === JSON.stringify(d) || JSON.stringify(toEnglish(type, french)) === JSON.stringify(english) ? english : null;
	} catch {
		return null;
	}
}
/** Every document has the date of its last change, deleted ones included. */
export const isOldDocument = (d: Raw): boolean => Object.hasOwn(d, 'modifieLe');
