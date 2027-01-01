/** Layout of a blank sheet that fits in the box of the game. All lengths are in millimetres. */
import { fieldsOf, hasFinalRound, isShown, roundName } from '#lib/domains/games/model/fields.ts';
import type { Computation, Sheet } from '#lib/domains/games/model/sheet.ts';

export interface Line {
	kind: 'title' | 'field' | 'computed' | 'score' | 'total';
	label: string;
	/** One checkbox per column; `null` when the cell is written by hand. */
	checkboxes?: boolean[];
	/** Small cells above the score: bid, tricks, bonus. */
	parts?: number;
	/** Lines of the same block stay on the same page. */
	block: number;
}
export interface SheetContent {
	/** Printed headings; an empty string leaves room for a name. */
	columns: string[];
	/** Lines repeated while there is room, when the number of rounds is free. */
	round: ((n: number) => Line) | null;
	lines: Line[];
	end: Line[];
	notes: string[];
}
export interface Layout {
	/** Orientation of the A4 page. */
	page: [number, number];
	/** Size of an unfolded sheet. */
	size: [number, number];
	/** Copies side by side, then one below the other. */
	copies: [number, number];
	/** Panels once folded, in width then in height. */
	folds: [number, number];
	cut: boolean;
	margin: number;
	font: number;
	banner: number;
	names: number;
	label: number;
	/** Front, then back if needed. */
	faces: { lines: Line[]; heights: number[]; notes: string[]; /** A short score sheet is repeated: one grid per match. */ times: number }[];
}

/** Clearance to leave: the walls of the tray and the lid, plus enough to take the sheet out. */
export const innerSize = (side: number) => side - (side >= 200 ? 12 : side >= 120 ? 9 : 6);

/** Text sizes, from the most comfortable to the tightest. */
const SCALES = [
	{ font: 10, line: 7.8, column: 16, banner: 13, names: 9, penalty: 0 },
	{ font: 8.5, line: 6.8, column: 12.5, banner: 11, names: 8, penalty: 0.3 },
	{ font: 7, line: 5.8, column: 9.5, banner: 9, names: 7, penalty: 0.8 }
];
/** Edge that most printers leave blank. */
const EDGE = 5;
const PT = 0.3528;

/** Only keeps the computations that depend on an entry: the others are known in advance. */
function usefulComputations(f: Sheet): Computation[] {
	const known = new Set(f.champs.map((c) => c.id));
	const refersTo = (x: unknown): boolean =>
		typeof x === 'string' ? known.has(x) : typeof x === 'object' && x !== null && Object.values(x).some(refersTo);
	return (f.calculs ?? []).filter((c) => {
		const useful = refersTo(c.valeur);
		if (useful) known.add(c.id);
		return useful && isShown(c);
	});
}

