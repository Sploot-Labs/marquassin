/** Random draws. Nothing is displayed here: the result is known before any animation. */

/** Integer from 0 to n - 1, with equal chances: values that would favour the first ones are rejected. */
export function integer(count: number): number {
	const limit = Math.floor(2 ** 32 / count) * count;
	const buffer = new Uint32Array(1);
	do crypto.getRandomValues(buffer);
	while (buffer[0]! >= limit);
	return buffer[0]! % count;
}

export function shuffle<T>(list: readonly T[]): T[] {
	const l = [...list];
	for (let i = l.length - 1; i > 0; i--) {
		const j = integer(i + 1);
		[l[i], l[j]] = [l[j]!, l[i]!];
	}
	return l;
}

/** The group of each person. Sizes differ by one person at most. */
export function split(people: number, groups: number): number[] {
	return shuffle(Array.from({ length: people }, (_, i) => i % groups));
}

/** The turn starts at place i, the others follow in the same order. */
export const startWith = <T>(list: readonly T[], i: number): T[] => [...list.slice(i), ...list.slice(0, i)];

/** Duration of the winner's race, in seconds. */
export const DURATION = 11;
/** Gap between the first and the last, at most. */
const SPREAD = 1.8;
/** Strength of the accelerations. Beyond 0.06, a runner could go backwards. */
const SURGE = 0.045;

/** Places are shares of the track, from 0 at the start to 1 at the finish. */
export interface Runner {
	finish: number;
	frequency: number;
	phase: number;
	mud: number[];
	acorns: number[];
	obstacles: { x: number; kind: number }[];
}
export interface Scenario {
	winner: number;
	runners: Runner[];
}

export function progressAt(c: Pick<Runner, 'finish' | 'frequency' | 'phase'>, t: number): number {
	const u = Math.min(1, Math.max(0, t / c.finish));
	return u + SURGE * Math.sin(Math.PI * u) * Math.sin(2 * Math.PI * c.frequency * u + c.phase);
}

const randomBetween = (a: number, b: number) => a + Math.random() * (b - a);

/** Draws the winner, then writes a race where they cross the line first. */
export function drawRace(count: number): Scenario {
	const winner = integer(count);
	const others = shuffle(Array.from({ length: count }, (_, i) => i).filter((i) => i !== winner));
	const finishes: number[] = [];
	finishes[winner] = DURATION;
	const distance = Math.min(0.32, SPREAD / Math.max(1, count - 1));
	others.forEach((i, rank) => (finishes[i] = DURATION + distance * (rank + 1)));

	const runners = finishes.map((finish): Runner => {
		const pace = { finish, frequency: randomBetween(1.4, 2.4), phase: randomBetween(0, 2 * Math.PI) };
		const placeAt = (u: number) => progressAt(pace, u * finish);
		const speedAt = (u: number) => (placeAt(u + 0.004) - placeAt(u - 0.004)) / 0.008;
		const mud: number[] = [];
		const acorns: number[] = [];
		/* Mud explains a slowdown, an acorn an acceleration. */
		for (let u = 0.08; u < 0.93; u += 0.01) {
			const [before, here, after] = [speedAt(u - 0.01), speedAt(u), speedAt(u + 0.01)];
			if (here < 0.72 && here <= before && here < after) mud.push(placeAt(u - 0.035));
			if (here > 1.28 && here >= before && here > after) acorns.push(placeAt(u - 0.045));
		}
		const obstacles: Runner['obstacles'] = [];
		for (let x = randomBetween(0.08, 0.13); x < 0.93; x += randomBetween(0.085, 0.14))
			if (![...mud, ...acorns].some((y) => Math.abs(y - x) < 0.055)) obstacles.push({ x, kind: integer(3) });
		return { ...pace, mud, acorns, obstacles };
	});
	return { winner, runners };
}
