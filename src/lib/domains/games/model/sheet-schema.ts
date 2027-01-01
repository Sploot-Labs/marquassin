import { parse } from '#lib/shared/model/parse.ts';
import { document, identifier, integer, list, name, number, text } from '#lib/shared/model/schema.ts';
import { type Condition, type CustomSheet, type Expr, type Sheet, SHEET_FORMAT } from './sheet.ts';
import * as v from 'valibot';

/** Limits: they bound the computing time of an untrusted sheet. */
const MAX_DEPTH = 12;
const MAX_NODES = 400;
const expr: v.GenericSchema<Expr> = v.lazy(() =>
	v.union([
		number,
		identifier,
		v.strictObject({ somme: list(expr, 1, 40) }),
		v.strictObject({ produit: list(expr, 1, 10) }),
		v.strictObject({ oppose: expr }),
		v.strictObject({ difference: v.strictTuple([expr, expr]) }),
		v.strictObject({ absolu: expr }),
		v.strictObject({ min: list(expr, 1, 20) }),
		v.strictObject({ max: list(expr, 1, 20) }),
		v.strictObject({ quotient: v.strictTuple([expr, expr]) }),
		v.strictObject({ parManche: list(number, 1, 100) }),
		v.strictObject({ numeroManche: v.literal(true) }),
		v.strictObject({ nombreJoueurs: v.literal(true) }),
		v.strictObject({ total: v.literal(true) }),
		v.strictObject({ siVide: v.strictTuple([expr, expr]) }),
		v.strictObject({ si: condition, alors: expr, sinon: expr }),
		v.strictObject({ table: v.strictObject({ valeur: expr, points: list(number, 1, 200) }) }),
		v.strictObject({
			paliers: v.strictObject({
				valeur: expr,
				seuils: list(v.strictTuple([number, number]), 1, 50)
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
		v.strictObject({ et: list(condition, 1, 10) }),
		v.strictObject({ ou: list(condition, 1, 10) }),
		v.strictObject({ non: condition })
	])
);
const fieldBase = {
	id: identifier,
	libelle: name(60),
	unite: v.optional(text(60)),
	aide: v.optional(text(200)),
	section: v.optional(text(60)),
	portee: v.optional(v.picklist(['manche', 'partie'])),
	facultatif: v.optional(v.boolean())
};
const field = v.variant('type', [
	v.strictObject({
		...fieldBase,
		type: v.literal('nombre'),
		min: v.optional(number),
		max: v.optional(number),
		raccourcis: v.optional(list(number, 1, 6))
	}),
	v.strictObject({
		...fieldBase,
		type: v.literal('compteur'),
		min: v.optional(number),
		max: v.optional(number),
		valeurs: v.optional(list(number, 1, 100))
	}),
	v.strictObject({ ...fieldBase, type: v.literal('cases'), valeurs: list(number, 1, 30) }),
	v.strictObject({
		...fieldBase,
		type: v.literal('case'),
		points: number,
		exclusive: v.optional(v.boolean())
	}),
	v.strictObject({
		...fieldBase,
		type: v.literal('choix'),
		options: list(v.strictObject({ valeur: number, libelle: v.optional(text(30)) }), 1, 12)
	})
]);
const direction = v.picklist(['plus-haut', 'plus-bas']);
const mode = v.picklist(['individuel', 'equipes', 'cooperatif']);

/* An imported address becomes a link: only https is accepted. */
const url = v.pipe(v.string(), v.maxLength(500), v.regex(/^https:\/\//, 'Adresse https attendue'));
const editorModel = v.strictObject({
	nom: name(60),
	ambiance: v.optional(identifier),
	min: integer(1, 20),
	max: integer(1, 20),
	mode,
	manches: v.nullable(integer(1, 100)),
	gagnant: direction,
	seuil: v.nullable(number),
	departage: v.nullable(v.strictObject({ categorie: identifier, sens: direction })),
	categories: list(
		v.strictObject({
			id: identifier,
			nom: name(60),
			type: v.picklist(['nombre', 'compteur', 'bonus']),
			points: number,
			negatif: v.boolean(),
			finDePartie: v.boolean()
		}),
		1,
		30
	)
});

/** Children of an expression or a condition, to walk through it. */
function* nodes(e: unknown, depth = 0): Generator<{ noeud: unknown; profondeur: number }> {
	yield { noeud: e, profondeur: depth };
	if (depth > MAX_DEPTH * 3 || typeof e !== 'object' || e === null) return;
	for (const [k, x] of Object.entries(e)) {
		if (['points', 'seuils', 'parManche', 'operation'].includes(k)) continue;
		if (k === 'compare' && Array.isArray(x)) {
			yield* nodes(x[0], depth + 1);
			yield* nodes(x[2], depth + 1);
		} else yield* nodes(x, depth + (Array.isArray(e) ? 0 : 1));
	}
}

/** Checks that the shape alone does not guarantee. Returns a message, or `null`. */
export function findInconsistency(f: Sheet): string | null {
	const known = new Set<string>();
	for (const c of f.champs) {
		if (known.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		known.add(c.id);
	}
	const examine = (e: Expr, where: string, final: boolean): string | null => {
		let n = 0;
		let comparisons = 0;
		for (const { noeud: node, profondeur: depth } of nodes(e)) {
			if (++n > MAX_NODES || depth > MAX_DEPTH) return `Calcul trop complexe : ${where}.`;
			if (typeof node === 'string' && !known.has(node))
				return `« ${node} » est inconnu dans ${where}.`;
			if (typeof node === 'object' && node !== null) {
				if ('autres' in node && ++comparisons > 2) return `Trop de comparaisons : ${where}.`;
				if ('total' in node && !final) return `« total » n'est permis qu'en fin de partie.`;
			}
		}
		return null;
	};
	for (const c of f.calculs ?? []) {
		if (known.has(c.id)) return `L'identifiant « ${c.id} » est utilisé deux fois.`;
		const problem = examine(c.valeur, c.libelle, c.portee === 'partie');
		if (problem) return problem;
		known.add(c.id);
	}
	for (const [e, where, final] of [
		[f.score, 'le score', false],
		[f.final, 'la fin de partie', true],
		...(f.departage ?? []).map((d) => [d.valeur, 'le départage', true] as const)
	] as const) {
		const problem = e === undefined ? null : examine(e, where, final);
		if (problem) return problem;
	}
	if (f.joueurs.min > f.joueurs.max) return 'Le minimum de joueurs dépasse le maximum.';
	if (!f.champs.some((c) => c.portee !== 'partie')) return 'Il faut au moins une case par manche.';
	return null;
}
export const sheetSchema = v.pipe(
	v.strictObject({
		format: v.literal(SHEET_FORMAT),
		id: identifier,
		version: integer(1, 1e6),
		nom: name(60),
		motsCles: v.optional(list(text(40), 0, 20)),
		symbole: identifier,
		ambiance: v.optional(identifier),
		joueurs: v.strictObject({ min: integer(1, 20), max: integer(1, 20) }),
		mode,
		manches: v.nullable(integer(1, 100)),
		nomManche: v.optional(text(30)),
		seuilFin: v.optional(number),
		gagnant: direction,
		victoires: v.optional(list(v.strictObject({ libelle: name(60), valeur: expr }), 0, 5)),
		departage: v.optional(list(v.strictObject({ libelle: name(60), valeur: expr, sens: direction }), 0, 5)),
		champs: list(field, 1, 40),
		calculs: v.optional(
			list(
				v.strictObject({
					id: identifier,
					libelle: name(60),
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
				titre: text(200),
				url: v.optional(url),
				consulteLe: text(20),
				remarque: v.optional(text(500))
			})
		),
		remarques: v.optional(list(text(300), 0, 10)),
		createur: v.optional(editorModel)
	}),
	v.rawCheck(({ dataset, addIssue }) => {
		if (!dataset.typed) return;
		const problem = findInconsistency(dataset.value as Sheet);
		if (problem) addIssue({ message: problem });
	})
);
export const customSheetSchema = v.strictObject({ ...document, feuille: sheetSchema });
export const parseSheet = (d: unknown) => parse<Sheet>(sheetSchema, d);
export const parseCustomSheet = (d: unknown) => parse<CustomSheet>(customSheetSchema, d);
