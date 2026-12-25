import { visuels } from './emblemes.ts';

const adresses = import.meta.glob<string>('../visuels/*-{logo,vignette,couverture}.webp', { eager: true, query: '?url', import: 'default' });

/** Logo et vignette du jeu, ou rien : le site dessine alors son emblème. */
export function visuelDe(jeu: string) {
	const v = Object.hasOwn(visuels, jeu) ? visuels[jeu] : undefined;
	const vignette = adresses[`../visuels/${jeu}-vignette.webp`];
	if (!v || !vignette) return null;
	const src = adresses[`../visuels/${jeu}-logo.webp`];
	return {
		vignette,
		couverture: adresses[`../visuels/${jeu}-couverture.webp`],
		credit: v.credit,
		logo: src && v.logo ? { src, largeur: v.logo[0], hauteur: v.logo[1], clair: v.clair } : null
	};
}

const fonds = import.meta.glob<string>('../visuels/*-fond.webp', { eager: true, query: '?url', import: 'default' });
/** Illustration de la boîte, pour le bandeau des feuilles imprimées. */
export const fondDe = (jeu: string): string | undefined => fonds[`../visuels/${jeu}-fond.webp`];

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
