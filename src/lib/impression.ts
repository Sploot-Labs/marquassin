/** Mise en page d'une feuille vierge qui se range dans la boîte du jeu. Toutes les longueurs sont en millimètres. */
import { aUneFinale, calculVisible, champsDe } from './moteur/calcul.ts';
import { nomManche } from './moteur/partie.ts';
import type { Calcul, Feuille } from './moteur/types.ts';

export interface Ligne {
	genre: 'titre' | 'champ' | 'calcul' | 'score' | 'total';
	libelle: string;
	/** Une case à cocher par colonne ; `null` quand la case s'écrit. */
	cocher?: boolean[];
	/** Petites cases au-dessus du score : annonce, plis, bonus. */
	parts?: number;
	/** Les lignes d'un même bloc restent sur la même page. */
	bloc: number;
}
export interface Contenu {
	/** En-têtes imprimés ; une chaîne vide laisse la place d'un nom. */
	colonnes: string[];
	/** Lignes répétées tant qu'il reste de la place, quand le nombre de manches est libre. */
	manche: ((n: number) => Ligne) | null;
	lignes: Ligne[];
	fin: Ligne[];
	notes: string[];
}
export interface Plan {
	/** Sens de la page A4. */
	page: [number, number];
	/** Taille d'une feuille dépliée. */
	taille: [number, number];
	/** Exemplaires côte à côte, puis l'un sous l'autre. */
	poses: [number, number];
	/** Panneaux une fois pliée, en largeur puis en hauteur. */
	plis: [number, number];
	coupe: boolean;
	marge: number;
	police: number;
	bandeau: number;
	noms: number;
	libelle: number;
	/** Recto, puis verso si besoin. */
	faces: { lignes: Ligne[]; hauteurs: number[]; notes: string[]; /** Un décompte court se répète : une grille par partie. */ fois: number }[];
}

/** Jeu à laisser : les parois du fond et du couvercle, plus de quoi ressortir la feuille. */
export const interieur = (cote: number) => cote - (cote >= 200 ? 12 : cote >= 120 ? 9 : 6);

/** Tailles de texte, de la plus confortable à la plus serrée. */
const ECHELLES = [
	{ police: 10, ligne: 7.8, colonne: 16, bandeau: 13, noms: 9, malus: 0 },
	{ police: 8.5, ligne: 6.8, colonne: 12.5, bandeau: 11, noms: 8, malus: 0.3 },
	{ police: 7, ligne: 5.8, colonne: 9.5, bandeau: 9, noms: 7, malus: 0.8 }
];
/** Bord que la plupart des imprimantes laissent blanc. */
const BORD = 5;
const PT = 0.3528;

/** Ne garde que les calculs qui dépendent d'une saisie : les autres sont connus d'avance. */
function calculsUtiles(f: Feuille): Calcul[] {
	const connus = new Set(f.champs.map((c) => c.id));
	const cite = (x: unknown): boolean =>
		typeof x === 'string' ? connus.has(x) : typeof x === 'object' && x !== null && Object.values(x).some(cite);
	return (f.calculs ?? []).filter((c) => {
		const utile = cite(c.valeur);
		if (utile) connus.add(c.id);
		return utile && calculVisible(c);
	});
}

