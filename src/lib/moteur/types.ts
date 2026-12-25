/** Types partagés par le site, le serveur et les outils. Aucune dépendance. */

export const FORMAT_FEUILLE = 1;
export const FORMAT_PARTIE = 1;

/**
 * Expression de calcul. Un nombre est une constante, un texte est l'identifiant
 * d'un champ ou d'un calcul déclaré plus haut dans la feuille.
 */
export type Expr =
	| number
	| string
	| { somme: Expr[] }
	| { produit: Expr[] }
	| { oppose: Expr }
	| { difference: [Expr, Expr] }
	| { absolu: Expr }
	| { min: Expr[] }
	| { max: Expr[] }
	/** Division entière, arrondie vers le bas. */
	| { quotient: [Expr, Expr] }
	/** Une valeur par manche ; la dernière sert aux manches suivantes. */
	| { parManche: number[] }
	| { numeroManche: true }
	| { nombreJoueurs: true }
	/** Total des manches, utilisable en fin de partie seulement. */
	| { total: true }
	| { siVide: [Expr, Expr] }
	| { si: Condition; alors: Expr; sinon: Expr }
	/** Points lus dans une liste, à l'indice donné par `valeur`. */
	| { table: { valeur: Expr; points: number[] } }
	/** Points du plus haut palier atteint. */
	| { paliers: { valeur: Expr; seuils: [number, number][] } }
	/** Comparaison avec les autres participants, dans la même manche. */
	| { autres: { operation: 'min' | 'max' | 'somme'; valeur: Expr } };

export type Condition =
	| { compare: [Expr, '=' | '!=' | '<' | '<=' | '>' | '>=', Expr] }
	| { et: Condition[] }
	| { ou: Condition[] }
	| { non: Condition };

interface ChampBase {
	id: string;
	libelle: string;
	/** Forme utilisée dans les étiquettes : « Ajouter une spirale à Zoé ». */
	unite?: string;
	aide?: string;
	section?: string;
	/** « partie » : saisi une seule fois, à la fin. */
	portee?: 'manche' | 'partie';
	/** Une case vide ne rend pas la manche incomplète. */
	facultatif?: boolean;
}
export interface ChampNombre extends ChampBase {
	type: 'nombre';
	min?: number;
	max?: number;
	/** Valeurs ajoutées d'un geste. */
	raccourcis?: number[];
}
export interface ChampCompteur extends ChampBase {
	type: 'compteur';
	min?: number;
	max?: number;
	/** Valeurs permises, dans l'ordre. */
	valeurs?: number[];
}
export interface ChampCases extends ChampBase {
	type: 'cases';
	valeurs: number[];
}
export interface ChampCase extends ChampBase {
	type: 'case';
	points: number;
	/** Un seul participant peut la cocher par manche. */
	exclusive?: boolean;
}
export interface ChampChoix extends ChampBase {
	type: 'choix';
	options: { valeur: number; libelle?: string }[];
}
export type Champ = ChampNombre | ChampCompteur | ChampCases | ChampCase | ChampChoix;

export interface Calcul {
	id: string;
	libelle: string;
	valeur: Expr;
	portee?: 'manche' | 'partie';
}

export interface Source {
	titre: string;
	url?: string;
	consulteLe: string;
	remarque?: string;
}

/** Réglages d'origine d'une feuille faite dans le créateur, pour la rouvrir. */
export interface ModeleCreateur {
	ambiance?: string;
	nom: string;
	min: number;
	max: number;
	mode: ModeJeu;
	manches: number | null;
	gagnant: Sens;
	seuil: number | null;
	departage: { categorie: string; sens: Sens } | null;
	categories: ModeleCategorie[];
}
export interface ModeleCategorie {
	id: string;
	nom: string;
	type: 'nombre' | 'compteur' | 'bonus';
	/** Multiplicateur, ou points du bonus. */
	points: number;
	negatif: boolean;
	finDePartie: boolean;
}

export type Sens = 'plus-haut' | 'plus-bas';
export type ModeJeu = 'individuel' | 'equipes' | 'cooperatif';

export interface Feuille {
	format: number;
	id: string;
	version: number;
	nom: string;
	motsCles?: string[];
	symbole: string;
	/** Habillage, parmi ceux de lib/ambiances.json. Un nom inconnu rend la table neutre. */
	ambiance?: string;
	joueurs: { min: number; max: number };
	mode: ModeJeu;
	/** `null` : nombre de manches libre. */
	manches: number | null;
	nomManche?: string;
	/** Total qui met fin à la partie quand quelqu'un l'atteint. */
	seuilFin?: number;
	gagnant: Sens;
	/** Victoires qui passent devant le total : finale gagnée, suprématie. Désigne qui a une valeur positive. */
	victoires?: { libelle: string; valeur: Expr }[];
	departage?: { libelle: string; valeur: Expr; sens: Sens }[];
	champs: Champ[];
	calculs?: Calcul[];
	score: Expr;
	/** Points ajoutés une fois au total des manches. */
	final?: Expr;
	source?: Source;
	remarques?: string[];
	createur?: ModeleCreateur;
}

export type Partage =
	| { type: 'appareil' }
	| { type: 'compte'; id: string }
	| { type: 'groupe'; id: string };

interface Document {
	id: string;
	partage: Partage;
	creeLe: number;
	modifieLe: number;
	supprimeLe?: number;
}

export interface Joueur extends Document {
	nom: string;
	couleur: string;
	symbole: string;
}

export interface FeuillePerso extends Document {
	feuille: Feuille;
}

export interface Participant {
	id: string;
	nom: string;
	couleur: string;
	symbole: string;
	/** Un seul joueur, sauf en équipe ou en coopération. */
	joueurs: { id: string; nom: string }[];
	retire?: boolean;
}

export type Valeur = number | number[] | boolean;
export interface Saisie {
	/** `null` : case effacée, donc vide. */
	v: Valeur | null;
	/** Date de la saisie. */
	t: number;
	/** Origine. */
	o?: 'photo';
}

export type Statut = 'en-cours' | 'terminee';

export interface Changement {
	/** `s:<clé de saisie>` ou le nom d'une propriété de la partie. */
	c: string;
	avant: unknown;
	apres: unknown;
}
export interface ActionJournal {
	id: string;
	t: number;
	libelle: string;
	changements: Changement[];
}

export interface Partie extends Document {
	format: number;
	feuille: Feuille;
	participants: Participant[];
	/** Nombre de manches ouvertes. */
	manches: number;
	saisies: Record<string, Saisie>;
	note: string;
	statut: Statut;
	termineeLe: number | null;
	/** Dates de modification des propriétés simples, pour la fusion. */
	dates: Partial<Record<Propriete, number>>;
	journal: ActionJournal[];
	refaire: ActionJournal[];
	position: Position;
}
export type Propriete = 'participants' | 'manches' | 'note' | 'statut' | 'termineeLe' | 'partage';
export interface Position {
	vue: 'saisie' | 'tableau';
	participant: string;
	/** Indice de manche, ou `F` pour la fin de partie. */
	manche: number | 'F';
}

export interface Documents {
	partie: Partie;
	joueur: Joueur;
	feuille: FeuillePerso;
}
export type TypeDocument = keyof Documents;
