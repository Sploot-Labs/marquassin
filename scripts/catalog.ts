/** Writes the light index of the library, and one module per game, from the folders of the games. */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { catalogEntry } from '../src/lib/domains/games/model/catalog-entry.ts';
import { GENERATED, readGames, writeIfChanged } from './games.ts';

const HEADER = '// Written by « npm run games ». Do not edit.\n';
const games = readGames();

const index = games.map(({ sheet }) => catalogEntry(sheet)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
writeIfChanged(
	join(GENERATED, 'catalogue.ts'),
	`${HEADER}import type { CatalogEntry } from '../domains/games/model/catalog-entry.ts';\n\n` +
		`export const catalogue: CatalogEntry[] = ${JSON.stringify(index, null, '\t')};\n`
);

/* One module per game: one file to download, and one list of files instead of three. */
const modules = join(GENERATED, 'games');
/* Written by themes.ts, just before. */
const colors = JSON.parse(readFileSync(join(GENERATED, 'colors.json'), 'utf8')) as Record<string, string>;
for (const { id, look, box } of games) {
	const from = `'../../domains/games/catalog/${id}/`;
	const json = `.json' with { type: 'json' };\n`;
	writeIfChanged(
		join(modules, `${id}.ts`),
		HEADER +
			`export { default as sheet } from ${from}sheet${json}` +
			(look ? `export { default as look } from ${from}look${json}` : '') +
			(box ? `import { mm, certain } from ${from}box${json}export const box = { mm, certain };\n` : '') +
			(colors[id] ? `export const colors = ${JSON.stringify(colors[id])};\n` : '')
	);
}
/* A game that was removed or renamed. */
if (existsSync(modules)) for (const f of readdirSync(modules)) if (!games.some((g) => `${g.id}.ts` === f)) rmSync(join(modules, f));
console.log(`${index.length} jeux valides.`);
