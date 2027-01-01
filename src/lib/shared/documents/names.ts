/**
 * The names of format 1, in French, and those of format 2. One table serves both directions.
 * Only what is listed here is ever renamed: ids of games and fields, and texts, are not in it.
 */

/** A closed list of words. An unknown word is kept. */
export type Words = Readonly<Record<string, string>>;
export type Shape =
	| { words: Words }
	| { list: Shape }
	/** Same shape under free keys, such as the cells of a match. */
	| { record: Shape }
	/** A field is renamed, and its value follows its own shape, if any. */
	| { fields: Readonly<Record<string, string | readonly [string, Shape]>> }
	/** The shape depends on the word found under `by`. Words are those of format 1. */
	| { by: string; words: Words; cases: Readonly<Record<string, Shape>>; otherwise: Shape }
	/** A shape that contains itself. */
	| { self: () => Shape };

export const DOCUMENT_TYPES = { partie: 'match', joueur: 'player', feuille: 'sheet' } as const;
export const SHARES = { appareil: 'device', compte: 'account', groupe: 'group' } as const;
export const STATUSES = { 'en-cours': 'in-progress', terminee: 'finished' } as const;
export const SCOPES = { manche: 'round', partie: 'match' } as const;
export const DIRECTIONS = { 'plus-haut': 'highest', 'plus-bas': 'lowest' } as const;
export const MODES = { individuel: 'individual', equipes: 'teams', cooperatif: 'cooperative' } as const;
export const FIELD_TYPES = { nombre: 'number', compteur: 'counter', cases: 'cells', case: 'check', choix: 'choice' } as const;
const CATEGORY_TYPES = { nombre: 'number', compteur: 'counter', bonus: 'bonus' } as const;
const COMPARISONS = { min: 'min', max: 'max', somme: 'sum' } as const;
const VIEWS = { saisie: 'entry', tableau: 'table' } as const;

/** Players and lines of the sheets. */
export const COLOR_NAMES = {
	rouge: 'red', bleu: 'blue', vert: 'green', orange: 'orange', violet: 'purple', turquoise: 'turquoise',
	rose: 'pink', jaune: 'yellow', brun: 'brown', gris: 'gray', noir: 'black', blanc: 'white'
} as const;
export const THEME_NAMES = {
	table: 'table', 'sous-bois': 'undergrowth', mosaique: 'mosaic', salon: 'parlour', 'haute-mer': 'high-seas',
	antiquite: 'antiquity', 'nuit-etoilee': 'starry-night', prairie: 'meadow', jungle: 'jungle', fete: 'party',
	rails: 'rails', metropole: 'metropolis', galaxie: 'galaxy'
} as const;
/** Animals of the players, their symbols before version 0.7, pictograms of the sheets and icons. */
export const SYMBOL_NAMES = {
	renard: 'fox', hibou: 'owl', ours: 'bear', herisson: 'hedgehog', lapin: 'rabbit', grenouille: 'frog',
	ecureuil: 'squirrel', blaireau: 'badger', loup: 'wolf', cerf: 'deer', raton: 'raccoon', souris: 'mouse',
	chat: 'cat', chien: 'dog', panda: 'panda', koala: 'koala', tigre: 'tiger', lion: 'lion',
	singe: 'monkey', elephant: 'elephant', cochon: 'pig', vache: 'cow', mouton: 'sheep', marcassin: 'boarlet',
	poule: 'hen', canard: 'duck', pingouin: 'penguin', toucan: 'toucan', tortue: 'turtle', dinosaure: 'dinosaur',
	pieuvre: 'octopus', poisson: 'fish', abeille: 'bee', coccinelle: 'ladybug', girafe: 'giraffe', paresseux: 'sloth',

	triangle: 'triangle', rond: 'circle', carre: 'square', losange: 'diamond', etoile: 'star', coeur: 'heart',
	trefle: 'clover', lune: 'moon', goutte: 'drop', eclair: 'bolt', croix: 'cross', hexagone: 'hexagon',

	arbre: 'tree', montagne: 'mountain', ble: 'wheat', legume: 'vegetable', vague: 'wave', ile: 'island',
	patte: 'paw', sanglier: 'boar', boeuf: 'ox', soleil: 'sun', feuille: 'leaf', pot: 'pot', feu: 'fire',
	viande: 'meat', perle: 'pearl', tentacule: 'tentacle', pepite: 'nugget', epice: 'spice', adn: 'dna',
	pyramide: 'pyramid', roue: 'wheel', tablette: 'tablet', maison: 'house', barriere: 'fence', cle: 'key',
	rails: 'rails', livre: 'book', usine: 'factory', tonneau: 'barrel', vase: 'vase', colonne: 'column',
	livreouvert: 'open-book', parchemin: 'scroll', plume: 'feather', pinceau: 'brush', longuevue: 'spyglass',
	pelle: 'shovel', fauteuil: 'armchair', boussole: 'compass', compas: 'dividers', cocktail: 'cocktail',
	ticket: 'ticket', cube: 'cube', masque: 'mask', x: 'x', coche: 'tick', carte: 'card', zone: 'zone',
	laurier: 'laurel', bouclier: 'shield', drapeau: 'flag', drapeaufin: 'finish-flag', medaille: 'medal',
	crane: 'skull', planete: 'planet', soucoupe: 'saucer', pion: 'pawn', trophee: 'trophy', bulle: 'bubble',
	artifice: 'firework', pouce: 'thumb', as: 'ace', main: 'hand', anneau: 'ring', temoin: 'hourglass',
	spirale: 'spiral', de1: 'die1', de2: 'die2', de3: 'die3', de4: 'die4', de5: 'die5', de6: 'die6',

	grille: 'grid', de: 'die', ancre: 'anchor', temple: 'temple', equipe: 'team', couronne: 'crown',
	luciole: 'firefly', immeuble: 'building', train: 'train', dino: 'dino', epi: 'grain', cartes: 'cards',
	bombe: 'bomb', avion: 'plane', tour: 'tower', enveloppe: 'envelope', robot: 'robot', ballon: 'ball',
	plante: 'plant', piece: 'coin', epee: 'sword',

	retour: 'back', annuler: 'undo', retablir: 'redo', tableau: 'table', options: 'options', photo: 'photo',
	video: 'video', plus: 'plus', moins: 'minus', fermer: 'close', effacer: 'erase', loupe: 'magnifier',
	jouer: 'play', historique: 'history', stats: 'stats', joueurs: 'players', reglages: 'settings',
	imprimer: 'print', haut: 'up', bas: 'down', crayon: 'pencil', compte: 'account', rejouer: 'replay'
} as const;

