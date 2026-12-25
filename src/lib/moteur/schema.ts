import * as v from 'valibot';
import { FORMAT_FEUILLE, FORMAT_PARTIE } from './types.ts';
import type { Condition, Expr, Feuille, FeuillePerso, Joueur, Partie } from './types.ts';

/** Limites : elles bornent le temps de calcul d'une feuille non fiable. */
const PROFONDEUR_MAX = 12;
const NOEUDS_MAX = 400;

const identifiant = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,63}$/i, 'Identifiant invalide'));
const texte = (max: number) => v.pipe(v.string(), v.maxLength(max));
const nom = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
const nombre = v.pipe(v.number(), v.finite(), v.minValue(-1e9), v.maxValue(1e9));
const entier = (min: number, max: number) =>
	v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));
const date = entier(0, 8.64e15);
const liste = <T extends v.GenericSchema>(s: T, min: number, max: number) =>
	v.pipe(v.array(s), v.minLength(min), v.maxLength(max));

const expr: v.GenericSchema<Expr> = v.lazy(() =>
	v.union([
		nombre,
		identifiant,
		v.strictObject({ somme: liste(expr, 1, 40) }),
		v.strictObject({ produit: liste(expr, 1, 10) }),
		v.strictObject({ oppose: expr }),
		v.strictObject({ difference: v.strictTuple([expr, expr]) }),
		v.strictObject({ absolu: expr }),
		v.strictObject({ min: liste(expr, 1, 20) }),
		v.strictObject({ max: liste(expr, 1, 20) }),
		v.strictObject({ quotient: v.strictTuple([expr, expr]) }),
		v.strictObject({ parManche: liste(nombre, 1, 100) }),
		v.strictObject({ numeroManche: v.literal(true) }),
		v.strictObject({ nombreJoueurs: v.literal(true) }),
		v.strictObject({ total: v.literal(true) }),
		v.strictObject({ siVide: v.strictTuple([expr, expr]) }),
		v.strictObject({ si: condition, alors: expr, sinon: expr }),
		v.strictObject({ table: v.strictObject({ valeur: expr, points: liste(nombre, 1, 200) }) }),
		v.strictObject({
			paliers: v.strictObject({
				valeur: expr,
				seuils: liste(v.strictTuple([nombre, nombre]), 1, 50)
			})
		}),
		v.strictObject({
			autres: v.strictObject({ operation: v.picklist(['min', 'max', 'somme']), valeur: expr })
		})
	])
);
const condition: v.GenericSchema<Condition> = v.lazy(() =>
	v.union([
		v.strictObject({
			compare: v.strictTuple([expr, v.picklist(['=', '!=', '<', '<=', '>', '>=']), expr])
		}),
		v.strictObject({ et: liste(condition, 1, 10) }),
		v.strictObject({ ou: liste(condition, 1, 10) }),
		v.strictObject({ non: condition })
	])
);

const champBase = {
	id: identifiant,
	libelle: nom(60),
	unite: v.optional(texte(60)),
	aide: v.optional(texte(200)),
	section: v.optional(texte(60)),
	portee: v.optional(v.picklist(['manche', 'partie'])),
	facultatif: v.optional(v.boolean())
};
const champ = v.variant('type', [
	v.strictObject({
		...champBase,
		type: v.literal('nombre'),
		min: v.optional(nombre),
		max: v.optional(nombre),
		raccourcis: v.optional(liste(nombre, 1, 6))
	}),
	v.strictObject({
		...champBase,
		type: v.literal('compteur'),
		min: v.optional(nombre),
		max: v.optional(nombre),
		valeurs: v.optional(liste(nombre, 1, 100))
	}),
	v.strictObject({ ...champBase, type: v.literal('cases'), valeurs: liste(nombre, 1, 30) }),
	v.strictObject({
		...champBase,
		type: v.literal('case'),
		points: nombre,
		exclusive: v.optional(v.boolean())
	}),
	v.strictObject({
		...champBase,
		type: v.literal('choix'),
		options: liste(v.strictObject({ valeur: nombre, libelle: v.optional(texte(30)) }), 1, 12)
	})
]);

