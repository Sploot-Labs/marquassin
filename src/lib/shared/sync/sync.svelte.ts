import type { Account } from '#lib/domains/accounts/model/account.ts';
import type { Group } from '#lib/domains/groups/model/group.ts';
import type { Match } from '#lib/domains/match/model/match.ts';
import { changeShare } from '#lib/domains/match/model/play.ts';
import type { Links } from '#lib/domains/players/model/links.ts';
import { ApiError, callApi, errorText } from '../api.ts';
import { type Documents, type DocumentType, TYPES } from '../documents/types.ts';
import type { Share } from '../model/document.ts';
import { app } from '../state/app.svelte.ts';
import { messages } from '../state/messages.svelte.ts';
import { onDocumentChange } from '../storage/changes.ts';
import type { Outgoing } from '../storage/store.ts';

interface SyncResponse {
	compte: Account;
	groupes: Group[];
	liens?: Links;
	documents: { type: DocumentType; contenu: Documents[DocumentType] }[];
	retraits: { type: DocumentType; id: string; portee: string }[];
	curseurs: Record<string, number>;
	encore: boolean;
	refuses: { motif: string; type: DocumentType; id: string; raison: string; contenu?: Documents[DocumentType] }[];
}
const BATCH = 50;
const MAX_BYTES = 3_000_000;
const scope = (p: Share) => (p.type === 'appareil' ? null : `${p.type}:${p.id}`);

class Sync {
	status = $state<'repos' | 'en-cours' | 'erreur' | 'deconnecte'>('repos');
	message = $state('');
	last = $state<number | null>(null);
	#active = false;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#running: Promise<void> | null = null;
	#after: Promise<void> | null = null;

