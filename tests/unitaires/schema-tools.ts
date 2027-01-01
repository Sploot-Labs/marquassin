/** Walks through a Valibot schema: the words it knows, and random documents it accepts. */
type Node = Record<string, any>;

/** Names of the fields, and words of the closed lists. */
export function vocabulary(schema: unknown, seen = new Set<unknown>(), out = { fields: new Set<string>(), words: new Set<string>() }) {
	const s = schema as Node;
	if (!s || typeof s !== 'object' || seen.has(s)) return out;
	seen.add(s);
	if (s.type === 'lazy') {
		/* A lazy schema returns a new object each time, unless it is a constant. */
		vocabulary(s.getter(), seen, out);
	}
	for (const [k, x] of Object.entries(s.entries ?? {})) {
		out.fields.add(k);
		vocabulary(x, seen, out);
	}
	if (s.type === 'picklist') for (const w of s.options) out.words.add(w);
	else for (const x of s.options ?? []) vocabulary(x, seen, out);
	if (s.type === 'literal' && typeof s.literal === 'string') out.words.add(s.literal);
	for (const x of [s.wrapped, s.item, s.value, s.key, ...(s.items ?? []), ...(Array.isArray(s.pipe) ? s.pipe.filter((p: Node) => p.kind === 'schema' && p !== s) : [])])
		vocabulary(x, seen, out);
	return out;
}

/** Repeatable: the same seed always gives the same documents. */
export function random(seed: number): () => number {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** `texts`: what free texts and ids are made of. The most dangerous ones are the names being translated. */
export function sample(schema: unknown, next: () => number, texts: string[], depth = 0): unknown {
	const s = schema as Node;
	const pick = <T>(l: T[]): T => l[Math.floor(next() * l.length)]!;
	const go = (x: unknown) => sample(x, next, texts, depth + 1);
	switch (s.type) {
		case 'lazy':
			return go(s.getter());
		case 'strict_object':
			return Object.fromEntries(
				Object.entries(s.entries as Node)
					.map(([k, x]) => [k, x.type === 'optional' && next() < 0.4 ? undefined : go(x)] as const)
					.filter(([, x]) => x !== undefined)
			);
		case 'optional':
			return go(s.wrapped);
		case 'nullable':
			return next() < 0.3 ? null : go(s.wrapped);
		case 'array':
			return Array.from({ length: depth > 14 ? 1 : 1 + Math.floor(next() * 3) }, () => go(s.item));
		case 'strict_tuple':
			return s.items.map(go);
		case 'record':
			return Object.fromEntries(texts.slice(0, 4).map((t, i) => [`${i ? i - 1 : 'F'}|${t}|${pick(texts)}`, go(s.value)]));
		case 'union':
		case 'variant':
			/* Deep down, only what does not contain anything else. */
			return go(depth > 10 && s.options.some((o: Node) => o.type !== 'strict_object') ? pick(s.options.filter((o: Node) => o.type !== 'strict_object')) : pick(depth > 16 ? [s.options[0]] : s.options));
		case 'picklist':
			return pick(s.options);
		case 'literal':
			return s.literal;
		case 'boolean':
			return next() < 0.5;
		case 'number':
			return Math.floor(next() * 50);
		case 'string':
			/* The log names a cell with a prefix. */
			return s.pipe?.some((p: Node) => p.requirement instanceof RegExp && p.requirement.source.startsWith('^s:')) ? `s:0|${pick(texts)}|${pick(texts)}` : pick(texts);
		default:
			throw new Error(`Schéma non prévu : ${s.type}`);
	}
}
