/** At equal dates, devices must keep choosing what they chose before the names changed. */
import { expect, it } from 'vitest';
import { latest, mergeDocument } from '../../src/lib/shared/model/merge.ts';

const SHARES = [{ type: 'device' }, { type: 'account' }, { type: 'account', id: 'a' }, { type: 'account', id: 'b' }, { type: 'group', id: 'a' }, { type: 'group', id: 'b' }];
const OLD_SHARES = [{ type: 'appareil' }, { type: 'compte' }, { type: 'compte', id: 'a' }, { type: 'compte', id: 'b' }, { type: 'groupe', id: 'a' }, { type: 'groupe', id: 'b' }];
const oldLatest = (a: unknown, b: unknown) => (JSON.stringify(a) >= JSON.stringify(b) ? a : b);

it('shares are ordered as they were in French', () => {
	for (const [i, a] of SHARES.entries())
		for (const [j, b] of SHARES.entries()) expect(latest(a, 1, b, 1), `${i} ${j}`).toEqual(SHARES[OLD_SHARES.indexOf(oldLatest(OLD_SHARES[i], OLD_SHARES[j]) as never)]);
});
it('a finished match still wins, whichever side it is on', () => {
	expect(latest('finished', 1, 'in-progress', 1)).toBe('finished');
	expect(latest('in-progress', 1, 'finished', 1)).toBe('finished');
});
it('a note that reads like a word of the model is only a note', () => {
	const notes = ['device', 'account', 'group', 'finished', 'in-progress', '0', '1', 'zut'];
	for (const a of notes) for (const b of notes) expect(latest(a, 1, b, 1)).toBe(latest(b, 1, a, 1));
});
it('a custom sheet received from the account wins over the copy kept at sign-out', () => {
	const sheet = { format: 2, id: 's', name: 'Ma feuille' };
	/* The editor and the server do not write the keys in the same order. */
	const kept = { id: 's', sheet, share: { type: 'device' }, createdAt: 1, updatedAt: 5 };
	const received = { id: 's', share: { type: 'account', id: 'a' }, createdAt: 1, updatedAt: 5, sheet };
	expect(mergeDocument<object & typeof kept>(kept, received as never)).toBe(received);
	expect(mergeDocument<object & typeof kept>(received as never, kept)).toBe(received);
});
