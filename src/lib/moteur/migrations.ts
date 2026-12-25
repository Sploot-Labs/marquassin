import { FORMAT_FEUILLE, FORMAT_PARTIE } from './types.ts';

type Brut = Record<string, unknown>;
/** `migrations[n]` fait passer un document du format n au format n + 1. */
export type Migrations = Record<number, (d: Brut) => Brut>;

export const migrationsPartie: Migrations = {};
export const migrationsFeuille: Migrations = {};

export class FormatTropRecent extends Error {
	constructor() {
		super("Ces données viennent d'une version plus récente du site. Mettez le site à jour, puis réessayez.");
	}
}

export function migrer(document: Brut, migrations: Migrations, cible: number): Brut {
	let d = document;
	let format = typeof d.format === 'number' ? d.format : 1;
	if (format > cible) throw new FormatTropRecent();
	while (format < cible) {
		const etape = migrations[format];
		if (!etape) throw new Error(`Migration manquante depuis le format ${format}`);
		d = { ...etape(structuredClone(d)), format: ++format };
	}
	return d;
}

export function migrerFeuille(f: Brut): Brut {
	return migrer(f, migrationsFeuille, FORMAT_FEUILLE);
}

export function migrerPartie(p: Brut): Brut {
	const m = migrer(p, migrationsPartie, FORMAT_PARTIE);
	const f = m.feuille;
	return typeof f === 'object' && f !== null ? { ...m, feuille: migrerFeuille(f as Brut) } : m;
}
