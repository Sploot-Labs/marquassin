import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Round, Sheet, Value } from '../../src/lib/domains/games/model/sheet.ts';
import type { Match, Participant } from '../../src/lib/domains/match/model/match.ts';
import { createMatch, enterValue } from '../../src/lib/domains/match/model/play.ts';
import { type CellResult, computeScores } from '../../src/lib/domains/match/model/scoring.ts';
import { resultSentence } from '../../src/lib/domains/match/model/text.ts';

export const jeu = (id: string): Sheet =>
	JSON.parse(readFileSync(join(import.meta.dirname, `../../src/lib/domains/games/catalog/${id}/sheet.json`), 'utf8'));

export const participants = (...noms: string[]): Participant[] =>
	noms.map((nom) => ({
		id: nom,
		nom,
		couleur: 'rouge',
		symbole: 'etoile',
		joueurs: [{ id: `j-${nom}`, nom }]
	}));

/** `quoi` : un jeu fourni, ou une feuille qui n'est pas encore rangée. */
export function partie(quoi: string | Sheet, ...noms: string[]): Match {
	return createMatch(typeof quoi === 'string' ? jeu(quoi) : quoi, participants(...noms), { type: 'appareil' }, 1000);
}

export function avec(p: Match, ...s: [Round, string, string, number | number[] | boolean | null][]) {
	return s.reduce((x, [m, qui, champ, v]) => enterValue(x, m, qui, champ, v), p);
}

/** Partie au résultat connu. Les manches se comptent depuis 0, « F » est la fin de partie. */
export interface Exemple {
	nom: string;
	manches: number;
	saisies: Record<string, Record<string, Record<string, Value>>>;
	totaux: Record<string, number | null>;
	gagnants?: string[];
}
const dossier = join(import.meta.dirname, '../../src/lib/domains/games/catalog');
export const exemples = (): Record<string, Exemple[]> =>
	Object.fromEntries(
		readdirSync(dossier).map((f) => [f, JSON.parse(readFileSync(join(dossier, f, 'examples.json'), 'utf8'))])
	);
export function partieExemple(quoi: string | Sheet, ex: Exemple): Match {
	let p = { ...partie(quoi, ...Object.keys(ex.saisies)), manches: ex.manches };
	for (const [qui, manches] of Object.entries(ex.saisies))
		for (const [m, champs] of Object.entries(manches))
			for (const [c, v] of Object.entries(champs)) {
				if (!p.feuille.champs.some((x) => x.id === c)) throw new Error(`Champ inconnu : ${c}`);
				p = avec(p, [m === 'F' ? 'F' : Number(m), qui, c, v]);
			}
	return p;
}
export function jouerExemple(quoi: string | Sheet, ex: Exemple) {
	const r = computeScores(partieExemple(quoi, ex));
	return {
		totaux: Object.fromEntries(r.participants.map((x) => [x.participant.id, x.total])),
		gagnants: r.participants.filter((x) => x.winner).map((x) => x.participant.id),
		manquants: r.emptyCells
	};
}

/** Everything a match computes, under keys that do not follow the names used in the code. */
export function summary(p: Match) {
	const r = computeScores(p);
	const perPlayer = <T>(f: (x: (typeof r.participants)[number]) => T) =>
		Object.fromEntries(r.participants.map((x) => [x.participant.id, f(x)]));
	const box = (c: CellResult) => ({ score: c.score, values: c.computations, missing: c.missing });
	return {
		totals: perPlayer((x) => x.total),
		ranks: perPlayer((x) => x.rank),
		winners: r.participants.filter((x) => x.winner).map((x) => x.participant.id),
		rounds: perPlayer((x) => x.rounds.map(box)),
		final: perPlayer((x) => x.final && box(x.final)),
		tieBreaks: perPlayer((x) => x.tieBreaks),
		tieBreak: r.tieBreak,
		victories: perPlayer((x) => x.victory),
		ended: r.endReached,
		empty: r.emptyCells,
		sentence: resultSentence(p, r)
	};
}
