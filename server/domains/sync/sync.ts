/** Exchange of documents: matches, players and sheets, merged with the copy kept here. */
import type { Match } from '../../../src/lib/domains/match/model/match.ts';
import { merge } from '../../../src/lib/shared/documents/merge.ts';
import { parseDocument } from '../../../src/lib/shared/documents/read.ts';
import type { Documents, DocumentType } from '../../../src/lib/shared/documents/types.ts';
import type { Share } from '../../../src/lib/shared/model/document.ts';
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import type { Context } from '../../shared/context.ts';
import { idOfScope } from '../../shared/scope.ts';
import { Refusal } from '../../shared/refusal.ts';
import type { PrivateRoute } from '../../shared/routing.ts';
import { DAY } from '../../shared/time.ts';
import type { Groups } from '../groups/groups.ts';
import type { Links } from '../players/links.ts';

const BATCH = 200;
const DOCUMENTS_MAX = 20_000;
const DOCUMENT_SIZE = 1_000_000;
const TYPES = new Set(['match', 'player', 'sheet']);

interface Row {
	type: DocumentType;
	id: string;
	scope: string;
	author: string;
	content: string;
	seq: number;
}
interface Rejection {
	/** Tells the device what to do with its copy. */
	reason: 'format' | 'access' | 'deletion' | 'move' | 'clock' | 'limit';
	type: string;
	id: string;
	message: string;
	content?: unknown;
}

const scopeOf = (sharing: Share) => (sharing.type === 'device' ? null : `${sharing.type}:${sharing.id}`);

