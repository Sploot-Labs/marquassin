/**
 * Contrôle le résultat sans IA et range les fichiers : node scripts/game-request/check.ts resultat.json
 * Écrit statut, id, nom, auto et raison (les noms que lit le workflow) dans GITHUB_OUTPUT, et le message à publier dans message.md.
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { textBlock } from '../../server/domains/game-requests/github.ts';
import { aRelire, store, verifier } from './proposal.ts';

const d = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as { status?: unknown; question?: unknown; proposition?: unknown };
const rendre = (o: Record<string, string>) => {
	for (const [k, x] of Object.entries(o)) {
		const ligne = `${k}=${x.replace(/[\r\n]+/g, ' ')}\n`;
		if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, ligne);
		else process.stdout.write(ligne);
	}
};
if (d.status === 'question' && typeof d.question === 'string') {
	writeFileSync('message.md', `Il manque une information pour écrire la feuille :\n\n${textBlock(d.question.slice(0, 600))}\n\nRépondez ici. Une personne de l'équipe relancera la préparation en remettant l'étiquette \`jeu\`.\n`);
	rendre({ statut: 'question' });
} else {
	const v = d.status === 'pret' ? verifier(d.proposition) : null;
	if (!v?.ok) {
		if (v) console.error(v.defauts.join('\n'));
		writeFileSync('message.md', "La feuille n'a pas pu être préparée automatiquement. Une personne de l'équipe va regarder.\n");
		rendre({ statut: 'echec' });
	} else {
		const raison = await aRelire(v.value);
		store(v.value);
		rendre({ statut: 'pret', id: v.value.sheet.id, nom: v.value.sheet.name, auto: raison ? 'non' : 'oui', raison: raison ?? 'exemple du livret retrouvé au point près' });
	}
}
