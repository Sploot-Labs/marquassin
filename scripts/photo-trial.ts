/**
 * Mesure la lecture sur de vraies photos : node scripts/photo-trial.ts <jeu> <dossier>
 * Le dossier contient des .jpg et un attendu.json :
 * { "01.jpg": { "cartes": [1, 5], "spirales": 12, "croix": 1, "zone": 4 } }
 * Chaque photo est envoyée à Anthropic et facturée.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { createPhotoReader, loadPhotoGames } from '../server/domains/photo/reader.ts';
import { fieldsOf } from '../src/lib/domains/games/model/fields.ts';
import type { Value } from '../src/lib/domains/games/model/sheet.ts';
import { needsCheck, readValue } from '../src/lib/domains/match/model/photo-reading.ts';

const [id, dossier] = process.argv.slice(2);
const jeu = loadPhotoGames().get(id ?? '');
if (!jeu || !dossier) throw new Error('Usage : node scripts/photo-trial.ts <jeu> <dossier>, pour un jeu qui a une fiche photo.');
const attendu = JSON.parse(readFileSync(join(dossier, 'attendu.json'), 'utf8')) as Record<string, Record<string, Value>>;
const champs = fieldsOf(jeu.feuille, 0);
for (const [photo, lignes] of Object.entries(attendu))
	for (const c of champs) if (!Object.hasOwn(lignes, c.id)) throw new Error(`${photo} : la ligne « ${c.id} » manque dans attendu.json.`);

const client = new Anthropic();
/* Dollars par million de jetons, claude-opus-5-6. */
const PRIX = { entree: 4, sortie: 20 };
let [cout, justes, total, muettes] = [0, 0, 0, 0];
const fausses: Record<string, number> = {};

async function essayer(photo: string, lignes: Record<string, Value>) {
	const debut = performance.now();
	let prix = 0;
	const lire = createPhotoReader(client, (u) => (prix = (u.input_tokens * PRIX.entree + u.output_tokens * PRIX.sortie) / 1e6));
	const sortie: string[] = [];
	total += champs.length;
	try {
		const l = await lire(jeu!, readFileSync(join(dossier!, photo)).toString('base64'));
		if (!l.lisible) sortie.push(`  illisible : ${l.probleme}`);
		for (const c of champs) {
			const ligne = l.champs[c.id]!;
			const lue = l.lisible ? readValue(c, ligne) : null;
			if (JSON.stringify(lue) === JSON.stringify(lignes[c.id])) {
				justes++;
				continue;
			}
			fausses[c.id] = (fausses[c.id] ?? 0) + 1;
			const signalee = !l.lisible || needsCheck(ligne);
			if (!signalee) muettes++;
			sortie.push(`  ${c.id} : lu ${JSON.stringify(lue)}, attendu ${JSON.stringify(lignes[c.id])}${signalee ? ', signalé' : ', NON SIGNALÉ'}`);
			for (const e of ligne.elements) sortie.push(`    ${e.valeur} ${e.libelle}${e.sur ? '' : ' (douteux)'}`);
			if (ligne.doute) sortie.push(`    doute : ${ligne.doute}`);
		}
	} catch (e) {
		for (const c of champs) fausses[c.id] = (fausses[c.id] ?? 0) + 1;
		sortie.push(`  échec : ${e instanceof Error ? e.message : String(e)}`);
	}
	cout += prix;
	console.log([`${photo}, ${((performance.now() - debut) / 1000).toFixed(1)} s, ${prix.toFixed(3)} $`, ...sortie].join('\n'));
}
/* Quatre photos à la fois : l'essai reste court sans buter sur les limites de débit. */
const file = Object.entries(attendu);
await Promise.all(
	Array.from({ length: 4 }, async () => {
		for (let x = file.shift(); x; x = file.shift()) await essayer(...x);
	})
);
console.log(`\n${justes} lignes justes sur ${total}, ${muettes} erreurs non signalées, ${cout.toFixed(2)} $.`);
console.log('Lignes fausses :', fausses);
