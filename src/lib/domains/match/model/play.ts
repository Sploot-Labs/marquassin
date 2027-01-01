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
		partage: share,
		creeLe: now,
		modifieLe: now,
		feuille: structuredClone(sheet),
		participants: structuredClone(participants),
		manches: 1,
		saisies: {},
		note: '',
		statut: 'en-cours',
		termineeLe: null,
		dates: {},
		journal: [],
		refaire: [],
		position: { vue: 'saisie', participant: participants[0]?.id ?? '', manche: 0 }
	};
}

function setValue(match: Match, c: Change, value: unknown, t: number): Match {
	if (c.c.startsWith('s:')) {
		const k = c.c.slice(2);
		return { ...match, saisies: { ...match.saisies, [k]: { v: value as Value | null, t } } };
	}
	return {
		...match,
		[c.c]: value,
		dates: { ...match.dates, [c.c as Property]: t }
	};
}

/** A date always later than the last one, even if the clock goes back. */
function nextTime(match: Match, now: number): number {
	return Math.max(now, match.modifieLe + 1);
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
	const effective = changes.filter((c) => JSON.stringify(c.avant) !== JSON.stringify(c.apres));
	if (effective.length === 0) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of effective) next = setValue(next, c, c.apres, t);

	const last = match.journal.at(-1);
	let action: LogEntry = { id: merged ?? newId(), t, libelle: label, changements: effective };
	let log = match.journal;
	if (merged && last?.id === merged) {
		const combined = last.changements.map((c) => ({ ...c }));
		for (const c of effective) {
			const existing = combined.find((r) => r.c === c.c);
			if (existing) existing.apres = c.apres;
			else combined.push(c);
		}
		action = { ...action, changements: combined };
		log = log.slice(0, -1);
	}
	return {
		...next,
		modifieLe: t,
		journal: [...log, action].slice(-MAX_LOG),
		refaire: []
	};
}

export function undo(match: Match, now = Date.now()): Match {
	const action = match.journal.at(-1);
	if (!action) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of [...action.changements].reverse()) next = setValue(next, c, c.avant, t);
	return {
		...next,
		modifieLe: t,
		journal: match.journal.slice(0, -1),
		refaire: [...match.refaire, action]
	};
}

export function redo(match: Match, now = Date.now()): Match {
	const action = match.refaire.at(-1);
	if (!action) return match;
	const t = nextTime(match, now);
	let next = match;
	for (const c of action.changements) next = setValue(next, c, c.apres, t);
	return {
		...next,
		modifieLe: t,
		journal: [...match.journal, action],
		refaire: match.refaire.slice(0, -1)
	};
}

export function readEntry(
	match: Match,
	round: Round,
	participant: string,
	field: string
): Value | null {
	return match.saisies[entryKey(round, participant, field)]?.v ?? null;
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
	const field = match.feuille.champs.find((c) => c.id === fieldId);
	const participant = match.participants.find((p) => p.id === participantId);
	if (!field || !participant) return match;
	const k = entryKey(round, participantId, fieldId);
	const changes: Change[] = [
		{ c: `s:${k}`, avant: match.saisies[k]?.v ?? null, apres: value }
	];
	if (field.type === 'case' && field.exclusive && value === true)
		for (const other of match.participants) {
			const ka = entryKey(round, other.id, fieldId);
			if (other.id !== participantId && match.saisies[ka]?.v === true)
				changes.push({ c: `s:${ka}`, avant: true, apres: false });
		}
	const suffix = match.feuille.manches === 1 ? '' : `, ${roundName(match.feuille, round).toLowerCase()}`;
	return applyChanges(
		match,
		`${field.libelle} de ${participant.nom}${suffix}`,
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
	const changes = fieldsOf(match.feuille, round)
		.filter((c) => Object.hasOwn(values, c.id))
		.map((c) => {
			const k = entryKey(round, participantId, c.id);
			return { c: `s:${k}`, avant: match.saisies[k]?.v ?? null, apres: values[c.id]! };
		});
	const suffix = match.feuille.manches === 1 ? '' : `, ${roundName(match.feuille, round).toLowerCase()}`;
	const next = applyChanges(match, `Photo de ${participant.nom}${suffix}`, changes, undefined, now);
	if (next === match) return match;
	const entries = { ...next.saisies };
	for (const [k, s] of Object.entries(entries)) if (s !== match.saisies[k]) entries[k] = { ...s, o: 'photo' };
	return { ...next, saisies: entries };
}

export function canAddRound(match: Match): boolean {
	return match.manches < Math.min(match.feuille.manches ?? MAX_ROUNDS, MAX_ROUNDS);
}

export function addRound(match: Match, now = Date.now()): Match {
	if (!canAddRound(match)) return match;
	return applyChanges(
		match,
		`${roundName(match.feuille, match.manches)} ajoutée`,
		[{ c: 'manches', avant: match.manches, apres: match.manches + 1 }],
		undefined,
		now
	);
}

/** Removes the last round and empties its cells, all undone in one gesture. */
export function removeRound(match: Match, now = Date.now()): Match {
	if (match.manches <= 1) return match;
	const last = match.manches - 1;
	const changes: Change[] = [{ c: 'manches', avant: match.manches, apres: last }];
	for (const [k, s] of Object.entries(match.saisies))
		if (k.startsWith(`${last}|`) && s.v !== null)
			changes.push({ c: `s:${k}`, avant: s.v, apres: null });
	const next = applyChanges(
		match,
		`${roundName(match.feuille, last)} retirée`,
		changes,
		undefined,
		now
	);
	const round = next.position.manche;
	return typeof round === 'number' && round >= last
		? { ...next, position: { ...next.position, manche: last - 1 } }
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
		[{ c: 'participants', avant: match.participants, apres: participants }],
		undefined,
		now
	);
}

