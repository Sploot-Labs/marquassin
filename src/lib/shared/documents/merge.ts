import type { Match } from '#lib/domains/match/model/match.ts';
import { mergeMatch } from '#lib/domains/match/model/merge.ts';
import { mergeDocument } from '../model/merge.ts';
import type { Documents, DocumentType } from './types.ts';

export function merge<T extends DocumentType>(
	type: T,
	a: Documents[T],
	b: Documents[T]
): Documents[T] {
	return (type === 'partie'
		? mergeMatch(a as Match, b as Match)
		: mergeDocument(a, b)) as Documents[T];
}
