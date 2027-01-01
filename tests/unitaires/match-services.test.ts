import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { partie } from './aides.ts';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { Announcer } from '../../src/lib/domains/match/services/announcer.svelte.ts';
import { MatchSaver } from '../../src/lib/domains/match/services/saver.svelte.ts';

let drafts: Map<string, string>;
beforeEach(() => {
	drafts = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => drafts.get(k) ?? null,
		setItem: (k: string, v: string) => void drafts.set(k, v),
		removeItem: (k: string) => void drafts.delete(k)
	});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	vi.restoreAllMocks();
});
const version = (n: number): Match => ({ ...partie('feuille-libre', 'A'), id: 'p', modifieLe: n });

it('saves one version after the other, even when the first is slow', async () => {
	const saved: number[] = [];
	const saver = new MatchSaver(async (m) => {
		if (m.modifieLe === 1) await new Promise((r) => setTimeout(r, 20));
		saved.push(m.modifieLe);
	});
	saver.save(version(1));
	saver.save(version(2));
	expect([...drafts.keys()]).toEqual(['secours:p']);
	await saver.settled();
	expect(saved).toEqual([1, 2]);
	expect(drafts.size).toBe(0);
});
it('a finished save leaves the draft of the next version in place', async () => {
	const waiting: (() => void)[] = [];
	const saver = new MatchSaver(() => new Promise<void>((r) => waiting.push(r)));
	saver.save(version(1));
	saver.save(version(2));
	await vi.waitFor(() => expect(waiting).toHaveLength(1));
	waiting[0]!();
	await vi.waitFor(() => expect(waiting).toHaveLength(2));
	expect(JSON.parse(drafts.get('secours:p')!)).toMatchObject({ modifieLe: 2 });
	waiting[1]!();
	await saver.settled();
	expect(drafts.size).toBe(0);
});
it('keeps the draft and says so when a save fails, then recovers', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	let full = true;
	const saver = new MatchSaver(async () => {
		if (full) throw new Error('full');
	});
	saver.save(version(1));
	await saver.settled();
	expect(saver.failed).toBe(true);
	expect(drafts.size).toBe(1);
	full = false;
	saver.save(version(2));
	await saver.settled();
	expect(saver.failed).toBe(false);
	expect(drafts.size).toBe(0);
});
it('announces once after a burst of keys, with what is true at that time', () => {
	vi.useFakeTimers();
	const a = new Announcer();
	let total = 1;
	a.soon(() => 'first');
	vi.advanceTimersByTime(500);
	a.soon(() => `total ${total}`);
	total = 12;
	vi.advanceTimersByTime(800);
	expect(a.text).toBe('');
	vi.advanceTimersByTime(200);
	expect(a.text).toBe('total 12');
});
it('what is said at once replaces what was waiting', () => {
	vi.useFakeTimers();
	const a = new Announcer();
	a.soon(() => 'late');
	a.now('Bob, round 1.');
	vi.advanceTimersByTime(2000);
	expect(a.text).toBe('Bob, round 1.');
});
