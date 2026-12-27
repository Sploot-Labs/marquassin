/** Les dessins sont dans composants/avatars.svg, un par clé. */
export const AVATARS = {
	renard: 'renard', hibou: 'hibou', ours: 'ours', herisson: 'hérisson', lapin: 'lapin', grenouille: 'grenouille',
	ecureuil: 'écureuil', blaireau: 'blaireau', loup: 'loup', cerf: 'cerf', raton: 'raton laveur', souris: 'souris',
	chat: 'chat', chien: 'chien', panda: 'panda', koala: 'koala', tigre: 'tigre', lion: 'lion',
	singe: 'singe', elephant: 'éléphant', cochon: 'cochon', vache: 'vache', mouton: 'mouton', marcassin: 'marcassin',
	poule: 'poule', canard: 'canard', pingouin: 'pingouin', toucan: 'toucan', tortue: 'tortue', dinosaure: 'dinosaure',
	pieuvre: 'pieuvre', poisson: 'poisson', abeille: 'abeille', coccinelle: 'coccinelle', girafe: 'girafe', paresseux: 'paresseux'
} as const;
export type Avatar = keyof typeof AVATARS;
export const RANGS_AVATARS = Object.keys(AVATARS) as Avatar[];

/** Jusqu'à la version 0.7, un joueur portait un de ces symboles. Chacun est devenu un animal, sans toucher aux fiches. */
const ANCIENS: Record<string, Avatar> = {
	triangle: 'renard', rond: 'hibou', carre: 'ours', etoile: 'herisson', losange: 'lapin', coeur: 'grenouille',
	lune: 'ecureuil', goutte: 'blaireau', trefle: 'loup', eclair: 'cerf', croix: 'raton', hexagone: 'souris'
};
/** L'animal d'un joueur, quelle que soit la version qui a écrit sa fiche. */
export const avatarDe = (symbole: string): Avatar =>
	Object.hasOwn(AVATARS, symbole) ? (symbole as Avatar) : Object.hasOwn(ANCIENS, symbole) ? ANCIENS[symbole]! : 'marcassin';

/** En mode daltonien, ce symbole dit la même chose que la couleur. */
export const SYMBOLE_DE: Record<string, string> = {
	rouge: 'triangle', bleu: 'rond', vert: 'carre', orange: 'etoile', violet: 'losange',
	turquoise: 'goutte', rose: 'coeur', jaune: 'eclair', brun: 'trefle', gris: 'lune'
};
