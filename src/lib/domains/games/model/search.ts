import type { CatalogEntry } from './catalog-entry.ts';

export function normalize(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(/[^a-z0-9]+/gi, ' ')
		.trim()
		.toLowerCase();
}

/** Number of letters to change, add, remove or swap to go from `a` to `b`. */
function distance(a: string, b: string): number {
	let beforePrevious: number[] = [];
	let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			const mismatch = a[i - 1] === b[j - 1] ? 0 : 1;
			let n = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + mismatch);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, beforePrevious[j - 2]! + 1);
			current.push(n);
		}
		[beforePrevious, previous] = [previous, current];
	}
	return previous[b.length]!;
}
const allowedTypos = (word: string) => (word.length < 4 ? 0 : word.length < 8 ? 1 : 2);
const isClose = (a: string, b: string) => Math.abs(a.length - b.length) <= allowedTypos(a) && distance(a, b) <= allowedTypos(a);

const startsWord = (text: string, word: string) => ` ${text}`.includes(` ${word}`);

/** The smaller the number, the better the game matches the search. `null`: it does not match. */
function matchScore(j: CatalogEntry, q: string, words: string[]): number | null {
	const name = normalize(j.name);
	if (name === q) return 0;
	if (name.startsWith(q)) return 1;
	const keywords = j.keywords.map(normalize);
	let total = 2;
	for (const word of words) {
		const place = ` ${name}`.indexOf(` ${word}`);
		if (place >= 0) {
			/* The earlier the word comes in the name, the better: « aventurier » aims at Les Aventuriers du Rail before Clank!. */
			total += place / 1000;
			continue;
		}
		const key = keywords.findIndex((c) => startsWord(c, word));
		if (key >= 0) total += 1 + key / 100;
		/* « uno » must not find « Bruno », nor « rami » « pyramide »: in the middle of a word, more letters are needed. */
		else if (word.length > 4 && [name, ...keywords].some((c) => c.includes(word))) total += 10;
		else return null;
	}
	return total;
}

/** The games that match, closest first. Typing mistakes only count if nothing else matches. */
export function search<J extends CatalogEntry>(games: J[], query: string): J[] {
	const q = normalize(query);
	if (!q) return games;
	const words = q.split(' ');
	const found = games.flatMap((j) => {
		const r = matchScore(j, q, words);
		return r === null ? [] : [{ j, r }];
	});
	if (found.length) return found.sort((a, b) => a.r - b.r).map((x) => x.j);
	const joined = q.replaceAll(' ', '');
	const matches = (text: string) => {
		const knownWords = text.split(' ');
		return isClose(joined, text.replaceAll(' ', '')) || words.every((m) => knownWords.some((c) => c === m || isClose(m, c)));
	};
	const byName = games.filter((j) => matches(normalize(j.name)));
	/* A close name rules out close keywords: « pixis » aims at Pixies, not at a game by Pixie Games. */
	return byName.length ? byName : games.filter((j) => matches(normalize([j.name, ...j.keywords].join(' '))));
}
