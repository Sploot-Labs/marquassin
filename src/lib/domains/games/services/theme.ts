let themeCount = 0;

/** Dresses the whole page, dialogs included. Returns what removes it, unless another screen took over. */
export function applyTheme(name: string, game?: string): () => void {
	const mine = ++themeCount;
	const page = document.documentElement.dataset;
	page.ambiance = name;
	if (game) page.jeu = game;
	else delete page.jeu;
	return () => {
		if (mine !== themeCount) return;
		delete page.ambiance;
		delete page.jeu;
	};
}
