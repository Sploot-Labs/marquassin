import { fusionner } from '../moteur/fusion.ts';
import { TYPES, type Depot, type Documents, type TypeDocument } from './depot.ts';
import { lireDocument, objet } from '../moteur/lecture.ts';

export const TAILLE_MAX = 20 * 1024 * 1024;
const NOMBRE_MAX = 20_000;

export interface Sauvegarde {
	application: 'marquassin';
	format: 1;
	exporteLe: string;
	joueurs: unknown[];
	feuilles: unknown[];
	parties: unknown[];
	favoris: string[];
}

export async function exporter(depot: Depot): Promise<Sauvegarde> {
	const [joueurs, feuilles, parties, illisibles] = await Promise.all([
		depot.lister('joueur'),
		depot.lister('feuille'),
		depot.lister('partie'),
		depot.illisibles()
	]);
	return {
		application: 'marquassin',
		format: 1,
		exporteLe: new Date().toISOString(),
		joueurs,
		feuilles,
		parties: [...parties, ...illisibles],
		favoris: (await depot.reglage<string[]>('favoris')) ?? []
	};
}

export interface Bilan {
	ajoutes: number;
	fusionnes: number;
	refuses: { nom: string; raison: string }[];
}

function nommer(d: unknown): string {
	if (!objet(d)) return 'Élément sans nom';
	const f = objet(d.feuille) ? d.feuille.nom : d.nom;
	return typeof f === 'string' ? f.slice(0, 60) : 'Élément sans nom';
}

/** Lit un fichier non fiable. Rien n'est écrasé : tout est fusionné. */
export async function importer(depot: Depot, texte: string): Promise<Bilan> {
	if (texte.length > TAILLE_MAX) throw new Error('Ce fichier dépasse 20 Mo. Choisissez un export du site.');
	let brut: unknown;
	try {
		brut = JSON.parse(texte);
	} catch {
		throw new Error("Ce fichier n'est pas du JSON valide. Choisissez un export du site.");
	}
	/* « ardoise » : premier nom du site, ses exports restent lisibles. */
	if (!objet(brut) || !['marquassin', 'ardoise'].includes(brut.application as string))
		throw new Error("Ce fichier ne vient pas de Marquassin. Choisissez un export du site.");
	if (brut.format !== 1)
		throw new Error("Cet export vient d'une version plus récente. Mettez le site à jour, puis réessayez.");

	const bilan: Bilan = { ajoutes: 0, fusionnes: 0, refuses: [] };
	const cles = { joueur: 'joueurs', feuille: 'feuilles', partie: 'parties' } as const;
	let vus = 0;
	for (const type of TYPES) {
		const liste = brut[cles[type]];
		if (!Array.isArray(liste)) continue;
		for (const d of liste) {
			if (++vus > NOMBRE_MAX) throw new Error("Ce fichier contient trop d'éléments. L'import s'est arrêté.");
			const l = lireDocument(type, d);
			if (!l.ok) {
				bilan.refuses.push({ nom: nommer(d), raison: l.message });
				continue;
			}
			const present = await depot.lire(type, l.valeur.id);
			/* Un fichier ne peut pas envoyer des données vers un compte ou un groupe. */
			const partage = present?.partage ?? { type: 'appareil' as const };
			const doc = { ...l.valeur, partage };
			if (present) {
				const fusion = fusionner(type, present, doc);
				if (JSON.stringify(fusion) === JSON.stringify(present)) continue;
				bilan.fusionnes++;
			} else bilan.ajoutes++;
			await depot.enregistrer(type, doc);
		}
	}
	if (Array.isArray(brut.favoris)) {
		const recus = brut.favoris.filter((x) => typeof x === 'string' && x.length < 65).slice(0, 500);
		const actuels = (await depot.reglage<string[]>('favoris')) ?? [];
		await depot.regler('favoris', [...new Set([...actuels, ...recus])]);
	}
	return bilan;
}
