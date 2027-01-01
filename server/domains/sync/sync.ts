/** Exchange of documents: matches, players and sheets, merged with the copy kept here. */
import type { Match } from '../../../src/lib/domains/match/model/match.ts';
import { merge } from '../../../src/lib/shared/documents/merge.ts';
import { parseDocument } from '../../../src/lib/shared/documents/read.ts';
import type { Documents, DocumentType } from '../../../src/lib/shared/documents/types.ts';
import type { Share } from '../../../src/lib/shared/model/document.ts';
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { DAY } from '../../shared/time.ts';
import type { Groups } from '../groups/groups.ts';
import type { Links } from '../players/links.ts';

const BATCH = 200;
const DOCUMENTS_MAX = 20_000;
const DOCUMENT_SIZE = 1_000_000;
const TYPES = new Set(['partie', 'joueur', 'feuille']);

interface Row {
	type: DocumentType;
	id: string;
	portee: string;
	auteur: string;
	contenu: string;
	seq: number;
}
interface Rejection {
	/** Tells the device what to do with its copy. */
	motif: 'format' | 'acces' | 'suppression' | 'deplacement' | 'horloge' | 'limite';
	type: string;
	id: string;
	raison: string;
	contenu?: unknown;
}

const scopeOf = (sharing: Share) => (sharing.type === 'appareil' ? null : `${sharing.type}:${sharing.id}`);

