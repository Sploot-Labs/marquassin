let themeCount = 0;

/** Dresses the whole page, dialogs included. Returns what removes it, unless another screen took over. */
export function applyTheme(name: string, game?: string): () => void {
	const mine = ++themeCount;
	const page = document.documentElement.dataset;
	page.mood = name;
	if (game) page.game = game;
	else delete page.game;
	return () => {
		if (mine !== themeCount) return;
		delete page.mood;
		delete page.game;
	};
}
