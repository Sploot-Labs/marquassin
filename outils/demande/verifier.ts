/** Contrôles d'une feuille écrite par Claude. Aucune IA ici : tout ce qui entre est tenu pour douteux. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as v from 'valibot';
import { TINTS } from '../../src/lib/domains/games/model/look.ts';
import { parseSheet } from '../../src/lib/domains/games/model/sheet-schema.ts';
import type { Sheet } from '../../src/lib/domains/games/model/sheet.ts';
import { jouerExemple } from '../../tests/unitaires/aides.ts';
import { contraste } from '../contraste.ts';
import editeurs from './editeurs.json' with { type: 'json' };

const racine = join(import.meta.dirname, '../..');
const lire = (f: string) => readFileSync(join(racine, f), 'utf8');

const court = (max: number) => v.pipe(v.string(), v.minLength(1), v.maxLength(max));
const couleur = v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/, 'couleur #rrggbb attendue'));
/* Un tracé finit dans un attribut SVG : rien d'autre que des commandes et des nombres. */
const trace = v.pipe(v.string(), v.maxLength(1500), v.regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 ,.-]*$/, 'tracé SVG invalide'));
const nom = v.pipe(v.string(), v.regex(/^[\p{L}][\p{L}0-9 -]{0,19}$/u, 'nom invalide'));
const saisie = v.union([v.number(), v.boolean(), v.pipe(v.array(v.number()), v.maxLength(30))]);
const paire = <T extends v.GenericSchema>(s: T, max: number) => v.pipe(v.record(nom, s), v.check((o) => Object.keys(o).length <= max, 'trop de lignes'));
const cle = v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9-]{0,63}$/i, 'identifiant invalide'));

const schema = v.strictObject({
	feuille: v.unknown(),
	exemples: v.pipe(
		v.array(
			v.strictObject({
				nom: court(120),
				manches: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
				saisies: paire(v.record(v.pipe(v.string(), v.regex(/^(F|\d{1,2})$/)), v.record(cle, saisie)), 12),
				totaux: paire(v.nullable(v.number()), 12),
				gagnants: v.array(nom)
			})
		),
		v.minLength(1),
		v.maxLength(8)
	),
	presentation: v.strictObject({
		titre: court(80),
		champs: v.record(cle, v.strictObject({ icone: cle, teinte: v.picklist(TINTS), court: v.optional(court(30)), tableau: v.optional(court(20)) }))
	}),
	univers: v.strictObject({ ardoise: couleur, accent: couleur, plein: trace, forme: trace }),
	/** Dimensions en millimètres, de la plus longue à la plus courte ; null si aucune n'est publiée. */
	boite: v.strictObject({
		mm: v.nullable(v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(10), v.maxValue(1000))), v.length(3))),
		sur: v.boolean(),
		source: v.pipe(v.string(), v.maxLength(500), v.regex(/^https:\/\/[^\s"<>]+$/, 'adresse https attendue')),
		note: court(300)
	}),
	/** Passage du livret d'où vient le premier exemple, mot pour mot. Vide s'il n'y en a pas. */
	citation: v.pipe(v.string(), v.maxLength(3000))
});
export type Proposition = Omit<v.InferOutput<typeof schema>, 'feuille'> & { feuille: Sheet };
export type Verdict = { ok: true; valeur: Proposition } | { ok: false; defauts: string[] };