const sens = v.picklist(['plus-haut', 'plus-bas']);
const mode = v.picklist(['individuel', 'equipes', 'cooperatif']);
/* Une adresse importée devient un lien : seul https est accepté. */
const adresse = v.pipe(v.string(), v.maxLength(500), v.regex(/^https:\/\//, 'Adresse https attendue'));

const modeleCreateur = v.strictObject({
	nom: nom(60),
	ambiance: v.optional(identifiant),
	min: entier(1, 20),
	max: entier(1, 20),
	mode,
	manches: v.nullable(entier(1, 100)),
	gagnant: sens,
	seuil: v.nullable(nombre),
	departage: v.nullable(v.strictObject({ categorie: identifiant, sens })),
	categories: liste(
		v.strictObject({
			id: identifiant,
			nom: nom(60),
			type: v.picklist(['nombre', 'compteur', 'bonus']),
			points: nombre,
			negatif: v.boolean(),
			finDePartie: v.boolean()
		}),
		1,
		30
	)
});

/** Enfants d'une expression ou d'une condition, pour la parcourir. */
function* noeuds(e: unknown, profondeur = 0): Generator<{ noeud: unknown; profondeur: number }> {
	yield { noeud: e, profondeur };
	if (profondeur > PROFONDEUR_MAX * 3 || typeof e !== 'object' || e === null) return;
	for (const [k, x] of Object.entries(e)) {
		if (['points', 'seuils', 'parManche', 'operation'].includes(k)) continue;
		if (k === 'compare' && Array.isArray(x)) {
			yield* noeuds(x[0], profondeur + 1);
			yield* noeuds(x[2], profondeur + 1);
		} else yield* noeuds(x, profondeur + (Array.isArray(e) ? 0 : 1));
	}
}

/** Contrôles que la forme seule ne garantit pas. Rend un message, ou `null`. */
export function incoherence(f: Feuille): string | null {
	const connus = new Set<string>();
	for (const c of f.champs) {
		if (connus.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		connus.add(c.id);
	}
	const examiner = (e: Expr, ou: string, final: boolean): string | null => {
		let n = 0;
		let comparaisons = 0;
		for (const { noeud, profondeur } of noeuds(e)) {
			if (++n > NOEUDS_MAX || profondeur > PROFONDEUR_MAX) return `Calcul trop complexe : ${ou}.`;
			if (typeof noeud === 'string' && !connus.has(noeud))
				return `« ${noeud} » est inconnu dans ${ou}.`;
			if (typeof noeud === 'object' && noeud !== null) {
				if ('autres' in noeud && ++comparaisons > 2) return `Trop de comparaisons : ${ou}.`;
				if ('total' in noeud && !final) return `« total » n'est permis qu'en fin de partie.`;
			}
		}
		return null;
	};
	for (const c of f.calculs ?? []) {
		if (connus.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		const pb = examiner(c.valeur, c.libelle, c.portee === 'partie');
		if (pb) return pb;
		connus.add(c.id);
	}
	for (const [e, ou, final] of [
		[f.score, 'le score', false],
		[f.final, 'la fin de partie', true],
		...(f.departage ?? []).map((d) => [d.valeur, 'le départage', true] as const)
	] as const) {
		const pb = e === undefined ? null : examiner(e, ou, final);
		if (pb) return pb;
	}
	if (f.joueurs.min > f.joueurs.max) return 'Le minimum de joueurs dépasse le maximum.';
	if (!f.champs.some((c) => c.portee !== 'partie')) return 'Il faut au moins une case par manche.';
	return null;
}

export const schemaFeuille = v.pipe(
	v.strictObject({
		format: v.literal(FORMAT_FEUILLE),
		id: identifiant,
		version: entier(1, 1e6),
		nom: nom(60),
		motsCles: v.optional(liste(texte(40), 0, 20)),
		symbole: identifiant,
		ambiance: v.optional(identifiant),
		joueurs: v.strictObject({ min: entier(1, 20), max: entier(1, 20) }),
		mode,
		manches: v.nullable(entier(1, 100)),
		nomManche: v.optional(texte(30)),
		seuilFin: v.optional(nombre),
		gagnant: sens,
		victoires: v.optional(liste(v.strictObject({ libelle: nom(60), valeur: expr }), 0, 5)),
		departage: v.optional(liste(v.strictObject({ libelle: nom(60), valeur: expr, sens }), 0, 5)),
		champs: liste(champ, 1, 40),
		calculs: v.optional(
			liste(
				v.strictObject({
					id: identifiant,
					libelle: nom(60),
					valeur: expr,
					portee: v.optional(v.picklist(['manche', 'partie']))
				}),
				0,
				20
			)
		),
		score: expr,
		final: v.optional(expr),
		source: v.optional(
			v.strictObject({
				titre: texte(200),
				url: v.optional(adresse),
				consulteLe: texte(20),
				remarque: v.optional(texte(500))
			})
		),
		remarques: v.optional(liste(texte(300), 0, 10)),
		createur: v.optional(modeleCreateur)
	}),
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		const pb = incoherence(dataset.value as Feuille);
		if (pb) addIssue({ message: pb });
	})
);

const partage = v.variant('type', [
	v.strictObject({ type: v.literal('appareil') }),
	v.strictObject({ type: v.literal('compte'), id: identifiant }),
	v.strictObject({ type: v.literal('groupe'), id: identifiant })
]);
const document = {
	id: identifiant,
	partage,
	creeLe: date,
	modifieLe: date,
	supprimeLe: v.optional(date)
};

export const schemaJoueur = v.strictObject({
	...document,
	nom: nom(40),
	couleur: identifiant,
	symbole: identifiant
});
export const schemaFeuillePerso = v.strictObject({ ...document, feuille: schemaFeuille });

const participant = v.strictObject({
	id: identifiant,
	nom: nom(40),
	couleur: identifiant,
	symbole: identifiant,
	joueurs: liste(v.strictObject({ id: identifiant, nom: nom(40) }), 0, 20),
	retire: v.optional(v.boolean())
});
const valeur = v.union([nombre, v.boolean(), liste(nombre, 0, 30)]);
const cleSaisie = v.pipe(
	v.string(),
	v.regex(/^(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i, 'Case inconnue')
);
const action = v.strictObject({
	id: identifiant,
	t: date,
	libelle: texte(300),
	changements: liste(
		v.union([
			v.strictObject({ c: v.literal('participants'), avant: liste(participant, 0, 20), apres: liste(participant, 0, 20) }),
			v.strictObject({ c: v.literal('manches'), avant: entier(1, 100), apres: entier(1, 100) }),
			v.strictObject({ c: v.literal('note'), avant: texte(2000), apres: texte(2000) }),
			v.strictObject({ c: v.literal('statut'), avant: v.picklist(['en-cours', 'terminee']), apres: v.picklist(['en-cours', 'terminee']) }),
			v.strictObject({ c: v.literal('termineeLe'), avant: v.nullable(date), apres: v.nullable(date) }),
			v.strictObject({
				c: v.pipe(v.string(), v.regex(/^s:(F|\d{1,3})\|[a-z0-9-]{1,64}\|[a-z0-9-]{1,64}$/i)),
				avant: v.nullable(valeur),
				apres: v.nullable(valeur)
			})
		]),
		1,
		50
	)
});

export const schemaPartie = v.strictObject({
	...document,
	format: v.literal(FORMAT_PARTIE),
	feuille: schemaFeuille,
	participants: liste(participant, 1, 20),
	manches: entier(1, 100),
	saisies: v.pipe(
		v.record(
			cleSaisie,
			v.strictObject({ v: v.nullable(valeur), t: date, o: v.optional(v.literal('photo')) })
		),
		v.check((s) => Object.keys(s).length <= 20000, 'Trop de cases')
	),
	note: texte(2000),
	statut: v.picklist(['en-cours', 'terminee']),
	termineeLe: v.nullable(date),
	dates: v.strictObject({
		participants: v.optional(date),
		manches: v.optional(date),
		note: v.optional(date),
		statut: v.optional(date),
		termineeLe: v.optional(date),
		partage: v.optional(date)
	}),
	journal: liste(action, 0, 500),
	refaire: liste(action, 0, 500),
	position: v.strictObject({
		vue: v.picklist(['saisie', 'tableau']),
		participant: texte(64),
		manche: v.union([entier(0, 100), v.literal('F')])
	})
});

export type Lecture<T> = { ok: true; valeur: T } | { ok: false; message: string };

export function lire<T>(schema: v.GenericSchema<unknown, unknown>, donnee: unknown): Lecture<T> {
	try {
		const r = v.safeParse(schema, donnee, { abortEarly: true });
		if (r.success) return { ok: true, valeur: r.output as T };
		const chemin = v.getDotPath(r.issues[0]);
		return { ok: false, message: `${chemin ? `${chemin} : ` : ''}${r.issues[0].message}` };
	} catch {
		/* Une imbrication extrême épuise la pile : la donnée est refusée. */
		return { ok: false, message: 'Structure trop profonde.' };
	}
}
export const lireFeuille = (d: unknown) => lire<Feuille>(schemaFeuille, d);
export const lireJoueur = (d: unknown) => lire<Joueur>(schemaJoueur, d);
export const lireFeuillePerso = (d: unknown) => lire<FeuillePerso>(schemaFeuillePerso, d);
export const lirePartie = (d: unknown) => lire<Partie>(schemaPartie, d);
