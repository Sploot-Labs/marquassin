/** Which part of the code may depend on which. */
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');

const RULES: { from: RegExp; allow: RegExp[] }[] = [
	/* Pure functions, shared with the server. */
	{ from: /^src\/lib\/moteur\//, allow: [/^src\/lib\/moteur\//, /^valibot$/] },
	{ from: /^src\/lib\/stockage\//, allow: [/^src\/lib\/(stockage|moteur)\//] },
	{ from: /^src\/lib\/etat\//, allow: [/^(?!.*\.svelte$)/] },
	{
		from: /^serveur\//,
		allow: [/^serveur\//, /^src\/lib\/moteur\//, /^node:/, /^@anthropic-ai\/sdk$/, /^@simplewebauthn\/server$/]
	}
];

/** Static, dynamic, type-only and re-exporting imports, in the order of the file. */
function importsOf(source: string): string[] {
	return [...source.matchAll(/(?:\bfrom|\bimport\s*\(?)\s*(['"])([^'"\n]+)\1/g)].map((m) => m[2]!);
}

/** Path from the root of the repository, or the name of a package. */
function resolveImport(file: string, target: string): string {
	const path = target.replace(/\?.*$/, '');
	if (path.startsWith('#lib/')) return path.replace('#lib/', 'src/lib/');
	return path.startsWith('.') ? posix.join(posix.dirname(file), path) : path;
}

function violations(file: string, source: string): string[] {
	const rules = RULES.filter((r) => r.from.test(file));
	return importsOf(source)
		.map((target) => resolveImport(file, target))
		.filter((target) => rules.some((r) => !r.allow.some((a) => a.test(target))))
		.map((target) => `${file} -> ${target}`);
}

function allSources(): string[] {
	return ['src', 'serveur'].flatMap((folder) =>
		readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
			.filter((f) => /\.(ts|svelte)$/.test(f))
			.map((f) => `${folder}/${f.replaceAll('\\', '/')}`)
	);
}

it('sees every kind of import', () => {
	const source = `import a from './a.ts';\nimport './b.ts';\nexport { c } from './c.ts';\nconst d = import('./d.ts');\nimport type { E } from './e.ts';`;
	expect(importsOf(source)).toEqual(['./a.ts', './b.ts', './c.ts', './d.ts', './e.ts']);
});
it('does not take Buffer.from or Array.from for an import', () => {
	expect(importsOf(`Buffer.from('abc'); Array.from('abc');`)).toEqual([]);
});
it.each([
	['src/lib/moteur/x.ts', '../stockage/depot.ts', 'src/lib/stockage/depot.ts'],
	['src/lib/moteur/x.ts', 'svelte', 'svelte'],
	['src/lib/stockage/x.ts', '#lib/etat/api.ts', 'src/lib/etat/api.ts'],
	['src/lib/etat/x.ts', '../composants/Jeton.svelte', 'src/lib/composants/Jeton.svelte'],
	['serveur/x.ts', '../src/lib/etat/api.ts', 'src/lib/etat/api.ts']
])('%s may not import %s', (file, target, resolved) => {
	expect(violations(file, `import '${target}';`)).toEqual([`${file} -> ${resolved}`]);
});
it('the code follows the rules', () => {
	const files = allSources();
	for (const { from } of RULES) expect(files.some((f) => from.test(f)), String(from)).toBe(true);
	expect(files.flatMap((f) => violations(f, readFileSync(join(root, f), 'utf8')))).toEqual([]);
});
