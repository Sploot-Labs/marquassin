/**
 * Valide chaque jeu de src/lib/jeux et écrit l'index léger de la bibliothèque.
 * Un jeu invalide, sans source ou sans exemple testé arrête la construction.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSheet } from '../src/lib/domains/games/model/sheet-schema.ts';
import { parsePhotoSheet } from '../src/lib/domains/match/model/photo-sheet.ts';

const dossier = join(import.meta.dirname, '../src/lib/jeux');
const exemples = join(import.meta.dirname, '../tests/unitaires/exemples');

const ambiances = JSON.parse(readFileSync(join(dossier, '../ambiances.json'), 'utf8')) as object;

const index = readdirSync(dossier)
	.filter((f) => f.endsWith('.json'))
	.map((fichier) => {
		const lecture = parseSheet(JSON.parse(readFileSync(join(dossier, fichier), 'utf8')));
		if (!lecture.ok) throw new Error(`${fichier} : ${lecture.message}`);
		const f = lecture.value;
		if (`${f.id}.json` !== fichier) throw new Error(`${fichier} : l'identifiant doit suivre le nom`);
		if (!f.source && !f.id.startsWith('feuille-libre')) throw new Error(`${fichier} : source absente`);
		if (!existsSync(join(exemples, fichier))) throw new Error(`${fichier} : aucun exemple dans tests/unitaires/exemples`);
		if (f.ambiance && !(f.ambiance in ambiances)) throw new Error(`${fichier} : ambiance inconnue`);
		return {
			id: f.id,
			nom: f.nom,
			symbole: f.symbole,
			ambiance: f.ambiance,
			motsCles: f.motsCles ?? [],
			joueurs: f.joueurs,
			mode: f.mode,
			gagnant: f.gagnant,
			manches: f.manches
		};
	})
	.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));

/* Les fiches photo suivent les feuilles, ligne pour ligne. */
const photos = join(dossier, '../photos');
for (const fichier of readdirSync(photos)) {
	if (!existsSync(join(dossier, fichier))) throw new Error(`photos/${fichier} : aucun jeu de ce nom`);
	const feuille = parseSheet(JSON.parse(readFileSync(join(dossier, fichier), 'utf8')));
	if (!feuille.ok) throw new Error(`${fichier} : ${feuille.message}`);
	const fiche = parsePhotoSheet(JSON.parse(readFileSync(join(photos, fichier), 'utf8')), feuille.value);
	if (!fiche.ok) throw new Error(`photos/${fichier} : ${fiche.message}`);
}

const texte =
	'// Fichier produit par « npm run jeux ». Ne pas modifier à la main.\n' +
	"import type { CatalogEntry } from '../domains/games/model/catalog-entry.ts';\n\n" +
	`export const catalogue: CatalogEntry[] = ${JSON.stringify(index, null, '\t')};\n`;
writeFileSync(join(dossier, 'catalogue.ts'), texte);
console.log(`${index.length} jeux valides.`);
