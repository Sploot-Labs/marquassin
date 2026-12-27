/** Tirages au sort. Rien n'est affiché ici : le résultat est connu avant toute animation. */

/** Entier de 0 à n - 1, à chances égales : les valeurs qui favoriseraient les premiers sont rejetées. */
export function entier(n: number): number {
	const limite = Math.floor(2 ** 32 / n) * n;
	const tampon = new Uint32Array(1);
	do crypto.getRandomValues(tampon);
	while (tampon[0]! >= limite);
	return tampon[0]! % n;
}

export function melanger<T>(liste: readonly T[]): T[] {
	const l = [...liste];
	for (let i = l.length - 1; i > 0; i--) {
		const j = entier(i + 1);
		[l[i], l[j]] = [l[j]!, l[i]!];
	}
	return l;
}

/** Le groupe de chaque personne. Les tailles diffèrent d'une personne au plus. */
export function repartir(personnes: number, groupes: number): number[] {
	return melanger(Array.from({ length: personnes }, (_, i) => i % groupes));
}

/** Le tour part de la place i, les autres suivent dans le même ordre. */
export const commencerPar = <T>(liste: readonly T[], i: number): T[] => [...liste.slice(i), ...liste.slice(0, i)];

/** Durée de la course du gagnant, en secondes. */
export const DUREE = 11;
/** Écart entre le premier et le dernier, au plus. */
const ETALEMENT = 1.8;
/** Force des accélérations. Au-delà de 0,06, un coureur pourrait reculer. */
const ELAN = 0.045;

/** Les places sont des parts de la piste, de 0 au départ à 1 à l'arrivée. */
export interface Coureur {
	arrivee: number;
	frequence: number;
	phase: number;
	boue: number[];
	glands: number[];
	obstacles: { x: number; sorte: number }[];
}
export interface Scenario {
	gagnant: number;
	coureurs: Coureur[];
}

export function avance(c: Pick<Coureur, 'arrivee' | 'frequence' | 'phase'>, t: number): number {
	const u = Math.min(1, Math.max(0, t / c.arrivee));
	return u + ELAN * Math.sin(Math.PI * u) * Math.sin(2 * Math.PI * c.frequence * u + c.phase);
}

const entre = (a: number, b: number) => a + Math.random() * (b - a);

/** Tire le gagnant, puis écrit une course où il franchit la ligne en premier. */
export function scenario(n: number): Scenario {
	const gagnant = entier(n);
	const suivants = melanger(Array.from({ length: n }, (_, i) => i).filter((i) => i !== gagnant));
	const arrivees: number[] = [];
	arrivees[gagnant] = DUREE;
	const ecart = Math.min(0.32, ETALEMENT / Math.max(1, n - 1));
	suivants.forEach((i, rang) => (arrivees[i] = DUREE + ecart * (rang + 1)));

	const coureurs = arrivees.map((arrivee): Coureur => {
		const allure = { arrivee, frequence: entre(1.4, 2.4), phase: entre(0, 2 * Math.PI) };
		const place = (u: number) => avance(allure, u * arrivee);
		const vitesse = (u: number) => (place(u + 0.004) - place(u - 0.004)) / 0.008;
		const boue: number[] = [];
		const glands: number[] = [];
		/* La boue explique un ralentissement, le gland une accélération. */
		for (let u = 0.08; u < 0.93; u += 0.01) {
			const [avant, ici, apres] = [vitesse(u - 0.01), vitesse(u), vitesse(u + 0.01)];
			if (ici < 0.72 && ici <= avant && ici < apres) boue.push(place(u - 0.035));
			if (ici > 1.28 && ici >= avant && ici > apres) glands.push(place(u - 0.045));
		}
		const obstacles: Coureur['obstacles'] = [];
		for (let x = entre(0.08, 0.13); x < 0.93; x += entre(0.085, 0.14))
			if (![...boue, ...glands].some((y) => Math.abs(y - x) < 0.055)) obstacles.push({ x, sorte: entier(3) });
		return { ...allure, boue, glands, obstacles };
	});
	return { gagnant, coureurs };
}