export function contenuDe(f: Feuille, colonnes: number): Contenu {
	const calculs = calculsUtiles(f);
	const champs = champsDe(f, 0);
	const notes = [
		...f.champs.filter((c) => c.aide).map((c) => `${c.libelle} : ${c.aide}.`),
		...(f.remarques ?? [])
	];
	const total: Ligne = { genre: 'total', libelle: 'Total', bloc: -1 };
	let bloc = 0;

	/* Jeu coopératif à plusieurs manches : un carnet, une ligne par manche et une colonne par chose à noter. */
	if (f.mode === 'cooperatif' && f.manches !== 1) {
		const ligne = (n: number): Ligne => ({
			genre: 'champ',
			libelle: nomManche(f, n),
			cocher: [...champs.map((c) => c.type === 'case'), false],
			bloc: n
		});
		return {
			colonnes: [...champs.map((c) => c.libelle), 'Notes'],
			manche: f.manches === null ? ligne : null,
			lignes: Array.from({ length: f.manches ?? 0 }, (_, n) => ligne(n)),
			fin: [],
			notes
		};
	}

	const tous = (oui: boolean) => Array.from({ length: colonnes }, () => oui);
	const finale: Ligne[] = aUneFinale(f)
		? [
				...champsDe(f, 'F').map((c): Ligne => ({ genre: 'champ', libelle: c.libelle, cocher: tous(c.type === 'case'), bloc: -1 })),
				...calculs.filter((c) => c.portee === 'partie').map((c): Ligne => ({ genre: 'calcul', libelle: c.libelle, bloc: -1 }))
			]
		: [];
	/* Un jeu coopératif en une manche : une colonne par partie jouée. */
	const base = { colonnes: tous(true).map(() => ''), notes };

	/* Manches libres ou nombreuses : une ligne par manche, le détail au-dessus du score s'il y en a peu. */
	if (f.manches === null || f.manches > 4) {
		const detail = f.manches !== null && champs.length > 1;
		/* Des points donnés d'office, comme le point de départ de Dune, gardent leur ligne. */
		const depart = (f.calculs ?? [])
			.filter((c) => !calculs.includes(c) && JSON.stringify(f.score).includes(`"${c.id}"`))
			.map((c): Ligne => ({ genre: 'champ', libelle: c.libelle, bloc: -2 }));
		const ligne = (n: number): Ligne => ({
			genre: 'score',
			libelle: nomManche(f, n),
			cocher: tous(champs.length === 1 && champs[0]!.type === 'case'),
			...(detail && { parts: champs.length }),
			bloc: n
		});
		return {
			...base,
			notes: detail ? [`En haut de chaque case : ${champs.map((c) => c.libelle.toLowerCase()).join(', ')}. En dessous : le score.`, ...notes] : notes,
			manche: f.manches === null ? ligne : null,
			lignes: [...depart, ...Array.from({ length: f.manches ?? 0 }, (_, n) => ligne(n))],
			fin: [...finale, total]
		};
	}

	const lignes: Ligne[] = [];
	for (let m = 0; m < f.manches; m++) {
		if (f.manches > 1) lignes.push({ genre: 'titre', libelle: nomManche(f, m), bloc });
		let section: string | undefined;
		for (const c of champs) {
			if (f.manches === 1) {
				bloc++;
				if (c.section && c.section !== section) lignes.push({ genre: 'titre', libelle: c.section, bloc });
				section = c.section;
			}
			lignes.push({ genre: 'champ', libelle: c.libelle, cocher: tous(c.type === 'case'), bloc });
		}
		for (const c of calculs.filter((c) => c.portee !== 'partie')) {
			if (f.manches === 1) bloc++;
			lignes.push({ genre: 'calcul', libelle: c.libelle, bloc });
		}
		if (f.manches > 1) lignes.push({ genre: 'score', libelle: 'Score', bloc });
		bloc++;
	}
	return { ...base, manche: null, lignes, fin: [...finale, total] };
}

/** Nombre de lignes de texte, en comptant les mots entiers. */
export function lignesDeTexte(texte: string, largeur: number, police: number): number {
	const place = Math.max(1, Math.floor(largeur / (police * PT * 0.56)));
	let n = 1;
	let reste = place;
	for (const mot of texte.split(' ')) {
		if (mot.length > reste && reste < place) {
			n++;
			reste = place;
		}
		if (mot.length > place) n += Math.ceil(mot.length / place) - 1;
		reste -= mot.length + 1;
	}
	return n;
}

type Echelle = (typeof ECHELLES)[number];

/** Remplit une feuille de cette taille, ou rend `null` si le contenu n'y tient pas. */
function remplir(c: Contenu, l: number, h: number, marge: number, e: Echelle) {
	const largeur = l - 2 * marge;
	const n = c.colonnes.length;
	const maximum = largeur - n * e.colonne;
	const minimum = e.police * 2.7;
	if (maximum < minimum) return null;
	const libelle = Math.min(maximum, Math.max(minimum, largeur * 0.27), 56);
	/* Un en-tête imprimé doit tenir dans sa colonne. */
	const colonne = (largeur - libelle) / n;
	const noms = Math.max(e.noms, ...c.colonnes.map((x) => lignesDeTexte(x, colonne - 2, e.police) * e.police * PT * 1.15 + 1.5));
	const interligne = e.police * PT * 1.15;
	const haut = (x: Ligne) =>
		Math.max(
			x.genre === 'titre' ? interligne + 1 : x.parts ? e.ligne * 1.7 : x.genre === 'total' ? e.ligne * 1.2 : e.ligne,
			lignesDeTexte(x.libelle, (x.genre === 'titre' ? largeur : libelle) - 2.5, e.police) * interligne + 1
		);
	const somme = (x: Ligne[]) => x.reduce((s, y) => s + haut(y), 0);
	const place = h - 2 * marge - e.bandeau - noms - 1;

	const faces: Ligne[][] = [];
	if (c.manche) {
		const libre = place - somme(c.lignes) - somme(c.fin);
		const une = haut(c.manche(99));
		const manches = Math.min(20, Math.max(Math.min(8, Math.floor(libre / une)), Math.floor((libre * 0.82) / une)));
		if (manches < 6) return null;
		faces.push([...c.lignes, ...Array.from({ length: manches }, (_, i) => c.manche!(i)), ...c.fin]);
	} else {
		/* Blocs insécables : une manche, ou une catégorie avec son titre. */
		const blocs = new Map<number, Ligne[]>();
		for (const x of [...c.lignes, ...c.fin]) blocs.set(x.bloc, [...(blocs.get(x.bloc) ?? []), x]);
		let face: Ligne[] = [];
		for (const b of blocs.values()) {
			if (somme(b) > place) return null;
			if (somme(face) + somme(b) > place) {
				faces.push(face);
				face = [];
			}
			face.push(...b);
		}
		if (face.length) faces.push(face);
		if (faces.length > 2) return null;
	}

	const notes = [...c.notes];
	return {
		libelle,
		noms,
		faces: faces.map((lignes) => {
			let reste = place - somme(lignes);
			const petit = e.police * 0.9;
			const ici: string[] = [];
			while (notes.length) {
				const besoin = lignesDeTexte(notes[0]!, largeur, petit) * petit * PT * 1.2 + 0.8;
				if (besoin > reste - 1.5) break;
				reste -= besoin;
				ici.push(notes.shift()!);
			}
			/* La place qui reste agrandit les cases, sans excès. */
			const grille = somme(lignes) + noms + 5.5;
			const fois = faces.length > 1 || c.manche ? 1 : Math.min(8, 1 + Math.max(0, Math.floor((reste - 1.5) / grille)));
			reste -= (fois - 1) * grille;
			const plus = Math.min(4, Math.max(0, reste - 1.5) / (lignes.length * fois));
			return { fois, lignes, hauteurs: lignes.map((x) => haut(x) + (x.genre === 'titre' ? 0 : plus)), notes: ici };
		})
	};
}

