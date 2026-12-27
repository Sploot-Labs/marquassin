import type { Champ, Condition, Expr, Feuille, Participant, Partie, Valeur } from './types.ts';

/** Un calcul « interne-... » sert au score sans être montré : une feuille plus ancienne reste lisible. */
export const calculVisible = (c: { id: string }): boolean => !c.id.startsWith('interne-');

/** Manche visée : son indice, ou `F` pour les cases de fin de partie. */
export type Manche = number | 'F';

export function cle(manche: Manche, participant: string, champ: string): string {
	return `${manche}|${participant}|${champ}`;
}

type DonneesCalcul = Pick<Partie, 'feuille' | 'participants' | 'manches' | 'saisies'>;

interface Contexte {
	partie: DonneesCalcul;
	actifs: Participant[];
	participant: string;
	manche: Manche;
	total: number | null;
}

/** Valeur numérique d'une case. `null` signifie vide, jamais zéro. */
export function valeurChamp(champ: Champ, valeur: Valeur | null | undefined): number | null {
	if (champ.type === 'case') return valeur === true ? champ.points : 0;
	if (valeur === null || valeur === undefined) return null;
	if (champ.type === 'cases')
		return Array.isArray(valeur) ? valeur.reduce((a, b) => a + b, 0) : null;
	return typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null;
}

function sommeConnue(valeurs: (number | null)[]): number | null {
	let total: number | null = null;
	for (const v of valeurs) if (v !== null) total = (total ?? 0) + v;
	return total;
}

function lire(nom: string, ctx: Contexte): number | null {
	const { feuille, saisies, manches } = ctx.partie;
	const champ = feuille.champs.find((c) => c.id === nom);
	if (champ) {
		const dansLaPartie = champ.portee === 'partie';
		const lireEn = (m: Manche) =>
			valeurChamp(champ, saisies[cle(m, ctx.participant, champ.id)]?.v);
		if (dansLaPartie) return lireEn('F');
		if (ctx.manche !== 'F') return lireEn(ctx.manche);
		return sommeConnue(Array.from({ length: manches }, (_, m) => lireEn(m)));
	}
	const calcul = feuille.calculs?.find((c) => c.id === nom);
	return calcul ? evaluer(calcul.valeur, ctx) : null;
}

function toutes(exprs: Expr[], ctx: Contexte): number[] | null {
	const valeurs: number[] = [];
	for (const e of exprs) {
		const v = evaluer(e, ctx);
		if (v === null) return null;
		valeurs.push(v);
	}
	return valeurs;
}

/**
 * Interprète une expression. Une somme ignore les cases vides ; les autres
 * opérations restent vides tant qu'il leur manque une valeur.
 */
function evaluer(e: Expr, ctx: Contexte): number | null {
	if (typeof e === 'number') return e;
	if (typeof e === 'string') return lire(e, ctx);
	if ('somme' in e) return sommeConnue(e.somme.map((x) => evaluer(x, ctx)));
	if ('produit' in e) return toutes(e.produit, ctx)?.reduce((a, b) => a * b, 1) ?? null;
	if ('oppose' in e) {
		const v = evaluer(e.oppose, ctx);
		return v === null ? null : 0 - v;
	}
	if ('difference' in e) {
		const v = toutes(e.difference, ctx);
		return v ? v[0]! - v[1]! : null;
	}
	if ('absolu' in e) {
		const v = evaluer(e.absolu, ctx);
		return v === null ? null : Math.abs(v);
	}
	if ('min' in e) {
		const v = toutes(e.min, ctx);
		return v ? Math.min(...v) : null;
	}
	if ('max' in e) {
		const v = toutes(e.max, ctx);
		return v ? Math.max(...v) : null;
	}
	if ('quotient' in e) {
		const v = toutes(e.quotient, ctx);
		return v && v[1] !== 0 ? Math.floor(v[0]! / v[1]!) : null;
	}
	if ('parManche' in e) {
		if (ctx.manche === 'F') return null;
		return e.parManche[Math.min(ctx.manche, e.parManche.length - 1)] ?? null;
	}
	if ('numeroManche' in e) return ctx.manche === 'F' ? null : ctx.manche + 1;
	if ('nombreJoueurs' in e) return ctx.actifs.length;
	if ('total' in e) return ctx.total;
	if ('siVide' in e) return evaluer(e.siVide[0], ctx) ?? evaluer(e.siVide[1], ctx);
	if ('si' in e) {
		const c = verifier(e.si, ctx);
		return c === null ? null : evaluer(c ? e.alors : e.sinon, ctx);
	}
	if ('table' in e) {
		const v = evaluer(e.table.valeur, ctx);
		if (v === null) return null;
		const i = Math.max(0, Math.min(Math.floor(v), e.table.points.length - 1));
		return e.table.points[i] ?? null;
	}
	if ('paliers' in e) {
		const v = evaluer(e.paliers.valeur, ctx);
		if (v === null) return null;
		let points = 0;
		let atteint = -Infinity;
		for (const [seuil, p] of e.paliers.seuils)
			if (v >= seuil && seuil > atteint) [atteint, points] = [seuil, p];
		return points;
	}
	const { operation, valeur } = e.autres;
	const valeurs = ctx.actifs
		.filter((p) => p.id !== ctx.participant)
		.map((p) => evaluer(valeur, { ...ctx, participant: p.id }))
		.filter((v) => v !== null);
	if (valeurs.length === 0) return null;
	if (operation === 'min') return Math.min(...valeurs);
	if (operation === 'max') return Math.max(...valeurs);
	return valeurs.reduce((a, b) => a + b, 0);
}

