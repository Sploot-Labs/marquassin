/**
 * What the site before the English names still asks for. Removed once those devices are gone:
 * `node server/legacy/report.ts` counts them.
 */
import { convert, type OldType, toEnglish, toFrench } from '../../src/lib/shared/documents/convert.ts';
import { DOCUMENT_TYPES, LINKS_SHAPE, type Shape, SHARES } from '../../src/lib/shared/documents/names.ts';
import { isObject, type Raw } from '../../src/lib/shared/model/parse.ts';
import type { ApiRequest, ApiResponse } from '../shared/routing.ts';

const SCOPES = { ...SHARES, recues: 'received' };
const REASONS = { format: 'format', acces: 'access', suppression: 'deletion', deplacement: 'move', horloge: 'clock', limite: 'limit' };
const TYPES: Shape = { words: DOCUMENT_TYPES };
const ACCOUNT: Shape = { fields: { id: 'id', nom: 'name' } };
const IDENTITY = {
	compte: ['account', ACCOUNT],
	groupes: ['groups', { list: { fields: { id: 'id', nom: 'name', role: ['role', { words: { admin: 'admin', membre: 'member' } }] } } }]
} as const satisfies Record<string, readonly [string, Shape]>;
const ME: Shape = { fields: { ...IDENTITY, photos: 'photos' } };
const STATUS: Shape = { fields: { ok: 'ok', moyens: 'methods' } };
/** Documents and scopes are translated apart: what is left only changes names. */
const SYNC_REQUEST: Shape = {
	fields: { depuis: 'since', retraits: ['withdrawals', { list: { fields: { type: ['type', TYPES], id: 'id' } } }] }
};
const SYNC_RESPONSE: Shape = {
	fields: {
		...IDENTITY, liens: ['links', LINKS_SHAPE], documents: 'documents',
		retraits: ['withdrawals', { list: { fields: { type: ['type', TYPES], id: 'id', portee: 'scope' } } }],
		curseurs: 'cursors', encore: 'more',
		refuses: ['rejected', {
			list: { fields: { motif: ['reason', { words: REASONS }], type: ['type', TYPES], id: 'id', raison: 'message', contenu: 'content' } }
		}]
	}
};

function renameScope(scope: string, way: 'english' | 'french'): string {
	const i = scope.indexOf(':');
	return i < 0 ? scope : String(convert({ words: SCOPES }, scope.slice(0, i), way)) + scope.slice(i);
}
const renameScopes = (d: unknown, way: 'english' | 'french') =>
	isObject(d) ? Object.fromEntries(Object.entries(d).map(([k, n]) => [renameScope(k, way), n])) : d;
const isOldType = (type: unknown): type is OldType => typeof type === 'string' && Object.hasOwn(DOCUMENT_TYPES, type);

function syncRequest(body: unknown): unknown {
	if (!isObject(body)) return body;
	const out = convert(SYNC_REQUEST, body, 'english') as Raw;
	const documents = Array.isArray(body.documents)
		? body.documents.map((d) => {
				if (!isObject(d) || !isOldType(d.type) || !isObject(d.contenu)) return null;
				let content = d.contenu;
				try {
					content = toEnglish(d.type, content);
				} catch {
					/* Sent as it is: the synchronisation refuses it, and says why. */
				}
				return { type: DOCUMENT_TYPES[d.type], content };
			})
		: body.documents;
	return { ...out, since: renameScopes(out.since, 'english'), documents };
}
function syncResponse(body: unknown): unknown {
	const oldType = (type: unknown) => convert(TYPES, type, 'french') as OldType;
	const out = convert(SYNC_RESPONSE, body, 'french') as Raw & {
		documents: { type: string; content: Raw }[];
		retraits: { portee: string }[];
		refuses: { type: string; contenu?: Raw }[];
	};
	return {
		...out,
		documents: out.documents.map((d) => ({ type: oldType(d.type), contenu: toFrench(oldType(d.type), d.content) })),
		retraits: out.retraits.map((r) => ({ ...r, portee: renameScope(r.portee, 'french') })),
		curseurs: renameScopes(out.curseurs, 'french'),
		refuses: out.refuses.map((r) => (r.contenu && isOldType(r.type) ? { ...r, contenu: toFrench(r.type, r.contenu) } : r))
	};
}

interface Served {
	path: string;
	request?: (body: unknown) => unknown;
	response?: (body: unknown) => unknown;
}
const renamed = (shape: Shape) => (body: unknown) => convert(shape, body, 'french');
const SERVED: Record<string, Served> = {
	'GET /etat': { path: '/status', response: renamed(STATUS) },
	'GET /moi': { path: '/me', response: renamed(ME) },
	'POST /synchro': { path: '/sync', request: syncRequest, response: syncResponse },
	'POST /deconnexion': { path: '/sign-out' },
	'POST /deconnexion/partout': { path: '/sign-out/everywhere' }
};
/** The other paths of the old site, by their first word. None of them is used any more. */
const GONE = /^\/(acces|bilans|cles|compte|connexion|demandes|entrer|groupes|inscription|liens|secours|invitations\/(lire|accepter))(\/|$)/;
const GONE_PHOTO = /^\/photo$/;
const UPDATE = "Une nouvelle version du site est prête. Touchez « Mettre à jour » ou rechargez la page, puis réessayez.";

/** Answers the old site, or returns `null` when the request comes from the current one. */
export async function answerOldSite(r: ApiRequest, answer: (r: ApiRequest) => Promise<ApiResponse>): Promise<ApiResponse | null> {
	const key = `${r.method} ${r.path}`;
	if (Object.hasOwn(SERVED, key)) {
		const { path, request, response } = SERVED[key]!;
		let body: unknown;
		try {
			body = request ? request(r.body) : r.body;
		} catch {
			return { status: 400, body: { message: 'Demande mal formée.' } };
		}
		const a = await answer({ ...r, path, body, client: 'old' });
		return a.status === 200 && response ? { ...a, body: response(a.body) } : a;
	}
	return GONE.test(r.path) || GONE_PHOTO.test(r.path) ? { status: 426, body: { message: UPDATE } } : null;
}
