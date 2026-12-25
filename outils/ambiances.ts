/**
 * Écrit src/ambiances.css et src/lib/emblemes.ts à partir de src/lib/ambiances.json et univers.json.
 * Un contraste insuffisant arrête la construction : WCAG 1.4.3 et 1.4.11.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clarte, contraste } from './contraste.ts';

type Couleurs = Record<string, string>;
interface Ambiance {
	nom: string;
	motif: { taille: number; trait: number; svg: string };
	/** Silhouettes en bas de l'écran, sur 480 par 120. */
	scene: string;
	/** Police des titres, un fichier de src/polices. */
	lettres?: string;
	/** Les chiffres de cette police se lisent mal : ceux du texte les remplacent. */
	chiffresDuTexte?: boolean;
	clair: Couleurs;
	sombre: Couleurs;
}
const src = join(import.meta.dirname, '../src');
const ambiances = JSON.parse(readFileSync(join(src, 'lib/ambiances.json'), 'utf8')) as Record<string, Ambiance>;
const base = ambiances.table!;
/**
 * Par jeu : ses deux couleurs et un emblème sur une grille de 48, qui sert sans visuel.
 * `visuel` : couleurs relevées sur la boîte et images de src/visuels, préparées par outils/visuels.py.
 */
const univers = JSON.parse(readFileSync(join(src, 'lib/univers.json'), 'utf8')) as Record<
	string,
	{
		ardoise: string;
		accent: string;
		plein: string;
		trait: string;
		visuel?: {
			sombre: string;
			accent: string;
			fond: string;
			/** Largeur et hauteur du logo, `null` sans logo. */
			logo: [number, number] | null;
			/** Le logo se lit sur un fond sombre. */
			clair: boolean;
			/** Exigé par la licence de l'image. */
			credit?: { texte: string; url: string };
		};
	}
>;
const eclaircir = (hex: string) =>
	'#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.9 + 25.5).toString(16).padStart(2, '0')).join('');

/** [minimum, premiers plans, fonds] */
const REGLES: [number, string[], string[]][] = [
	[4.5, ['encre', 'encre-2', 'alerte'], ['tapis', 'tapis-creux', 'papier']],
	[4.5, ['craie', 'craie-2'], ['ardoise', 'ardoise-2']],
	[4.5, ['sur-bois'], ['bois']],
	[4.5, ['sur-choisi'], ['choisi']],
	[3, ['trait', 'focus', 'bois', 'choisi'], ['tapis', 'papier']],
	[3, ['focus-ardoise'], ['ardoise', 'ardoise-2']]
];
const defauts: string[] = [];
const complet = (a: Ambiance, theme: 'clair' | 'sombre'): Couleurs => ({ ...base[theme], ...a[theme] });
function verifier(id: string, theme: string, c: Couleurs) {
	for (const [min, plans, fonds] of REGLES)
		for (const p of plans)
			for (const f of fonds) {
				const n = contraste(c[p]!, c[f]!);
				if (n < min) defauts.push(`${id}, ${theme} : ${p} sur ${f} fait ${n.toFixed(2)}, il faut ${min}`);
			}
}
for (const [id, a] of Object.entries(ambiances))
	for (const theme of ['clair', 'sombre'] as const) {
		verifier(id, theme, complet(a, theme));
	}
/* Un jeu peut changer d'ambiance : son ardoise doit convenir à toutes les craies. */
const craies = Object.values(ambiances).flatMap((a) =>
	(['clair', 'sombre'] as const).flatMap((t) => {
		const c = complet(a, t);
		return [[c.craie!, 4.5], [c['craie-2']!, 4.5], [c['focus-ardoise']!, 3]] as const;
	})
);
/** Mélange de deux couleurs, `part` de la seconde. */
const melanger = (a: string, b: string, part: number) =>
	'#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - part) + parseInt(b.slice(i, i + 2), 16) * part).toString(16).padStart(2, '0')).join('');
const [NOIR, BLANC] = ['#000000', '#ffffff'];
/** Pousse une couleur vers le noir ou le blanc, juste assez pour remplir la condition. */
function pousser(c: string, vers: string, convient: (c: string) => boolean): string {
	for (let part = 0; part <= 1; part += 0.02) {
		const essai = melanger(c, vers, part);
		if (convient(essai)) return essai;
	}
	throw new Error(`Aucune nuance de ${c} ne convient`);
}
const lisible = (min: number, ...fonds: string[]) => (c: string) => fonds.every((f) => contraste(c, f) >= min);
/** Part de l'image dans le fond de page et dans l'ardoise. Les contrastes comptent le pire pixel possible. */
const [IMAGE_PAGE, IMAGE_ARDOISE] = [0.1, 0.26];

