/** Which part of the code may depend on which. */
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');

const under = (folder: string) => new RegExp(`^src/lib/${folder}/`);
const MODELS = ['shared/model', ...['games', 'players', 'draw', 'match', 'stats', 'print'].map((d) => `domains/${d}/model`)];
const MODEL = /^src\/lib\/(shared|domains\/\w+)\/model\//;
/** Game data, and the catalogue made from it. */
const DATA = /^src\/lib\/(domains\/games\/[\w/*-]+\.json|generated\/catalogue\.ts)$/;

const RULES: { from: RegExp; allow: RegExp[] }[] = [
	/* Models are pure functions, shared with the server. Each one only knows those before it. */
	...MODELS.map((folder, i) => ({ from: under(folder), allow: [...MODELS.slice(0, i + 1).map(under), DATA, /^valibot$/] })),
	{ from: under('domains/accounts/model'), allow: [under('domains/accounts/model'), under('shared/model')] },
	{ from: under('domains/groups/model'), allow: [under('domains/groups/model'), under('shared/model')] },
	{ from: under('shared/documents'), allow: [under('shared/documents'), MODEL] },
	/* What everyone shares only knows the models, and only where documents are kept or sent. */
	{ from: under('shared/(storage|state|sync)'), allow: [under('shared'), MODEL, /^(?!src\/)/] },
	{ from: /^src\/lib\/shared\/(?!(model|documents|storage|state|sync)\/)/, allow: [under('shared'), /^(?!src\/)/] },
	/* Services do not know the screens. */
	{ from: under('domains/\\w+/services'), allow: [/^(?!.*\.svelte$)/] },
	{ from: under('(domains|shared)'), allow: [/^(?!src\/routes\/)/] },
	{
		from: /^server\//,
		allow: [/^server\//, MODEL, under('shared/documents'), /^node:/, /^@anthropic-ai\/sdk$/, /^@simplewebauthn\/server$/]
	},
	/* Compatibility with the French names: only the entry points know it, so that it can be removed. */
	{ from: /^server\/(?!legacy\/|(api|index)\.ts$)/, allow: [/^(?!server\/legacy\/)/] },
	{ from: under('(domains|shared)'), allow: [/^(?!src\/lib\/legacy\/)/] },
	/* Each domain of the server only knows those below it. */
	{ from: /^server\/shared\//, allow: [/^server\/shared\//, MODEL, under('shared/documents'), /^node:/] },
	{ from: /^server\/domains\/players\//, allow: [/^server\/(shared|domains\/players)\//, /^(?!server\/)/] },
	{ from: /^server\/domains\/groups\//, allow: [/^server\/(shared|domains\/(groups|players))\//, /^(?!server\/)/] },
	{ from: /^server\/domains\/sync\//, allow: [/^server\/(shared|domains\/(sync|groups|players))\//, /^(?!server\/)/] },
	{ from: /^server\/domains\/accounts\//, allow: [/^server\/(shared|domains\/(accounts|groups|players|photo))\//, /^(?!server\/)/] },
	{ from: /^server\/domains\/photo\//, allow: [/^server\/(shared|domains\/photo)\//, /^(?!server\/)/] },
	{ from: /^server\/domains\/game-requests\//, allow: [/^server\/(shared|domains\/game-requests)\//, /^(?!server\/)/] },
	/* One file per outside service. */
	{ from: /^server\/(?!config\.ts|domains\/photo\/reader\.ts)/, allow: [/^(?!@anthropic-ai\/)/] },
	{ from: /^server\/(?!domains\/accounts\/passkeys\.ts)/, allow: [/^(?!@simplewebauthn\/)/] }
];

/** Static, dynamic, type-only and re-exporting imports, and globs, in the order of the file. */
function importsOf(source: string): string[] {
	const code = source.replace(/<!--[\s\S]*?-->|\/\*(?!\.)[\s\S]*?\*\/|(?<![:'"`\w])\/\/.*$/gm, '');
	return [...code.matchAll(/(?:\bfrom|\bimport\.meta\.glob(?:<[^(]*>)?\s*\(|\bimport\s*\(?)\s*(['"`])([^'"`\n]+)\1/g)].map((m) => m[2]!);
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
	return ['src', 'server'].flatMap((folder) =>
		readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
			.filter((f) => /\.(ts|svelte)$/.test(f))
			.map((f) => `${folder}/${f.replaceAll('\\', '/')}`)
	);
}

it('sees every kind of import', () => {
	const source = `import a from './a.ts';\nimport './b.ts';\nexport { c } from './c.ts';\nconst d = import('./d.ts');\nimport type { E } from './e.ts';`;
	expect(importsOf(source)).toEqual(['./a.ts', './b.ts', './c.ts', './d.ts', './e.ts']);
});
it('sees globs and template literals, and skips comments', () => {
	const source = "const a = import.meta.glob<X>('../a/*.json', {});\nconst b = import(`./b.ts`);\n// import './c.ts';\n/* import './d.ts'; */\nconst u = 'https://e.fr'; import './f.ts';\n<!-- import './g.ts' -->";
	expect(importsOf(source)).toEqual(['../a/*.json', './b.ts', './f.ts']);
});
it('does not take Buffer.from or Array.from for an import', () => {
	expect(importsOf(`Buffer.from('abc'); Array.from('abc');`)).toEqual([]);
});
it.each([
	['src/lib/shared/model/x.ts', '../storage/store.ts', 'src/lib/shared/storage/store.ts'],
	['src/lib/shared/model/x.ts', 'svelte', 'svelte'],
	['src/lib/shared/model/x.ts', '#lib/domains/games/model/sheet.ts', 'src/lib/domains/games/model/sheet.ts'],
	['src/lib/domains/games/model/x.ts', '#lib/domains/match/model/match.ts', 'src/lib/domains/match/model/match.ts'],
	['src/lib/domains/match/model/x.ts', '#lib/domains/stats/model/stats.ts', 'src/lib/domains/stats/model/stats.ts'],
	['src/lib/domains/games/model/x.ts', '../services/catalog.ts', 'src/lib/domains/games/services/catalog.ts'],
	['src/lib/shared/storage/x.ts', '#lib/domains/match/services/start.ts', 'src/lib/domains/match/services/start.ts'],
	['src/lib/shared/components/x.svelte', '#lib/domains/games/model/sheet.ts', 'src/lib/domains/games/model/sheet.ts'],
	['src/lib/domains/draw/services/x.ts', '../components/Race.svelte', 'src/lib/domains/draw/components/Race.svelte'],
	['server/x.ts', '../src/lib/shared/api.ts', 'src/lib/shared/api.ts'],
	['server/shared/x.ts', '../domains/groups/groups.ts', 'server/domains/groups/groups.ts'],
	['server/domains/players/x.ts', '../groups/groups.ts', 'server/domains/groups/groups.ts'],
	['server/domains/photo/x.ts', '../accounts/sessions.ts', 'server/domains/accounts/sessions.ts'],
	['server/domains/accounts/x.ts', '@anthropic-ai/sdk', '@anthropic-ai/sdk']
])('%s may not import %s', (file, target, resolved) => {
	expect(violations(file, `import '${target}';`)).toEqual([`${file} -> ${resolved}`]);
});
it.each(readdirSync(join(root, 'src/lib/domains')))('the site domain %s has rules for each of its folders', (domain) => {
	const folder = `src/lib/domains/${domain}`;
	/* `catalog` and the themes are data: readGames refuses anything else there. */
	const folders = readdirSync(join(root, folder)).filter((x) => x !== 'catalog' && !x.endsWith('.json'));
	expect(['model', 'services', 'components']).toEqual(expect.arrayContaining(folders));
	expect(violations(`${folder}/model/x.ts`, `import '../services/x.ts';`)).not.toEqual([]);
	expect(violations(`${folder}/services/x.ts`, `import '../components/X.svelte';`)).not.toEqual([]);
});
it.each(readdirSync(join(root, 'server/domains')))('the domain %s has its own rule', (domain) => {
	expect(violations(`server/domains/${domain}/x.ts`, `import '../another/x.ts';`)).not.toEqual([]);
});
it('the code follows the rules', () => {
	const files = allSources();
	for (const { from } of RULES) expect(files.some((f) => from.test(f)), String(from)).toBe(true);
	expect(files.flatMap((f) => violations(f, readFileSync(join(root, f), 'utf8')))).toEqual([]);
});
