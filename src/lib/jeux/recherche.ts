import type { EntreeCatalogue } from './index.ts';

export function normaliser(texte: string): string {
	return texte
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(/[^a-z0-9]+/gi, ' ')
		.trim()
		.toLowerCase();
}

/** Nombre de lettres à changer, ajouter, retirer ou permuter pour passer de `a` à `b`. */
function ecart(a: string, b: string): number {
	let avant: number[] = [];
	let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const suite = [i];
		for (let j = 1; j <= b.length; j++) {
			const pareil = a[i - 1] === b[j - 1] ? 0 : 1;
			let n = Math.min(ligne[j]! + 1, suite[j - 1]! + 1, ligne[j - 1]! + pareil);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, avant[j - 2]! + 1);
			suite.push(n);
		}
		[avant, ligne] = [ligne, suite];
	}
	return ligne[b.length]!;
}
const fautes = (mot: string) => (mot.length < 4 ? 0 : mot.length < 8 ? 1 : 2);
const proche = (a: string, b: string) => Math.abs(a.length - b.length) <= fautes(a) && ecart(a, b) <= fautes(a);

const debute = (texte: string, mot: string) => ` ${texte}`.includes(` ${mot}`);

/** Plus le nombre est petit, plus le jeu répond à la recherche. `null` : il n'y répond pas. */
function rang(j: EntreeCatalogue, q: string, mots: string[]): number | null {
	const nom = normaliser(j.nom);
	if (nom === q) return 0;
	if (nom.startsWith(q)) return 1;
	const cles = j.motsCles.map(normaliser);
	let total = 2;
	for (const mot of mots) {
		const place = ` ${nom}`.indexOf(` ${mot}`);
		if (place >= 0) {
			/* Plus le mot arrive tôt dans le nom, mieux c'est : « aventurier » vise Les Aventuriers du Rail avant Clank!. */
			total += place / 1000;
			continue;
		}
		const cle = cles.findIndex((c) => debute(c, mot));
		if (cle >= 0) total += 1 + cle / 100;
		/* « uno » ne doit pas trouver « Bruno », ni « rami » « pyramide » : au milieu d'un mot, il en faut plus. */
		else if (mot.length > 4 && [nom, ...cles].some((c) => c.includes(mot))) total += 10;
		else return null;
	}
	return total;
}

/** Les jeux qui répondent, le plus proche d'abord. Les fautes de frappe ne servent que si rien d'autre ne répond. */
export function chercher<J extends EntreeCatalogue>(jeux: J[], recherche: string): J[] {
	const q = normaliser(recherche);
	if (!q) return jeux;
	const mots = q.split(' ');
	const trouves = jeux.flatMap((j) => {
		const r = rang(j, q, mots);
		return r === null ? [] : [{ j, r }];
	});
	if (trouves.length) return trouves.sort((a, b) => a.r - b.r).map((x) => x.j);
	const colle = q.replaceAll(' ', '');
	const approche = (texte: string) => {
		const connus = texte.split(' ');
		return proche(colle, texte.replaceAll(' ', '')) || mots.every((m) => connus.some((c) => c === m || proche(m, c)));
	};
	const parNom = jeux.filter((j) => approche(normaliser(j.nom)));
	/* Un nom proche écarte les mots-clés proches : « pixis » vise Pixies, pas un jeu de Pixie Games. */
	return parNom.length ? parNom : jeux.filter((j) => approche(normaliser([j.nom, ...j.motsCles].join(' '))));
}
