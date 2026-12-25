import { fusionner } from '../moteur/fusion.ts';
import { migrerFeuille, migrerPartie } from '../moteur/migrations.ts';
import type { Documents, TypeDocument } from '../moteur/types.ts';
import type { Depot, Envoi } from './depot.ts';

const VERSION = 1;

/** Une étape par version du schéma. Ne jamais modifier une étape publiée. */
const ETAPES: ((base: IDBDatabase) => void)[] = [
	(base) => {
		base.createObjectStore('partie', { keyPath: 'id' });
		base.createObjectStore('joueur', { keyPath: 'id' });
		base.createObjectStore('feuille', { keyPath: 'id' });
		base.createObjectStore('reglage');
		base.createObjectStore('envoi', { keyPath: 'cle' });
	}
];

function attendre<T>(r: IDBRequest<T>): Promise<T> {
	return new Promise((ok, ko) => {
		r.onsuccess = () => ok(r.result);
		r.onerror = () => ko(r.error);
	});
}
function finir(tx: IDBTransaction): Promise<void> {
	return new Promise((ok, ko) => {
		tx.oncomplete = () => ok();
		tx.onerror = () => ko(tx.error);
		tx.onabort = () => ko(tx.error ?? new Error('Enregistrement interrompu'));
	});
}

function moderniser<T extends TypeDocument>(type: T, brut: unknown): Documents[T] {
	const d = brut as Record<string, unknown>;
	if (d.supprimeLe) return d as unknown as Documents[T];
	if (type === 'partie') return migrerPartie(d) as unknown as Documents[T];
	if (type === 'feuille')
		return {
			...d,
			feuille: migrerFeuille(d.feuille as Record<string, unknown>)
		} as unknown as Documents[T];
	return d as unknown as Documents[T];
}

/* Premier nom du site : le changer ferait disparaître les parties déjà enregistrées. */
export async function ouvrirDepot(nom = 'ardoise'): Promise<Depot> {
	const demande = indexedDB.open(nom, VERSION);
	demande.onupgradeneeded = (e) => {
		for (const etape of ETAPES.slice(e.oldVersion)) etape(demande.result);
	};
	const base = await attendre(demande);
	/* Un autre onglet ouvre une version plus récente : on lui laisse la place. */
	base.onversionchange = () => base.close();

	const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(nom);
	const prevenir = (type: TypeDocument, id: string) => canal?.postMessage({ type, id });

	const inscrire = (tx: IDBTransaction, type: TypeDocument, doc: Documents[TypeDocument]) => {
		const envoi: Envoi = { cle: `${type}:${doc.id}`, type, id: doc.id, modifieLe: doc.modifieLe };
		tx.objectStore('envoi').put(envoi);
	};

	const depot: Depot = {
		async lister(type) {
			const bruts = await attendre(base.transaction(type).objectStore(type).getAll());
			const docs = [];
			for (const b of bruts) {
				if (b.supprimeLe) continue;
				try {
					docs.push(moderniser(type, b));
				} catch (erreur) {
					console.error('Document illisible, conservé tel quel', b.id, erreur);
				}
			}
			return docs.sort((a, b) => b.modifieLe - a.modifieLe);
		},
		async lire(type, id) {
			const b = await attendre(base.transaction(type).objectStore(type).get(id));
			return b && !b.supprimeLe ? moderniser(type, b) : null;
		},
		async enregistrer(type, doc) {
			const tx = base.transaction([type, 'envoi'], 'readwrite');
			const fin = finir(tx);
			const magasin = tx.objectStore(type);
			const avant = await attendre(magasin.get(doc.id));
			const resultat = avant ? fusionner(type, moderniser(type, avant), doc) : doc;
			magasin.put(resultat);
			/* Une partie qui quitte le compte doit aussi en être retirée. */
			if (resultat.partage.type !== 'appareil' || (avant && avant.partage.type !== 'appareil'))
				inscrire(tx, type, resultat);
			await fin;
			prevenir(type, doc.id);
			return resultat;
		},
		async supprimer(type, id) {
			const tx = base.transaction([type, 'envoi'], 'readwrite');
			const fin = finir(tx);
			const magasin = tx.objectStore(type);
			const doc = await attendre(magasin.get(id));
			if (doc?.partage.type === 'appareil') magasin.delete(id);
			else if (doc) {
				const t = Math.max(Date.now(), doc.modifieLe + 1);
				const trace = {
					id,
					partage: doc.partage,
					creeLe: doc.creeLe,
					modifieLe: t,
					supprimeLe: t
				} as Documents[TypeDocument];
				magasin.put(trace);
				inscrire(tx, type, trace);
			}
			await fin;
			prevenir(type, id);
		},
		async recevoir(type, doc, remplacer = false) {
			const tx = base.transaction([type, 'envoi'], 'readwrite');
			const fin = finir(tx);
			const magasin = tx.objectStore(type);
			const avant = remplacer ? undefined : await attendre(magasin.get(doc.id));
			const resultat = avant ? fusionner(type, avant, doc) : doc;
			magasin.put(resultat);
			await fin;
			prevenir(type, doc.id);
		},
		async oublier(type, id) {
			const tx = base.transaction([type, 'envoi'], 'readwrite');
			const fin = finir(tx);
			tx.objectStore(type).delete(id);
			tx.objectStore('envoi').delete(`${type}:${id}`);
			await fin;
			prevenir(type, id);
		},
		file: () => attendre(base.transaction('envoi').objectStore('envoi').getAll()),
		async aEnvoyer({ type, id }) {
			const b = await attendre(base.transaction(type).objectStore(type).get(id));
			return b ? moderniser(type, b) : null;
		},
		async envoye(envois) {
			const tx = base.transaction('envoi', 'readwrite');
			const fin = finir(tx);
			const magasin = tx.objectStore('envoi');
			for (const e of envois) {
				const actuel = await attendre<Envoi | undefined>(magasin.get(e.cle));
				if (actuel?.modifieLe === e.modifieLe) magasin.delete(e.cle);
			}
			await fin;
		},
		reglage: (cle) => attendre(base.transaction('reglage').objectStore('reglage').get(cle)),
		async regler(cle, valeur) {
			const tx = base.transaction('reglage', 'readwrite');
			const fin = finir(tx);
			tx.objectStore('reglage').put(valeur, cle);
			await fin;
		},
		async illisibles() {
			const perdus: unknown[] = [];
			for (const type of ['partie', 'feuille'] as const)
				for (const b of await attendre(base.transaction(type).objectStore(type).getAll()))
					try {
						moderniser(type, b);
					} catch {
						perdus.push(b);
					}
			return perdus;
		}
	};
	return depot;
}
