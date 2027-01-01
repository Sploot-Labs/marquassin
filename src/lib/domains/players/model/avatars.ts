/** The drawings are in components/avatars.svg, one per key. */
export const AVATARS = {
	fox: 'renard', owl: 'hibou', bear: 'ours', hedgehog: 'hérisson', rabbit: 'lapin', frog: 'grenouille',
	squirrel: 'écureuil', badger: 'blaireau', wolf: 'loup', deer: 'cerf', raccoon: 'raton laveur', mouse: 'souris',
	cat: 'chat', dog: 'chien', panda: 'panda', koala: 'koala', tiger: 'tigre', lion: 'lion',
	monkey: 'singe', elephant: 'éléphant', pig: 'cochon', cow: 'vache', sheep: 'mouton', boarlet: 'marcassin',
	hen: 'poule', duck: 'canard', penguin: 'pingouin', toucan: 'toucan', turtle: 'tortue', dinosaur: 'dinosaure',
	octopus: 'pieuvre', fish: 'poisson', bee: 'abeille', ladybug: 'coccinelle', giraffe: 'girafe', sloth: 'paresseux'
} as const;
export type Avatar = keyof typeof AVATARS;
export const AVATAR_NAMES = Object.keys(AVATARS) as Avatar[];

/** Until version 0.7, a player had one of these symbols. Each became an animal, without touching the saved players. */
const LEGACY: Record<string, Avatar> = {
	triangle: 'fox', circle: 'owl', square: 'bear', star: 'hedgehog', diamond: 'rabbit', heart: 'frog',
	moon: 'squirrel', drop: 'badger', clover: 'wolf', bolt: 'deer', cross: 'raccoon', hexagon: 'mouse'
};
/** The animal of a player, whichever version saved them. */
export const avatarOf = (symbol: string): Avatar =>
	Object.hasOwn(AVATARS, symbol) ? (symbol as Avatar) : Object.hasOwn(LEGACY, symbol) ? LEGACY[symbol]! : 'boarlet';

/** In colour-blind mode, this symbol says the same thing as the colour. */
export const COLOR_SYMBOLS: Record<string, string> = {
	red: 'triangle', blue: 'circle', green: 'square', orange: 'star', purple: 'diamond',
	turquoise: 'drop', pink: 'heart', yellow: 'bolt', brown: 'clover', gray: 'moon'
};