/** Les deux thèmes d'un jeu, tirés des couleurs de sa boîte. */
function habiller({ sombre, accent, fond }: { sombre: string; accent: string; fond: string }): { clair: Couleurs; sombre: Couleurs } {
	const ardoise = pousser(sombre, NOIR, (c) =>
		craies.every(([craie, min]) => contraste(craie, melanger(c, BLANC, IMAGE_ARDOISE)) >= min)
	);
	const commun = {
		ardoise,
		'ardoise-2': eclaircir(ardoise),
		cadre: pousser(accent, BLANC, lisible(3, ardoise, eclaircir(ardoise)))
	};
	const j = {} as { clair: Couleurs; sombre: Couleurs };
	{
		const tapis = pousser(fond, BLANC, (c) => clarte(c) >= 0.7);
		const creux = melanger(tapis, ardoise, 0.1);
		const papier = melanger(BLANC, fond, 0.05);
		const pire = melanger(tapis, NOIR, IMAGE_PAGE);
		const fonds = [tapis, creux, papier, pire];
		const encre = pousser(melanger(ardoise, NOIR, 0.35), NOIR, lisible(9, ...fonds));
		j.clair = {
			...commun, tapis, 'tapis-creux': creux, papier, encre,
			'encre-2': pousser(melanger(encre, tapis, 0.3), NOIR, lisible(4.6, ...fonds)),
			trait: pousser(melanger(encre, tapis, 0.5), NOIR, lisible(3.1, ...fonds)),
			'trait-doux': melanger(tapis, encre, 0.2),
			bois: pousser(accent, NOIR, (c) => lisible(3.1, ...fonds)(c) && contraste(c, BLANC) >= 4.6),
			'sur-bois': BLANC, choisi: ardoise, 'sur-choisi': base.clair.craie!,
			alerte: pousser(base.clair.alerte!, NOIR, lisible(4.6, ...fonds)),
			focus: pousser(base.clair.focus!, NOIR, lisible(3.1, ...fonds))
		};
	}
	{
		const tapis = pousser(sombre, NOIR, (c) => clarte(c) <= 0.015);
		const creux = melanger(tapis, BLANC, 0.14);
		const papier = melanger(tapis, BLANC, 0.08);
		const fonds = [tapis, creux, papier, melanger(tapis, BLANC, IMAGE_PAGE)];
		const encre = melanger(BLANC, fond, 0.12);
		j.sombre = {
			...commun, tapis, 'tapis-creux': creux, papier,
			encre: pousser(encre, BLANC, lisible(7, ...fonds)),
			'encre-2': pousser(melanger(encre, tapis, 0.25), BLANC, lisible(4.6, ...fonds)),
			trait: pousser(melanger(encre, tapis, 0.5), BLANC, lisible(3.1, ...fonds)),
			'trait-doux': melanger(tapis, encre, 0.25),
			bois: pousser(accent, BLANC, (c) => lisible(3.1, ...fonds)(c) && contraste(c, '#160f08') >= 6),
			'sur-bois': '#160f08', choisi: encre, 'sur-choisi': tapis,
			alerte: pousser(base.sombre.alerte!, BLANC, lisible(4.6, ...fonds)),
			focus: pousser(base.sombre.focus!, BLANC, lisible(3.1, ...fonds))
		};
	}
	return j;
}
for (const [id, u] of Object.entries(univers))
	for (const [plan, min] of [...craies, [u.accent, 3] as const])
		for (const fond of [u.ardoise, eclaircir(u.ardoise)]) {
			const n = contraste(plan, fond);
			if (n < min) defauts.push(`${id} : ${plan} sur ${fond} fait ${n.toFixed(2)}, il faut ${min}`);
		}
if (defauts.length) {
	console.error(defauts.join('\n'));
	process.exit(1);
}

