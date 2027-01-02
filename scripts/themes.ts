/**
 * Writes src/lib/generated/themes.css, colors.json and emblems.svg from the themes and the emblem of each game.
 * The home page shows every game: themes.css only has what a thumbnail needs. The other colours of a box
 * go to colors.json, then to the file of the game.
 * With a pack of images in visuels, also writes visuels/visuels.js.
 * Too low a contrast stops the build: WCAG 1.4.3 and 1.4.11.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import themes from '../src/lib/domains/games/themes.json' with { type: 'json' };
import { clarte, contraste } from './contrast.ts';
import { GENERATED, readGames, writeIfChanged } from './games.ts';

type Couleurs = Record<string, string>;
interface Ambiance {
	name: string;
	pattern: { size: number; stroke: number; svg: string };
	/** Silhouettes en bas de l'écran, sur 480 par 120. */
	scene: string;
	/** Police des titres, un fichier de src/polices. */
	letters?: string;
	/** Les chiffres de cette police se lisent mal : ceux du texte les remplacent. */
	textDigits?: boolean;
	light: Couleurs;
	dark: Couleurs;
}
const src = join(import.meta.dirname, '../src');
const packDossier = join(src, '../visuels');
const ambiances = themes as Record<string, Ambiance>;
const base = ambiances.table!;
const univers = Object.fromEntries(readGames().map((g) => [g.id, g.emblem]));
const eclaircir = (hex: string) =>
	'#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.9 + 25.5).toString(16).padStart(2, '0')).join('');

/** [minimum, premiers plans, fonds] */
const REGLES: [number, string[], string[]][] = [
	[4.5, ['ink', 'ink-2', 'warning'], ['mat', 'mat-inset', 'paper']],
	[4.5, ['chalk', 'chalk-2'], ['slate', 'slate-2']],
	[4.5, ['on-wood'], ['wood']],
	[4.5, ['on-chosen'], ['chosen']],
	[3, ['stroke', 'focus', 'wood', 'chosen'], ['mat', 'paper']],
	[3, ['slate-focus'], ['slate', 'slate-2']]
];
const defauts: string[] = [];
const complet = (a: Ambiance, theme: 'light' | 'dark'): Couleurs => ({ ...base[theme], ...a[theme] });
function verifier(id: string, theme: string, c: Couleurs) {
	for (const [min, plans, fonds] of REGLES)
		for (const p of plans)
			for (const f of fonds) {
				const n = contraste(c[p]!, c[f]!);
				if (n < min) defauts.push(`${id}, ${theme} : ${p} sur ${f} fait ${n.toFixed(2)}, il faut ${min}`);
			}
}
for (const [id, a] of Object.entries(ambiances))
	for (const theme of ['light', 'dark'] as const) {
		verifier(id, theme, complet(a, theme));
	}
