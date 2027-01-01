import { catalogue } from '#lib/generated/catalogue.ts';

/** Link to the rules on video. Nothing for a free sheet or one made by the user: it has no rules to show. */
export function videoOf(game: { id: string; name: string }, chosen?: string) {
	if (game.id.startsWith('feuille-libre') || !catalogue.some((j) => j.id === game.id)) return null;
	return {
		selected: Boolean(chosen),
		url: chosen
			? `https://www.youtube.com/watch?v=${chosen}`
			: `https://www.youtube.com/results?${new URLSearchParams({ search_query: `règles du jeu de société ${game.name}` })}`
	};
}
