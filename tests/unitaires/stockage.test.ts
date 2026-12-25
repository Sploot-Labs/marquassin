import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { avec, partie } from './aides.ts';
import { ouvrirDepot } from '../../src/lib/stockage/indexeddb.ts';
import { mettreDeCote, reprendreSecours } from '../../src/lib/etat/secours.ts';
import { exporter, importer } from '../../src/lib/stockage/echange.ts';
import type { Depot } from '../../src/lib/stockage/depot.ts';
import { saisir, changerPartage } from '../../src/lib/moteur/partie.ts';
import type { Joueur } from '../../src/lib/moteur/types.ts';

let n = 0;
let depot: Depot;
beforeEach(async () => {
	depot = await ouvrirDepot(`test-${n++}`);
});
const joueur = (id: string, nom = 'Zoé'): Joueur => ({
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
		await depot.enregistrer('partie', p);
		await depot.enregistrer('partie', saisir(p, 0, 'A', 'points', 3));
		const r = await depot.enregistrer('partie', saisir(p, 0, 'B', 'points', 4));
		expect(Object.keys(r.saisies).sort()).toEqual(['0|A|points', '0|B|points']);
		expect(await depot.lire('partie', p.id)).toEqual(r);
	});
	it("n'inscrit dans la file que ce qui est partagé", async () => {
		const p = partie('feuille-libre', 'A');
		await depot.enregistrer('partie', p);
		expect(await depot.file()).toEqual([]);
		const partagee = changerPartage(p, { type: 'compte', id: 'c' });
		await depot.enregistrer('partie', partagee);
		const file = await depot.file();
		expect(file).toHaveLength(1);
		await depot.enregistrer('partie', saisir(partagee, 0, 'A', 'points', 1));
		await depot.envoye(file);
		expect(await depot.file()).toHaveLength(1);
		await depot.envoye(await depot.file());
		expect(await depot.file()).toEqual([]);
	});
	it('supprimer efface le contenu et laisse une trace si le document est partagé', async () => {
		await depot.enregistrer('joueur', joueur('local'));
		await depot.supprimer('joueur', 'local');
		await depot.enregistrer('joueur', { ...joueur('c'), partage: { type: 'compte', id: 'x' } });
		await depot.supprimer('joueur', 'c');
		expect(await depot.lister('joueur')).toEqual([]);
		expect((await depot.file()).map((e) => e.id)).toEqual(['c']);
	});
	it('un document d’un format futur est gardé, et exporté', async () => {
		const p = { ...partie('feuille-libre', 'A'), format: 99 };
		await depot.recevoir('partie', p);
		expect(await depot.lister('partie')).toEqual([]);
		expect((await exporter(depot)).parties).toEqual([p]);
	});
});

describe('export et import', () => {
	it('restaure tout sur un appareil neuf, et deux imports ne doublent rien', async () => {
		const p = avec(partie('pixies', 'A', 'B'), [0, 'A', 'cartes', [1, 5]], [0, 'B', 'croix', 0]);
		await depot.enregistrer('partie', p);
		await depot.enregistrer('joueur', joueur('j'));
		await depot.regler('favoris', ['pixies']);
		const texte = JSON.stringify(await exporter(depot));
		const neuf = await ouvrirDepot(`neuf-${n}`);
		expect(await importer(neuf, texte)).toEqual({ ajoutes: 2, fusionnes: 0, refuses: [] });
		expect(await neuf.lire('partie', p.id)).toEqual(p);
		expect(await neuf.reglage('favoris')).toEqual(['pixies']);
		expect(await importer(neuf, texte)).toEqual({ ajoutes: 0, fusionnes: 0, refuses: [] });
	});
	it('refuse un élément abîmé et garde les autres', async () => {
		const s = await exporter(depot);
		s.joueurs = [joueur('bon'), { id: 'x' }, 'texte', { ...joueur('y'), nom: 'x'.repeat(500) }];
		const b = await importer(depot, JSON.stringify(s));
		expect(b.ajoutes).toBe(1);
		expect(b.refuses).toHaveLength(3);
	});
	it.each(['', '[]', '{"application":"autre"}', '{"application":"marquassin","format":2}'])(
		'explique le refus de « %s »',
		async (t) => {
			await expect(importer(depot, t)).rejects.toThrow(/Choisissez|Mettez/);
		}
	);
	it("n'accepte pas un partage venu du fichier", async () => {
		const s = await exporter(depot);
		s.joueurs = [{ ...joueur('z'), partage: { type: 'groupe', id: 'vole' } }];
		await importer(depot, JSON.stringify(s));
		expect((await depot.lire('joueur', 'z'))?.partage).toEqual({ type: 'appareil' });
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
		await depot.enregistrer('partie', saisir(p, 0, 'A', 'points', 3));
		mettreDeCote(saisir(p, 0, 'B', 'points', 4), r);
		await reprendreSecours(depot, r);
		expect(Object.keys((await depot.lire('partie', p.id))!.saisies).sort()).toEqual(['0|A|points', '0|B|points']);
		expect(r.length).toBe(0);
	});
	it('ne retire pas une copie plus récente', () => {
		const r = rangement();
		const p = partie('feuille-libre', 'A');
		const retirer = mettreDeCote(p, r);
		mettreDeCote(saisir(p, 0, 'A', 'points', 3), r);
		retirer();
		expect(r.length).toBe(1);
	});
});
