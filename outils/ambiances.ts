/**
 * Écrit src/ambiances.css et src/lib/emblemes.ts à partir de src/lib/ambiances.json et univers.json.
 * Un contraste insuffisant arrête la construction : WCAG 1.4.3 et 1.4.11.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Couleurs = Record<string, string>;
interface Ambiance {
	nom: string;
	motif: { taille: number; trait: number; svg: string };
	/** Silhouettes en bas de l'écran, sur 480 par 120. */
	scene: string;
	/** Police des titres, un fichier de src/polices. */
	lettres?: string;
	rayon: string;
	clair: Couleurs;
	sombre: Couleurs;
}
const src = join(import.meta.dirname, '../src');
const ambiances = JSON.parse(readFileSync(join(src, 'lib/ambiances.json'), 'utf8')) as Record<string, Ambiance>;
const base = ambiances.table!;
/** Par jeu : ses deux couleurs et son emblème original, sur une grille de 48. */
const univers = JSON.parse(readFileSync(join(src, 'lib/univers.json'), 'utf8')) as Record<
	string,
	{ ardoise: string; accent: string; plein: string; trait: string }
>;
const eclaircir = (hex: string) =>
	'#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.9 + 25.5).toString(16).padStart(2, '0')).join('');

function clarte(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contraste(a: string, b: string): number {
	const [x, y] = [clarte(a), clarte(b)].sort((m, n) => n - m);
	return (x! + 0.05) / (y! + 0.05);
}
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
for (const [id, a] of Object.entries(ambiances))
	for (const theme of ['clair', 'sombre'] as const) {
		const c = complet(a, theme);
		for (const [min, plans, fonds] of REGLES)
			for (const p of plans)
				for (const f of fonds) {
					const n = contraste(c[p]!, c[f]!);
					if (n < min) defauts.push(`${id}, ${theme} : ${p} sur ${f} fait ${n.toFixed(2)}, il faut ${min}`);
				}
	}
/* Un jeu peut changer d'ambiance : son ardoise doit convenir à toutes les craies. */
const craies = Object.values(ambiances).flatMap((a) =>
	(['clair', 'sombre'] as const).flatMap((t) => {
		const c = complet(a, t);
		return [[c.craie!, 4.5], [c['craie-2']!, 4.5], [c['focus-ardoise']!, 3]] as const;
	})
);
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

const bloc = (c: Couleurs) => Object.entries(c).map(([k, v]) => `\t--${k}: ${v};\n`).join('');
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
	css += `${id === 'table' ? ':root,\n' : ''}${s} {\n\tcolor-scheme: light;\n\t--rayon: ${a.rayon};\n\t--motif: ${image(a.motif)};\n\t--motif-taille: ${a.motif.taille}px;\n\t--scene: ${scene(a.scene)};\n\t--lettres: ${a.lettres ? `'${a.lettres}', ` : ''}var(--titre);\n${bloc(clair)}}\n`;
	/* La racine et les vignettes portent toutes deux l'attribut. */
	const pour = (r: string) => `${id === 'table' ? `${r},\n` : ''}${r}${s},\n${r} ${s}`;
	css += `@media (prefers-color-scheme: dark) {\n${pour(":root:not([data-theme='clair'])")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n}\n`;
	css += `${pour(":root[data-theme='sombre']")} {\n\tcolor-scheme: dark;\n${bloc(sombre)}}\n`;
}
/* Les couleurs du jeu passent devant celles de son ambiance, dans les deux thèmes. */
for (const [id, u] of Object.entries(univers))
	css += `${`[data-jeu='${id}']`.repeat(3)} {\n\t--ardoise: ${u.ardoise};\n\t--ardoise-2: ${eclaircir(u.ardoise)};\n\t--cadre: ${u.accent};\n}\n`;
writeFileSync(join(src, 'ambiances.css'), css);
writeFileSync(
	join(src, 'lib/emblemes.ts'),
	'// Fichier produit par « npm run jeux » depuis lib/univers.json. Ne pas modifier à la main.\n' +
		'/** Emblème de chaque jeu : forme pleine, puis tracé. */\n' +
		`export const emblemes: Record<string, [string, string]> = ${JSON.stringify(Object.fromEntries(Object.entries(univers).map(([id, u]) => [id, [u.plein, u.trait]])), null, '\t')};\n`
);
console.log(`${Object.keys(ambiances).length} ambiances, contrastes vérifiés.`);
