import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, readGames, writeIfChanged } from '../../scripts/games.ts';
import { REPLACED } from '../../src/lib/domains/games/model/replaced.ts';
import { loadGame } from '../../src/lib/domains/games/services/catalog.ts';

let folder: string;
beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), 'games-'));
	for (const id of ['pixies', 'skyjo', 'feuille-libre']) cpSync(join(CATALOG, id), join(folder, id), { recursive: true });
});
afterEach(() => rmSync(folder, { recursive: true }));
const change = (file: string, edit: (d: any) => void) => {
	const d = JSON.parse(readFileSync(join(folder, file), 'utf8'));
	edit(d);
	writeFileSync(join(folder, file), JSON.stringify(d));
};

describe('one folder per game', () => {
	it('reads what each game has', () => {
		const games = readGames(folder);
		expect(games.map((g) => g.id)).toEqual(['feuille-libre', 'pixies', 'skyjo']);
		const pixies = games[1]!;
		expect(pixies.sheet.name).toBe('Pixies');
		expect(pixies.look?.title).toBeTruthy();
		expect(pixies.photo?.game).toBe('pixies');
		expect(games[0]!.look).toBeUndefined();
	});
	it.each<[string, () => void, RegExp]>([
		['a missing sheet', () => rmSync(join(folder, 'skyjo/sheet.json')), /skyjo : sheet\.json manque/],
		['a missing example', () => rmSync(join(folder, 'skyjo/examples.json')), /skyjo : examples\.json manque/],
		['two games with the same name', () => change('skyjo/sheet.json', (d) => (d.name = 'PIXIES')), /skyjo : même nom que pixies/],
		['an empty list of examples', () => writeFileSync(join(folder, 'skyjo/examples.json'), '[]'), /skyjo : aucun exemple/],
		['a game without its look', () => rmSync(join(folder, 'skyjo/look.json')), /skyjo : look\.json manque/],
		['a file nobody reads', () => writeFileSync(join(folder, 'skyjo/box.jsn'), '{}'), /skyjo : box\.jsn inconnu/],
		['a folder with another name', () => renameSync(join(folder, 'skyjo'), join(folder, 'skijo')), /skijo : l'identifiant de la feuille est skyjo/],
		['a file beside the folders', () => writeFileSync(join(folder, 'catan.json'), '{}'), /catan\.json : un dossier par jeu/],
		['a file that is not JSON', () => writeFileSync(join(folder, 'skyjo/box.json'), '{'), /skyjo : box\.json illisible/],
		['an invalid sheet', () => change('skyjo/sheet.json', (d) => delete d.fields), /skyjo : /],
		['a game without a source', () => change('skyjo/sheet.json', (d) => delete d.source), /skyjo : source absente/],
		['an unknown theme', () => change('skyjo/sheet.json', (d) => (d.theme = 'lune')), /skyjo : ambiance inconnue/],
		['examples that are not a list', () => writeFileSync(join(folder, 'skyjo/examples.json'), 'null'), /skyjo : aucun exemple/],
		['an empty emblem', () => writeFileSync(join(folder, 'skyjo/emblem.json'), '{}'), /skyjo : emblem\.json, slate/],
		['a colour by its name', () => change('skyjo/emblem.json', (d) => (d.accent = 'rouge')), /skyjo : emblem\.json, accent/],
		['code in a drawing', () => change('skyjo/emblem.json', (d) => (d.lightShape = 'M0 0"/><script>')), /skyjo : emblem\.json, lightShape/],
		['a look that is a list', () => writeFileSync(join(folder, 'skyjo/look.json'), '[]'), /skyjo : look\.json, /],
		['a misspelt key in a look', () => change('skyjo/look.json', (d) => (d.vidéo = 'abcdefghi_-')), /skyjo : look\.json, vidéo/],
		['an unknown tint', () => change('skyjo/look.json', (d) => (Object.values(d.fields as object)[0].tint = 'mauve')), /skyjo : look\.json, fields\..*tint/],
		['an empty box', () => writeFileSync(join(folder, 'skyjo/box.json'), '{}'), /skyjo : box\.json, mm/],
		['a photo sheet that does not follow its game', () => change('pixies/photo.json', (d) => delete d.fields.zone), /pixies : photo\.json, /]
	])('refuses %s', (_, spoil, message) => {
		spoil();
		expect(() => readGames(folder)).toThrow(message);
	});
	it('ignores what the system leaves in folders', () => {
		writeFileSync(join(folder, '.DS_Store'), '');
		writeFileSync(join(folder, 'skyjo/.DS_Store'), '');
		expect(readGames(folder)).toHaveLength(3);
	});
	it('says everything that is wrong at once', () => {
		rmSync(join(folder, 'skyjo/look.json'));
		rmSync(join(folder, 'pixies/box.json'));
		expect(() => readGames(folder)).toThrow(/pixies : box[\s\S]*skyjo : look/);
	});
});

it('leaves a file alone when nothing changed, so that commands can run together', () => {
	const f = join(folder, 'new/a.txt');
	writeIfChanged(f, 'a');
	const before = statSync(f).mtimeMs;
	writeIfChanged(f, 'a');
	expect(statSync(f).mtimeMs).toBe(before);
	writeIfChanged(f, 'b');
	expect(readFileSync(f, 'utf8')).toBe('b');
});

it.each(Object.entries(REPLACED))('%s, now %s, still opens from an old link or an old match', async (old, id) => {
	expect(existsSync(join(CATALOG, old))).toBe(false);
	expect((await loadGame(old))?.id).toBe(id);
});
