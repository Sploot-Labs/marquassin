import { JOURNAL_MAX } from './partie.ts';
import type { ActionJournal, Documents, Partie, Propriete, Saisie, TypeDocument } from './types.ts';

interface Horodate {
	id: string;
	modifieLe: number;
	supprimeLe?: number;
}

/** Ordre total : à date égale, le contenu tranche pareil sur chaque appareil. */
function plusRecent<T>(a: T, ta: number, b: T, tb: number): T {
	if (ta !== tb) return ta > tb ? a : b;
	return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** Joueurs et feuilles : le dernier enregistrement l'emporte en entier. */
export function fusionnerDocument<T extends Horodate>(a: T, b: T): T {
	if (Boolean(a.supprimeLe) !== Boolean(b.supprimeLe)) return a.supprimeLe ? a : b;
	return plusRecent(a, a.modifieLe, b, b.modifieLe);
}

function unirJournaux(a: ActionJournal[], b: ActionJournal[]): ActionJournal[] {
	const parId = new Map(a.map((x) => [x.id, x]));
	for (const x of b) {
		const deja = parId.get(x.id);
		parId.set(x.id, deja ? plusRecent(deja, deja.t, x, x.t) : x);
	}
	return [...parId.values()]
		.sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : 1))
		.slice(-JOURNAL_MAX);
}

const PROPRIETES: Propriete[] = [
	'participants',
	'manches',
	'note',
	'statut',
	'termineeLe',
	'partage'
];

/**
 * Réunit deux copies d'une partie, case par case. L'opération est commutative
 * et idempotente : l'ordre de synchronisation ne change pas le résultat.
 */
export function fusionnerPartie(a: Partie, b: Partie): Partie {
	if (a.supprimeLe || b.supprimeLe) return fusionnerDocument(a, b);
	const recente = plusRecent(a, a.modifieLe, b, b.modifieLe);
	const saisies: Record<string, Saisie> = { ...a.saisies };
	for (const [k, sb] of Object.entries(b.saisies)) {
		const sa = saisies[k];
		saisies[k] = sa ? plusRecent(sa, sa.t, sb, sb.t) : sb;
	}
	const fusion: Partie = { ...recente, saisies, dates: {} };
	for (const p of PROPRIETES) {
		const ta = a.dates[p] ?? 0;
		const tb = b.dates[p] ?? 0;
		Object.assign(fusion, { [p]: plusRecent(a[p], ta, b[p], tb) });
		if (ta || tb) fusion.dates[p] = Math.max(ta, tb);
	}

	/* Si une copie prolonge l'autre, son historique fait foi, annulations
	   comprises. Sinon les deux appareils ont divergé : on réunit les journaux. */
	const ancienne = recente === a ? b : a;
	const connues = new Set([...recente.journal, ...recente.refaire].map((x) => x.id));
	if (!ancienne.journal.every((x) => connues.has(x.id))) {
		fusion.journal = unirJournaux(a.journal, b.journal);
		fusion.refaire = [];
	}
	return fusion;
}

export function fusionner<T extends TypeDocument>(
	type: T,
	a: Documents[T],
	b: Documents[T]
): Documents[T] {
	return (type === 'partie'
		? fusionnerPartie(a as Partie, b as Partie)
		: fusionnerDocument(a, b)) as Documents[T];
}
