/** Contrôle des fiches photo et des réponses de Claude. Serveur et outils seulement. */
import * as v from 'valibot';
import { champsDe } from './calcul.ts';
import type { Fiche, LecturePhoto } from './photo.ts';
import { lire, type Lecture } from './schema.ts';
import type { Champ, Feuille } from './types.ts';

const ELEMENTS_MAX = 60;
const LISIBLES = ['nombre', 'compteur', 'cases'];

const phrase = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));
/** Un objet qui a exactement une entrée par ligne de la feuille. */
const parChamp = <T extends v.GenericSchema>(feuille: Feuille, schema: (c: Champ) => T) =>
	v.strictObject(Object.fromEntries(champsDe(feuille, 0).map((c) => [c.id, schema(c)])));

export function lireFiche(d: unknown, feuille: Feuille): Lecture<Fiche> {
	const refuse = champsDe(feuille, 0).find((c) => !LISIBLES.includes(c.type));
	if (refuse) return { ok: false, message: `${refuse.id} : une ligne de type « ${refuse.type} » ne se lit pas sur une photo.` };
	return lire<Fiche>(
		v.strictObject({
			jeu: v.literal(feuille.id),
			consigne: phrase(300),
			contexte: phrase(6000),
			champs: parChamp(feuille, () => phrase(1000))
		}),
		d
	);
}

/** Trop long, un texte est raccourci : refuser toute la réponse perdrait un compte juste, déjà payé. */
const texte = v.pipe(
	v.string(),
	v.trim(),
	v.transform((s) => (s.length > 200 ? `${s.slice(0, 199)}…` : s))
);
export function lireReponse(d: unknown, feuille: Feuille): Lecture<LecturePhoto> {
	return lire<LecturePhoto>(
		v.strictObject({
			lisible: v.boolean(),
			probleme: texte,
			champs: parChamp(feuille, (c) => {
				/* Des croix rendues en négatif s'ajouteraient au score. */
				const min = 'min' in c && c.min !== undefined ? Math.min(0, c.min) : 0;
				return v.strictObject({
					lu: v.boolean(),
					doute: texte,
					elements: v.pipe(
						v.array(
							v.strictObject({
								libelle: texte,
								valeur: v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(10_000)),
								sur: v.boolean()
							})
						),
						v.maxLength(ELEMENTS_MAX)
					)
				});
			})
		}),
		d
	);
}

const objet = (properties: Record<string, unknown>) => ({
	type: 'object',
	properties,
	required: Object.keys(properties),
	additionalProperties: false
});
/** Forme imposée à Claude. Les bornes sont contrôlées ensuite par `lireReponse`. */
export function schemaReponse(feuille: Feuille): Record<string, unknown> {
	const ligne = (c: Champ) => ({
		description: c.libelle,
		...objet({
			lu: { type: 'boolean', description: "Faux si la ligne n'a pas pu être comptée." },
			doute: { type: 'string', description: 'Une phrase courte si un élément a pu échapper, sinon vide.' },
			elements: {
				type: 'array',
				items: objet({
					libelle: { type: 'string', description: 'Ce qui est compté, en quelques mots.' },
					valeur: { type: 'integer' },
					sur: { type: 'boolean', description: 'Faux au moindre doute.' }
				})
			}
		})
	});
	return objet({
		lisible: { type: 'boolean' },
		probleme: { type: 'string', description: 'Ce qui empêche la lecture, sinon vide.' },
		champs: objet(Object.fromEntries(champsDe(feuille, 0).map((c) => [c.id, ligne(c)])))
	});
}
