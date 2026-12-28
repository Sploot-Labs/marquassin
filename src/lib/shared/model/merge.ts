interface Timestamped {
	id: string;
	modifieLe: number;
	supprimeLe?: number;
}

/** Total order: at equal dates, the content decides the same way on every device. */
export function latest<T>(a: T, ta: number, b: T, tb: number): T {
	if (ta !== tb) return ta > tb ? a : b;
	return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** Players and sheets: the last save wins as a whole. */
export function mergeDocument<T extends Timestamped>(a: T, b: T): T {
	if (Boolean(a.supprimeLe) !== Boolean(b.supprimeLe)) return a.supprimeLe ? a : b;
	return latest(a, a.modifieLe, b, b.modifieLe);
}
