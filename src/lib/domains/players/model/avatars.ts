/** The drawings are in components/avatars.svg, one per key. */
export const AVATARS = {
	renard: 'renard', hibou: 'hibou', ours: 'ours', herisson: 'hérisson', lapin: 'lapin', grenouille: 'grenouille',
	ecureuil: 'écureuil', blaireau: 'blaireau', loup: 'loup', cerf: 'cerf', raton: 'raton laveur', souris: 'souris',
	chat: 'chat', chien: 'chien', panda: 'panda', koala: 'koala', tigre: 'tigre', lion: 'lion',
	singe: 'singe', elephant: 'éléphant', cochon: 'cochon', vache: 'vache', mouton: 'mouton', marcassin: 'marcassin',
	poule: 'poule', canard: 'canard', pingouin: 'pingouin', toucan: 'toucan', tortue: 'tortue', dinosaure: 'dinosaure',
	pieuvre: 'pieuvre', poisson: 'poisson', abeille: 'abeille', coccinelle: 'coccinelle', girafe: 'girafe', paresseux: 'paresseux'
} as const;
export type Avatar = keyof typeof AVATARS;
export const AVATAR_NAMES = Object.keys(AVATARS) as Avatar[];

/** Until version 0.7, a player had one of these symbols. Each became an animal, without touching the saved players. */
const LEGACY: Record<string, Avatar> = {
	triangle: 'renard', rond: 'hibou', carre: 'ours', etoile: 'herisson', losange: 'lapin', coeur: 'grenouille',
	lune: 'ecureuil', goutte: 'blaireau', trefle: 'loup', eclair: 'cerf', croix: 'raton', hexagone: 'souris'
};
/** The animal of a player, whichever version saved them. */
export const avatarOf = (symbol: string): Avatar =>
	Object.hasOwn(AVATARS, symbol) ? (symbol as Avatar) : Object.hasOwn(LEGACY, symbol) ? LEGACY[symbol]! : 'marcassin';

/** In colour-blind mode, this symbol says the same thing as the colour. */
export const COLOR_SYMBOLS: Record<string, string> = {
	rouge: 'triangle', bleu: 'rond', vert: 'carre', orange: 'etoile', violet: 'losange',
	turquoise: 'goutte', rose: 'coeur', jaune: 'eclair', brun: 'trefle', gris: 'lune'
};
