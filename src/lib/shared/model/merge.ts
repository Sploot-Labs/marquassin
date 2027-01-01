interface Timestamped {
	id: string;
	updatedAt: number;
	deletedAt?: number;
}

/**
 * Words whose alphabetical order matters: they keep the order they had in French, so that sharing more
 * widely and finishing a match still win. The leading NUL keeps them apart from what people write.
 */
const SHARE_RANKS: Record<string, string> = { device: '\u00000', account: '\u00001', group: '\u00002' };
const STATUS_RANKS: Record<string, string> = { 'in-progress': '\u00000', finished: '\u00001' };
/** A custom sheet does not have its keys in the same order on the device and on the server: the name of `sheet` in French decided. */
const oldOrder = (x: unknown) =>
	typeof x === 'object' && x !== null && 'sheet' in x && !('participants' in x)
		? Object.fromEntries(Object.entries(x).map(([k, v]) => [k === 'sheet' ? 'feuille' : k, v as unknown]))
		: x;
const comparable = (x: unknown) =>
	JSON.stringify(oldOrder(x), (key, value: unknown) => {
		/* The empty key is the value itself: a status is compared on its own. */
		const ranks = key === 'type' ? SHARE_RANKS : key === 'status' || key === '' ? STATUS_RANKS : null;
		return ranks && typeof value === 'string' && Object.hasOwn(ranks, value) ? ranks[value] : value;
	});

/** Total order: at equal dates, the content decides the same way on every device. */
export function latest<T>(a: T, ta: number, b: T, tb: number): T {
	if (ta !== tb) return ta > tb ? a : b;
	return comparable(a) >= comparable(b) ? a : b;
}

/** Players and sheets: the last save wins as a whole. */
export function mergeDocument<T extends Timestamped>(a: T, b: T): T {
	if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) return a.deletedAt ? a : b;
	return latest(a, a.updatedAt, b, b.updatedAt);
}