/* Un jeu peut changer d'ambiance : son ardoise doit convenir à toutes les craies. */
const craies = Object.values(ambiances).flatMap((a) =>
	(['light', 'dark'] as const).flatMap((t) => {
		const c = complet(a, t);
		return [[c.chalk!, 4.5], [c['chalk-2']!, 4.5], [c['slate-focus']!, 3]] as const;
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
function habiller({ dark: sombre, accent, background: fond }: { dark: string; accent: string; background: string }): { light: Couleurs; dark: Couleurs } {
	const slate = pousser(sombre, NOIR, (c) =>
		craies.every(([craie, min]) => contraste(craie, melanger(c, BLANC, IMAGE_ARDOISE)) >= min)
	);
	const commun = {
		slate,
		'slate-2': eclaircir(slate),
		frame: pousser(accent, BLANC, lisible(3, slate, eclaircir(slate)))
	};
	const j = {} as { light: Couleurs; dark: Couleurs };
	{
		const mat = pousser(fond, BLANC, (c) => clarte(c) >= 0.7);
		const inset = melanger(mat, slate, 0.1);
		const paper = melanger(BLANC, fond, 0.05);
		const pire = melanger(mat, NOIR, IMAGE_PAGE);
		const fonds = [mat, inset, paper, pire];
		const ink = pousser(melanger(slate, NOIR, 0.35), NOIR, lisible(9, ...fonds));
		j.light = {
			...commun, mat, 'mat-inset': inset, paper, ink,
			'ink-2': pousser(melanger(ink, mat, 0.3), NOIR, lisible(4.6, ...fonds)),
			stroke: pousser(melanger(ink, mat, 0.5), NOIR, lisible(3.1, ...fonds)),
			'stroke-soft': melanger(mat, ink, 0.2),
			wood: pousser(accent, NOIR, (c) => lisible(3.1, ...fonds)(c) && contraste(c, BLANC) >= 4.6),
			'on-wood': BLANC, chosen: slate, 'on-chosen': base.light.chalk!,
			warning: pousser(base.light.warning!, NOIR, lisible(4.6, ...fonds)),
			focus: pousser(base.light.focus!, NOIR, lisible(3.1, ...fonds))
		};
	}
	{
		const mat = pousser(sombre, NOIR, (c) => clarte(c) <= 0.015);
		const inset = melanger(mat, BLANC, 0.14);
		const paper = melanger(mat, BLANC, 0.08);
		const fonds = [mat, inset, paper, melanger(mat, BLANC, IMAGE_PAGE)];
		const ink = melanger(BLANC, fond, 0.12);
		j.dark = {
			...commun, mat, 'mat-inset': inset, paper,
			ink: pousser(ink, BLANC, lisible(7, ...fonds)),
			'ink-2': pousser(melanger(ink, mat, 0.25), BLANC, lisible(4.6, ...fonds)),
			stroke: pousser(melanger(ink, mat, 0.5), BLANC, lisible(3.1, ...fonds)),
			'stroke-soft': melanger(mat, ink, 0.25),
			wood: pousser(accent, BLANC, (c) => lisible(3.1, ...fonds)(c) && contraste(c, '#160f08') >= 6),
			'on-wood': '#160f08', chosen: ink, 'on-chosen': mat,
			warning: pousser(base.dark.warning!, BLANC, lisible(4.6, ...fonds)),
			focus: pousser(base.dark.focus!, BLANC, lisible(3.1, ...fonds))
		};
	}
	return j;
}
for (const [id, u] of Object.entries(univers))
	for (const [plan, min] of [...craies, [u.accent, 3] as const])
		for (const fond of [u.slate, eclaircir(u.slate)]) {
			const n = contraste(plan, fond);
			if (n < min) defauts.push(`${id} : ${plan} sur ${fond} fait ${n.toFixed(2)}, il faut ${min}`);
		}
if (defauts.length) {
	console.error(defauts.join('\n'));
	process.exit(1);
}

/** L'accent posé sur l'ardoise, ou l'inverse : assez clair pour porter du texte. */
const vif = (cadre: string, ardoise: string) => pousser(cadre, BLANC, lisible(4.6, ardoise, eclaircir(ardoise)));
const bloc = (c: Couleurs) => Object.entries(c).map(([k, v]) => `\t--${k}: ${v};\n`).join('') + `\t--vivid: ${vif(c.frame!, c.slate!)};\n`;
const image = ({ size: t, stroke: trait, svg }: Ambiance['pattern']) =>
	`url("data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${t} ${t}' width='${t}' height='${t}' fill='none' stroke='#000' stroke-width='${trait}' stroke-linecap='round'>${svg}</svg>`
	).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%3A/g, ':')}")`;

const scene = (svg: string) => image({ size: 480, stroke: 0, svg }).replace("viewBox='0 0 480 480' width='480' height='480' fill='none' stroke='%23000' stroke-width='0'", "viewBox='0 0 480 120' width='480' height='120'");
let css = '/* Written by « npm run games ». Do not edit. */\n';
for (const p of new Set(Object.values(ambiances).flatMap((a) => a.letters ?? [])))
	css += `@font-face {\n\tfont-family: '${p}';\n\tsrc: url('../../polices/${p}.woff2') format('woff2');\n\tfont-display: swap;\n}\n`;
