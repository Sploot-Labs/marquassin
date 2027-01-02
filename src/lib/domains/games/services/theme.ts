import { localSetting } from '#lib/shared/storage/local.ts';
import { loadColors } from './catalog.ts';

let themeCount = 0;
let boxColors: CSSStyleSheet | undefined;

/** The colours of the box, for the whole page. preparer.js reads them again when a match is reloaded. */
function wearColors(game: string, colors: string) {
	/* An old browser without these functions keeps the colours of the theme. */
	if (!CSS.supports('color', 'light-dark(#000,#fff)') || !('adoptedStyleSheets' in document)) return;
	const rule = `${`[data-game='${game}']`.repeat(3)}{${colors}}`;
	if (!boxColors) document.adoptedStyleSheets = [...document.adoptedStyleSheets, (boxColors = new CSSStyleSheet())];
	boxColors.replaceSync(rule);
	localSetting('colors', rule);
}

/** Dresses the whole page, dialogs included. Returns what removes it, unless another screen took over. */
export function applyTheme(name: string, game?: string): () => void {
	const mine = ++themeCount;
	const page = document.documentElement.dataset;
	page.mood = name;
	if (game) page.game = game;
	else delete page.game;
	/* The screen has already read the file of the game: the colours are there before it is painted. */
	if (game)
		loadColors(game)
			.then((colors) => colors && mine === themeCount && wearColors(game, colors))
			.catch(console.error);
	return () => {
		if (mine !== themeCount) return;
		delete page.mood;
		delete page.game;
	};
}