export const icones = () =>
	[...(lire('src/lib/domains/games/components/Pictogram.svelte') + lire('src/lib/shared/components/Icon.svelte')).matchAll(/^\t\t(\w+): ['[]/gm)].map((m) => m[1]!);

export function verifier(d: unknown): Verdict {
	const r = v.safeParse(schema, d);
	if (!r.success) return { ok: false, defauts: r.issues.slice(0, 8).map((i) => `${v.getDotPath(i) ?? ''} : ${i.message}`) };
	const l = parseSheet(r.output.feuille);
	if (!l.ok) return { ok: false, defauts: [`feuille : ${l.message}`] };
	const f = l.value;
	const defauts: string[] = [];
	const exiger = (ok: unknown, quoi: string) => void (ok || defauts.push(quoi));

	exiger(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.id) && f.id.length <= 50, 'id : minuscules, chiffres et tirets seulement');
	exiger(!existsSync(join(racine, `src/lib/jeux/${f.id}.json`)), `id : ${f.id} existe déjà`);
	exiger(!f.id.startsWith('feuille-libre') && !f.createur, 'cette feuille imite une feuille libre');
	exiger(f.version === 1, 'version : 1 attendue');
	exiger(f.source?.url && URL.canParse(f.source.url), 'source : adresse du livret attendue');
	exiger(!f.ambiance || f.ambiance in (JSON.parse(lire('src/lib/ambiances.json')) as object), 'ambiance inconnue');
	const { citation: _, ...publie } = { ...r.output, feuille: f };
	const texte = JSON.stringify(publie);
	exiger(!/[—–·’]/.test(texte), "typographie : pas de tiret long, de point médian ni d'apostrophe courbe");
	/* Un retour à la ligne ou un caractère invisible n'a rien à faire dans un libellé. */
	exiger(!/\\[nrtbf]|\\u00[01]|[\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(texte), 'caractère de contrôle ou invisible');
	exiger(!/https?:|www\./i.test(JSON.stringify({ ...publie, feuille: { ...f, source: undefined }, boite: r.output.boite.note })), 'aucune adresse hors de la source');

	const { champs } = r.output.presentation;
	exiger(isDeepStrictEqual(Object.keys(champs).sort(), f.champs.map((c) => c.id).sort()), 'presentation : une entrée par champ, ni plus ni moins');
	const connues = new Set(icones());
	for (const [k, c] of Object.entries(champs)) exiger(connues.has(c.icone), `presentation, ${k} : icône ${c.icone} inconnue`);
	exiger(connues.has(f.symbole), `symbole ${f.symbole} inconnu`);
	const { mm, sur } = r.output.boite;
	exiger(mm ? mm[0]! >= mm[1]! : !sur, 'boite : longueur puis largeur, et « sur » à false sans dimensions');
	const { ardoise, accent, plein, forme } = r.output.univers;
	exiger(plein && forme, 'univers : emblème absent');
	exiger(contraste('#ffffff', ardoise) >= 7, 'univers : ardoise trop claire');
	exiger(contraste(accent, ardoise) >= 3.5, 'univers : accent trop proche de l\'ardoise');

	if (!defauts.length)
		for (const ex of r.output.exemples)
			try {
				const n = Object.keys(ex.saisies).length;
				exiger(n >= f.joueurs.min && n <= f.joueurs.max, `exemple « ${ex.nom} » : ${n} joueurs`);
				const { totaux, gagnants } = jouerExemple(f, ex);
				exiger(isDeepStrictEqual(totaux, { ...ex.totaux }), `exemple « ${ex.nom} » : totaux calculés ${JSON.stringify(totaux)}, attendus ${JSON.stringify(ex.totaux)}`);
				exiger(isDeepStrictEqual(gagnants, ex.gagnants), `exemple « ${ex.nom} » : gagnants calculés ${JSON.stringify(gagnants)}`);
			} catch (e) {
				defauts.push(`exemple « ${ex.nom} » : ${(e as Error).message}`);
			}
	return defauts.length ? { ok: false, defauts } : { ok: true, valeur: { ...r.output, feuille: f } };
}

export const editeurConnu = (adresse: string): boolean => {
	if (!URL.canParse(adresse)) return false;
	const { protocol, hostname, port } = new URL(adresse);
	return protocol === 'https:' && !port && editeurs.some((e) => hostname === e || hostname.endsWith(`.${e}`));
};
const aplatir = (t: string) =>
	t.normalize('NFKC').replace(/\u00ad/g, '').replace(/[’‘]/g, "'").replace(/[«»“”"]/g, ' ').replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

/** Le passage cité est dans le livret, et contient tous les totaux du premier exemple. */
export function preuveDans(livret: string, p: Pick<Proposition, 'citation' | 'exemples'>): string | null {
	const citation = aplatir(p.citation);
	if (citation.length < 40) return "le livret ne donne pas d'exemple chiffré";
	if (!aplatir(livret).includes(citation)) return "le passage cité n'est pas dans le livret";
	const nombres = new Set((citation.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(',', '.'))));
	const totaux = Object.values(p.exemples[0]!.totaux);
	if (!totaux.length || totaux.some((t) => t === null || !nombres.has(t))) return "l'exemple du livret ne donne pas tous les totaux";
	return null;
}
/** `null` si la feuille peut être publiée sans relecture ; sinon la raison. */
export async function aRelire(p: Proposition, chercher: typeof fetch = fetch): Promise<string | null> {
	const url = p.feuille.source!.url!;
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

/** Ajoute une entrée à la fin d'un objet JSON sans réécrire les autres. */
export function ajouter(json: string, id: string, valeur: string): string {
	if (Object.hasOwn(JSON.parse(json) as object, id)) throw new Error(`${id} existe déjà`);
	const suite = json.replace(/\s*\}\s*$/, () => `,\n\t${JSON.stringify(id)}: ${valeur}\n}\n`);
	JSON.parse(suite);
	return suite;
}
export function ranger(p: Proposition): void {
	const { id } = p.feuille;
	const joli = (x: unknown) => JSON.stringify(x, null, '\t') + '\n';
	const ecrire = (f: string, t: string) => writeFileSync(join(racine, f), t);
	ecrire(`src/lib/jeux/${id}.json`, joli(p.feuille));
	ecrire(`tests/unitaires/exemples/${id}.json`, joli(p.exemples));
	ecrire('src/lib/presentations.json', ajouter(lire('src/lib/presentations.json'), id, JSON.stringify(p.presentation, null, '\t').replace(/\n/g, '\n\t')));
	ecrire('src/lib/boites.json', ajouter(lire('src/lib/boites.json'), id, JSON.stringify(p.boite, null, '\t').replace(/\n/g, '\n\t')));
	ecrire('src/lib/univers.json', ajouter(lire('src/lib/univers.json'), id, JSON.stringify(p.univers).replace(/":"/g, '": "').replace(/","/g, '", "')));
}