const words = (w: Words): Shape => ({ words: w });
const list = (s: Shape): Shape => ({ list: s });

export const SHARE_SHAPE: Shape = { fields: { type: ['type', words(SHARES)], id: 'id' } };
const DOCUMENT = {
	id: 'id', partage: ['share', SHARE_SHAPE], creeLe: 'createdAt', modifieLe: 'updatedAt', supprimeLe: 'deletedAt'
} as const;

const expr: Shape = { self: () => EXPRESSION };
const exprs = list(expr);
/** A text in an expression is the id of a field: it never changes. */
const EXPRESSION: Shape = {
	fields: {
		somme: ['sum', exprs], produit: ['product', exprs], oppose: ['negate', expr], difference: ['difference', exprs],
		absolu: ['absolute', expr], min: ['min', exprs], max: ['max', exprs], quotient: ['quotient', exprs],
		parManche: 'perRound', numeroManche: 'roundNumber', nombreJoueurs: 'playerCount', total: 'total',
		siVide: ['ifEmpty', exprs], si: ['if', expr], alors: ['then', expr], sinon: ['else', expr],
		table: ['table', { fields: { valeur: ['value', expr], points: 'points' } }],
		paliers: ['tiers', { fields: { valeur: ['value', expr], seuils: 'thresholds' } }],
		autres: ['others', { fields: { operation: ['operation', words(COMPARISONS)], valeur: ['value', expr] } }],
		compare: ['compare', exprs], et: ['and', exprs], ou: ['or', exprs], non: ['not', expr]
	}
};
const FIELD: Shape = {
	fields: {
		id: 'id', type: ['type', words(FIELD_TYPES)], libelle: 'label', unite: 'unit', aide: 'help', section: 'section',
		portee: ['scope', words(SCOPES)], facultatif: 'optional', min: 'min', max: 'max', raccourcis: 'shortcuts',
		valeurs: 'values', points: 'points', exclusive: 'exclusive',
		options: ['options', list({ fields: { valeur: 'value', libelle: 'label' } })]
	}
};
const EDITOR: Shape = {
	fields: {
		ambiance: ['theme', words(THEME_NAMES)], nom: 'name', min: 'min', max: 'max', mode: ['mode', words(MODES)],
		manches: 'rounds', gagnant: ['winner', words(DIRECTIONS)], seuil: 'threshold',
		departage: ['tieBreak', { fields: { categorie: 'category', sens: ['direction', words(DIRECTIONS)] } }],
		categories: ['categories', list({
			fields: {
				id: 'id', nom: 'name', type: ['type', words(CATEGORY_TYPES)], points: 'points', negatif: 'negative',
				finDePartie: 'endOfMatch'
			}
		})]
	}
};
export const SHEET_SHAPE: Shape = {
	fields: {
		format: 'format', id: 'id', version: 'version', nom: 'name', motsCles: 'keywords',
		symbole: ['symbol', words(SYMBOL_NAMES)], ambiance: ['theme', words(THEME_NAMES)],
		joueurs: ['players', { fields: { min: 'min', max: 'max' } }], mode: ['mode', words(MODES)],
		manches: 'rounds', nomManche: 'roundName', seuilFin: 'endThreshold', gagnant: ['winner', words(DIRECTIONS)],
		victoires: ['victories', list({ fields: { libelle: 'label', valeur: ['value', expr] } })],
		departage: ['tieBreaks', list({
			fields: { libelle: 'label', valeur: ['value', expr], sens: ['direction', words(DIRECTIONS)] }
		})],
		champs: ['fields', list(FIELD)],
		calculs: ['computations', list({
			fields: { id: 'id', libelle: 'label', valeur: ['value', expr], portee: ['scope', words(SCOPES)] }
		})],
		score: ['score', expr], final: ['final', expr],
		source: ['source', { fields: { titre: 'title', url: 'url', consulteLe: 'checkedOn', remarque: 'note' } }],
		remarques: 'notes', createur: ['editor', EDITOR]
	}
};
const PARTICIPANTS = list({
	fields: {
		id: 'id', nom: 'name', couleur: ['color', words(COLOR_NAMES)], symbole: ['symbol', words(SYMBOL_NAMES)],
		joueurs: ['players', list({ fields: { id: 'id', nom: 'name' } })], retire: 'removed'
	}
});
/** The properties of a match that the log can change. */
const PROPERTIES = {
	participants: 'participants', manches: 'rounds', note: 'note', statut: 'status', termineeLe: 'finishedAt', partage: 'share'
} as const;
const change = (value?: Shape): Shape => ({
	fields: {
		c: ['c', words(PROPERTIES)],
		avant: value ? ['before', value] : 'before',
		apres: value ? ['after', value] : 'after'
	}
});
const LOG = list({
	fields: {
		id: 'id', t: 't', libelle: 'label',
		changements: ['changes', list({
			by: 'c', words: PROPERTIES, otherwise: change(),
			cases: { participants: change(PARTICIPANTS), statut: change(words(STATUSES)) }
		})]
	}
});

