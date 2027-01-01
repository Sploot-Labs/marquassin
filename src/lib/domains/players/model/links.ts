/** What the server says about linked players, at each synchronisation. */
export interface Links {
	/** To dictate to a friend, for example Léa#2075. */
	identifiant: string;
	/** My player in my own list. */
	moi: string | null;
	proches: { id: string; nom: string }[];
	/** My players linked to an account, or shared with others. */
	fiches: Record<string, { compte: string | null; avec: string[] }>;
	/** From players of other lists to mine. */
	alias: Record<string, string>;
	demandes: { id: string; de: string; relier: boolean }[];
}
