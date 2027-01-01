import type { fieldLook } from '#lib/domains/games/model/look.ts';

export type FieldView = ReturnType<typeof fieldLook>;

/** A long help text goes below the line, over the whole width. */
export const isLong = (help?: string): boolean => (help?.length ?? 0) > 14;
