import type { BaseDocument } from '#lib/shared/model/document.ts';

export interface Player extends BaseDocument {
	nom: string;
	couleur: string;
	symbole: string;
}