export const DOCUMENT_SHAPES = {
	joueur: {
		fields: { ...DOCUMENT, nom: 'name', couleur: ['color', words(COLOR_NAMES)], symbole: ['symbol', words(SYMBOL_NAMES)] }
	},
	feuille: { fields: { ...DOCUMENT, feuille: ['sheet', SHEET_SHAPE] } },
	partie: {
		fields: {
			...DOCUMENT, format: 'format', feuille: ['sheet', SHEET_SHAPE], participants: ['participants', PARTICIPANTS],
			manches: 'rounds', saisies: ['entries', { record: { fields: { v: 'v', t: 't', o: 'o' } } }], note: 'note',
			statut: ['status', words(STATUSES)], termineeLe: 'finishedAt', dates: ['dates', { fields: PROPERTIES }],
			journal: ['log', LOG], refaire: ['redo', LOG],
			position: ['position', {
				fields: { vue: ['view', words(VIEWS)], participant: 'participant', manche: 'round' }
			}]
		}
	}
} as const satisfies Record<keyof typeof DOCUMENT_TYPES, Shape>;

/** What the server says about linked players, kept with the settings. */
export const LINKS_SHAPE: Shape = {
	fields: {
		identifiant: 'identifier', moi: 'me', proches: ['relatives', { list: { fields: { id: 'id', nom: 'name' } } }],
		fiches: ['cards', { record: { fields: { compte: 'account', avec: 'with' } } }], alias: 'alias',
		demandes: ['requests', { list: { fields: { id: 'id', relier: 'link', de: 'from' } } }]
	}
};