/**
 * Cherche la feuille la plus simple à préparer : à plat plutôt que pliée, une
 * page A4 entière plutôt qu'une découpe, plusieurs exemplaires par page si on
 * coupe, et le texte le plus grand possible.
 */
export function planifier(c: Contenu, boite: [number, number]): Plan | null {
	const [grand, petit] = [Math.max(...boite), Math.min(...boite)].map(interieur) as [number, number];
	let meilleur: { plan: Plan; cout: number; aire: number } | null = null;
	const essayer = (p: Pick<Plan, 'page' | 'taille' | 'poses' | 'plis' | 'coupe' | 'marge'>) => {
		const [l, h] = p.taille;
		const exemplaires = p.poses[0] * p.poses[1];
		for (const e of ECHELLES) {
			const cout = p.plis[0] + p.plis[1] - 2 + (p.coupe ? 0.5 + 1 / Math.min(exemplaires, 4) : 0) + e.malus;
			if (meilleur && cout > meilleur.cout) return;
			const r = remplir(c, l, h, p.marge, e);
			if (!r) continue;
			const total = cout + (r.faces.length - 1) * 0.6;
			if (!meilleur || total < meilleur.cout - 1e-6 || (total < meilleur.cout + 1e-6 && l * h > meilleur.aire))
				meilleur = { cout: total, aire: l * h, plan: { ...p, police: e.police, bandeau: e.bandeau, ...r } };
		}
	};
	const pages: [number, number][] = [[210, 297], [297, 210]];
	for (const page of pages)
		for (const a of [1, 2, 3])
			for (const b of [1, 2, 3]) {
				if (a * b > 6) continue;
				const [x, y] = [page[0] / a, page[1] / b];
				if (Math.max(x, y) <= grand && Math.min(x, y) <= petit)
					essayer({ page, taille: page, poses: [1, 1], plis: [a, b], coupe: false, marge: 8 });
				for (const [pl, ph] of [[grand, petit], [petit, grand]] as const)
					for (const nx of [1, 2, 3, 4])
						for (const ny of [1, 2, 3, 4]) {
							const l = Math.min(a * pl, (page[0] - 2 * BORD) / nx);
							const h = Math.min(b * ph, (page[1] - 2 * BORD) / ny);
							/* Un pli inutile ne se propose pas. */
							if ((a > 1 && l <= (a - 1) * pl) || (b > 1 && h <= (b - 1) * ph)) continue;
							const arrondi = (v: number) => Math.floor(v * 2) / 2;
							essayer({ page, taille: [arrondi(l), arrondi(h)], poses: [nx, ny], plis: [a, b], coupe: true, marge: 3 });
						}
			}
	return (meilleur as { plan: Plan } | null)?.plan ?? null;
}

/** Mode d'emploi : combien d'exemplaires, où couper, comment plier. */
export function consigne(p: Plan): string {
	const n = p.poses[0] * p.poses[1];
	const mm = (v: number) => String(Math.floor(v));
	const plis = p.plis[0] * p.plis[1];
	const phrases = [
		p.coupe
			? `${n > 1 ? `${n} feuilles` : 'Une feuille'} de ${mm(p.taille[0])} × ${mm(p.taille[1])} mm par page A4, à couper sur le trait.`
			: 'Une page A4 entière, rien à couper.',
		plis === 1
			? `${n > 1 ? 'Chacune' : 'Elle'} entre à plat dans la boîte.`
			: `Pliée ${plis === 2 ? 'en deux' : `en ${plis}`} aux repères, ${n > 1 ? 'chacune' : 'elle'} entre dans la boîte.`,
		p.faces.length > 1 ? 'Imprimez en recto verso.' : ''
	];
	return phrases.filter(Boolean).join(' ');
}
