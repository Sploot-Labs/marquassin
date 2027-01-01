import { type EditorCategory, type EditorModel, type Expr, type Field, type Sheet, SHEET_FORMAT } from './sheet.ts';

export function emptyModel(): EditorModel {
	return {
		name: '',
		min: 2,
		max: 6,
		mode: 'individual',
		rounds: null,
		winner: 'highest',
		threshold: null,
		tieBreak: null,
		categories: [emptyCategory([])]
	};
}
export function emptyCategory(existing: EditorCategory[]): EditorCategory {
	let n = existing.length + 1;
	while (existing.some((c) => c.id === `c${n}`)) n++;
	return { id: `c${n}`, name: '', type: 'number', points: 1, negative: false, endOfMatch: false };
}

export interface EditorError {
	field: string;
	message: string;
}
/** Checks the settings and names the field to correct. */
export function checkModel(m: EditorModel): EditorError[] {
	const e: EditorError[] = [];
	const integer = (n: unknown, min: number, max: number) =>
		typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
	if (!m.name.trim()) e.push({ field: 'name', message: 'Donnez un nom au jeu, par exemple « Belote ».' });
	if (!integer(m.min, 1, 20)) e.push({ field: 'min', message: 'Le minimum va de 1 à 20 joueurs.' });
	if (!integer(m.max, 1, 20) || m.max < m.min)
		e.push({ field: 'max', message: 'Le maximum va du minimum à 20 joueurs.' });
	if (m.rounds !== null && !integer(m.rounds, 1, 100))
		e.push({ field: 'rounds', message: 'Écrivez un nombre de manches de 1 à 100.' });
	if (m.threshold !== null && !integer(m.threshold, -1e6, 1e6))
		e.push({ field: 'threshold', message: 'Écrivez un total entier, par exemple 100.' });
	for (const c of m.categories) {
		if (!c.name.trim()) e.push({ field: `${c.id}-nom`, message: 'Nommez cette catégorie, par exemple « Plis ».' });
		if (!integer(c.points, 1, 10_000))
			e.push({ field: `${c.id}-points`, message: 'Écrivez un nombre entier à partir de 1.' });
	}
	if (m.rounds !== 1 && m.categories.every((c) => c.endOfMatch))
		e.push({
			field: `${m.categories[0]?.id}-fin`,
			message: 'Il faut au moins une catégorie comptée à chaque manche.'
		});
	return e;
}

/** Turns the settings of the editor into the format shared by every game. */
export function toSheet(m: EditorModel, id: string, version: number): Sheet {
	const singleRound = m.rounds === 1;
	const isFinal = (c: EditorCategory) => c.endOfMatch && !singleRound;
	const fields = m.categories.map((c): Field => {
		const base = {
			id: c.id,
			label: c.name.trim(),
			...(isFinal(c) ? { scope: 'match' as const } : {})
		};
		const effect = `${c.negative ? 'Retire' : 'Vaut'} ${c.points} point${c.points > 1 ? 's' : ''}`;
		if (c.type === 'bonus')
			return { ...base, type: 'check', points: c.negative ? -c.points : c.points, help: effect };
		const help =
			c.points !== 1 ? { help: `${effect} l'unité` } : c.negative ? { help: 'Points perdus' } : {};
		if (c.type === 'counter') return { ...base, type: 'counter', min: 0, max: 999, ...help };
		return { ...base, type: 'number', min: c.negative ? 0 : -99_999, max: 99_999, ...help };
	});
	const term = (c: EditorCategory): Expr => {
		const n = c.negative ? -c.points : c.points;
		return c.type === 'bonus' || n === 1 ? c.id : { product: [c.id, n] };
	};
	const perRound = m.categories.filter((c) => !isFinal(c));
	const finals = m.categories.filter(isFinal);
	const start = m.tieBreak && m.categories.find((c) => c.id === m.tieBreak?.category);
	return {
		format: SHEET_FORMAT,
		id,
		version,
		name: m.name.trim(),
		symbol: 'pencil',
		...(m.theme ? { theme: m.theme } : {}),
		players: { min: m.min, max: m.max },
		mode: m.mode,
		rounds: m.rounds,
		...(m.threshold !== null && !singleRound ? { endThreshold: m.threshold } : {}),
		winner: m.winner,
		...(start && m.tieBreak
			? { tieBreaks: [{ label: start.name.trim(), value: start.id, direction: m.tieBreak.direction }] }
			: {}),
		fields,
		score: { sum: perRound.map(term) },
		...(finals.length ? { final: { sum: finals.map(term) } } : {}),
		editor: { ...m, name: m.name.trim(), tieBreak: start ? m.tieBreak : null }
	};
}
