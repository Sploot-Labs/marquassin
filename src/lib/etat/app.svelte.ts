import type { Depot, TypeDocument } from '../stockage/depot.ts';
import { ouvrirDepot } from '../stockage/indexeddb.ts';
import type { Partage } from '../moteur/types.ts';
import { reprendreSecours } from './secours.ts';

export type Theme = 'auto' | 'clair' | 'sombre';
export interface Compte {
	id: string;
	nom: string;
}
export interface Groupe {
	id: string;
	nom: string;
	role: 'admin' | 'membre';
}

function local(cle: string, valeur?: string): string | null {
	try {
		if (valeur !== undefined) localStorage.setItem(cle, valeur);
		return localStorage.getItem(cle);
	} catch {
		return null;
	}
}
export { local };

class App {
	theme = $state<Theme>('auto');
	ecranAllume = $state(false);
	favoris = $state.raw<string[]>([]);
	compte = $state.raw<Compte | null>(null);
	groupes = $state.raw<Groupe[]>([]);
	/** Partage proposé par défaut aux nouvelles parties. */
	partage = $state.raw<Partage>({ type: 'appareil' });
	horsLigne = $state(false);
	misAJour = $state(false);
	panne = $state<string | null>(null);

	#depot: Promise<Depot> | null = null;

	/** Ouvre la base au premier besoin et charge les réglages. */
	depot(): Promise<Depot> {
		this.#depot ??= ouvrirDepot().then(
			async (d) => {
				await reprendreSecours(d);
				this.ecranAllume = (await d.reglage<boolean>('ecranAllume')) ?? false;
				this.favoris = (await d.reglage<string[]>('favoris')) ?? [];
				this.compte = (await d.reglage<Compte>('compte')) ?? null;
				this.groupes = (await d.reglage<Groupe[]>('groupes')) ?? [];
				this.partage = (await d.reglage<Partage>('partage')) ?? { type: 'appareil' };
				return d;
			},
			(e) => {
				this.panne =
					"Ce navigateur bloque l'enregistrement. Quittez la navigation privée ou autorisez le stockage pour ce site, puis rechargez la page.";
				throw e;
			}
		);
		return this.#depot;
	}

	async regler(
		cle: 'ecranAllume' | 'favoris' | 'compte' | 'groupes' | 'partage',
		valeur: unknown
	): Promise<void> {
		Object.assign(this, { [cle]: valeur });
		await (await this.depot()).regler(cle, $state.snapshot(valeur));
	}

	choisirTheme(theme: Theme) {
		this.theme = theme;
		local('theme', theme);
		if (theme === 'auto') delete document.documentElement.dataset.theme;
		else document.documentElement.dataset.theme = theme;
	}

	basculerFavori(id: string) {
		const f = this.favoris;
		return this.regler('favoris', f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);
	}

	groupe(id: string): Groupe | undefined {
		return this.groupes.find((g) => g.id === id);
	}
}
export const app = new App();

interface Message {
	id: number;
	texte: string;
	action?: { libelle: string; faire: () => void };
}
class Messages {
	liste = $state.raw<Message[]>([]);
	#n = 0;
	dire(texte: string, action?: Message['action']) {
		const id = ++this.#n;
		this.liste = [...this.liste.slice(-1), { id, texte, action }];
		/* Un message avec une action reste jusqu'à ce qu'on le ferme (WCAG 2.2.1). */
		if (!action) setTimeout(() => this.fermer(id), 6000);
	}
	fermer(id: number) {
		this.liste = this.liste.filter((m) => m.id !== id);
	}
}
export const messages = new Messages();

/** Prévient quand un document change, dans cet onglet, un autre ou par le réseau. */
export function ecouterDocuments(f: (type: TypeDocument, id: string) => void): () => void {
	if (typeof BroadcastChannel === 'undefined') return () => {};
	const canal = new BroadcastChannel('ardoise');
	canal.onmessage = (e: MessageEvent<{ type: TypeDocument; id: string }>) => f(e.data.type, e.data.id);
	return () => canal.close();
}
