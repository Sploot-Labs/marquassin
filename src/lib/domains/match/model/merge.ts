import { latest, mergeDocument } from '#lib/shared/model/merge.ts';
import type { Entry, LogEntry, Match, Property } from './match.ts';
import { MAX_LOG } from './play.ts';

function mergeLogs(a: LogEntry[], b: LogEntry[]): LogEntry[] {
	const byId = new Map(a.map((x) => [x.id, x]));
	for (const x of b) {
		const already = byId.get(x.id);
		byId.set(x.id, already ? latest(already, already.t, x, x.t) : x);
	}
	return [...byId.values()]
		.sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : 1))
		.slice(-MAX_LOG);
}
const PROPERTIES: Property[] = [
	'participants',
	'manches',
	'note',
	'statut',
	'termineeLe',
	'partage'
];

/**
 * Merges two copies of a match, cell by cell. The operation is commutative and idempotent: the
 * order of synchronisation does not change the result.
 */
export function mergeMatch(a: Match, b: Match): Match {
	if (a.supprimeLe || b.supprimeLe) return mergeDocument(a, b);
	const recent = latest(a, a.modifieLe, b, b.modifieLe);
	const entries: Record<string, Entry> = { ...a.saisies };
	for (const [k, sb] of Object.entries(b.saisies)) {
		const sa = entries[k];
		entries[k] = sa ? latest(sa, sa.t, sb, sb.t) : sb;
	}
	const merged: Match = { ...recent, saisies: entries, dates: {} };
	for (const p of PROPERTIES) {
		const ta = a.dates[p] ?? 0;
		const tb = b.dates[p] ?? 0;
		Object.assign(merged, { [p]: latest(a[p], ta, b[p], tb) });
		if (ta || tb) merged.dates[p] = Math.max(ta, tb);
	}

	/*
	 * If one copy extends the other, its history is authoritative, undone actions included.
	 * Otherwise the two devices diverged: the logs are merged.
	 */
	const old = recent === a ? b : a;
	const known = new Set([...recent.journal, ...recent.refaire].map((x) => x.id));
	if (!old.journal.every((x) => known.has(x.id))) {
		merged.journal = mergeLogs(a.journal, b.journal);
		merged.refaire = [];
	}
	return merged;
}
