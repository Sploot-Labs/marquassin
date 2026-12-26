import { calculer, champsDe, aUneFinale, type Manche, type Resultats } from './calcul.ts';
import { lireSaisie, nomManche } from './partie.ts';
import type { Champ, Partie, Valeur } from './types.ts';

const nombre = new Intl.NumberFormat('fr-FR');
/** Nombre à la française, avec un vrai signe moins. */
export function ecrireNombre(n: number): string {
	return nombre.format(n).replace('-', '\u2212');
}

export function ecrireValeur(champ: Champ, v: Valeur | null): string {
	if (champ.type === 'case') return v === true ? 'Oui' : 'Non';
	if (v === null) return '';
	if (Array.isArray(v)) return v.length ? [...v].sort((a, b) => a - b).join(', ') : '0';
	return typeof v === 'number' ? ecrireNombre(v) : '';
}

/** Remarque sur une valeur inattendue, sans empêcher de l'enregistrer. Vide si tout va bien. */
export function avisLimites(c: Champ, v: Valeur | null): string {
	if ((c.type !== 'nombre' && c.type !== 'compteur') || typeof v !== 'number') return '';
	if (c.type === 'compteur' && c.valeurs)
		return c.valeurs.includes(v) ? '' : `Inhabituel : ${ecrireNombre(v)} ne fait pas partie des valeurs prévues.`;
	if (c.min !== undefined && v < c.min) return `Inhabituel : le minimum est ${ecrireNombre(c.min)}.`;
	if (c.max !== undefined && v > c.max) return `Inhabituel : le maximum est ${ecrireNombre(c.max)}.`;
	return '';
}

export function enumerer(noms: string[]): string {
	return noms.length < 2 ? (noms[0] ?? '') : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`;
}

/** Phrase de résultat, commune à l'écran, au résumé et à l'impression. */
export function phraseResultat(partie: Partie, r: Resultats = calculer(partie)): string {
	const gagnants = r.classement.filter((x) => x.gagnant);
	const victoire = gagnants[0]?.victoire;
	if (victoire && gagnants.length === 1)
		return `Victoire de ${gagnants[0]!.participant.nom} : ${victoire.toLowerCase()}.`;
	const total = gagnants[0]?.total;
	if (gagnants.length === 0 || total === null || total === undefined)
		return 'Aucun score saisi.';
	const points = `${ecrireNombre(total)} ${Math.abs(total) > 1 ? 'points' : 'point'}`;
	if (partie.feuille.mode === 'cooperatif') return `Score du groupe : ${points}.`;
	if (r.classement.length < 2) return `${gagnants[0]!.participant.nom} : ${points}.`;
	if (gagnants.length === 1) {
		const fin = r.departage ? `, départage : ${r.departage.toLowerCase()}` : '';
		return `Victoire de ${gagnants[0]!.participant.nom} avec ${points}${fin}.`;
	}
	return `Victoire partagée entre ${enumerer(gagnants.map((g) => g.participant.nom))} avec ${points}.`;
}

export function resume(partie: Partie): string {
	const r = calculer(partie);
	const jour = new Date(partie.termineeLe ?? partie.creeLe).toLocaleDateString('fr-FR', {
		dateStyle: 'long'
	});
	const lignes = r.classement.map(
		(x) =>
			`${x.rang}. ${x.participant.nom} : ${x.total === null ? 'aucun score' : ecrireNombre(x.total)}`
	);
	const tete =
		partie.statut === 'terminee' ? phraseResultat(partie, r) : 'Partie en cours.';
	return [`${partie.feuille.nom}, ${jour}`, tete, ...lignes, partie.note && `Note : ${partie.note}`]
		.filter(Boolean)
		.join('\n');
}

/* Un tableur exécute une cellule de texte qui commence ainsi. */
function cellule(x: string | number | null): string {
	if (x === null) return '';
	if (typeof x === 'number') return String(x).replace('.', ',');
	const sur = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
	return /[";\n\r]/.test(sur) ? `"${sur.replaceAll('"', '""')}"` : sur;
}

/** CSV lisible par un tableur en français : point-virgule et marque d'encodage. */
export function csv(partie: Partie): string {
	const r = calculer(partie);
	const { feuille, participants } = partie;
	const lignes: (string | number | null)[][] = [
		['Manche', 'Catégorie', ...participants.map((p) => p.nom)]
	];
	const etapes: Manche[] = Array.from({ length: partie.manches }, (_, i) => i);
	if (aUneFinale(feuille)) etapes.push('F');
	for (const m of etapes) {
		for (const c of champsDe(feuille, m))
			lignes.push([
				nomManche(feuille, m),
				c.libelle,
				...participants.map((p) => {
					const v = lireSaisie(partie, m, p.id, c.id);
					return typeof v === 'number' ? v : ecrireValeur(c, v);
				})
			]);
		lignes.push([
			nomManche(feuille, m),
			'Score',
			...r.participants.map((x) => (m === 'F' ? (x.finale?.score ?? null) : x.manches[m]!.score))
		]);
	}
	lignes.push(['Total', '', ...r.participants.map((x) => x.total)]);
	lignes.push(['Rang', '', ...r.participants.map((x) => (x.participant.retire ? null : x.rang))]);
	return '\ufeff' + lignes.map((l) => l.map(cellule).join(';')).join('\r\n') + '\r\n';
}