	start() {
		if (this.#active) return;
		this.#active = true;
		onDocumentChange(async () => {
			if ((await (await app.store()).queue()).length) this.soon(1500);
		});
		addEventListener('online', () => this.soon(0));
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') this.soon(0);
		});
		setInterval(() => {
			if (document.visibilityState === 'visible') this.soon(0);
		}, 30_000);
		this.soon(0);
	}
	soon(ms: number) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.launch(), ms);
	}
	/** One synchronisation at a time. Requested during another one, it runs again afterwards: the queue may have grown. */
	launch(): Promise<void> {
		if (this.#running)
			return (this.#after ??= this.#running.then(() => {
				this.#after = null;
				return this.launch();
			}));
		this.#running = this.#synchronise().finally(() => (this.#running = null));
		return this.#running;
	}

	async #synchronise() {
		if (!app.account || this.status === 'deconnecte') return;
		if (!navigator.onLine) return;
		this.status = 'en-cours';
		try {
			while (await this.#roundTrip());
			this.status = 'repos';
			this.message = '';
			this.last = Date.now();
		} catch (e) {
			this.message = errorText(e);
			this.status = e instanceof ApiError && e.status === 401 ? 'deconnecte' : 'erreur';
			if (this.status === 'deconnecte')
				messages.say('Votre session a expiré. Reconnectez-vous depuis la page Compte pour synchroniser.');
		}
	}

	/** One round trip. Returns true if another one is needed. */
	async #roundTrip(): Promise<boolean> {
		const account = app.account;
		if (!account) return false;
		const store = await app.store();
		const cursorsKey = `curseurs:${account.id}`;
		const since = (await store.getSetting<Record<string, number>>(cursorsKey)) ?? {};

		const queue = await store.queue();
		const batch: Outgoing[] = [];
		const documents: unknown[] = [];
		const removals: { type: string; id: string }[] = [];
		let bytes = 0;
		for (const item of queue) {
			if (batch.length >= BATCH || bytes > MAX_BYTES) break;
			const content = await store.toSend(item);
			batch.push({ ...item, modifieLe: content?.modifieLe ?? item.modifieLe });
			if (!content) continue;
			if (content.partage.type === 'appareil') removals.push({ type: item.type, id: item.id });
			else {
				documents.push({ type: item.type, contenu: content });
				bytes += JSON.stringify(content).length;
			}
		}

		const r = await callApi<SyncResponse>('POST', '/synchro', { depuis: since, documents, retraits: removals });
		if (app.account?.id !== account.id) return false;

		/* Wrong clock: everything stays in the queue until it is set right. */
		const clockRefusal = r.refuses.find((x) => x.motif === 'horloge');
		if (clockRefusal) throw new Error(clockRefusal.raison);
		for (const x of r.refuses) {
			if (x.contenu) await store.receive(x.type, x.contenu, true);
			else if (x.motif === 'acces') await this.#keepHere(x.type, x.id);
			messages.say(
				x.motif === 'acces'
					? "Un élément n'est plus partagé avec vous. Il est gardé sur cet appareil."
					: `Un élément n'a pas été synchronisé : ${x.raison}`
			);
		}
		await store.markSent(batch);
		for (const d of r.documents) await store.receive(d.type, d.contenu);
		for (const x of r.retraits) {
			const local = await store.toSend({ cle: '', type: x.type, id: x.id, modifieLe: 0 });
			const received = x.portee === `recues:${account.id}` && local?.partage.type === 'compte' && local.partage.id !== account.id;
			if (local && (received || scope(local.partage) === x.portee)) await store.forget(x.type, x.id);
		}
		await store.setSetting(cursorsKey, r.curseurs);
		if (JSON.stringify(app.groups) !== JSON.stringify(r.groupes)) await app.setSetting('groups', r.groupes);
		if (r.liens && JSON.stringify(app.links) !== JSON.stringify(r.liens)) await app.setSetting('links', r.liens);
		if (r.compte.nom !== account.nom) await app.setSetting('account', r.compte);
		/* The queue was not read to the end: something is left to send. */
		return r.encore || batch.length >= BATCH || bytes > MAX_BYTES;
	}

	async #keepHere(type: DocumentType, id: string) {
		const store = await app.store();
		const doc = await store.get(type, id);
		if (doc) await store.receive(type, { ...doc, partage: { type: 'appareil' } }, true);
	}

	/** What only exists on this device. */
	async listLocal(): Promise<{ type: DocumentType; doc: Documents[DocumentType] }[]> {
		const store = await app.store();
		const l = [];
		for (const type of TYPES)
			for (const doc of await store.list(type)) if (doc.partage.type === 'appareil') l.push({ type, doc });
		return l;
	}
	async addAllToAccount() {
		if (!app.account) return;
		const share: Share = { type: 'compte', id: app.account.id };
		const store = await app.store();
		for (const { type, doc } of await this.listLocal())
			await store.save(
				type,
				type === 'partie'
					? changeShare(doc as Match, share)
					: { ...doc, partage: share, modifieLe: Math.max(Date.now(), doc.modifieLe + 1) }
			);
		await this.launch();
	}

	async onSignedIn(d: { compte: Account; groupes: Group[] }) {
		/* Not the account of this device: its data stays here, as local copies. */
		if (app.account && app.account.id !== d.compte.id) await this.forgetAccount(true);
		await app.setSetting('account', d.compte);
		await app.setSetting('groups', d.groupes);
		await app.setSetting('defaultShare', { type: 'compte', id: d.compte.id });
		this.status = 'repos';
		this.start();
		await this.launch();
	}
	/** Forgets the account. `keep` turns the copies into local data. */
	async forgetAccount(keep: boolean) {
		const store = await app.store();
		for (const type of TYPES)
			for (const doc of await store.list(type)) {
				if (doc.partage.type === 'appareil') continue;
				await store.forget(type, doc.id);
				if (keep) await store.receive(type, { ...doc, partage: { type: 'appareil' } }, true);
			}
		await store.markSent(await store.queue());
		if (app.account) await store.setSetting(`curseurs:${app.account.id}`, {});
		await app.setSetting('account', null);
		await app.setSetting('groups', []);
		await app.setSetting('links', null);
		await app.setSetting('defaultShare', { type: 'appareil' });
		this.status = 'repos';
		this.message = '';
	}
}
export const sync = new Sync();
