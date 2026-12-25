import type { Champ, Expr, Feuille, ModeleCategorie, ModeleCreateur } from './types.ts';

export function modeleVide(): ModeleCreateur {
	return {
		nom: '',
		min: 2,
		max: 6,
		mode: 'individuel',
		manches: null,
		gagnant: 'plus-haut',
		seuil: null,
		departage: null,
		categories: [categorieVide([])]
	};
}
export function categorieVide(existantes: ModeleCategorie[]): ModeleCategorie {
	let n = existantes.length + 1;
	while (existantes.some((c) => c.id === `c${n}`)) n++;
	return { id: `c${n}`, nom: '', type: 'nombre', points: 1, negatif: false, finDePartie: false };
}

export interface ErreurModele {
	champ: string;
	message: string;
}
/** Contrôle les réglages et désigne le champ à corriger. */
export function verifierModele(m: ModeleCreateur): ErreurModele[] {
	const e: ErreurModele[] = [];
	const entier = (n: unknown, min: number, max: number) =>
		typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
	if (!m.nom.trim()) e.push({ champ: 'nom', message: 'Donnez un nom au jeu, par exemple « Belote ».' });
	if (!entier(m.min, 1, 20)) e.push({ champ: 'min', message: 'Le minimum va de 1 à 20 joueurs.' });
	if (!entier(m.max, 1, 20) || m.max < m.min)
		e.push({ champ: 'max', message: 'Le maximum va du minimum à 20 joueurs.' });
	if (m.manches !== null && !entier(m.manches, 1, 100))
		e.push({ champ: 'manches', message: 'Écrivez un nombre de manches de 1 à 100.' });
	if (m.seuil !== null && !entier(m.seuil, -1e6, 1e6))
		e.push({ champ: 'seuil', message: 'Écrivez un total entier, par exemple 100.' });
	for (const c of m.categories) {
		if (!c.nom.trim()) e.push({ champ: `${c.id}-nom`, message: 'Nommez cette catégorie, par exemple « Plis ».' });
		if (!entier(c.points, 1, 10_000))
			e.push({ champ: `${c.id}-points`, message: 'Écrivez un nombre entier à partir de 1.' });
	}
	if (m.manches !== 1 && m.categories.every((c) => c.finDePartie))
		e.push({
			champ: `${m.categories[0]?.id}-fin`,
			message: 'Il faut au moins une catégorie comptée à chaque manche.'
		});
	return e;
}

/** Traduit les réglages du créateur dans le format commun à tous les jeux. */
export function versFeuille(m: ModeleCreateur, id: string, version: number): Feuille {
	const unique = m.manches === 1;
	const estFinale = (c: ModeleCategorie) => c.finDePartie && !unique;
	const champs = m.categories.map((c): Champ => {
		const base = {
			id: c.id,
			libelle: c.nom.trim(),
			...(estFinale(c) ? { portee: 'partie' as const } : {})
		};
		const effet = `${c.negatif ? 'Retire' : 'Vaut'} ${c.points} point${c.points > 1 ? 's' : ''}`;
		if (c.type === 'bonus')
			return { ...base, type: 'case', points: c.negatif ? -c.points : c.points, aide: effet };
		const aide =
			c.points !== 1 ? { aide: `${effet} l'unité` } : c.negatif ? { aide: 'Points perdus' } : {};
		if (c.type === 'compteur') return { ...base, type: 'compteur', min: 0, max: 999, ...aide };
		return { ...base, type: 'nombre', min: c.negatif ? 0 : -99_999, max: 99_999, ...aide };
	});
	const terme = (c: ModeleCategorie): Expr => {
		const n = c.negatif ? -c.points : c.points;
		return c.type === 'bonus' || n === 1 ? c.id : { produit: [c.id, n] };
	};
	const parManche = m.categories.filter((c) => !estFinale(c));
	const finales = m.categories.filter(estFinale);
	const depart = m.departage && m.categories.find((c) => c.id === m.departage?.categorie);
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
		...(m.seuil !== null && !unique ? { seuilFin: m.seuil } : {}),
		gagnant: m.gagnant,
		...(depart && m.departage
			? { departage: [{ libelle: depart.nom.trim(), valeur: depart.id, sens: m.departage.sens }] }
			: {}),
		champs,
		score: { somme: parManche.map(terme) },
		...(finales.length ? { final: { somme: finales.map(terme) } } : {}),
		createur: { ...m, nom: m.nom.trim(), departage: depart ? m.departage : null }
	};
}
