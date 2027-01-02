/** Reads the folders of the games, and refuses what is missing, misplaced or invalid. */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Box } from '../src/lib/domains/games/model/game-file.ts';
import * as v from 'valibot';
import { type Look, TINTS } from '../src/lib/domains/games/model/look.ts';
import { parseSheet } from '../src/lib/domains/games/model/sheet-schema.ts';
import type { Sheet } from '../src/lib/domains/games/model/sheet.ts';
import type { PhotoSheet } from '../src/lib/domains/match/model/photo-reading.ts';
import { parsePhotoSheet } from '../src/lib/domains/match/model/photo-sheet.ts';
import themes from '../src/lib/domains/games/themes.json' with { type: 'json' };

export const CATALOG = join(import.meta.dirname, '../src/lib/domains/games/catalog');
export const GENERATED = join(import.meta.dirname, '../src/lib/generated');

const colour = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/, 'couleur #rrggbb attendue'));
/* A path ends up in an SVG attribute: nothing but commands and numbers. */
const path = v.pipe(v.string(), v.maxLength(1500), v.regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 ,.-]*$/, 'tracé SVG invalide'));
/** Two colours, and a drawing on a grid of 48: a shape in the accent colour, then a light shape in front. */
export const emblemEntries = { slate: colour, accent: colour, accentShape: path, lightShape: path };
const emblemSchema = v.strictObject({
	...emblemEntries,
	/** Colours taken from the box. */
	box: v.optional(v.strictObject({ dark: colour, accent: colour, background: colour }))
});
export type Emblem = v.InferOutput<typeof emblemSchema>;

const text = v.pipe(v.string(), v.minLength(1));
const lookSchema = v.strictObject({
	title: text,
	columns: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
	rules: v.optional(v.array(v.string())),
	fields: v.record(
		v.string(),
		v.strictObject({
			icon: text,
			tint: v.picklist(TINTS),
			help: v.optional(v.union([v.string(), v.array(v.string())])),
			short: v.optional(text),
			table: v.optional(text)
		})
	),
	video: v.optional(v.pipe(v.string(), v.regex(/^[\w-]{11}$/, 'identifiant YouTube attendu')))
});
/** In millimetres, longest first; null if no dimension is published. */
export const boxSize = v.nullable(v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(1000))), v.length(3)));
const boxSchema = v.strictObject({ mm: boxSize, certain: v.boolean(), source: v.string(), note: v.optional(v.string()) });
const SCHEMAS = { 'emblem.json': emblemSchema, 'look.json': lookSchema, 'box.json': boxSchema };

export interface GameFolder {
	id: string;
	sheet: Sheet;
	emblem: Emblem;
	/** A free sheet has neither look nor box. */
	look?: Look;
	box?: Box & { source: string; note?: string };
	photo?: PhotoSheet;
}
const FILES = ['sheet.json', 'emblem.json', 'examples.json', 'look.json', 'box.json', 'photo.json'];

export const isFreeSheet = (id: string): boolean => id.startsWith('feuille-libre');

/** Every game, by id. Throws with the whole list of what is wrong. */
export function readGames(folder = CATALOG): GameFolder[] {
	const problems: string[] = [];
	const games: GameFolder[] = [];
	const names = new Map<string, string>();
	/* Names that start with a dot belong to the system, such as .DS_Store. */
	const visible = (name: string) => !name.startsWith('.');
	const entries = readdirSync(folder, { withFileTypes: true }).filter((e) => visible(e.name));
	for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
		if (!entry.isDirectory()) {
			problems.push(`${entry.name} : un dossier par jeu, rien à côté`);
			continue;
		}
		const id = entry.name;
		const files = readdirSync(join(folder, id)).filter(visible);
		const wrong = files.filter((f) => !FILES.includes(f)).map((f) => `${f} inconnu`);
		const required = isFreeSheet(id) ? FILES.slice(0, 3) : FILES.slice(0, 5);
		for (const f of required) if (!files.includes(f)) wrong.push(`${f} manque`);
		const content: Record<string, unknown> = {};
		for (const f of files.filter((f) => FILES.includes(f)))
			try {
				content[f] = JSON.parse(readFileSync(join(folder, id, f), 'utf8'));
			} catch {
				wrong.push(`${f} illisible`);
			}
		for (const [f, schema] of Object.entries(SCHEMAS)) {
			if (!Object.hasOwn(content, f)) continue;
			const r = v.safeParse(schema, content[f]);
			if (!r.success) wrong.push(...r.issues.map((i) => `${[f, v.getDotPath(i)].filter(Boolean).join(', ')} : ${i.message}`));
		}
		if (!wrong.length) {
			const read = parseSheet(content['sheet.json']);
			if (!read.ok) wrong.push(read.message);
			else {
				const sheet = read.value;
				const name = sheet.name.toLowerCase();
				if (names.has(name)) wrong.push(`même nom que ${names.get(name)}`);
				else names.set(name, id);
				if (sheet.id !== id) wrong.push(`l'identifiant de la feuille est ${sheet.id}`);
				if (!sheet.source && !isFreeSheet(id)) wrong.push('source absente');
				if (sheet.theme && !Object.hasOwn(themes, sheet.theme)) wrong.push('ambiance inconnue');
				if (!Array.isArray(content['examples.json']) || !content['examples.json'].length) wrong.push('aucun exemple');
				const photo = files.includes('photo.json') ? parsePhotoSheet(content['photo.json'], sheet) : undefined;
				if (photo?.ok === false) wrong.push(`photo.json, ${photo.message}`);
				games.push({
					id,
					sheet,
					emblem: content['emblem.json'] as Emblem,
					look: content['look.json'] as Look | undefined,
					box: content['box.json'] as GameFolder['box'],
					photo: photo?.ok ? photo.value : undefined
				});
			}
		}
		problems.push(...wrong.map((w) => `${id} : ${w}`));
	}
	if (problems.length) throw new Error(problems.join('\n'));
	return games;
}

/** Leaves the file alone when nothing changed: the checks and the tests can generate at the same time. */
export function writeIfChanged(path: string, text: string): void {
	if (existsSync(path) && readFileSync(path, 'utf8') === text) return;
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}
