import { aucunPoint, calculer, type ResultatParticipant } from './calcul.ts';
import type { Partie, Sens } from './types.ts';

export interface LigneJoueur {
	id: string;
	nom: string;
	parties: number;
	victoires: number;
	/** De 0 (toujours dernier) à 100 (toujours premier), parties classées. */
	place: number | null;
	classees: number;
}
/** Le bilan d'une personne, sans les noms des autres. */
export interface Bilan {
	parties: number;
	victoires: number;
	jeux: { id: string; nom: string; sens: Sens; parties: number; victoires: number; record: { score: number; le: number } | null }[];
}
export interface LigneJeu {
	id: string;
	nom: string;
	sens: Sens;
	parties: number;
	moyenne: number | null;
	record: { score: number; joueurs: string[]; le: number } | null;
	dernierLe: number;
}
export interface Statistiques {
	joueurs: LigneJoueur[];
	jeux: LigneJeu[];
	parties: number;
}

/** `ids` : tous les joueurs qui désignent cette personne, d'une liste à l'autre. */
export function bilanDe(parties: Partie[], ids: ReadonlySet<string>): Bilan {
	const jeux = new Map<string, Bilan['jeux'][number]>();
	for (const partie of parties) {
		if (partie.statut !== 'terminee' || partie.supprimeLe) continue;
		const { classement } = calculer(partie);
		const r = classement.find((x) => x.participant.joueurs.some((j) => ids.has(j.id)));
		if (!r) continue;
		const { id, nom, gagnant: sens, mode } = partie.feuille;
		const jeu = jeux.get(id) ?? { id, nom, sens, parties: 0, victoires: 0, record: null };
		jeux.set(id, jeu);
		jeu.parties++;
		if (r.gagnant && mode !== 'cooperatif' && pointsDePlace(r, classement) !== null) jeu.victoires++;
		if (r.total !== null && (!jeu.record || meilleur(r.total, jeu.record.score, sens)))
			jeu.record = { score: r.total, le: partie.termineeLe ?? partie.modifieLe };
	}
	return reunirBilans([{ parties: 0, victoires: 0, jeux: [...jeux.values()] }]);
}
/** Additionne des bilans qui ne comptent pas les mêmes parties. */
export function reunirBilans(bilans: Bilan[]): Bilan {
	const jeux = new Map<string, Bilan['jeux'][number]>();
	for (const j of bilans.flatMap((b) => b.jeux)) {
		const x = jeux.get(j.id);
		if (!x) {
			jeux.set(j.id, { ...j });
			continue;
		}
		x.parties += j.parties;
		x.victoires += j.victoires;
		if (j.record && (!x.record || meilleur(j.record.score, x.record.score, x.sens))) x.record = j.record;
	}
	const l = [...jeux.values()].sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, 'fr'));
	const total = (k: 'parties' | 'victoires') => l.reduce((n, j) => n + j[k], 0);
	return { parties: total('parties'), victoires: total('victoires'), jeux: l };
}

/** Sous ce nombre de parties, une place moyenne ne veut pas dire grand-chose. */
export const PARTIES_MIN = 3;

/**
 * Points de place : 1 pour le premier, 0 pour le dernier, quel que soit le
 * nombre de participants. Les ex aequo se partagent leurs places.
 */
export function pointsDePlace(r: ResultatParticipant, classement: ResultatParticipant[]): number | null {
	const n = classement.length;
	if (n < 2 || r.total === null) return null;
	const egaux = classement.filter((x) => x.rang === r.rang).length;
	const rangMoyen = r.rang + (egaux - 1) / 2;
	return (n - rangMoyen) / (n - 1);
}

export function meilleur(a: number, b: number, sens: Sens): boolean {
	return sens === 'plus-haut' ? a > b : a < b;
}