for (const [id, a] of Object.entries(ambiances)) {
	const s = `[data-mood='${id}']`;
	const [clair, sombre] = [complet(a, 'light'), complet(a, 'dark')];
	css += `${id === 'table' ? ':root,\n' : ''}${s} {\n\tcolor-scheme: light;\n\t--pattern: ${image(a.pattern)};\n\t--pattern-size: ${a.pattern.size}px;\n\t--scene: ${scene(a.scene)};\n\t--letters: ${a.letters ? `'${a.letters}', ` : ''}var(--title);\n\t--digits: ${a.letters && !a.textDigits ? `'${a.letters}', ` : ''}var(--text);\n${bloc(clair)}}\n`;
	/* La racine et les vignettes portent toutes deux l'attribut. */
	const pour = (r: string) => `${id === 'table' ? `${r},\n` : ''}${r}${s},\n${r} ${s}`;
	css += `@media (prefers-color-scheme: dark) {\n${pour(":root:not([data-theme='light'])")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n}\n`;
	css += `${pour(":root[data-theme='dark']")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n`;
}
/* Les couleurs du jeu passent devant celles de son ambiance, dans les deux thèmes. */
const boites: Record<string, string> = {};
for (const [id, u] of Object.entries(univers)) {
	const s = `[data-game='${id}']`.repeat(3);
	const j = u.box && habiller(u.box);
	const { slate, frame } = j?.light ?? { slate: u.slate, frame: u.accent };
	css += `${s} {\n\t--slate: ${slate};\n\t--slate-2: ${eclaircir(slate!)};\n\t--frame: ${frame};\n\t--vivid: ${vif(frame!, slate!)};\n}\n`;
	if (!j) continue;
	for (const c of [j.light, j.dark]) c.vivid = vif(c.frame!, c.slate!);
	for (const theme of ['light', 'dark'] as const) verifier(id, theme, { ...base[theme], ...j[theme] });
	boites[id] = Object.keys(j.light)
		.filter((k) => !['slate', 'slate-2', 'frame', 'vivid'].includes(k))
		.map((k) => `--${k}:${j.light[k] === j.dark[k] ? j.light[k] : `light-dark(${j.light[k]},${j.dark[k]})`}`)
		.join(';');
}
if (defauts.length) {
	console.error(defauts.join('\n'));
	process.exit(1);
}
const preparer = readFileSync(join(src, '../static/preparer.js'), 'utf8');
if (!preparer.includes(`var(--slate) ${100 - IMAGE_ARDOISE * 100}%`) || !preparer.includes(`--page-opacity:${IMAGE_PAGE};`)) {
	console.error("static/preparer.js n'emploie pas les opacités vérifiées ici.");
	process.exit(1);
}
writeIfChanged(join(GENERATED, 'themes.css'), css);
writeIfChanged(join(GENERATED, 'colors.json'), JSON.stringify(boites, null, '\t') + '\n');
/* Un fichier d'images plutôt que du code : la page l'affiche sans l'attendre. La première forme hérite de fill. */
writeIfChanged(
	join(GENERATED, 'emblems.svg'),
	`<svg xmlns="http://www.w3.org/2000/svg"><!-- Written by « npm run games ». -->\n${Object.entries(univers)
		.map(([id, { accentShape: plein, lightShape: forme }]) => `<symbol id="${id}" viewBox="0 0 48 48"><path d="${plein}"/><path fill="currentColor" d="${forme}"/></symbol>`)
		.join('\n')}\n</svg>\n`
);
if (existsSync(packDossier)) {
	const liste = JSON.parse(readFileSync(join(packDossier, 'visuels.json'), 'utf8')) as object;
	writeIfChanged(join(packDossier, 'visuels.js'), `/* Written by « npm run games ». */\nself.visuels = ${JSON.stringify(liste)};\n`);
}
console.log(`${Object.keys(ambiances).length} ambiances, contrastes vérifiés.`);