/** Logique à trois états : `null` tant que la réponse dépend d'une case vide. */
function verifier(c: Condition, ctx: Contexte): boolean | null {
	if ('compare' in c) {
		const [ga, op, da] = c.compare;
		const g = evaluer(ga, ctx);
		const d = evaluer(da, ctx);
		if (g === null || d === null) return null;
		switch (op) {
			case '=':
				return g === d;
			case '!=':
				return g !== d;
			case '<':
				return g < d;
			case '<=':
				return g <= d;
			case '>':
				return g > d;
			case '>=':
				return g >= d;
		}
	}
	if ('et' in c) {
		const r = c.et.map((x) => verifier(x, ctx));
		return r.includes(false) ? false : r.includes(null) ? null : true;
	}
	if ('ou' in c) {
		const r = c.ou.map((x) => verifier(x, ctx));
		return r.includes(true) ? true : r.includes(null) ? null : false;
	}
	const r = verifier(c.non, ctx);
	return r === null ? null : !r;
}

export interface ResultatCase {
	/** `null` tant que rien de comptable n'est saisi. */
	score: number | null;
	calculs: Record<string, number | null>;
	/** Champs obligatoires encore vides. */
	manquants: string[];
}
export interface ResultatParticipant {
	participant: Participant;
	manches: ResultatCase[];
	/** `null` si la feuille n'a rien à saisir en fin de partie. */
	finale: ResultatCase | null;
	total: number | null;
	departages: (number | null)[];
	/** Libellé de la victoire obtenue sans compter les points. */
	victoire: string | null;
	rang: number;
	exAequo: boolean;
	gagnant: boolean;
}
export interface Resultats {
	participants: ResultatParticipant[];
	/** Participants actifs, du premier au dernier. */
	classement: ResultatParticipant[];
	casesVides: number;
	/** Un critère de départage a servi pour la première place. */
	departage: string | null;
	/** La feuille indique que la partie est finie. */
	finAtteinte: boolean;
}

export function aUneFinale(feuille: Feuille): boolean {
	return feuille.champs.some((c) => c.portee === 'partie');
}

export function champsDe(feuille: Feuille, manche: Manche): Champ[] {
	return feuille.champs.filter((c) => (c.portee === 'partie') === (manche === 'F'));
}

function calculerCase(ctx: Contexte, score: Expr | undefined): ResultatCase {
	const { feuille, saisies } = ctx.partie;
	const portee = ctx.manche === 'F' ? 'partie' : 'manche';
	const calculs: Record<string, number | null> = {};
	for (const c of feuille.calculs ?? [])
		if ((c.portee ?? 'manche') === portee) calculs[c.id] = evaluer(c.valeur, ctx);
	const champs = champsDe(feuille, ctx.manche);
	const manquants = champs
		.filter(
			(c) =>
				!c.facultatif &&
				c.type !== 'case' &&
				valeurChamp(c, saisies[cle(ctx.manche, ctx.participant, c.id)]?.v) === null
		)
		.map((c) => c.id);
	/* Une manche où rien n'est saisi n'a pas de score, même si une case à
	   cocher vaut zéro par défaut. */
	const touchee = champs.some((c) => {
		const v = saisies[cle(ctx.manche, ctx.participant, c.id)]?.v;
		return v !== undefined && v !== null && v !== false;
	});
	return {
		score: score === undefined || (!touchee && manquants.length > 0) ? null : evaluer(score, ctx),
		calculs,
		manquants
	};
}