/** L'accent posé sur l'ardoise, ou l'inverse : assez clair pour porter du texte. */
const vif = (cadre: string, ardoise: string) => pousser(cadre, BLANC, lisible(4.6, ardoise, eclaircir(ardoise)));
const bloc = (c: Couleurs) => Object.entries(c).map(([k, v]) => `\t--${k}: ${v};\n`).join('') + `\t--vif: ${vif(c.cadre!, c.ardoise!)};\n`;
const image = ({ taille: t, trait, svg }: Ambiance['motif']) =>
	`url("data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${t} ${t}' width='${t}' height='${t}' fill='none' stroke='#000' stroke-width='${trait}' stroke-linecap='round'>${svg}</svg>`
	).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/'/g, "'")}")`;

const scene = (svg: string) => image({ taille: 480, trait: 0, svg }).replace("viewBox='0 0 480 480' width='480' height='480' fill='none' stroke='%23000' stroke-width='0'", "viewBox='0 0 480 120' width='480' height='120'");
let css = '/* Fichier produit par « npm run jeux » depuis lib/ambiances.json. Ne pas modifier à la main. */\n';
for (const p of new Set(Object.values(ambiances).flatMap((a) => a.lettres ?? [])))
	css += `@font-face {\n\tfont-family: '${p}';\n\tsrc: url('./polices/${p}.woff2') format('woff2');\n\tfont-display: swap;\n}\n`;
for (const [id, a] of Object.entries(ambiances)) {
	const s = `[data-ambiance='${id}']`;
	const [clair, sombre] = [complet(a, 'clair'), complet(a, 'sombre')];
	css += `${id === 'table' ? ':root,\n' : ''}${s} {\n\tcolor-scheme: light;\n\t--motif: ${image(a.motif)};\n\t--motif-taille: ${a.motif.taille}px;\n\t--scene: ${scene(a.scene)};\n\t--lettres: ${a.lettres ? `'${a.lettres}', ` : ''}var(--titre);\n\t--chiffres: ${a.lettres && !a.chiffresDuTexte ? `'${a.lettres}', ` : ''}var(--texte);\n${bloc(clair)}}\n`;
	/* La racine et les vignettes portent toutes deux l'attribut. */
	const pour = (r: string) => `${id === 'table' ? `${r},\n` : ''}${r}${s},\n${r} ${s}`;
	css += `@media (prefers-color-scheme: dark) {\n${pour(":root:not([data-theme='clair'])")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n}\n`;
	css += `${pour(":root[data-theme='sombre']")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n`;
}
type Visuel = Pick<NonNullable<(typeof univers)[string]['visuel']>, 'logo' | 'clair' | 'credit'>;
const visuels: Record<string, Visuel> = {};
/* Les couleurs du jeu passent devant celles de son ambiance, dans les deux thèmes. */
for (const [id, u] of Object.entries(univers)) {
	const s = `[data-jeu='${id}']`.repeat(3);
	css += `${s} {\n\t--ardoise: ${u.ardoise};\n\t--ardoise-2: ${eclaircir(u.ardoise)};\n\t--cadre: ${u.accent};\n\t--vif: ${vif(u.accent, u.ardoise)};\n}\n`;
	if (!u.visuel) continue;
	visuels[id] = { logo: u.visuel.logo, clair: u.visuel.clair, credit: u.visuel.credit };
	const j = habiller(u.visuel);
	for (const c of [j.clair, j.sombre]) c.vif = vif(c.cadre!, c.ardoise!);
	for (const theme of ['clair', 'sombre'] as const) verifier(id, theme, { ...base[theme], ...j[theme] });
	const couleurs = Object.keys(j.clair).map((k) => {
		const [x, y] = [j.clair[k]!, j.sombre[k]!];
		return `\t--${k}: ${x === y ? x : `light-dark(${x}, ${y})`};\n`;
	});
	const image = `url('./visuels/${id}-fond.webp')`;
	/* Sans light-dark(), le jeu garde les couleurs de son ambiance. */
	css += `@supports (color: light-dark(#000, #fff)) {\n${s} {\n${couleurs.join('')}\t--image: ${image};\n\t--fond-ardoise: linear-gradient(color-mix(in srgb, var(--ardoise) ${100 - IMAGE_ARDOISE * 100}%, transparent) 0 0), ${image} 50% 35% / cover;\n\t--masque: none;\n\t--motif-page: none;\n\t--fond-page: ${image} 50% 30% / cover;\n\t--masque-page: linear-gradient(to top, #000 35%, transparent);\n\t--opacite-page: ${IMAGE_PAGE};\n\t--haut-page: 70vh;\n}\n}\n`;
}
if (defauts.length) {
	console.error(defauts.join('\n'));
	process.exit(1);
}
writeFileSync(join(src, 'ambiances.css'), css);
writeFileSync(
	join(src, 'lib/emblemes.ts'),
	'// Fichier produit par « npm run jeux » depuis lib/univers.json. Ne pas modifier à la main.\n' +
		'/** Emblème de chaque jeu : forme pleine, puis tracé. */\n' +
		`export const emblemes: Record<string, [string, string]> = ${JSON.stringify(Object.fromEntries(Object.entries(univers).filter(([, u]) => u.plein || u.trait).map(([id, u]) => [id, [u.plein, u.trait]])), null, '\t')};\n` +
		'/** Jeux dont le vrai logo et la vraie illustration sont dans src/visuels. */\n' +
		'export interface Visuel {\n\tlogo: [number, number] | null;\n\tclair: boolean;\n\tcredit?: { texte: string; url: string };\n}\n' +
		`export const visuels: Record<string, Visuel> = ${JSON.stringify(visuels, null, '\t')};\n`
);
console.log(`${Object.keys(ambiances).length} ambiances, contrastes vérifiés.`);
