import { startWith } from '#lib/domains/draw/model/draw.ts';
import { fieldsOf, hasFinalRound, roundName } from '#lib/domains/games/model/fields.ts';
import type { Round, Sheet, Value } from '#lib/domains/games/model/sheet.ts';
import type { Share } from '#lib/shared/model/document.ts';
import { newId } from '#lib/shared/model/id.ts';
import { type Change, type LogEntry, type Match, MATCH_FORMAT, type Participant, type Position, type Property } from './match.ts';
import { entryKey } from './scoring.ts';

export const MAX_LOG = 300;
export const MAX_ROUNDS = 100;

export function createMatch(
	sheet: Sheet,
	participants: Participant[],
	share: Share,
	now = Date.now()
): Match {
	return {
		id: newId(),
		format: MATCH_FORMAT,
		share,
		createdAt: now,
		updatedAt: now,
		sheet: structuredClone(sheet),
		participants: structuredClone(participants),
		rounds: 1,
		entries: {},
		note: '',
		status: 'in-progress',
		finishedAt: null,
		dates: {},
		log: [],
		redo: [],
		position: { view: 'entry', participant: participants[0]?.id ?? '', round: 0 }
	};
}

function setValue(match: Match, c: Change, value: unknown, t: number): Match {
	if (c.c.startsWith('s:')) {
		const k = c.c.slice(2);
		return { ...match, entries: { ...match.entries, [k]: { v: value as Value | null, t } } };
	}
	return {
		...match,
		[c.c]: value,
		dates: { ...match.dates, [c.c as Property]: t }
	};
}

/** A date always later than the last one, even if the clock goes back. */
function nextTime(match: Match, now: number): number {
	return Math.max(now, match.updatedAt + 1);
}

/**
 * Applies changes and records them in the log. Two actions with the same `merged` key become
 * one: typing « 1 » then « 12 » is undone in one gesture.
 */
export function applyChanges(
	match: Match,
	label: string,
	changes: Change[],
	merged?: string,
	now = Date.now()
): Match {
	const effective = changes.filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
	if (effective.length === 0) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of effective) next = setValue(next, c, c.after, t);

	const last = match.log.at(-1);
	let action: LogEntry = { id: merged ?? newId(), t, label, changes: effective };
	let log = match.log;
	if (merged && last?.id === merged) {
		const combined = last.changes.map((c) => ({ ...c }));
		for (const c of effective) {
			const existing = combined.find((r) => r.c === c.c);
			if (existing) existing.after = c.after;
			else combined.push(c);
		}
		action = { ...action, changes: combined };
		log = log.slice(0, -1);
	}
	return {
		...next,
		updatedAt: t,
		log: [...log, action].slice(-MAX_LOG),
		redo: []
	};
}

export function undo(match: Match, now = Date.now()): Match {
	const action = match.log.at(-1);
	if (!action) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of [...action.changes].reverse()) next = setValue(next, c, c.before, t);
	return {
		...next,
		updatedAt: t,
		log: match.log.slice(0, -1),
		redo: [...match.redo, action]
	};
}

export function redo(match: Match, now = Date.now()): Match {
	const action = match.redo.at(-1);
	if (!action) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of action.changes) next = setValue(next, c, c.after, t);
	return {
		...next,
		updatedAt: t,
		log: [...match.log, action],
		redo: match.redo.slice(0, -1)
	};
}

export function readEntry(
	match: Match,
	round: Round,
	participant: string,
	field: string
): Value | null {
	return match.entries[entryKey(round, participant, field)]?.v ?? null;
}

/** Enters a value, or empties the cell with `null`. */
export function enterValue(
	match: Match,
	round: Round,
	participantId: string,
	fieldId: string,
	value: Value | null,
	merged?: string,
	now = Date.now()
): Match {
	const field = match.sheet.fields.find((c) => c.id === fieldId);
	const participant = match.participants.find((p) => p.id === participantId);
	if (!field || !participant) return match;
	const k = entryKey(round, participantId, fieldId);
	const changes: Change[] = [
		{ c: `s:${k}`, before: match.entries[k]?.v ?? null, after: value }
	];
	if (field.type === 'check' && field.exclusive && value === true)
		for (const other of match.participants) {
			const ka = entryKey(round, other.id, fieldId);
			if (other.id !== participantId && match.entries[ka]?.v === true)
				changes.push({ c: `s:${ka}`, before: true, after: false });
		}
	const suffix = match.sheet.rounds === 1 ? '' : `, ${roundName(match.sheet, round).toLowerCase()}`;
	return applyChanges(
		match,
		`${field.label} de ${participant.name}${suffix}`,
		changes,
		merged,
		now
	);
}

