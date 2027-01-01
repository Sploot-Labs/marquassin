/** Contrôle un ou plusieurs jeux sans toucher au reste : node scripts/check-game.ts skyjo pixies */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseSheet } from '../src/lib/domains/games/model/sheet-schema.ts';
import { CATALOG } from './games.ts';
import { jouerExemple, type Exemple } from '../tests/unitaires/aides.ts';

let faux = 0;
const dire = (ok: boolean, texte: string) => {
	if (!ok) faux++;
	console.log(`${ok ? 'ok  ' : 'FAUX'} ${texte}`);
};
for (const id of process.argv.slice(2))
	try {
		const l = parseSheet(JSON.parse(readFileSync(join(CATALOG, id, 'sheet.json'), 'utf8')));
		dire(l.ok, `${id} : format${l.ok ? '' : `, ${l.message}`}`);
		if (!l.ok) continue;
		dire(l.value.id === id, `${id} : identifiant`);
		dire(Boolean(l.value.source?.url), `${id} : source avec adresse`);
		dire(!/[—–·’]/.test(JSON.stringify(l.value)), `${id} : typographie`);
		const exemples = JSON.parse(readFileSync(join(CATALOG, id, 'examples.json'), 'utf8')) as Exemple[];
		dire(exemples.length > 0, `${id} : au moins un exemple`);
		for (const ex of exemples) {
			const r = jouerExemple(id, ex);
			const ok = isDeepStrictEqual(r.totaux, ex.totaux) && (!ex.gagnants || isDeepStrictEqual(r.gagnants, ex.gagnants));
			dire(ok, `${id} : ${ex.nom}${ok ? '' : `, obtenu ${JSON.stringify(r)}`}`);
		}
	} catch (e) {
		dire(false, `${id} : ${(e as Error).message}`);
	}
process.exitCode = faux ? 1 : 0;