export function sheetContent(f: Sheet, columns: number): SheetContent {
	const computations = usefulComputations(f);
	const fields = fieldsOf(f, 0);
	const notes = [
		...f.champs.filter((c) => c.aide).map((c) => `${c.libelle} : ${c.aide}.`),
		...(f.remarques ?? [])
	];
	const total: Line = { kind: 'total', label: 'Total', block: -1 };
	let block = 0;

	/* Cooperative game with several rounds: a log, one line per round and one column per thing to write. */
	if (f.mode === 'cooperatif' && f.manches !== 1) {
		const line = (n: number): Line => ({
			kind: 'field',
			label: roundName(f, n),
			checkboxes: [...fields.map((c) => c.type === 'case'), false],
			block: n
		});
		return {
			columns: [...fields.map((c) => c.libelle), 'Notes'],
			round: f.manches === null ? line : null,
			lines: Array.from({ length: f.manches ?? 0 }, (_, n) => line(n)),
			end: [],
			notes
		};
	}

	const everywhere = (yes: boolean) => Array.from({ length: columns }, () => yes);
	const final: Line[] = hasFinalRound(f)
		? [
				...fieldsOf(f, 'F').map((c): Line => ({ kind: 'field', label: c.libelle, checkboxes: everywhere(c.type === 'case'), block: -1 })),
				...computations.filter((c) => c.portee === 'partie').map((c): Line => ({ kind: 'computed', label: c.libelle, block: -1 }))
			]
		: [];
	/* A cooperative game in one round: one column per match played. */
	const base = { columns: everywhere(true).map(() => ''), notes };

	/* Free or many rounds: one line per round, with the detail above the score if there is little of it. */
	if (f.manches === null || f.manches > 4) {
		const detail = f.manches !== null && fields.length > 1;
		/* Points given by default, like the starting point of Dune, keep their line. */
		const start = (f.calculs ?? [])
			.filter((c) => !computations.includes(c) && JSON.stringify(f.score).includes(`"${c.id}"`))
			.map((c): Line => ({ kind: 'field', label: c.libelle, block: -2 }));
		const line = (n: number): Line => ({
			kind: 'score',
			label: roundName(f, n),
			checkboxes: everywhere(fields.length === 1 && fields[0]!.type === 'case'),
			...(detail && { parts: fields.length }),
			block: n
		});
		return {
			...base,
			notes: detail ? [`En haut de chaque case : ${fields.map((c) => c.libelle.toLowerCase()).join(', ')}. En dessous : le score.`, ...notes] : notes,
			round: f.manches === null ? line : null,
			lines: [...start, ...Array.from({ length: f.manches ?? 0 }, (_, n) => line(n))],
			end: [...final, total]
		};
	}

	const lines: Line[] = [];
	for (let m = 0; m < f.manches; m++) {
		if (f.manches > 1) lines.push({ kind: 'title', label: roundName(f, m), block });
		let section: string | undefined;
		for (const c of fields) {
			if (f.manches === 1) {
				block++;
				if (c.section && c.section !== section) lines.push({ kind: 'title', label: c.section, block });
				section = c.section;
			}
			lines.push({ kind: 'field', label: c.libelle, checkboxes: everywhere(c.type === 'case'), block });
		}
		for (const c of computations.filter((c) => c.portee !== 'partie')) {
			if (f.manches === 1) block++;
			lines.push({ kind: 'computed', label: c.libelle, block });
		}
		if (f.manches > 1) lines.push({ kind: 'score', label: 'Score', block });
		block++;
	}
	return { ...base, round: null, lines, end: [...final, total] };
}

/** Number of lines of text, counting whole words. */
export function textLines(text: string, width: number, font: number): number {
	const room = Math.max(1, Math.floor(width / (font * PT * 0.56)));
	let n = 1;
	let remaining = room;
	for (const word of text.split(' ')) {
		if (word.length > remaining && remaining < room) {
			n++;
			remaining = room;
		}
		if (word.length > room) n += Math.ceil(word.length / room) - 1;
		remaining -= word.length + 1;
	}
	return n;
}

type Scale = (typeof SCALES)[number];

/** Fills a sheet of this size, or returns `null` if the content does not fit. */
function fill(c: SheetContent, l: number, h: number, margin: number, e: Scale) {
	const width = l - 2 * margin;
	const n = c.columns.length;
	const maximum = width - n * e.column;
	const minimum = e.font * 2.7;
	if (maximum < minimum) return null;
	const label = Math.min(maximum, Math.max(minimum, width * 0.27), 56);
	/* A printed heading must fit in its column. */
	const column = (width - label) / n;
	const names = Math.max(e.names, ...c.columns.map((x) => textLines(x, column - 2, e.font) * e.font * PT * 1.15 + 1.5));
	const lineHeight = e.font * PT * 1.15;
	const top = (x: Line) =>
		Math.max(
			x.kind === 'title' ? lineHeight + 1 : x.parts ? e.line * 1.7 : x.kind === 'total' ? e.line * 1.2 : e.line,
			textLines(x.label, (x.kind === 'title' ? width : label) - 2.5, e.font) * lineHeight + 1
		);
	const sum = (x: Line[]) => x.reduce((s, y) => s + top(y), 0);
	const room = h - 2 * margin - e.banner - names - 1;

	const faces: Line[][] = [];
	if (c.round) {
		const free = room - sum(c.lines) - sum(c.end);
		const oneHeight = top(c.round(99));
		const rounds = Math.min(20, Math.max(Math.min(8, Math.floor(free / oneHeight)), Math.floor((free * 0.82) / oneHeight)));
		if (rounds < 6) return null;
		faces.push([...c.lines, ...Array.from({ length: rounds }, (_, i) => c.round!(i)), ...c.end]);
	} else {
		/* Blocks that cannot be split: a round, or a category with its title. */
		const blocks = new Map<number, Line[]>();
		for (const x of [...c.lines, ...c.end]) blocks.set(x.block, [...(blocks.get(x.block) ?? []), x]);
		let face: Line[] = [];
		for (const b of blocks.values()) {
			if (sum(b) > room) return null;
			if (sum(face) + sum(b) > room) {
				faces.push(face);
				face = [];
			}
			face.push(...b);
		}
		if (face.length) faces.push(face);
		if (faces.length > 2) return null;
	}

	const notes = [...c.notes];
	return {
		label,
		names,
		faces: faces.map((lines) => {
			let remaining = room - sum(lines);
			const smallFont = e.font * 0.9;
			const here: string[] = [];
			while (notes.length) {
				const need = textLines(notes[0]!, width, smallFont) * smallFont * PT * 1.2 + 0.8;
				if (need > remaining - 1.5) break;
				remaining -= need;
				here.push(notes.shift()!);
			}
			/* The room left enlarges the cells, within reason. */
			const grid = sum(lines) + names + 5.5;
			const times = faces.length > 1 || c.round ? 1 : Math.min(8, 1 + Math.max(0, Math.floor((remaining - 1.5) / grid)));
			remaining -= (times - 1) * grid;
			const plus = Math.min(4, Math.max(0, remaining - 1.5) / (lines.length * times));
			return { times, lines, heights: lines.map((x) => top(x) + (x.kind === 'title' ? 0 : plus)), notes: here };
		})
	};
}

