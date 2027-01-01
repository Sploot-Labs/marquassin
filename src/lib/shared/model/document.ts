export type Share =
	| { type: 'appareil' }
	| { type: 'compte'; id: string }
	| { type: 'groupe'; id: string };

export interface BaseDocument {
	id: string;
	partage: Share;
	creeLe: number;
	modifieLe: number;
	supprimeLe?: number;
}
