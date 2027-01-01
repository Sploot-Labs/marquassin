import type { DatabaseSync, SQLInputValue, StatementResultingChanges } from 'node:sqlite';
import { isObject } from '../../src/lib/shared/model/parse.ts';
import { transaction } from './database.ts';
import { Refusal } from './refusal.ts';
import { MINUTE } from './time.ts';

/** What every domain needs: the database, the time and the brakes. */
export interface Context {
	/** First row, if any. */
	one: <T>(sql: string, ...p: SQLInputValue[]) => T | undefined;
	all: <T>(sql: string, ...p: SQLInputValue[]) => T[];
	run: (sql: string, ...p: SQLInputValue[]) => StatementResultingChanges;
	transaction: <T>(f: () => T) => T;
	now: () => number;
	/** Next number of the sequence that orders every change sent to devices. */
	nextSequence: () => number;
	/** Refuses beyond `max` calls with the same key. */
	brake: (key: string, max: number, duration?: number, message?: string) => void;
}

export function createContext(db: DatabaseSync, now: () => number): Context {
	const one = <T>(sql: string, ...p: SQLInputValue[]) => db.prepare(sql).get(...p) as T | undefined;

	/* Kept in memory: they protect sign-in and invitation codes. */
	const attempts = new Map<string, { n: number; until: number }>();
	function brake(key: string, max: number, duration = MINUTE, message = 'Trop de tentatives. Attendez une minute, puis réessayez.') {
		const t = now();
		if (attempts.size > 10_000) for (const [k, a] of attempts) if (a.until < t) attempts.delete(k);
		const a = attempts.get(key);
		if (!a || a.until < t) attempts.set(key, { n: 1, until: t + duration });
		else if (++a.n > max) throw new Refusal(429, message);
	}

	return {
		one,
		all: <T>(sql: string, ...p: SQLInputValue[]) => db.prepare(sql).all(...p) as T[],
		run: (sql, ...p) => db.prepare(sql).run(...p),
		transaction: (f) => transaction(db, f),
		now,
		nextSequence: () => one<{ n: number }>('UPDATE sequence SET n = n + 1 RETURNING n')!.n,
		brake
	};
}

/** Reads a required text from a request. */
export function readText(body: unknown, key: string, max: number, message: string): string {
	const value = isObject(body) ? body[key] : undefined;
	const text = typeof value === 'string' ? value.trim() : '';
	if (!text || text.length > max) throw new Refusal(400, message);
	return text;
}
