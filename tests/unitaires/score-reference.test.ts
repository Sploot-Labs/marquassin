/**
 * Full result of every example, frozen before the code is reorganised. Totals alone would hide a
 * change in an intermediate value. The keys do not follow the names used in the code, so the file
 * stays comparable when those names change. Games added later are covered by their own examples.
 *
 * To rewrite it after a deliberate change: npm run reference
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { exemples, partieExemple, summary } from './aides.ts';

const path = join(import.meta.dirname, '../fixtures/score-reference.json');

/** One game to a test: the whole library in one go is too slow when every suite runs at once. */
function results(id: string): Record<string, unknown> {
	const cases = all[id] ?? [];
	const now = Object.fromEntries(cases.map((ex) => [`${id} | ${ex.name}`, summary(partieExemple(id, ex))]));
	if (Object.keys(now).length !== cases.length) throw new Error(`${id}: two examples share a name`);
	/* Through JSON, like the file: it writes -0 as 0. */
	return JSON.parse(JSON.stringify(now)) as Record<string, unknown>;
}

function write() {
	const now = Object.assign({}, ...Object.keys(all).map(results)) as Record<string, unknown>;
	const lines = Object.keys(now)
		.sort()
		.map((key) => `${JSON.stringify(key)}: ${JSON.stringify(now[key])}`);
	writeFileSync(path, `{\n${lines.join(',\n')}\n}\n`);
}

const all = exemples();
if (import.meta.env.MODE === 'reference') write();
const reference = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
const games = Object.groupBy(Object.entries(reference), ([key]) => key.split(' | ')[0]!);

it('the reference covers the library', () => {
	expect(Object.keys(games).length).toBeGreaterThan(400);
});
it.each(Object.keys(games))('%s keeps its full results', (id) => {
	const now = results(id);
	for (const [key, result] of games[id]!) expect(now[key], `${key}. If this change is deliberate, run: npm run reference`).toEqual(result);
});
