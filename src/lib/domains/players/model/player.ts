import type { BaseDocument } from '#lib/shared/model/document.ts';

export interface Player extends BaseDocument {
	name: string;
	color: string;
	symbol: string;
}