export function createSync(ctx: Context, groups: Groups, links: Links, me: (account: string) => { groups: { id: string }[]; account: unknown }) {
	const { one, all, run, now, nextSequence } = ctx;

	const canAccess = (scope: string | null, account: string) =>
		scope !== null &&
		(scope === `account:${account}` || (scope.startsWith('group:') && Boolean(groups.role(idOfScope(scope), account))));

	function withdraw(row: Row) {
		run('DELETE FROM documents WHERE type = ? AND id = ?', row.type, row.id);
		run('INSERT OR REPLACE INTO withdrawals VALUES (?, ?, ?, ?)', row.scope, row.type, row.id, nextSequence());
		if (row.type === 'match') links.matchChanged(row.id);
	}

	/** Stores one document. Returns what the device must know, or `null`. */
	function receive(account: string, d: unknown): Rejection | null {
		const type = isObject(d) ? (d.type as DocumentType) : null;
		const raw = isObject(d) ? d.content : null;
		const id = isObject(raw) && typeof raw.id === 'string' ? raw.id.slice(0, 64) : '';
		const reject = (reason: Rejection['reason'], message: string, content?: unknown): Rejection => ({
			reason,
			type: String(type),
			id,
			message,
			content
		});
		if (!type || !TYPES.has(type) || !isObject(raw)) return reject('format', 'Format inattendu.');
		const present = one<Row>('SELECT * FROM documents WHERE type = ? AND id = ?', type, id);
		/* A match someone close recorded: it can be corrected, or removed from one's own history only. */
		const received = Boolean(present && !canAccess(present.scope, account));
		if (received && type === 'match' && typeof raw.deletedAt === 'number' && links.hide(account, id)) return null;
		if (received && !(type === 'match' && links.canEdit(account, id))) {
			if (type === 'match') links.release(account, id);
			return reject('access', 'Accès refusé.');
		}
		if (JSON.stringify(raw).length > DOCUMENT_SIZE) return reject('limit', 'Document trop volumineux.');

		/* In a group, only the author and the admins delete or move. */
		const group = present?.scope.startsWith('group:') ? idOfScope(present.scope) : null;
		const decides = !received && (!group || present!.author === account || groups.role(group, account) === 'admin');
		let moveRefused = false;
		let doc: Documents[DocumentType];
		if (typeof raw.deletedAt === 'number') {
			if (!present) return null;
			const content = JSON.parse(present.content) as Documents[DocumentType];
			if (group && !decides)
				return reject('deletion', "Seuls l'auteur et les responsables du groupe peuvent supprimer.", content);
			const t = now();
			doc = {
				id,
				share: content.share,
				createdAt: content.createdAt,
				updatedAt: t,
				deletedAt: t
			} as Documents[DocumentType];
		} else {
			const read = parseDocument(type, raw);
			if (!read.ok) return reject('format', read.message);
			doc = read.value;
			/* A clock far ahead would win every merge to come. */
			if (doc.updatedAt > now() + DAY) return reject('clock', "L'heure de cet appareil est fausse. Réglez-la, puis réessayez.");
			if (present) {
				const before = JSON.parse(present.content) as Documents[DocumentType];
				if (!decides) {
					moveRefused = !received && scopeOf(merge(type, before, doc).share) !== present.scope;
					/* The move is ignored, the points entered at the same time are kept. */
					doc = { ...doc, share: before.share };
					if (type === 'match')
						doc = { ...(doc as Match), dates: { ...(doc as Match).dates, share: (before as Match).dates.share } };
				}
				doc = merge(type, before, doc);
			}
		}
		const scope = scopeOf(doc.share);
		if (scope === null || !(received || canAccess(scope, account))) return reject('access', 'Accès refusé.');
		if (!present) {
			const { n } = one<{ n: number }>('SELECT count(*) AS n FROM documents WHERE scope = ?', scope)!;
			if (n >= DOCUMENTS_MAX) return reject('limit', 'Limite de documents atteinte.');
		}
		const content = JSON.stringify(doc);
		run('DELETE FROM withdrawals WHERE scope = ? AND type = ? AND id = ?', scope, type, id);
		const outcome = moveRefused
			? reject('move', "Seuls l'auteur et les responsables du groupe peuvent changer l'endroit où il est enregistré.", doc)
			: null;
		if (present?.content === content) return outcome;
		if (present && present.scope !== scope)
			run('INSERT OR REPLACE INTO withdrawals VALUES (?, ?, ?, ?)', present.scope, type, id, nextSequence());
		run(
			`INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (type, id) DO UPDATE
			 SET scope = excluded.scope, content = excluded.content, deleted = excluded.deleted, seq = excluded.seq`,
			type,
			id,
			scope,
			account,
			content,
			doc.deletedAt ? 1 : 0,
			nextSequence()
		);
		if (type === 'match') links.matchChanged(id, account);
		if (type === 'player' && present && present.scope !== scope) links.move(id, scope);
		if (type === 'player' && doc.deletedAt) links.playerDeleted(account, id);
		return outcome;
	}

	/** What changed in one scope since the device last asked, within `room` documents. */
	function changesOf(account: string, scope: string, since: unknown, room: number) {
		let seq = typeof since === 'number' && Number.isSafeInteger(since) ? since : 0;
		const rows =
			scope === links.receivedScope(account)
				? all<Row>(
						`SELECT d.type, d.id, d.content, v.seq FROM views v JOIN documents d ON d.type = 'match' AND d.id = v.match_id
						 WHERE v.account = ? AND v.hidden = 0 AND v.seq > ? ORDER BY v.seq LIMIT ?`,
						account,
						seq,
						room
					)
				: all<Row>('SELECT * FROM documents WHERE scope = ? AND seq > ? ORDER BY seq LIMIT ?', scope, seq, room);
		const complete = rows.length < room;
		const limit = complete ? Number.MAX_SAFE_INTEGER : rows.at(-1)!.seq;
		const withdrawals = all<{ type: string; id: string; seq: number }>(
			'SELECT * FROM withdrawals WHERE scope = ? AND seq > ? AND seq <= ? ORDER BY seq',
			scope,
			typeof since === 'number' ? since : 0,
			limit
		);
		for (const x of [...rows, ...withdrawals]) seq = Math.max(seq, x.seq);
		return {
			documents: rows.map((r) => ({ type: r.type, content: JSON.parse(r.content) as unknown })),
			withdrawals: withdrawals.map((r) => ({ type: r.type, id: r.id, scope })),
			cursor: seq,
			complete
		};
	}

	function synchronize(account: string, body: unknown) {
		if (!isObject(body)) throw new Refusal(400, 'Demande incomplète.');
		const sent = Array.isArray(body.documents) ? body.documents : [];
		const sentWithdrawals = Array.isArray(body.withdrawals) ? body.withdrawals : [];
		const since = isObject(body.since) ? body.since : {};
		if (sent.length > BATCH || sentWithdrawals.length > BATCH) throw new Refusal(413, 'Trop de documents à la fois.');

		return ctx.transaction(() => {
			const rejected = sent.map((d) => receive(account, d)).filter((r) => r !== null);
			for (const r of sentWithdrawals) {
				if (!isObject(r)) continue;
				const row = one<Row>('SELECT * FROM documents WHERE type = ? AND id = ?', String(r.type), String(r.id));
				if (row?.scope === `account:${account}`) withdraw(row);
			}
			const { groups, account: self } = me(account);
			const documents: { type: string; content: unknown }[] = [];
			const withdrawals: { type: string; id: string; scope: string }[] = [];
			const cursors: Record<string, number> = {};
			let more = false;
			for (const scope of [`account:${account}`, ...groups.map((g) => `group:${g.id}`), links.receivedScope(account)]) {
				const from = Object.hasOwn(since, scope) ? since[scope] : 0;
				const room = BATCH - documents.length;
				if (room <= 0) {
					more = true;
					cursors[scope] = typeof from === 'number' && Number.isSafeInteger(from) ? from : 0;
					continue;
				}
				const changes = changesOf(account, scope, from, room);
				documents.push(...changes.documents);
				/* One by one: there is no limit to their number, and spreading them would overflow the stack. */
				for (const w of changes.withdrawals) withdrawals.push(w);
				cursors[scope] = changes.cursor;
				more ||= !changes.complete;
			}
			return { account: self, groups, links: links.state(account), documents, withdrawals, cursors, more, rejected };
		});
	}

	const privateRoutes: PrivateRoute[] = [['POST', /^\/sync$/, (r, account) => synchronize(account, r.body)]];
	return { privateRoutes };
}
