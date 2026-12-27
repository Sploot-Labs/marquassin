import { catalogue } from './jeux/catalogue.ts';
import videos from './videos.json' with { type: 'json' };

/** Lien vers les règles en vidéo. Rien pour une feuille libre ou créée par l'utilisateur : elle n'a pas de règles à montrer. */
export function videoDe(jeu: { id: string; nom: string }, choisies: Record<string, string> = videos) {
	if (jeu.id.startsWith('feuille-libre') || !catalogue.some((j) => j.id === jeu.id)) return null;
	const choisie = Object.hasOwn(choisies, jeu.id);
	return {
		choisie,
		url: choisie
			? `https://www.youtube.com/watch?v=${choisies[jeu.id]}`
			: `https://www.youtube.com/results?${new URLSearchParams({ search_query: `règles du jeu de société ${jeu.nom}` })}`
	};
}
