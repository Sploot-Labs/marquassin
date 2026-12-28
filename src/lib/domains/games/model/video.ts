import { catalogue } from '#lib/jeux/catalogue.ts';
import videos from '#lib/videos.json' with { type: 'json' };

/** Link to the rules on video. Nothing for a free sheet or one made by the user: it has no rules to show. */
export function videoOf(game: { id: string; nom: string }, chosen: Record<string, string> = videos) {
	if (game.id.startsWith('feuille-libre') || !catalogue.some((j) => j.id === game.id)) return null;
	const selected = Object.hasOwn(chosen, game.id);
	return {
		selected,
		url: selected
			? `https://www.youtube.com/watch?v=${chosen[game.id]}`
			: `https://www.youtube.com/results?${new URLSearchParams({ search_query: `règles du jeu de société ${game.nom}` })}`
	};
}