export function statistiques(parties: Partie[]): Statistiques {
	const finies = parties
		.filter((p) => p.statut === 'terminee' && !p.supprimeLe)
		.map((partie) => ({ partie, resultats: calculer(partie) }))
		.filter((x) => !aucunPoint(x.resultats));
	const joueurs = new Map<string, LigneJoueur & { somme: number; vuLe: number }>();
	const jeux = new Map<string, LigneJeu & { somme: number; scores: number }>();

	for (const { partie, resultats } of finies) {
		const { feuille } = partie;
		const le = partie.termineeLe ?? partie.modifieLe;
		const { classement } = resultats;
		const jeu = jeux.get(feuille.id) ?? {
			id: feuille.id,
			nom: feuille.nom,
			sens: feuille.gagnant,
			parties: 0,
			moyenne: null,
			record: null,
			dernierLe: 0,
			somme: 0,
			scores: 0
		};
		jeux.set(feuille.id, jeu);
		jeu.parties++;
		if (le >= jeu.dernierLe) Object.assign(jeu, { dernierLe: le, nom: feuille.nom });

		for (const r of classement) {
			if (r.total !== null) {
				jeu.somme += r.total;
				jeu.scores++;
				if (!jeu.record || meilleur(r.total, jeu.record.score, jeu.sens))
					jeu.record = { score: r.total, joueurs: [r.participant.nom], le };
				else if (r.total === jeu.record.score && !jeu.record.joueurs.includes(r.participant.nom))
					jeu.record.joueurs.push(r.participant.nom);
			}
			const points = feuille.mode === 'cooperatif' ? null : pointsDePlace(r, classement);
			for (const j of r.participant.joueurs) {
				const ligne = joueurs.get(j.id) ?? {
					id: j.id,
					nom: j.nom,
					parties: 0,
					victoires: 0,
					place: null,
					classees: 0,
					somme: 0,
					vuLe: 0
				};
				joueurs.set(j.id, ligne);
				ligne.parties++;
				if (le >= ligne.vuLe) Object.assign(ligne, { vuLe: le, nom: j.nom });
				if (points === null) continue;
				ligne.classees++;
				ligne.somme += points;
				if (r.gagnant) ligne.victoires++;
			}
		}
	}

	return {
		parties: finies.length,
		joueurs: [...joueurs.values()]
			.map(({ somme, vuLe: _, ...l }) => ({
				...l,
				place: l.classees ? Math.round((somme / l.classees) * 100) : null
			}))
			.sort(
				(a, b) =>
					Number(b.classees >= PARTIES_MIN) - Number(a.classees >= PARTIES_MIN) ||
					(b.place ?? -1) - (a.place ?? -1) ||
					b.victoires - a.victoires ||
					a.nom.localeCompare(b.nom, 'fr')
			),
		jeux: [...jeux.values()]
			.map(({ somme, scores, ...j }) => ({
				...j,
				moyenne: scores ? Math.round((somme / scores) * 10) / 10 : null
			}))
			.sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, 'fr'))
	};
}

export interface LigueJeu {
	id: string;
	nom: string;
	sens: Sens;
	/** Du meilleur record au moins bon. Aucun nom de joueur n'est transmis. */
	groupes: { groupe: string; record: number; rang: number; parties: number }[];
}
export interface Ligue {
	jeux: LigueJeu[];
	classement: { groupe: string; place: number; jeux: number; rang: number }[];
}

/** Compare des groupes par leurs records, sur les jeux joués par au moins deux. */
export function ligue(groupes: { id: string; parties: Partie[] }[]): Ligue {
	const parJeu = new Map<string, LigueJeu>();
	for (const g of groupes)
		for (const j of statistiques(g.parties).jeux) {
			if (!j.record) continue;
			const jeu = parJeu.get(j.id) ?? { id: j.id, nom: j.nom, sens: j.sens, groupes: [] };
			jeu.groupes.push({ groupe: g.id, record: j.record.score, rang: 0, parties: j.parties });
			parJeu.set(j.id, jeu);
		}
	const jeux = [...parJeu.values()].filter((j) => j.groupes.length > 1);
	const cumuls = new Map<string, { somme: number; jeux: number }>();
	for (const j of jeux) {
		j.groupes.sort((a, b) => (j.sens === 'plus-haut' ? b.record - a.record : a.record - b.record));
		for (const g of j.groupes) g.rang = 1 + j.groupes.findIndex((x) => x.record === g.record);
		for (const g of j.groupes) {
			const egaux = j.groupes.filter((x) => x.rang === g.rang).length;
			const n = j.groupes.length;
			const c = cumuls.get(g.groupe) ?? { somme: 0, jeux: 0 };
			c.somme += (n - (g.rang + (egaux - 1) / 2)) / (n - 1);
			c.jeux++;
			cumuls.set(g.groupe, c);
		}
	}
	const classement = [...cumuls]
		.map(([groupe, c]) => ({
			groupe,
			place: Math.round((c.somme / c.jeux) * 100),
			jeux: c.jeux,
			rang: 0
		}))
		.sort((a, b) => b.place - a.place || b.jeux - a.jeux);
	for (const l of classement) l.rang = 1 + classement.findIndex((x) => x.place === l.place);
	jeux.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	return { jeux, classement };
}
