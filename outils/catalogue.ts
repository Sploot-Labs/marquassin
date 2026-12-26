/**
 * Valide chaque jeu de src/lib/jeux et écrit l'index léger de la bibliothèque.
 * Un jeu invalide, sans source ou sans exemple testé arrête la construction.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireFiche } from '../src/lib/moteur/fiche.ts';
import { lireFeuille } from '../src/lib/moteur/schema.ts';

const dossier = join(import.meta.dirname, '../src/lib/jeux');
const exemples = join(import.meta.dirname, '../tests/unitaires/exemples');

const ambiances = JSON.parse(readFileSync(join(dossier, '../ambiances.json'), 'utf8')) as object;

const index = readdirSync(dossier)
	.filter((f) => f.endsWith('.json'))
	.map((fichier) => {
		const lecture = lireFeuille(JSON.parse(readFileSync(join(dossier, fichier), 'utf8')));
		if (!lecture.ok) throw new Error(`${fichier} : ${lecture.message}`);
		const f = lecture.valeur;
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
	const feuille = lireFeuille(JSON.parse(readFileSync(join(dossier, fichier), 'utf8')));
	if (!feuille.ok) throw new Error(`${fichier} : ${feuille.message}`);
	const fiche = lireFiche(JSON.parse(readFileSync(join(photos, fichier), 'utf8')), feuille.valeur);
	if (!fiche.ok) throw new Error(`photos/${fichier} : ${fiche.message}`);
}

const texte =
	'// Fichier produit par « npm run jeux ». Ne pas modifier à la main.\n' +
	"import type { EntreeCatalogue } from './index.ts';\n\n" +
	`export const catalogue: EntreeCatalogue[] = ${JSON.stringify(index, null, '\t')};\n`;
writeFileSync(join(dossier, 'catalogue.ts'), texte);
console.log(`${index.length} jeux valides.`);
