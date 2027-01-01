import { asset } from '$app/paths';

/** As written in the pack, which is made outside this repository. */
interface Artwork {
	/** Width and height of the logo, `null` without a logo. */
	logo: [number, number] | null;
	/** The logo is read on a dark background. */
	clair: boolean;
	/** Required by the licence of the image. */
	credit?: { texte: string; url: string };
}
/*
 * The artwork pack is optional and is not in the app: the server serves it from the VISUALS
 * folder. Its script, read before the page, sets this list, and preparer.js gets the
 * backgrounds from it. Without a pack, it is empty and each game keeps its emblem.
 */
const artworks = (globalThis as { visuels?: Record<string, Artwork> }).visuels ?? {};
const folder = () => asset('visuels/visuels.js').replace(/visuels\.js$/, '');

const knownArtwork = (game: string) => (Object.hasOwn(artworks, game) ? artworks[game] : undefined);

/** Logo and thumbnail of the game, or nothing: the site then draws its emblem. */
export function artworkOf(game: string) {
	const v = knownArtwork(game);
	if (!v) return null;
	const image = (kind: string) => `${folder()}${game}-${kind}.webp`;
	return {
		thumbnail: image('vignette'),
		cover: image('couverture'),
		credit: v.credit && { text: v.credit.texte, url: v.credit.url },
		logo: v.logo ? { src: image('logo'), width: v.logo[0], height: v.logo[1], light: v.clair } : null
	};
}

/** Artwork of the box, for the banner of printed sheets. */
export const backgroundOf = (game: string): string | undefined => (knownArtwork(game) ? `${folder()}${game}-fond.webp` : undefined);

/** Free sheets have no box: their cover is drawn for them and is part of the app. */
const freeSheetCovers: Record<string, string> = {
	'feuille-libre': asset('couvertures/feuille-libre.svg'),
	'feuille-libre-bas': asset('couvertures/feuille-libre-bas.svg'),
	'feuille-libre-equipes': asset('couvertures/feuille-libre-equipes.svg')
};
export const freeSheetCover = (game: string): string | undefined => (Object.hasOwn(freeSheetCovers, game) ? freeSheetCovers[game] : undefined);

/** Tells if an image is missing, offline for example. No onerror attribute: the security policy refuses it. */
export const onImageMissing = (onMissing: () => void) => (img: HTMLImageElement) => {
	img.addEventListener('error', onMissing);
	if (img.complete && !img.naturalWidth) {
		/* A lazy image may just not have been requested yet: requesting it again will tell if it is missing. */
		if (img.loading === 'lazy') img.src = img.src;
		else onMissing();
	}
	return () => img.removeEventListener('error', onMissing);
};
