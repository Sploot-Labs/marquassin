import { asset } from '$app/paths';

interface Visuel {
	/** Largeur et hauteur du logo, `null` sans logo. */
	logo: [number, number] | null;
	/** Le logo se lit sur un fond sombre. */
	clair: boolean;
	/** Exigé par la licence de l'image. */
	credit?: { texte: string; url: string };
}
/*
 * Le pack d'images est facultatif et n'est pas dans l'application : le serveur le sert depuis
 * le dossier VISUELS. Son script, lu avant la page, pose cette liste, et preparer.js en tire les fonds. Sans pack, elle est vide
 * et chaque jeu garde son emblème.
 */
const visuels = (globalThis as { visuels?: Record<string, Visuel> }).visuels ?? {};
const dossier = () => asset('visuels/visuels.js').replace(/visuels\.js$/, '');

const connu = (jeu: string) => (Object.hasOwn(visuels, jeu) ? visuels[jeu] : undefined);

/** Logo et vignette du jeu, ou rien : le site dessine alors son emblème. */
export function visuelDe(jeu: string) {
	const v = connu(jeu);
	if (!v) return null;
	const image = (sorte: string) => `${dossier()}${jeu}-${sorte}.webp`;
	return {
		vignette: image('vignette'),
		couverture: image('couverture'),
		credit: v.credit,
		logo: v.logo ? { src: image('logo'), largeur: v.logo[0], hauteur: v.logo[1], clair: v.clair } : null
	};
}

/** Illustration de la boîte, pour le bandeau des feuilles imprimées. */
export const fondDe = (jeu: string): string | undefined => (connu(jeu) ? `${dossier()}${jeu}-fond.webp` : undefined);

/** Les feuilles libres n'ont pas de boîte : leur couverture est dessinée pour elles et fait partie de l'application. */
const libres: Record<string, string> = {
	'feuille-libre': asset('couvertures/feuille-libre.svg'),
	'feuille-libre-bas': asset('couvertures/feuille-libre-bas.svg'),
	'feuille-libre-equipes': asset('couvertures/feuille-libre-equipes.svg')
};
export const couvertureLibre = (jeu: string): string | undefined => (Object.hasOwn(libres, jeu) ? libres[jeu] : undefined);

/** Prévient si une image manque, hors ligne par exemple. Pas d'attribut onerror : la politique de sécurité le refuse. */
export const siAbsente = (faire: () => void) => (img: HTMLImageElement) => {
	img.addEventListener('error', faire);
	if (img.complete && !img.naturalWidth) {
		/* Une image différée peut n'être que pas encore demandée : la redemander dira si elle manque. */
		if (img.loading === 'lazy') img.src = img.src;
		else faire();
	}
	return () => img.removeEventListener('error', faire);
};
