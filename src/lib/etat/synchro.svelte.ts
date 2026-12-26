import { changerPartage } from '../moteur/partie.ts';
import { TYPES, type Documents, type Envoi, type TypeDocument } from '../stockage/depot.ts';
import type { Partage, Partie } from '../moteur/types.ts';
import { appeler, direErreur, ErreurApi } from './api.ts';
import { app, ecouterDocuments, messages, type Compte, type Groupe, type Liens } from './app.svelte.ts';

interface ReponseSynchro {
	compte: Compte;
	groupes: Groupe[];
	liens?: Liens;
	documents: { type: TypeDocument; contenu: Documents[TypeDocument] }[];
	retraits: { type: TypeDocument; id: string; portee: string }[];
	curseurs: Record<string, number>;
	encore: boolean;
	refuses: { motif: string; type: TypeDocument; id: string; raison: string; contenu?: Documents[TypeDocument] }[];
}
const LOT = 50;
const OCTETS = 3_000_000;
const portee = (p: Partage) => (p.type === 'appareil' ? null : `${p.type}:${p.id}`);

class Synchro {
	etat = $state<'repos' | 'en-cours' | 'erreur' | 'deconnecte'>('repos');
	message = $state('');
	derniere = $state<number | null>(null);
	#actif = false;
	#minuteur: ReturnType<typeof setTimeout> | undefined;
	#encours: Promise<void> | null = null;
	#apres: Promise<void> | null = null;

