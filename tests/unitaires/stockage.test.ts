import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { avec, partie } from './aides.ts';
import { changeShare, enterValue } from '../../src/lib/domains/match/model/play.ts';
import type { Player } from '../../src/lib/domains/players/model/player.ts';
import { exportBackup, importBackup } from '../../src/lib/shared/storage/backup-file.ts';
import { openStore } from '../../src/lib/shared/storage/indexeddb.ts';
import { restoreDrafts, saveDraft } from '../../src/lib/shared/storage/rescue.ts';
import type { Store } from '../../src/lib/shared/storage/store.ts';

let n = 0;
let depot: Store;
beforeEach(async () => {
	depot = await openStore(`test-${n++}`);
});
const joueur = (id: string, nom = 'Zoé'): Player => ({
	id,
	nom,
	couleur: 'rouge',
	symbole: 'lune',
	partage: { type: 'appareil' },
	creeLe: 1,
	modifieLe: 1
});

describe('dépôt', () => {
	it('deux onglets qui écrivent la même partie ne perdent rien', async () => {
		const p = partie('feuille-libre', 'A', 'B');
		await depot.save('partie', p);
		await depot.save('partie', enterValue(p, 0, 'A', 'points', 3));
		const r = await depot.save('partie', enterValue(p, 0, 'B', 'points', 4));
		expect(Object.keys(r.saisies).sort()).toEqual(['0|A|points', '0|B|points']);
		expect(await depot.get('partie', p.id)).toEqual(r);
	});
	it("n'inscrit dans la file que ce qui est partagé", async () => {
		const p = partie('feuille-libre', 'A');
		await depot.save('partie', p);
		expect(await depot.queue()).toEqual([]);
		const partagee = changeShare(p, { type: 'compte', id: 'c' });
		await depot.save('partie', partagee);
		const file = await depot.queue();
		expect(file).toHaveLength(1);
		await depot.save('partie', enterValue(partagee, 0, 'A', 'points', 1));
		await depot.markSent(file);
		expect(await depot.queue()).toHaveLength(1);
		await depot.markSent(await depot.queue());
		expect(await depot.queue()).toEqual([]);
	});
	it('supprimer efface le contenu et laisse une trace si le document est partagé', async () => {
		await depot.save('joueur', joueur('local'));
		await depot.delete('joueur', 'local');
		await depot.save('joueur', { ...joueur('c'), partage: { type: 'compte', id: 'x' } });
		await depot.delete('joueur', 'c');
		expect(await depot.list('joueur')).toEqual([]);
		expect((await depot.queue()).map((e) => e.id)).toEqual(['c']);
	});
	it('un document d’un format futur est gardé, et exporté', async () => {
		const p = { ...partie('feuille-libre', 'A'), format: 99 };
		await depot.receive('partie', p);
		expect(await depot.list('partie')).toEqual([]);
		expect((await exportBackup(depot)).parties).toEqual([p]);
	});
});

describe('version of the database', () => {
	it('creates version 1', async () => {
		const name = `version-${n++}`;
		await openStore(name);
		expect((await indexedDB.databases()).find((d) => d.name === name)?.version).toBe(1);
	});
	it('opens and reads a database already moved to version 2', async () => {
		const name = `version-${n++}`;
		const before = await openStore(name);
		await before.save('joueur', joueur('a'));
		await new Promise<void>((ok, ko) => {
			const request = indexedDB.open(name, 2);
			request.onsuccess = () => (request.result.close(), ok());
			request.onerror = () => ko(request.error);
		});
		const after = await openStore(name);
		expect(await after.list('joueur')).toEqual([joueur('a')]);
		await after.save('joueur', joueur('b'));
		expect(await after.list('joueur')).toHaveLength(2);
	});
});

describe('export et import', () => {
	it('restaure tout sur un appareil neuf, et deux imports ne doublent rien', async () => {
		const p = avec(partie('pixies', 'A', 'B'), [0, 'A', 'cartes', [1, 5]], [0, 'B', 'croix', 0]);
		await depot.save('partie', p);
		await depot.save('joueur', joueur('j'));
		await depot.setSetting('favoris', ['pixies']);
		const texte = JSON.stringify(await exportBackup(depot));
		const neuf = await openStore(`neuf-${n}`);
		expect(await importBackup(neuf, texte)).toEqual({ added: 2, merged: 0, rejected: [] });
		expect(await neuf.get('partie', p.id)).toEqual(p);
		expect(await neuf.getSetting('favoris')).toEqual(['pixies']);
		expect(await importBackup(neuf, texte)).toEqual({ added: 0, merged: 0, rejected: [] });
	});
	it('refuse un élément abîmé et garde les autres', async () => {
		const s = await exportBackup(depot);
		s.joueurs = [joueur('bon'), { id: 'x' }, 'texte', { ...joueur('y'), nom: 'x'.repeat(500) }];
		const b = await importBackup(depot, JSON.stringify(s));
		expect(b.added).toBe(1);
		expect(b.rejected).toHaveLength(3);
	});
	it.each(['', '[]', '{"application":"autre"}', '{"application":"marquassin","format":2}'])(
		'explique le refus de « %s »',
		async (t) => {
			await expect(importBackup(depot, t)).rejects.toThrow(/Choisissez|Mettez/);
		}
	);
	it("n'accepte pas un partage venu du fichier", async () => {
		const s = await exportBackup(depot);
		s.joueurs = [{ ...joueur('z'), partage: { type: 'groupe', id: 'vole' } }];
		await importBackup(depot, JSON.stringify(s));
		expect((await depot.get('joueur', 'z'))?.partage).toEqual({ type: 'appareil' });
	});
});

describe('copie de secours', () => {
	const rangement = () => {
		const m = new Map<string, string>();
		return {
			getItem: (c: string) => m.get(c) ?? null,
			setItem: (c: string, v: string) => void m.set(c, v),
			removeItem: (c: string) => void m.delete(c),
			key: (i: number) => [...m.keys()][i] ?? null,
			get length() {
				return m.size;
			}
		};
	};
	it('rend la saisie dont l\'écriture a été interrompue, sans écraser les autres', async () => {
		const r = rangement();
		const p = partie('feuille-libre', 'A', 'B');
		await depot.save('partie', enterValue(p, 0, 'A', 'points', 3));
		saveDraft(enterValue(p, 0, 'B', 'points', 4), r);
		await restoreDrafts(depot, r);
		expect(Object.keys((await depot.get('partie', p.id))!.saisies).sort()).toEqual(['0|A|points', '0|B|points']);
		expect(r.length).toBe(0);
	});
	it('ne retire pas une copie plus récente', () => {
		const r = rangement();
		const p = partie('feuille-libre', 'A');
		const retirer = saveDraft(p, r);
		saveDraft(enterValue(p, 0, 'A', 'points', 3), r);
		retirer();
		expect(r.length).toBe(1);
	});
});