/**
 * Finds the sheet that is easiest to prepare: flat rather than folded, a whole A4 page rather
 * than a cut one, several copies per page if it is cut, and the largest possible text.
 */
export function planLayout(c: SheetContent, box: [number, number]): Layout | null {
	const [large, smallFont] = [Math.max(...box), Math.min(...box)].map(innerSize) as [number, number];
	let best: { layout: Layout; cost: number; area: number } | null = null;
	const attempt = (p: Pick<Layout, 'page' | 'size' | 'copies' | 'folds' | 'cut' | 'margin'>) => {
		const [l, h] = p.size;
		const copies = p.copies[0] * p.copies[1];
		for (const e of SCALES) {
			const cost = p.folds[0] + p.folds[1] - 2 + (p.cut ? 0.5 + 1 / Math.min(copies, 4) : 0) + e.penalty;
			if (best && cost > best.cost) return;
			const r = fill(c, l, h, p.margin, e);
			if (!r) continue;
			const total = cost + (r.faces.length - 1) * 0.6;
			if (!best || total < best.cost - 1e-6 || (total < best.cost + 1e-6 && l * h > best.area))
				best = { cost: total, area: l * h, layout: { ...p, font: e.font, banner: e.banner, ...r } };
		}
	};
	const pages: [number, number][] = [[210, 297], [297, 210]];
	for (const page of pages)
		for (const a of [1, 2, 3])
			for (const b of [1, 2, 3]) {
				if (a * b > 6) continue;
				const [x, y] = [page[0] / a, page[1] / b];
				if (Math.max(x, y) <= large && Math.min(x, y) <= smallFont)
					attempt({ page, size: page, copies: [1, 1], folds: [a, b], cut: false, margin: 8 });
				for (const [pl, ph] of [[large, smallFont], [smallFont, large]] as const)
					for (const nx of [1, 2, 3, 4])
						for (const ny of [1, 2, 3, 4]) {
							const l = Math.min(a * pl, (page[0] - 2 * EDGE) / nx);
							const h = Math.min(b * ph, (page[1] - 2 * EDGE) / ny);
							/* A useless fold is not offered. */
							if ((a > 1 && l <= (a - 1) * pl) || (b > 1 && h <= (b - 1) * ph)) continue;
							const rounded = (v: number) => Math.floor(v * 2) / 2;
							attempt({ page, size: [rounded(l), rounded(h)], copies: [nx, ny], folds: [a, b], cut: true, margin: 3 });
						}
			}
	return (best as { layout: Layout } | null)?.layout ?? null;
}

/** Instructions: how many copies, where to cut, how to fold. */
export function instruction(p: Layout): string {
	const n = p.copies[0] * p.copies[1];
	const mm = (v: number) => String(Math.floor(v));
	const folds = p.folds[0] * p.folds[1];
	const sentences = [
		p.cut
			? `${n > 1 ? `${n} feuilles` : 'Une feuille'} de ${mm(p.size[0])} × ${mm(p.size[1])} mm par page A4, à couper sur le trait.`
			: 'Une page A4 entière, rien à couper.',
		folds === 1
			? `${n > 1 ? 'Chacune' : 'Elle'} entre à plat dans la boîte.`
			: `Pliée ${folds === 2 ? 'en deux' : `en ${folds}`} aux repères, ${n > 1 ? 'chacune' : 'elle'} entre dans la boîte.`,
		p.faces.length > 1 ? 'Imprimez en recto verso.' : ''
	];
	return sentences.filter(Boolean).join(' ');
}