/** Fills a round from a photo, in a single action. `null` empties the cell. */
export function enterPhoto(
	match: Match,
	round: Round,
	participantId: string,
	values: Record<string, Value | null>,
	now = Date.now()
): Match {
	const participant = match.participants.find((p) => p.id === participantId);
	if (!participant) return match;
	const changes = fieldsOf(match.sheet, round)
		.filter((c) => Object.hasOwn(values, c.id))
		.map((c) => {
			const k = entryKey(round, participantId, c.id);
			return { c: `s:${k}`, before: match.entries[k]?.v ?? null, after: values[c.id]! };
		});
	const suffix = match.sheet.rounds === 1 ? '' : `, ${roundName(match.sheet, round).toLowerCase()}`;
	const next = applyChanges(match, `Photo de ${participant.name}${suffix}`, changes, undefined, now);
	if (next === match) return match;
	const entries = { ...next.entries };
	for (const [k, s] of Object.entries(entries)) if (s !== match.entries[k]) entries[k] = { ...s, o: 'photo' };
	return { ...next, entries };
}

export function canAddRound(match: Match): boolean {
	return match.rounds < Math.min(match.sheet.rounds ?? MAX_ROUNDS, MAX_ROUNDS);
}

export function addRound(match: Match, now = Date.now()): Match {
	if (!canAddRound(match)) return match;
	return applyChanges(
		match,
		`${roundName(match.sheet, match.rounds)} ajoutée`,
		[{ c: 'rounds', before: match.rounds, after: match.rounds + 1 }],
		undefined,
		now
	);
}

/** Removes the last round and empties its cells, all undone in one gesture. */
export function removeRound(match: Match, now = Date.now()): Match {
	if (match.rounds <= 1) return match;
	const last = match.rounds - 1;
	const changes: Change[] = [{ c: 'rounds', before: match.rounds, after: last }];
	for (const [k, s] of Object.entries(match.entries))
		if (k.startsWith(`${last}|`) && s.v !== null)
			changes.push({ c: `s:${k}`, before: s.v, after: null });
	const next = applyChanges(
		match,
		`${roundName(match.sheet, last)} retirée`,
		changes,
		undefined,
		now
	);
	const round = next.position.round;
	return typeof round === 'number' && round >= last
		? { ...next, position: { ...next.position, round: last - 1 } }
		: next;
}

export function changeParticipants(
	match: Match,
	participants: Participant[],
	label: string,
	now = Date.now()
): Match {
	return applyChanges(
		match,
		label,
		[{ c: 'participants', before: match.participants, after: participants }],
		undefined,
		now
	);
}

/** Puts a participant first in the turn order. The others follow in the order of the table, removed ones last. */
export function putFirst(match: Match, id: string, now = Date.now()): Match {
	const active = match.participants.filter((p) => !p.removed);
	const i = active.findIndex((p) => p.id === id);
	if (i < 0) return match;
	const order = i ? [...startWith(active, i), ...match.participants.filter((p) => p.removed)] : match.participants;
	const next = changeParticipants(match, order, `${active[i]!.name} en tête du tour`, now);
	return { ...next, position: { ...next.position, participant: id } };
}

export function changeNote(match: Match, note: string, merged: string, t = Date.now()): Match {
	return applyChanges(match, 'Note', [{ c: 'note', before: match.note, after: note }], merged, t);
}

export function finishMatch(match: Match, now = Date.now()): Match {
	return applyChanges(
		match,
		'Fin de partie',
		[
			{ c: 'status', before: match.status, after: 'finished' },
			{ c: 'finishedAt', before: match.finishedAt, after: now }
		],
		undefined,
		now
	);
}

export function reopenMatch(match: Match, now = Date.now()): Match {
	return applyChanges(
		match,
		'Partie reprise',
		[
			{ c: 'status', before: match.status, after: 'in-progress' },
			{ c: 'finishedAt', before: match.finishedAt, after: null }
		],
		undefined,
		now
	);
}

