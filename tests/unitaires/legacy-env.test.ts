import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { readSettings } from '../../server/config.ts';
import { OLD_VARIABLES, translateVariables } from '../../server/legacy/env.ts';

const translated = (env: NodeJS.ProcessEnv, warn?: (text: string) => void) => {
	translateVariables(env, warn);
	return env;
};

const image = Object.fromEntries([...readFileSync('Dockerfile', 'utf8').match(/^ENV (.+)$/m)![1]!.matchAll(/(\w+)=(\S+)/g)].map((m) => [m[1]!, m[2]!]));

it.each(Object.entries(OLD_VARIABLES))('%s still works, as %s', (old, name) => {
	const warn = vi.fn();
	expect(translated({ [old]: 'x' }, warn)[name]).toBe('x');
	expect(warn.mock.calls.flat().join()).toContain(name);
});
it('a host that keeps BASE_DONNEES never starts on an empty database', () => {
	expect(image.DATABASE).toBe('/donnees/marquassin.db');
	expect(translated({ ...image, BASE_DONNEES: '/mes-donnees/m.db' }, () => {}).DATABASE).toBe('/mes-donnees/m.db');
	expect(translated({ ...image, BASE_DONNEES: '' }, () => {}).DATABASE).toBe('/donnees/marquassin.db');
});
it('new names are read, without a warning', () => {
	const warn = vi.fn();
	const env = translated({ ORIGIN: 'https://a.test', SUBFOLDER: '/scores/', TRUST_PROXY: '1', DATABASE: ':memory:' }, warn);
	expect(readSettings(env)).toMatchObject({ origin: 'https://a.test', prefix: '/scores', trustProxy: true, database: ':memory:' });
	expect(warn).not.toHaveBeenCalled();
});
