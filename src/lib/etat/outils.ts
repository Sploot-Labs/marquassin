import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { app, messages } from './app.svelte.ts';
import { rejouer } from '../moteur/partie.ts';
import type { Feuille, Joueur, Partage, Partie } from '../moteur/types.ts';
import { chargerJeu } from '../jeux/index.ts';
import { SYMBOLES } from '../composants/Icone.svelte';

export const COULEURS = [
	'rouge',
	'bleu',
	'vert',
	'orange',
	'violet',
	'turquoise',
	'rose',
	'jaune',
	'brun',
	'gris'
];
const RANGS_SYMBOLES = ['triangle', 'rond', 'carre', 'etoile', 'losange', 'coeur', 'lune', 'goutte', 'trefle', 'eclair', 'croix', 'hexagone'].filter((s) => SYMBOLES.includes(s));
export { RANGS_SYMBOLES as SYMBOLES };

export const NOMS_SYMBOLES: Record<string, string> = {
	carre: 'carré', etoile: 'étoile', coeur: 'cœur', trefle: 'trèfle', eclair: 'éclair'
};

/** Couleur et symbole les moins utilisés, pour distinguer d'emblée les joueurs. */
export function apparence(existants: { couleur: string; symbole: string }[]) {
	const rare = (liste: string[], de: (j: { couleur: string; symbole: string }) => string) => {
		const n = (x: string) => existants.filter((j) => de(j) === x).length;
		return liste.reduce((a, b) => (n(b) < n(a) ? b : a));
	};
	return {
		couleur: rare(COULEURS, (j) => j.couleur),
		symbole: rare(RANGS_SYMBOLES, (j) => j.symbole)
	};
}

export async function chargerFeuille(id: string): Promise<Feuille | null> {
	const jeu = await chargerJeu(id);
	if (jeu) return jeu;
	return (await (await app.depot()).lire('feuille', id))?.feuille ?? null;
}

let pose = 0;
/** Habille toute la page, fenêtres comprises. Rend de quoi l'enlever, sauf si un autre écran a pris la suite. */
export function poserAmbiance(nom: string, jeu?: string): () => void {
	const moi = ++pose;
	const page = document.documentElement.dataset;
	page.ambiance = nom;
	if (jeu) page.jeu = jeu;
	else delete page.jeu;
	return () => {
		if (moi !== pose) return;
		delete page.ambiance;
		delete page.jeu;
	};
}

export async function lancer(partie: Partie) {
	const depot = await app.depot();
	await depot.enregistrer('partie', partie);
	void navigator.storage?.persist?.().catch(() => {});
	await goto(resolve(`/partie?id=${partie.id}`));
}

/** Un geste : même jeu, mêmes joueurs, dernière version de la feuille. */
export async function rejouerPartie(partie: Partie) {
	const feuille = (await chargerFeuille(partie.feuille.id).catch(() => null)) ?? partie.feuille;
	/* Depuis la partie d'un proche, la nouvelle est la mienne, avec mes joueurs. */
	let base = partie;
	if (app.compte && partie.partage.type === 'compte' && partie.partage.id !== app.compte.id) {
		const { traduire } = await import('./liens.ts');
		const noms = new Map((await (await app.depot()).lister('joueur')).map((j) => [j.id, j.nom]));
		base = { ...traduire(partie, app.liens?.alias ?? {}, noms), partage: { type: 'compte', id: app.compte.id } };
	}
	await lancer(rejouer(base, feuille));
}

export function nomPartage(p: Partage): string {
	if (p.type === 'appareil') return 'Cet appareil seulement';
	if (p.type === 'compte') {
		if (!p.id || !app.compte || p.id === app.compte.id) return 'Mon compte';
		const de = app.liens?.proches.find((x) => x.id === p.id)?.nom;
		return de ? `Saisie par ${de}` : "Saisie par quelqu'un d'autre";
	}
	return `Groupe ${app.groupe(p.id)?.nom ?? 'quitté'}`;
}

export function nouveauJoueur(nom: string, existants: Joueur[], id: string, partage: Partage): Joueur {
	const t = Date.now();
	return { id, nom, ...apparence(existants), partage, creeLe: t, modifieLe: t };
}

const jour = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
export const ecrireDate = (t: number) => jour.format(t);

export async function copier(
	texte: string,
	fait = 'Résumé copié.',
	refus = "La copie a été refusée par le navigateur. Utilisez l'export CSV ou l'impression."
) {
	try {
		await navigator.clipboard.writeText(texte);
		messages.dire(fait);
	} catch {
		messages.dire(refus);
	}
}

export function telecharger(nom: string, contenu: string, type: string) {
	const url = URL.createObjectURL(new Blob([contenu], { type }));
	const a = document.createElement('a');
	a.href = url;
	a.download = nom;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function nomFichier(partie: Partie): string {
	const nom = partie.feuille.nom
		.normalize('NFD')
		.replace(/[^a-z0-9]+/gi, '-')
		.toLowerCase();
	return `${nom}-${new Date(partie.creeLe).toISOString().slice(0, 10)}.csv`;
}