export function calculer(partie: DonneesCalcul): Resultats {
	const { feuille, participants } = partie;
	const actifs = participants.filter((p) => !p.retire);
	const finale = aUneFinale(feuille) || feuille.final !== undefined;

	const resultats = participants.map((participant): ResultatParticipant => {
		const base = { partie, actifs, participant: participant.id, total: null };
		const manches = Array.from({ length: partie.manches }, (_, manche) =>
			calculerCase({ ...base, manche }, feuille.score)
		);
		const totalManches = sommeConnue(manches.map((m) => m.score));
		const ctxFinal: Contexte = { ...base, manche: 'F', total: totalManches };
		const caseFinale = finale ? calculerCase(ctxFinal, feuille.final) : null;
		return {
			participant,
			manches,
			finale: caseFinale,
			total: sommeConnue([totalManches, caseFinale?.score ?? null]),
			victoire: feuille.victoires?.find((x) => (evaluer(x.valeur, ctxFinal) ?? 0) > 0)?.libelle ?? null,
			departages: (feuille.departage ?? []).map((d) => evaluer(d.valeur, ctxFinal)),
			rang: 0,
			exAequo: false,
			gagnant: false
		};
	});

	const { classement, departage } = classer(resultats, feuille);
	const enJeu = resultats.filter((r) => !r.participant.retire);
	const designe = enJeu.some((r) => r.victoire);
	/* Une victoire désignée arrête le compte : ce qui manque n'est plus attendu. */
	const casesVides = designe ? 0 : enJeu.reduce(
		(n, r) =>
			n +
			r.manches.reduce((a, m) => a + m.manquants.length, 0) +
			(r.finale?.manquants.length ?? 0),
		0
	);
	const derniereComplete =
		enJeu.length > 0 && enJeu.every((r) => (r.manches.at(-1)?.manquants.length ?? 1) === 0);
	const finaleComplete = enJeu.every((r) => (r.finale?.manquants.length ?? 0) === 0);
	const seuil = feuille.seuilFin;
	const seuilAtteint =
		seuil !== undefined && enJeu.some((r) => r.total !== null && r.total >= seuil);
	const manchesFinies = feuille.manches !== null && partie.manches >= feuille.manches;

	return {
		participants: resultats,
		classement,
		casesVides,
		departage,
		finAtteinte: designe || (derniereComplete && finaleComplete && (manchesFinies || seuilAtteint))
	};
}

/** Personne n'a de points : la partie n'a pas été jouée. Zéro est un point saisi. */
export const aucunPoint = (r: Resultats): boolean => r.classement.every((x) => x.total === null && x.victoire === null);

/** Aucune case remplie : il n'y a rien à perdre. Une annonce sans score, elle, est déjà une saisie. */
export const rienSaisi = ({ saisies }: Pick<Partie, 'saisies'>): boolean =>
	Object.values(saisies).every(({ v }) => v === null || v === false);

export interface Oubli {
	participant: Participant;
	manche: Manche;
}
/** Qui est resté vide dans une manche où quelqu'un d'autre a des points. */
export function manchesOubliees({ feuille }: Pick<Partie, 'feuille'>, r: Resultats): Oubli[] {
	if (r.classement.some((x) => x.victoire)) return [];
	const enJeu = r.participants.filter((x) => !x.participant.retire);
	const manches: Manche[] = (enJeu[0]?.manches ?? []).map((_, i) => i);
	if (aUneFinale(feuille)) manches.push('F');
	return manches.flatMap((manche) => {
		const score = (x: ResultatParticipant) => (manche === 'F' ? x.finale : x.manches[manche])?.score ?? null;
		const vides = enJeu.filter((x) => score(x) === null);
		return vides.length === enJeu.length ? [] : vides.map((x) => ({ participant: x.participant, manche }));
	});
}

function comparer(a: number | null, b: number | null, sens: 'plus-haut' | 'plus-bas'): number {
	if (a === b) return 0;
	if (a === null) return 1;
	if (b === null) return -1;
	return sens === 'plus-haut' ? b - a : a - b;
}

function classer(resultats: ResultatParticipant[], feuille: Feuille) {
	const criteres = feuille.departage ?? [];
	const ordre = (a: ResultatParticipant, b: ResultatParticipant) => {
		if (!a.victoire !== !b.victoire) return a.victoire ? -1 : 1;
		const t = comparer(a.total, b.total, feuille.gagnant);
		if (t !== 0) return t;
		for (const [i, c] of criteres.entries()) {
			const d = comparer(a.departages[i] ?? null, b.departages[i] ?? null, c.sens);
			if (d !== 0) return d;
		}
		return 0;
	};
	const classement = resultats.filter((r) => !r.participant.retire).sort(ordre);
	classement.forEach((r, i) => {
		const precedent = classement[i - 1];
		r.rang = precedent && ordre(precedent, r) === 0 ? precedent.rang : i + 1;
	});
	for (const r of classement) {
		r.exAequo = r.total !== null && classement.some((x) => x !== r && x.rang === r.rang);
		r.gagnant = r.rang === 1 && (r.total !== null || r.victoire !== null);
	}
	const [premier, second] = classement;
	let departage: string | null = null;
	if (premier && second && !premier.victoire && premier.total !== null && premier.total === second.total) {
		const i = criteres.findIndex((_, k) => premier.departages[k] !== second.departages[k]);
		departage = criteres[i]?.libelle ?? null;
	}
	return { classement, departage };
}