/** Puts a participant first in the turn order. The others follow in the order of the table, removed ones last. */
export function putFirst(match: Match, id: string, now = Date.now()): Match {
	const active = match.participants.filter((p) => !p.retire);
	const i = active.findIndex((p) => p.id === id);
	if (i < 0) return match;
	const order = i ? [...startWith(active, i), ...match.participants.filter((p) => p.retire)] : match.participants;
	const next = changeParticipants(match, order, `${active[i]!.nom} en tête du tour`, now);
	return { ...next, position: { ...next.position, participant: id } };
}

export function changeNote(match: Match, note: string, merged: string, t = Date.now()): Match {
	return applyChanges(match, 'Note', [{ c: 'note', avant: match.note, apres: note }], merged, t);
}

export function finishMatch(match: Match, now = Date.now()): Match {
	return applyChanges(
		match,
		'Fin de partie',
		[
			{ c: 'statut', avant: match.statut, apres: 'terminee' },
			{ c: 'termineeLe', avant: match.termineeLe, apres: now }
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
			{ c: 'statut', avant: match.statut, apres: 'en-cours' },
			{ c: 'termineeLe', avant: match.termineeLe, apres: null }
		],
		undefined,
		now
	);
}

export function changeShare(match: Match, share: Share, now = Date.now()): Match {
	const t = nextTime(match, now);
	return { ...match, partage: share, modifieLe: t, dates: { ...match.dates, partage: t } };
}

/** A new match with the same sheet and the same active participants. */
export function replayMatch(match: Match, sheet = match.feuille, now = Date.now()): Match {
	const active = match.participants.filter((p) => !p.retire);
	return createMatch(sheet, active, match.partage, now);
}

/**
 * The players of the most recent match, if the game allows them and if they all still exist.
 * Otherwise, those of the match before.
 */
export function lastTable(matches: Match[], known: string[], places: { min: number; max: number }): string[] {
	for (const p of matches.toSorted((a, b) => b.creeLe - a.creeLe)) {
		const ids = p.participants.filter((x) => !x.retire).flatMap((x) => x.joueurs.map((j) => j.id));
		if (new Set(ids).size === ids.length && ids.length >= places.min && ids.length <= places.max && ids.every((x) => known.includes(x))) return ids;
	}
	return [];
}

export type NextStep =
	| { type: 'aller'; participant: string; round: Round }
	| { type: 'nouvelle-manche'; participant: string }
	| { type: 'terminer' };

/** What the main button offers after the current entry. */
export function nextStep(match: Match, thresholdReached = false): NextStep {
	const active = match.participants.filter((p) => !p.retire);
	const { participant, manche: round } = match.position;
	const i = active.findIndex((p) => p.id === participant);
	const after = active[i + 1];
	if (after) return { type: 'aller', participant: after.id, round };
	const first = active[0]?.id ?? '';
	if (round === 'F') return { type: 'terminer' };
	if (round + 1 < match.manches)
		return { type: 'aller', participant: first, round: round + 1 };
	if (canAddRound(match) && !thresholdReached)
		return { type: 'nouvelle-manche', participant: first };
	if (fieldsOf(match.feuille, 'F').length > 0)
		return { type: 'aller', participant: first, round: 'F' };
	return { type: 'terminer' };
}

/** Replaces the players of another list with mine, with my first names. For reading, never for saving. */
export function renamePlayers(p: Match, alias: Record<string, string>, names: ReadonlyMap<string, string>): Match {
	if (!p.participants.some((x) => x.joueurs.some((j) => alias[j.id]))) return p;
	return {
		...p,
		participants: p.participants.map((x) => {
			const players = x.joueurs.map((j) => {
				const mine = alias[j.id];
				return mine ? { id: mine, nom: names.get(mine) ?? j.nom } : j;
			});
			const single = x.joueurs.length === 1 && x.nom === x.joueurs[0]!.nom;
			return { ...x, joueurs: players, nom: single ? players[0]!.nom : x.nom };
		})
	};
}

/** The rounds shown as tabs. With a known number of rounds, all have theirs, even those to come. */
export function allRounds(match: Match): Round[] {
	const count = Math.max(match.manches, match.feuille.manches ?? 0);
	const rounds: Round[] = Array.from({ length: count }, (_, i) => i);
	return hasFinalRound(match.feuille) ? [...rounds, 'F'] : rounds;
}

/** Moving on the screen is neither an action to undo nor a change to date. */
export function moveTo(match: Match, position: Partial<Position>): Match {
	return { ...match, position: { ...match.position, ...position } };
}

/** Adds the missing rounds up to this one, without going there. */
export function openRound(match: Match, round: Round): Match {
	let next = match;
	while (round !== 'F' && round >= next.manches && canAddRound(next)) next = addRound(next);
	return next;
}

export function addAndOpenRound(match: Match, participant = match.position.participant): Match {
	const next = addRound(match);
	return moveTo(next, { participant, manche: next.manches - 1 });
}

/** Goes to the cell that was just undone or redone, otherwise the change would go unnoticed. */
export function showChange(match: Match, action: LogEntry): Match {
	const cell = action.changements.find((x) => x.c.startsWith('s:'))?.c.slice(2).split('|');
	if (cell) {
		const round: Round = cell[0] === 'F' ? 'F' : Number(cell[0]);
		if (round === 'F' || round < match.manches) return moveTo(match, { participant: cell[1]!, manche: round });
	}
	const { manche: current } = match.position;
	return typeof current === 'number' && current >= match.manches ? moveTo(match, { manche: match.manches - 1 }) : match;
}