export function createSync(ctx: Context, groups: Groups, links: Links, me: (account: string) => { groupes: { id: string }[]; compte: unknown }) {
	const { one, all, run, now, nextSequence } = ctx;

	const canAccess = (scope: string | null, account: string) =>
		scope !== null &&
		(scope === `compte:${account}` || (scope.startsWith('groupe:') && Boolean(groups.role(scope.slice(7), account))));

	function withdraw(row: Row) {
		run('DELETE FROM documents WHERE type = ? AND id = ?', row.type, row.id);
		run('INSERT OR REPLACE INTO retraits VALUES (?, ?, ?, ?)', row.portee, row.type, row.id, nextSequence());
		if (row.type === 'partie') links.matchChanged(row.id);
	}

	/** Stores one document. Returns what the device must know, or `null`. */
	function receive(account: string, d: unknown): Rejection | null {
		const type = isObject(d) ? (d.type as DocumentType) : null;
		const raw = isObject(d) ? d.contenu : null;
		const id = isObject(raw) && typeof raw.id === 'string' ? raw.id.slice(0, 64) : '';
		const reject = (motif: Rejection['motif'], raison: string, contenu?: unknown): Rejection => ({
			motif,
			type: String(type),
			id,
			raison,
			contenu
		});
		if (!type || !TYPES.has(type) || !isObject(raw)) return reject('format', 'Format inattendu.');
		const present = one<Row>('SELECT * FROM documents WHERE type = ? AND id = ?', type, id);
		/* A match someone close recorded: it can be corrected, or removed from one's own history only. */
		const received = Boolean(present && !canAccess(present.portee, account));
		if (received && type === 'partie' && typeof raw.supprimeLe === 'number' && links.hide(account, id)) return null;
		if (received && !(type === 'partie' && links.canEdit(account, id))) {
			if (type === 'partie') links.release(account, id);
			return reject('acces', 'Accès refusé.');
		}
		if (JSON.stringify(raw).length > DOCUMENT_SIZE) return reject('limite', 'Document trop volumineux.');

		/* In a group, only the author and the admins delete or move. */
		const group = present?.portee.startsWith('groupe:') ? present.portee.slice(7) : null;
		const decides = !received && (!group || present!.auteur === account || groups.role(group, account) === 'admin');
		let moveRefused = false;
		let doc: Documents[DocumentType];
		if (typeof raw.supprimeLe === 'number') {
			if (!present) return null;
			const content = JSON.parse(present.contenu) as Documents[DocumentType];
			if (group && !decides)
				return reject('suppression', "Seuls l'auteur et les responsables du groupe peuvent supprimer.", content);
			const t = now();
			doc = {
				id,
				partage: content.partage,
				creeLe: content.creeLe,
				modifieLe: t,
				supprimeLe: t
			} as Documents[DocumentType];
		} else {
			const read = parseDocument(type, raw);
			if (!read.ok) return reject('format', read.message);
			doc = read.value;
			/* A clock far ahead would win every merge to come. */
			if (doc.modifieLe > now() + DAY) return reject('horloge', "L'heure de cet appareil est fausse. Réglez-la, puis réessayez.");
			if (present) {
				const before = JSON.parse(present.contenu) as Documents[DocumentType];
				if (!decides) {
					moveRefused = !received && scopeOf(merge(type, before, doc).partage) !== present.portee;
					/* The move is ignored, the points entered at the same time are kept. */
					doc = { ...doc, partage: before.partage };
					if (type === 'partie')
						doc = { ...(doc as Match), dates: { ...(doc as Match).dates, partage: (before as Match).dates.partage } };
				}
				doc = merge(type, before, doc);
			}
		}
		const scope = scopeOf(doc.partage);
		if (scope === null || !(received || canAccess(scope, account))) return reject('acces', 'Accès refusé.');
		if (!present) {
			const { n } = one<{ n: number }>('SELECT count(*) AS n FROM documents WHERE portee = ?', scope)!;
			if (n >= DOCUMENTS_MAX) return reject('limite', 'Limite de documents atteinte.');
		}
		const content = JSON.stringify(doc);
		run('DELETE FROM retraits WHERE portee = ? AND type = ? AND id = ?', scope, type, id);
		const outcome = moveRefused
			? reject('deplacement', "Seuls l'auteur et les responsables du groupe peuvent changer l'endroit où il est enregistré.", doc)
			: null;
		if (present?.contenu === content) return outcome;
		if (present && present.portee !== scope)
			run('INSERT OR REPLACE INTO retraits VALUES (?, ?, ?, ?)', present.portee, type, id, nextSequence());
		run(
			`INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (type, id) DO UPDATE
			 SET portee = excluded.portee, contenu = excluded.contenu, supprime = excluded.supprime, seq = excluded.seq`,
			type,
			id,
			scope,
			account,
			content,
			doc.supprimeLe ? 1 : 0,
			nextSequence()
		);
		if (type === 'partie') links.matchChanged(id, account);
		if (type === 'joueur' && present && present.portee !== scope) links.move(id, scope);
		if (type === 'joueur' && doc.supprimeLe) links.playerDeleted(account, id);
		return outcome;
	}

	/** What changed in one scope since the device last asked, within `room` documents. */
	function changesOf(account: string, scope: string, since: unknown, room: number) {
		let seq = typeof since === 'number' && Number.isSafeInteger(since) ? since : 0;
		const rows =
			scope === links.receivedScope(account)
				? all<Row>(
						`SELECT d.type, d.id, d.contenu, v.seq FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie
						 WHERE v.compte = ? AND v.masquee = 0 AND v.seq > ? ORDER BY v.seq LIMIT ?`,
						account,
						seq,
						room
					)
				: all<Row>('SELECT * FROM documents WHERE portee = ? AND seq > ? ORDER BY seq LIMIT ?', scope, seq, room);
		const complete = rows.length < room;
		const limit = complete ? Number.MAX_SAFE_INTEGER : rows.at(-1)!.seq;
		const withdrawals = all<{ type: string; id: string; seq: number }>(
			'SELECT * FROM retraits WHERE portee = ? AND seq > ? AND seq <= ? ORDER BY seq',
			scope,
			typeof since === 'number' ? since : 0,
			limit
		);
		for (const x of [...rows, ...withdrawals]) seq = Math.max(seq, x.seq);
		return {
			documents: rows.map((r) => ({ type: r.type, contenu: JSON.parse(r.contenu) as unknown })),
			withdrawals: withdrawals.map((r) => ({ type: r.type, id: r.id, portee: scope })),
			cursor: seq,
			complete
		};
	}

	function synchronize(account: string, body: unknown) {
		if (!isObject(body)) throw new Refusal(400, 'Demande incomplète.');
		const sent = Array.isArray(body.documents) ? body.documents : [];
		const sentWithdrawals = Array.isArray(body.retraits) ? body.retraits : [];
		const since = isObject(body.depuis) ? body.depuis : {};
		if (sent.length > BATCH || sentWithdrawals.length > BATCH) throw new Refusal(413, 'Trop de documents à la fois.');

		return ctx.transaction(() => {
			const refuses = sent.map((d) => receive(account, d)).filter((r) => r !== null);
			for (const r of sentWithdrawals) {
				if (!isObject(r)) continue;
				const row = one<Row>('SELECT * FROM documents WHERE type = ? AND id = ?', String(r.type), String(r.id));
				if (row?.portee === `compte:${account}`) withdraw(row);
			}
			const { groupes, compte } = me(account);
			const documents: { type: string; contenu: unknown }[] = [];
			const retraits: { type: string; id: string; portee: string }[] = [];
			const curseurs: Record<string, number> = {};
			let encore = false;
			for (const scope of [`compte:${account}`, ...groupes.map((g) => `groupe:${g.id}`), links.receivedScope(account)]) {
				const from = Object.hasOwn(since, scope) ? since[scope] : 0;
				const room = BATCH - documents.length;
				if (room <= 0) {
					encore = true;
					curseurs[scope] = typeof from === 'number' && Number.isSafeInteger(from) ? from : 0;
					continue;
				}
				const changes = changesOf(account, scope, from, room);
				documents.push(...changes.documents);
				/* One by one: there is no limit to their number, and spreading them would overflow the stack. */
				for (const w of changes.withdrawals) retraits.push(w);
				curseurs[scope] = changes.cursor;
				encore ||= !changes.complete;
			}
			return { compte, groupes, liens: links.state(account), documents, retraits, curseurs, encore, refuses };
		});
	}

	const privateRoutes: PrivateRoute[] = [['POST', /^\/synchro$/, (r, account) => synchronize(account, r.body)]];
	return { privateRoutes };
}