	demarrer() {
		if (this.#actif) return;
		this.#actif = true;
		ecouterDocuments(async () => {
			if ((await (await app.depot()).file()).length) this.bientot(1500);
		});
		addEventListener('online', () => this.bientot(0));
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') this.bientot(0);
		});
		setInterval(() => {
			if (document.visibilityState === 'visible') this.bientot(0);
		}, 30_000);
		this.bientot(0);
	}
	bientot(ms: number) {
		clearTimeout(this.#minuteur);
		this.#minuteur = setTimeout(() => void this.lancer(), ms);
	}
	/** Une seule synchronisation à la fois. Demandée en cours de route, elle repart ensuite : la file a pu grandir. */
	lancer(): Promise<void> {
		if (this.#encours)
			return (this.#apres ??= this.#encours.then(() => {
				this.#apres = null;
				return this.lancer();
			}));
		this.#encours = this.#synchroniser().finally(() => (this.#encours = null));
		return this.#encours;
	}

	async #synchroniser() {
		if (!app.compte || this.etat === 'deconnecte') return;
		if (!navigator.onLine) return;
		this.etat = 'en-cours';
		try {
			while (await this.#tour());
			this.etat = 'repos';
			this.message = '';
			this.derniere = Date.now();
		} catch (e) {
			this.message = direErreur(e);
			this.etat = e instanceof ErreurApi && e.statut === 401 ? 'deconnecte' : 'erreur';
			if (this.etat === 'deconnecte')
				messages.dire('Votre session a expiré. Reconnectez-vous depuis la page Compte pour synchroniser.');
		}
	}

	/** Un aller-retour. Rend vrai s'il en faut un autre. */
	async #tour(): Promise<boolean> {
		const compte = app.compte;
		if (!compte) return false;
		const depot = await app.depot();
		const cleCurseurs = `curseurs:${compte.id}`;
		const depuis = (await depot.reglage<Record<string, number>>(cleCurseurs)) ?? {};

		const file = await depot.file();
		const envois: Envoi[] = [];
		const documents: unknown[] = [];
		const retraits: { type: string; id: string }[] = [];
		let octets = 0;
		for (const envoi of file) {
			if (envois.length >= LOT || octets > OCTETS) break;
			const contenu = await depot.aEnvoyer(envoi);
			envois.push({ ...envoi, modifieLe: contenu?.modifieLe ?? envoi.modifieLe });
			if (!contenu) continue;
			if (contenu.partage.type === 'appareil') retraits.push({ type: envoi.type, id: envoi.id });
			else {
				documents.push({ type: envoi.type, contenu });
				octets += JSON.stringify(contenu).length;
			}
		}

		const r = await appeler<ReponseSynchro>('POST', '/synchro', { depuis, documents, retraits });
		if (app.compte?.id !== compte.id) return false;

		/* Heure fausse : tout reste dans la file jusqu'à ce qu'elle soit réglée. */
		const horloge = r.refuses.find((x) => x.motif === 'horloge');
		if (horloge) throw new Error(horloge.raison);
		for (const x of r.refuses) {
			if (x.contenu) await depot.recevoir(x.type, x.contenu, true);
			else if (x.motif === 'acces') await this.#garderIci(x.type, x.id);
			messages.dire(
				x.motif === 'acces'
					? "Un élément n'est plus accessible dans son groupe. Il est gardé sur cet appareil."
					: `Un élément n'a pas été synchronisé : ${x.raison}`
			);
		}
		await depot.envoye(envois);
		for (const d of r.documents) await depot.recevoir(d.type, d.contenu);
		for (const x of r.retraits) {
			const local = await depot.aEnvoyer({ cle: '', type: x.type, id: x.id, modifieLe: 0 });
			const recue = x.portee === `recues:${compte.id}` && local?.partage.type === 'compte' && local.partage.id !== compte.id;
			if (local && (recue || portee(local.partage) === x.portee)) await depot.oublier(x.type, x.id);
		}
		await depot.regler(cleCurseurs, r.curseurs);
		if (JSON.stringify(app.groupes) !== JSON.stringify(r.groupes)) await app.regler('groupes', r.groupes);
		if (r.liens && JSON.stringify(app.liens) !== JSON.stringify(r.liens)) await app.regler('liens', r.liens);
		if (r.compte.nom !== compte.nom) await app.regler('compte', r.compte);
		/* La file n'a pas été lue jusqu'au bout : il reste des envois. */
		return r.encore || envois.length >= LOT || octets > OCTETS;
	}

	async #garderIci(type: TypeDocument, id: string) {
		const depot = await app.depot();
		const doc = await depot.lire(type, id);
		if (doc) await depot.recevoir(type, { ...doc, partage: { type: 'appareil' } }, true);
	}

	/** Ce qui n'existe que sur cet appareil. */
	async locaux(): Promise<{ type: TypeDocument; doc: Documents[TypeDocument] }[]> {
		const depot = await app.depot();
		const l = [];
		for (const type of TYPES)
			for (const doc of await depot.lister(type)) if (doc.partage.type === 'appareil') l.push({ type, doc });
		return l;
	}
	async ajouterAuCompte() {
		if (!app.compte) return;
		const partage: Partage = { type: 'compte', id: app.compte.id };
		const depot = await app.depot();
		for (const { type, doc } of await this.locaux())
			await depot.enregistrer(
				type,
				type === 'partie'
					? changerPartage(doc as Partie, partage)
					: { ...doc, partage, modifieLe: Math.max(Date.now(), doc.modifieLe + 1) }
			);
		await this.lancer();
	}

	async connecte(d: { compte: Compte; groupes: Groupe[] }) {
		/* Un autre compte que celui de cet appareil : ses données restent ici, en copies locales. */
		if (app.compte && app.compte.id !== d.compte.id) await this.oublierCompte(true);
		await app.regler('compte', d.compte);
		await app.regler('groupes', d.groupes);
		await app.regler('partage', { type: 'compte', id: d.compte.id });
		this.etat = 'repos';
		this.demarrer();
		await this.lancer();
	}
	/** Oublie le compte. `garder` transforme les copies en données locales. */
	async oublierCompte(garder: boolean) {
		const depot = await app.depot();
		for (const type of TYPES)
			for (const doc of await depot.lister(type)) {
				if (doc.partage.type === 'appareil') continue;
				await depot.oublier(type, doc.id);
				if (garder) await depot.recevoir(type, { ...doc, partage: { type: 'appareil' } }, true);
			}
		await depot.envoye(await depot.file());
		if (app.compte) await depot.regler(`curseurs:${app.compte.id}`, {});
		await app.regler('compte', null);
		await app.regler('groupes', []);
		await app.regler('liens', null);
		await app.regler('partage', { type: 'appareil' });
		this.etat = 'repos';
		this.message = '';
	}
}
export const synchro = new Synchro();
