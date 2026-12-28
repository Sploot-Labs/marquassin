import type { Match } from '#lib/domains/match/model/match.ts';
import { migrateMatch } from '../documents/migrations.ts';
import type { Store } from './store.ts';

/*
 * IndexedDB writes later: leaving the page right after an entry can interrupt it. A copy
 * placed here at once covers that moment.
 */
const PREFIX = 'secours:';
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function draftStorage(): DraftStorage | null {
	try {
		return localStorage;
	} catch {
		return null;
	}
}

/** Places the copy. Returns what removes it, without touching a more recent copy. */
export function saveDraft(p: Match, storage = draftStorage()): () => void {
	const key = PREFIX + p.id;
	const text = JSON.stringify(p);
	try {
		storage?.setItem(key, text);
	} catch {
		/* No room left: the normal save follows anyway. */
	}
	return () => {
		try {
			if (storage?.getItem(key) === text) storage.removeItem(key);
		} catch {
			/* Nothing to remove. */
		}
	};
}

/** At startup, merges the copies left here with the saved matches. */
export async function restoreDrafts(store: Store, storage = draftStorage()): Promise<void> {
	if (!storage) return;
	const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((c) => c?.startsWith(PREFIX));
	for (const key of keys as string[]) {
		const text = storage.getItem(key);
		if (!text) continue;
		try {
			await store.save('partie', migrateMatch(JSON.parse(text)) as unknown as Match);
		} catch (error) {
			console.error('Copie de secours illisible', key, error);
			continue;
		}
		if (storage.getItem(key) === text) storage.removeItem(key);
	}
}
