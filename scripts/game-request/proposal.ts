/** Contrôles d'une feuille écrite par Claude. Aucune IA ici : tout ce qui entre est tenu pour douteux. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as v from 'valibot';
import { TINTS } from '../../src/lib/domains/games/model/look.ts';
import { parseSheet } from '../../src/lib/domains/games/model/sheet-schema.ts';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { jouerExemple } from '../../tests/unitaires/aides.ts';
import { contraste } from '../contrast.ts';
import themes from '../../src/lib/domains/games/themes.json' with { type: 'json' };
import { boxSize, CATALOG, emblemEntries } from '../games.ts';
import editeurs from './publishers.json' with { type: 'json' };

const racine = join(import.meta.dirname, '../..');
const lire = (f: string) => readFileSync(join(racine, f), 'utf8');

const court = (max: number) => v.pipe(v.string(), v.minLength(1), v.maxLength(max));
const nom = v.pipe(v.string(), v.regex(/^[\p{L}][\p{L}0-9 -]{0,19}$/u, 'nom invalide'));
const saisie = v.union([v.number(), v.boolean(), v.pipe(v.array(v.number()), v.maxLength(30))]);
const paire = <T extends v.GenericSchema>(s: T, max: number) => v.pipe(v.record(nom, s), v.check((o) => Object.keys(o).length <= max, 'trop de lignes'));
const cle = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,63}$/i, 'identifiant invalide'));

const schema = v.strictObject({
	sheet: v.unknown(),
	examples: v.pipe(
		v.array(
			v.strictObject({
				name: court(120),
				rounds: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
				entries: paire(v.record(v.pipe(v.string(), v.regex(/^(F|\d{1,2})$/)), v.record(cle, saisie)), 12),
				totals: paire(v.nullable(v.number()), 12),
				winners: v.array(nom)
			})
		),
		v.minLength(1),
		v.maxLength(8)
	),
	look: v.strictObject({
		title: court(80),
		fields: v.record(cle, v.strictObject({ icon: cle, tint: v.picklist(TINTS), short: v.optional(court(30)), table: v.optional(court(20)) }))
	}),
	emblem: v.strictObject(emblemEntries),
	/** Dimensions en millimètres, de la plus longue à la plus courte ; null si aucune n'est publiée. */
	box: v.strictObject({
		mm: boxSize,
		certain: v.boolean(),
		source: v.pipe(v.string(), v.maxLength(500), v.regex(/^https:\/\/[^\s"<>]+$/, 'adresse https attendue')),
		note: court(300)
	}),
	/** Passage du livret d'où vient le premier exemple, mot pour mot. Vide s'il n'y en a pas. */
	quote: v.pipe(v.string(), v.maxLength(3000))
});
export type Proposition = Omit<v.InferOutput<typeof schema>, 'sheet'> & { sheet: Sheet };
export type Verdict = { ok: true; value: Proposition } | { ok: false; defauts: string[] };

export const icones = () =>
	[...(lire('src/lib/domains/games/components/Pictogram.svelte') + lire('src/lib/shared/components/Icon.svelte')).matchAll(/^\t\t'?([\w-]+)'?: ['[]/gm)].map((m) => m[1]!);

export function verifier(d: unknown): Verdict {
	const r = v.safeParse(schema, d);
	if (!r.success) return { ok: false, defauts: r.issues.slice(0, 8).map((i) => `${v.getDotPath(i) ?? ''} : ${i.message}`) };
	const l = parseSheet(r.output.sheet);
	if (!l.ok) return { ok: false, defauts: [`sheet : ${l.message}`] };
	const f = l.value;
	const defauts: string[] = [];
	const exiger = (ok: unknown, quoi: string) => void (ok || defauts.push(quoi));

	exiger(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id) && f.id.length <= 50, 'id : minuscules, chiffres et tirets seulement');
	exiger(!existsSync(join(CATALOG, f.id)), `id : ${f.id} existe déjà`);
	exiger(!f.id.startsWith('feuille-libre') && !f.editor, 'cette feuille imite une feuille libre');
	exiger(f.version === 1, 'version : 1 attendue');
	exiger(f.source?.url && URL.canParse(f.source.url), 'source : adresse du livret attendue');
	exiger(!f.theme || Object.hasOwn(themes, f.theme), 'theme inconnu');
	const { quote: _, ...publie } = { ...r.output, sheet: f };
	const texte = JSON.stringify(publie);
	exiger(!/[—–·’]/.test(texte), "typographie : pas de tiret long, de point médian ni d'apostrophe courbe");
	/* Un retour à la ligne ou un caractère invisible n'a rien à faire dans un libellé. */
	exiger(!/\\[nrtbf]|\\u00[01]|[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(texte), 'caractère de contrôle ou invisible');
	exiger(!/https?:|www\./i.test(JSON.stringify({ ...publie, sheet: { ...f, source: undefined }, box: r.output.box.note })), 'aucune adresse hors de la source');

	const { fields } = r.output.look;
	exiger(isDeepStrictEqual(Object.keys(fields).sort(), f.fields.map((c) => c.id).sort()), 'look : une entrée par champ, ni plus ni moins');
	const connues = new Set(icones());
	for (const [k, c] of Object.entries(fields)) exiger(connues.has(c.icon), `look, ${k} : icône ${c.icon} inconnue`);
	exiger(connues.has(f.symbol), `symbol ${f.symbol} inconnu`);
	const { mm, certain } = r.output.box;
	exiger(mm ? mm[0]! >= mm[1]! : !certain, 'box : longueur puis largeur, et « certain » à false sans dimensions');
	const { slate, accent, accentShape, lightShape } = r.output.emblem;
	exiger(accentShape && lightShape, 'emblem : emblème absent');
	exiger(contraste('#ffffff', slate) >= 7, 'emblem : slate trop claire');
	exiger(contraste(accent, slate) >= 3.5, 'emblem : accent trop proche de slate');

	if (!defauts.length)
		for (const ex of r.output.examples)
			try {
				const n = Object.keys(ex.entries).length;
				exiger(n >= f.players.min && n <= f.players.max, `exemple « ${ex.name} » : ${n} joueurs`);
				const { totals, winners } = jouerExemple(f, ex);
				exiger(isDeepStrictEqual(totals, { ...ex.totals }), `exemple « ${ex.name} » : totaux calculés ${JSON.stringify(totals)}, attendus ${JSON.stringify(ex.totals)}`);
				exiger(isDeepStrictEqual(winners, ex.winners), `exemple « ${ex.name} » : gagnants calculés ${JSON.stringify(winners)}`);
			} catch (e) {
				defauts.push(`exemple « ${ex.name} » : ${(e as Error).message}`);
			}
	return defauts.length ? { ok: false, defauts } : { ok: true, value: { ...r.output, sheet: f } };
}

export const editeurConnu = (adresse: string): boolean => {
	if (!URL.canParse(adresse)) return false;
	const { protocol, hostname, port } = new URL(adresse);
	return protocol === 'https:' && !port && editeurs.some((e) => hostname === e || hostname.endsWith(`.${e}`));
};
const aplatir = (t: string) =>
	t.normalize('NFKC').replace(/\u00ad/g, '').replace(/[’‘]/g, "'").replace(/[«»“”"]/g, ' ').replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

/** Le passage cité est dans le livret, et contient tous les totaux du premier exemple. */
export function preuveDans(livret: string, p: Pick<Proposition, 'quote' | 'examples'>): string | null {
	const citation = aplatir(p.quote);
	if (citation.length < 40) return "le livret ne donne pas d'exemple chiffré";
	if (!aplatir(livret).includes(citation)) return "le passage cité n'est pas dans le livret";
	const nombres = new Set((citation.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(',', '.'))));
	const totaux = Object.values(p.examples[0]!.totals);
	if (!totaux.length || totaux.some((t) => t === null || !nombres.has(t))) return "l'exemple du livret ne donne pas tous les totaux";
	return null;
}
/** `null` si la feuille peut être publiée sans relecture ; sinon la raison. */
export async function aRelire(p: Proposition, chercher: typeof fetch = fetch): Promise<string | null> {
	const url = p.sheet.source!.url!;
	if (!editeurConnu(url)) return "la source n'est pas chez un éditeur de la liste";
	try {
		const r = await chercher(url, { signal: AbortSignal.timeout(30_000) });
		if (!r.ok) return `le livret répond ${r.status}`;
		if (r.url && !editeurConnu(r.url)) return 'le livret renvoie vers un autre site';
		const octets = Buffer.from(await r.arrayBuffer());
		if (octets.length > 60_000_000) return 'le livret est trop lourd';
		const pdf = octets.subarray(0, 5).toString() === '%PDF-';
		const livret = pdf
			? execFileSync('pdftotext', ['-', '-'], { input: octets, maxBuffer: 50_000_000, timeout: 60_000, stdio: ['pipe', 'pipe', 'ignore'] }).toString('utf8')
			: octets.toString('utf8').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
		return preuveDans(livret, p);
	} catch {
		return "le livret n'a pas pu être relu";
	}
}
/** Creates the folder of the game. Nothing else changes in the repository. */
export function store(p: Proposition, catalog = CATALOG): void {
	const folder = join(catalog, p.sheet.id);
	mkdirSync(folder);
	const { sheet, examples, look, emblem, box } = p;
	for (const [name, content] of Object.entries({ sheet, examples, look, emblem, box }))
		writeFileSync(join(folder, `${name}.json`), JSON.stringify(content, null, '\t') + '\n');
}
