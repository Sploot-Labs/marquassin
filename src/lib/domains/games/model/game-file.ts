import type { Look } from './look.ts';
import type { Sheet } from './sheet.ts';

/** Outer dimensions of the box, in millimetres, longest first. */
export interface Box {
	mm: number[] | null;
	/** False: to be measured by oneself. */
	certain: boolean;
}
/** What `npm run games` gathers for each game in src/lib/generated/games. A free sheet has neither look nor box. */
export interface GameFile {
	sheet: Sheet;
	look?: Look;
	box?: Box;
	/** Colours of the box, as CSS declarations. */
	colors?: string;
}
