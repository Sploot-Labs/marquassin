/** What the server says about linked players, at each synchronisation. */
export interface Links {
	/** To dictate to a friend, for example Léa#2075. */
	identifier: string;
	/** My player in my own list. */
	me: string | null;
	relatives: { id: string; name: string }[];
	/** My players linked to an account, or shared with others. */
	cards: Record<string, { account: string | null; with: string[] }>;
	/** From players of other lists to mine. */
	alias: Record<string, string>;
	requests: { id: string; from: string; link: boolean }[];
}