export function changeShare(match: Match, share: Share, now = Date.now()): Match {
	const t = nextTime(match, now);
	return { ...match, share, updatedAt: t, dates: { ...match.dates, share: t } };
}

/** A new match with the same sheet and the same active participants. */
export function replayMatch(match: Match, sheet = match.sheet, now = Date.now()): Match {
	const active = match.participants.filter((p) => !p.removed);
	return createMatch(sheet, active, match.share, now);
}

/**
 * The players of the most recent match, if the game allows them and if they all still exist.
 * Otherwise, those of the match before.
 */
export function lastTable(matches: Match[], known: string[], places: { min: number; max: number }): string[] {
	for (const p of matches.toSorted((a, b) => b.createdAt - a.createdAt)) {
		const ids = p.participants.filter((x) => !x.removed).flatMap((x) => x.players.map((j) => j.id));
		if (new Set(ids).size === ids.length && ids.length >= places.min && ids.length <= places.max && ids.every((x) => known.includes(x))) return ids;
	}
	return [];
}

export type NextStep =
	| { type: 'go'; participant: string; round: Round }
	| { type: 'new-round'; participant: string }
	| { type: 'finish' };

/** What the main button offers after the current entry. */
export function nextStep(match: Match, thresholdReached = false): NextStep {
	const active = match.participants.filter((p) => !p.removed);
	const { participant, round } = match.position;
	const i = active.findIndex((p) => p.id === participant);
	const after = active[i + 1];
	if (after) return { type: 'go', participant: after.id, round };
	const first = active[0]?.id ?? '';
	if (round === 'F') return { type: 'finish' };
	if (round + 1 < match.rounds)
		return { type: 'go', participant: first, round: round + 1 };
	if (canAddRound(match) && !thresholdReached)
		return { type: 'new-round', participant: first };
	if (fieldsOf(match.sheet, 'F').length > 0)
		return { type: 'go', participant: first, round: 'F' };
	return { type: 'finish' };
}

/** Replaces the players of another list with mine, with my first names. For reading, never for saving. */
export function renamePlayers(p: Match, alias: Record<string, string>, names: ReadonlyMap<string, string>): Match {
	if (!p.participants.some((x) => x.players.some((j) => alias[j.id]))) return p;
	return {
		...p,
		participants: p.participants.map((x) => {
			const players = x.players.map((j) => {
				const mine = alias[j.id];
				return mine ? { id: mine, name: names.get(mine) ?? j.name } : j;
			});
			const single = x.players.length === 1 && x.name === x.players[0]!.name;
			return { ...x, players, name: single ? players[0]!.name : x.name };
		})
	};
}

/** The rounds shown as tabs. With a known number of rounds, all have theirs, even those to come. */
export function allRounds(match: Match): Round[] {
	const count = Math.max(match.rounds, match.sheet.rounds ?? 0);
	const rounds: Round[] = Array.from({ length: count }, (_, i) => i);
	return hasFinalRound(match.sheet) ? [...rounds, 'F'] : rounds;
}

/** Moving on the screen is neither an action to undo nor a change to date. */
export function moveTo(match: Match, position: Partial<Position>): Match {
	return { ...match, position: { ...match.position, ...position } };
}

/** Adds the missing rounds up to this one, without going there. */
export function openRound(match: Match, round: Round): Match {
	let next = match;
	while (round !== 'F' && round >= next.rounds && canAddRound(next)) next = addRound(next);
	return next;
}

export function addAndOpenRound(match: Match, participant = match.position.participant): Match {
	const next = addRound(match);
	return moveTo(next, { participant, round: next.rounds - 1 });
}

/** Goes to the cell that was just undone or redone, otherwise the change would go unnoticed. */
export function showChange(match: Match, action: LogEntry): Match {
	const cell = action.changes.find((x) => x.c.startsWith('s:'))?.c.slice(2).split('|');
	if (cell) {
		const round: Round = cell[0] === 'F' ? 'F' : Number(cell[0]);
		if (round === 'F' || round < match.rounds) return moveTo(match, { participant: cell[1]!, round });
	}
	const { round: current } = match.position;
	return typeof current === 'number' && current >= match.rounds ? moveTo(match, { round: match.rounds - 1 }) : match;
}
