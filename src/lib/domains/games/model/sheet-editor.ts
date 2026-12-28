import type { EditorCategory, EditorModel, Expr, Field, Sheet } from './sheet.ts';

export function emptyModel(): EditorModel {
	return {
		nom: '',
		min: 2,
		max: 6,
		mode: 'individuel',
		manches: null,
		gagnant: 'plus-haut',
		seuil: null,
		departage: null,
		categories: [emptyCategory([])]
	};
}
export function emptyCategory(existing: EditorCategory[]): EditorCategory {
	let n = existing.length + 1;
	while (existing.some((c) => c.id === `c${n}`)) n++;
	return { id: `c${n}`, nom: '', type: 'nombre', points: 1, negatif: false, finDePartie: false };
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
	if (!m.nom.trim()) e.push({ field: 'nom', message: 'Donnez un nom au jeu, par exemple « Belote ».' });
	if (!integer(m.min, 1, 20)) e.push({ field: 'min', message: 'Le minimum va de 1 à 20 joueurs.' });
	if (!integer(m.max, 1, 20) || m.max < m.min)
		e.push({ field: 'max', message: 'Le maximum va du minimum à 20 joueurs.' });
	if (m.manches !== null && !integer(m.manches, 1, 100))
		e.push({ field: 'manches', message: 'Écrivez un nombre de manches de 1 à 100.' });
	if (m.seuil !== null && !integer(m.seuil, -1e6, 1e6))
		e.push({ field: 'seuil', message: 'Écrivez un total entier, par exemple 100.' });
	for (const c of m.categories) {
		if (!c.nom.trim()) e.push({ field: `${c.id}-nom`, message: 'Nommez cette catégorie, par exemple « Plis ».' });
		if (!integer(c.points, 1, 10_000))
			e.push({ field: `${c.id}-points`, message: 'Écrivez un nombre entier à partir de 1.' });
	}
	if (m.manches !== 1 && m.categories.every((c) => c.finDePartie))
		e.push({
			field: `${m.categories[0]?.id}-fin`,
			message: 'Il faut au moins une catégorie comptée à chaque manche.'
		});
	return e;
}

/** Turns the settings of the editor into the format shared by every game. */
export function toSheet(m: EditorModel, id: string, version: number): Sheet {
	const singleRound = m.manches === 1;
	const isFinal = (c: EditorCategory) => c.finDePartie && !singleRound;
	const fields = m.categories.map((c): Field => {
		const base = {
			id: c.id,
			libelle: c.nom.trim(),
			...(isFinal(c) ? { portee: 'partie' as const } : {})
		};
		const effect = `${c.negatif ? 'Retire' : 'Vaut'} ${c.points} point${c.points > 1 ? 's' : ''}`;
		if (c.type === 'bonus')
			return { ...base, type: 'case', points: c.negatif ? -c.points : c.points, aide: effect };
		const help =
			c.points !== 1 ? { aide: `${effect} l'unité` } : c.negatif ? { aide: 'Points perdus' } : {};
		if (c.type === 'compteur') return { ...base, type: 'compteur', min: 0, max: 999, ...help };
		return { ...base, type: 'nombre', min: c.negatif ? 0 : -99_999, max: 99_999, ...help };
	});
	const term = (c: EditorCategory): Expr => {
		const n = c.negatif ? -c.points : c.points;
		return c.type === 'bonus' || n === 1 ? c.id : { produit: [c.id, n] };
	};
	const perRound = m.categories.filter((c) => !isFinal(c));
	const finals = m.categories.filter(isFinal);
	const start = m.departage && m.categories.find((c) => c.id === m.departage?.categorie);
	return {
		format: 1,
		id,
		version,
		nom: m.nom.trim(),
		symbole: 'crayon',
		...(m.ambiance ? { ambiance: m.ambiance } : {}),
		joueurs: { min: m.min, max: m.max },
		mode: m.mode,
		manches: m.manches,
		...(m.seuil !== null && !singleRound ? { seuilFin: m.seuil } : {}),
		gagnant: m.gagnant,
		...(start && m.departage
			? { departage: [{ libelle: start.nom.trim(), valeur: start.id, sens: m.departage.sens }] }
			: {}),
		champs: fields,
		score: { somme: perRound.map(term) },
		...(finals.length ? { final: { somme: finals.map(term) } } : {}),
		createur: { ...m, nom: m.nom.trim(), departage: start ? m.departage : null }
	};
}
