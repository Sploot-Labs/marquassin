import { parse } from '#lib/shared/model/parse.ts';
import { document, identifier, name } from '#lib/shared/model/schema.ts';
import type { Player } from './player.ts';
import * as v from 'valibot';

export const playerSchema = v.strictObject({
	...document,
	nom: name(40),
	couleur: identifier,
	symbole: identifier
});
export const parsePlayer = (d: unknown) => parse<Player>(playerSchema, d);
