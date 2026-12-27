import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
	type AuthenticationResponseJSON,
		type RegistrationResponseJSON
} from '@simplewebauthn/server';
import { fusionner } from '../src/lib/moteur/fusion.ts';
import { lireDocument, objet } from '../src/lib/moteur/lecture.ts';
import { ligue, statistiques } from '../src/lib/moteur/stats.ts';
import type { Documents, Partage, Partie, TypeDocument } from '../src/lib/moteur/types.ts';
import { creerAcces, type ConfigCourriel } from './acces.ts';
import { transaction } from './base.ts';
import type { Depot } from './demandes.ts';
import { creerLiens } from './liens.ts';
import { EchecLecture, type JeuPhoto, type Lecteur } from './photo.ts';
import { Refus } from './refus.ts';

export interface Config {
	/** Adresse publique du site, par exemple https://scores.exemple.fr */
	origine: string;
	/** Lecture des photos. Absente, la fonction est éteinte. */
	photo?: {
		comptes: ReadonlySet<string>;
		/** Photos par jour et par compte. */
		limite: number;
		jeux: Map<string, JeuPhoto>;
		lire: Lecteur;
	};
	/** Demandes de nouveaux jeux. Absentes, la page renvoie vers GitHub. */
	demandes?: {
		/** Demandes par jour, pour tout le site. */
		limite: number;
		deposer: Depot;
	};
	/** Entrée par e-mail. Absente, restent la clé d'accès et le code de secours. */
	courriel?: ConfigCourriel;
}
export interface Requete {
	methode: string;
	/** Chemin après /api, par exemple /synchro. */
	chemin: string;
	corps?: unknown;
	session?: string;
	/** En-tête Origin. */
	origine?: string;
	ip: string;
}
export interface Reponse {
	statut: number;
	corps: unknown;
	/** Nouvelle session, ou `null` pour l'effacer. */
	session?: string | null;
}

const JOUR = 86_400_000;
export const DUREE_SESSION = 180 * JOUR;
const DUREE_INVITATION = 7 * JOUR;
const LOT = 200;
const DOCUMENTS_MAX = 20_000;
const TAILLE_DOCUMENT = 1_000_000;
/** Caractères en base64, soit environ 3,7 Mo. Le site envoie bien moins. */
const TAILLE_PHOTO = 5_000_000;
const TYPES = new Set(['partie', 'joueur', 'feuille']);

const empreinte = (s: string) => createHash('sha256').update(s).digest('hex');
const nouvelId = () => randomBytes(16).toString('hex');
/* Sans I, L, O ni U : un code se recopie à la main sans erreur. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const code = (n: number) => Array.from(randomBytes(n), (o) => ALPHABET[o % 32]).join('');
const nettoyer = (c: string) =>
	c.toUpperCase().replace(/[^0-9A-Z]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');

interface Ligne {
	type: TypeDocument;
	id: string;
	portee: string;
	auteur: string;
	contenu: string;
	seq: number;
}

export function creerApi(base: DatabaseSync, config: Config, maintenant: () => number = Date.now) {
	const rpID = new URL(config.origine).hostname;
	const un = <T>(sql: string, ...p: SQLInputValue[]) => base.prepare(sql).get(...p) as T | undefined;
	const tous = <T>(sql: string, ...p: SQLInputValue[]) => base.prepare(sql).all(...p) as T[];
	const faire = (sql: string, ...p: SQLInputValue[]) => base.prepare(sql).run(...p);

	/* Freins par adresse : ils protègent la connexion et les codes d'invitation. */
	const essais = new Map<string, { n: number; jusqua: number }>();
	function freiner(cle: string, max: number, duree = 60_000, message = 'Trop de tentatives. Attendez une minute, puis réessayez.') {
		const t = maintenant();
		if (essais.size > 10_000) for (const [k, e] of essais) if (e.jusqua < t) essais.delete(k);
		const e = essais.get(cle);
		if (!e || e.jusqua < t) essais.set(cle, { n: 1, jusqua: t + duree });
		else if (++e.n > max) throw new Refus(429, message);
	}

	const texte = (d: unknown, cle: string, max: number, message: string): string => {
		const v = objet(d) ? d[cle] : undefined;
		const t = typeof v === 'string' ? v.trim() : '';
		if (!t || t.length > max) throw new Refus(400, message);
		return t;
	};

	function ouvrirSession(compte: string): string {
		const jeton = randomBytes(32).toString('base64url');
		faire('DELETE FROM sessions WHERE expire_le < ?', maintenant());
		faire('INSERT INTO sessions VALUES (?, ?, ?)', empreinte(jeton), compte, maintenant() + DUREE_SESSION);
		return jeton;
	}
	function nouveauSecours(compte: string): string {
		const c = code(24);
		faire(
			'INSERT INTO secours VALUES (?, ?) ON CONFLICT (compte) DO UPDATE SET empreinte = excluded.empreinte',
			compte,
			empreinte(c)
		);
		return c.match(/.{4}/g)!.join('-');
	}
	function noterDefi(defi: string, usage: string, compte: string | null, nom: string | null): string {
		faire('DELETE FROM defis WHERE expire_le < ?', maintenant());
		const id = nouvelId();
		faire('INSERT INTO defis VALUES (?, ?, ?, ?, ?, ?)', id, defi, usage, compte, nom, maintenant() + 5 * 60_000);
		return id;
	}
	/** Un défi ne sert qu'une fois. */
	function prendreDefi(d: unknown, usage: string) {
		const id = texte(d, 'defi', 64, 'Demande incomplète.');
		const x = un<{ defi: string; compte: string | null; nom: string | null; expire_le: number }>(
			'DELETE FROM defis WHERE id = ? AND usage = ? RETURNING *',
			id,
			usage
		);
		if (!x || x.expire_le < maintenant()) throw new Refus(400, 'La demande a expiré. Recommencez.');
		return x;
	}
	const moi = (compte: string) => ({
		compte: un('SELECT id, nom FROM comptes WHERE id = ?', compte),
		groupes: tous(
			'SELECT g.id, g.nom, m.role FROM groupes g JOIN membres m ON m.groupe = g.id WHERE m.compte = ? ORDER BY g.nom',
			compte
		)
	});
	const role = (groupe: string, compte: string) =>
		un<{ role: string }>('SELECT role FROM membres WHERE groupe = ? AND compte = ?', groupe, compte)?.role;
	function exiger(groupe: string, compte: string, admin = false) {
		const r = role(groupe, compte);
		/* Même réponse pour un groupe absent et un groupe interdit. */
		if (!r) throw new Refus(404, "Ce groupe n'existe pas, ou vous n'en faites pas partie.");
		if (admin && r !== 'admin') throw new Refus(403, "Seul un responsable du groupe peut faire cela.");
	}

	/* Documents */

	const suivante = () => un<{ n: number }>('UPDATE sequence SET n = n + 1 RETURNING n')!.n;
	const liens = creerLiens({ un, tous, faire, freiner, texte, maintenant, suivante, code, nettoyer, transaction: (f) => transaction(base, f) });
	const portee = (p: Partage) => (p.type === 'appareil' ? null : `${p.type}:${p.id}`);
	const accessible = (p: string | null, compte: string) =>
		p !== null &&
		(p === `compte:${compte}` || (p.startsWith('groupe:') && Boolean(role(p.slice(7), compte))));

	function retirer(l: Ligne) {
		faire('DELETE FROM documents WHERE type = ? AND id = ?', l.type, l.id);
		faire('INSERT OR REPLACE INTO retraits VALUES (?, ?, ?, ?)', l.portee, l.type, l.id, suivante());
		if (l.type === 'partie') liens.partieChangee(l.id);
	}

	interface Refuse {
		/** Dit au client quoi faire de sa copie. */
		motif: 'format' | 'acces' | 'suppression' | 'deplacement' | 'horloge' | 'limite';
		type: string;
		id: string;
		raison: string;
		contenu?: unknown;
	}
	function recevoirDocument(compte: string, d: unknown): Refuse | null {
		const type = objet(d) ? (d.type as TypeDocument) : null;
		const brut = objet(d) ? d.contenu : null;
		const id = objet(brut) && typeof brut.id === 'string' ? brut.id.slice(0, 64) : '';
		const refus = (motif: Refuse['motif'], raison: string, contenu?: unknown): Refuse => ({
			motif,
			type: String(type),
			id,
			raison,
			contenu
		});
		if (!type || !TYPES.has(type) || !objet(brut)) return refus('format', 'Format inattendu.');
		const present = un<Ligne>('SELECT * FROM documents WHERE type = ? AND id = ?', type, id);
		/* La partie d'un proche où l'on a joué : on la corrige, ou on la retire de son seul historique. */
		const recue = Boolean(present && !accessible(present.portee, compte));
		if (recue && type === 'partie' && typeof brut.supprimeLe === 'number' && liens.masquer(compte, id)) return null;
		if (recue && !(type === 'partie' && liens.peutCorriger(compte, id))) {
			if (type === 'partie') liens.lacher(compte, id);
			return refus('acces', 'Accès refusé.');
		}
		if (JSON.stringify(brut).length > TAILLE_DOCUMENT) return refus('limite', 'Document trop volumineux.');

		/* Dans un groupe, seuls l'auteur et les responsables suppriment ou déplacent. */
		const groupe = present?.portee.startsWith('groupe:') ? present.portee.slice(7) : null;
		const decide = !recue && (!groupe || present!.auteur === compte || role(groupe, compte) === 'admin');
		let retenu = false;
		let doc: Documents[TypeDocument];
		if (typeof brut.supprimeLe === 'number') {
			if (!present) return null;
			const contenu = JSON.parse(present.contenu) as Documents[TypeDocument];
			if (groupe && !decide)
				return refus('suppression', "Seuls l'auteur et les responsables du groupe peuvent supprimer.", contenu);
			const t = maintenant();
			doc = {
				id,
				partage: contenu.partage,
				creeLe: contenu.creeLe,
				modifieLe: t,
				supprimeLe: t
			} as Documents[TypeDocument];
		} else {
			const l = lireDocument(type, brut);
			if (!l.ok) return refus('format', l.message);
			doc = l.valeur;
			/* Une horloge très en avance gagnerait toutes les fusions à venir. */
			if (doc.modifieLe > maintenant() + JOUR) return refus('horloge', "L'heure de cet appareil est fausse. Réglez-la, puis réessayez.");
			if (present) {
				const avant = JSON.parse(present.contenu) as Documents[TypeDocument];
				if (!decide) {
					retenu = !recue && portee(fusionner(type, avant, doc).partage) !== present.portee;
					/* Le déplacement est ignoré, les points saisis en même temps sont gardés. */
					doc = { ...doc, partage: avant.partage };
					if (type === 'partie')
						doc = { ...(doc as Partie), dates: { ...(doc as Partie).dates, partage: (avant as Partie).dates.partage } };
				}
				doc = fusionner(type, avant, doc);
			}
		}
		const p = portee(doc.partage);
		if (p === null || !(recue || accessible(p, compte))) return refus('acces', 'Accès refusé.');
		if (!present) {
			const { n } = un<{ n: number }>('SELECT count(*) AS n FROM documents WHERE portee = ?', p)!;
			if (n >= DOCUMENTS_MAX) return refus('limite', 'Limite de documents atteinte.');
		}
		const contenu = JSON.stringify(doc);
		faire('DELETE FROM retraits WHERE portee = ? AND type = ? AND id = ?', p, type, id);
		const issue = retenu
			? refus('deplacement', "Seuls l'auteur et les responsables du groupe peuvent changer l'endroit où il est enregistré.", doc)
			: null;
		if (present?.contenu === contenu) return issue;
		if (present && present.portee !== p)
			faire('INSERT OR REPLACE INTO retraits VALUES (?, ?, ?, ?)', present.portee, type, id, suivante());
		faire(
			`INSERT INTO documents VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (type, id) DO UPDATE
			 SET portee = excluded.portee, contenu = excluded.contenu, supprime = excluded.supprime, seq = excluded.seq`,
			type,
			id,
			p,
			compte,
			contenu,
			doc.supprimeLe ? 1 : 0,
			suivante()
		);
		if (type === 'partie') liens.partieChangee(id, compte);
		if (type === 'joueur' && present && present.portee !== p) liens.deplacer(id, p);
		if (type === 'joueur' && doc.supprimeLe) liens.joueurSupprime(compte, id);
		return issue;
	}

	function synchroniser(compte: string, corps: unknown) {
		if (!objet(corps)) throw new Refus(400, 'Demande incomplète.');
		const documents = Array.isArray(corps.documents) ? corps.documents : [];
		const retraits = Array.isArray(corps.retraits) ? corps.retraits : [];
		const depuis = objet(corps.depuis) ? corps.depuis : {};
		if (documents.length > LOT || retraits.length > LOT) throw new Refus(413, 'Trop de documents à la fois.');

		return transaction(base, () => {
			const refuses = documents.map((d) => recevoirDocument(compte, d)).filter((r) => r !== null);
			for (const r of retraits) {
				if (!objet(r)) continue;
				const l = un<Ligne>('SELECT * FROM documents WHERE type = ? AND id = ?', String(r.type), String(r.id));
				if (l?.portee === `compte:${compte}`) retirer(l);
			}
			const { groupes, compte: identite } = moi(compte) as { groupes: { id: string }[]; compte: unknown };
			const recus: { type: string; contenu: unknown }[] = [];
			const partis: { type: string; id: string; portee: string }[] = [];
			const curseurs: Record<string, number> = {};
			let encore = false;
			for (const p of [`compte:${compte}`, ...groupes.map((g) => `groupe:${g.id}`), liens.recues(compte)]) {
				const brut = Object.hasOwn(depuis, p) ? depuis[p] : 0;
				let seq = typeof brut === 'number' && Number.isSafeInteger(brut) ? brut : 0;
				const place = LOT - recus.length;
				if (place <= 0) {
					encore = true;
					curseurs[p] = seq;
					continue;
				}
				const lignes =
					p === liens.recues(compte)
						? tous<Ligne>(
								`SELECT d.type, d.id, d.contenu, v.seq FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie
								 WHERE v.compte = ? AND v.masquee = 0 AND v.seq > ? ORDER BY v.seq LIMIT ?`,
								compte,
								seq,
								place
							)
						: tous<Ligne>('SELECT * FROM documents WHERE portee = ? AND seq > ? ORDER BY seq LIMIT ?', p, seq, place);
				const fini = lignes.length < place;
				encore ||= !fini;
				const borne = fini ? Number.MAX_SAFE_INTEGER : lignes.at(-1)!.seq;
				for (const l of lignes) {
					recus.push({ type: l.type, contenu: JSON.parse(l.contenu) });
					seq = Math.max(seq, l.seq);
				}
				for (const r of tous<{ type: string; id: string; seq: number }>(
					'SELECT * FROM retraits WHERE portee = ? AND seq > ? AND seq <= ? ORDER BY seq',
					p,
					typeof brut === 'number' ? brut : 0,
					borne
				)) {
					partis.push({ type: r.type, id: r.id, portee: p });
					seq = Math.max(seq, r.seq);
				}
				curseurs[p] = seq;
			}
			return { compte: identite, groupes, liens: liens.etat(compte), documents: recus, retraits: partis, curseurs, encore, refuses };
		});
	}

	function partiesDuGroupe(groupe: string): Partie[] {
		return liens.unifier(
			groupe,
			tous<{ contenu: string }>(
				"SELECT contenu FROM documents WHERE portee = ? AND type = 'partie' AND supprime = 0",
				`groupe:${groupe}`
			).map((l) => JSON.parse(l.contenu) as Partie)
		);
	}

	/** Jeux que ce compte peut lire en photo, avec la version de leur feuille. `null` : fonction éteinte. */
	const photosDe = (compte: string): Record<string, number> | null =>
		!config.photo
			? null
			: config.photo.comptes.has(compte)
				? Object.fromEntries([...config.photo.jeux].map(([jeu, x]) => [jeu, x.feuille.version]))
				: {};

	async function lirePhoto(compte: string, corps: unknown) {
		if (!config.photo) throw new Refus(404, 'Adresse inconnue.');
		const { comptes, limite, jeux, lire } = config.photo;
		if (!comptes.has(compte))
			throw new Refus(403, 'Ce compte ne peut pas lire de photo. Demandez à la personne qui gère ce site.');
		if (!objet(corps)) throw new Refus(400, 'Demande incomplète.');
		const jeu = jeux.get(String(corps.jeu));
		if (!jeu) throw new Refus(404, 'Ce jeu ne se compte pas en photo.');
		if (corps.version !== jeu.feuille.version)
			throw new Refus(409, 'Cette partie suit une autre version de la feuille. Saisissez les points à la main.');
		const { image } = corps;
		if (typeof image === 'string' && image.length > TAILLE_PHOTO) throw new Refus(413, 'Cette photo est trop lourde.');
		/* /9j/ : début de tout JPEG en base64. */
		if (typeof image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)) throw new Refus(400, 'Demande incomplète.');

		/* Comptée avant l'appel, en une instruction : deux envois simultanés ne dépassent pas la limite. */
		const jour = new Date(maintenant()).toISOString().slice(0, 10);
		faire('DELETE FROM photos WHERE compte = ? AND jour < ?', compte, jour);
		const prise = faire(
			'INSERT INTO photos VALUES (?, ?, 1) ON CONFLICT (compte, jour) DO UPDATE SET n = n + 1 WHERE n < ?',
			compte,
			jour,
			limite
		);
		if (!prise.changes)
			throw new Refus(429, 'La limite de photos du jour est atteinte. Réessayez demain, ou saisissez les points à la main.');
		try {
			return await lire(jeu, image);
		} catch (e) {
			if (!(e instanceof EchecLecture)) throw e;
			console.error(`Lecture de photo, ${e.motif} : ${e.message}`);
			throw e.motif === 'service'
				? new Refus(503, 'La lecture des photos ne répond pas. Réessayez, ou saisissez les points à la main.')
				: new Refus(502, "La photo n'a pas pu être lue. Reprenez-la, ou saisissez les points à la main.");
		}
	}

	/** Une demande de jeu, sans compte. L'adresse réseau ne sert qu'au frein, en mémoire. */
	async function demanderJeu(r: Requete) {
		if (!config.demandes) throw new Refus(404, 'Ce site ne prend pas de demande de jeu.');
		const { limite, deposer } = config.demandes;
		const jeu = texte(r.corps, 'jeu', 80, 'Écrivez le nom du jeu, en 80 caractères au plus.').replace(/\s+/g, ' ');
		const decompte = texte(r.corps, 'decompte', 3000, 'Expliquez comment les points se comptent, en 3 000 caractères au plus.');
		const brut = objet(r.corps) ? r.corps.lien : '';
		const lien = typeof brut === 'string' ? brut.trim() : '';
		if (lien && (lien.length > 500 || !/^https:\/\/[^\s]+$/.test(lien) || !URL.canParse(lien)))
			throw new Refus(400, 'Le lien du livret doit commencer par https://');
		const cle = jeu.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
		if (!cle) throw new Refus(400, 'Écrivez le nom du jeu.');

		const t = maintenant();
		freiner(`demande:${r.ip}`, 5, JOUR, 'Vous avez déjà fait cinq demandes. Réessayez demain.');
		const deja = un<{ le: number; lien: string }>('SELECT le, lien FROM demandes WHERE cle = ?', cle);
		if (deja?.lien && deja.le > t - 90 * JOUR) return { lien: deja.lien, deja: true };
		if (deja && deja.le > t - 60_000) throw new Refus(409, 'Ce jeu est en cours de demande. Réessayez dans une minute.');
		const { n } = un<{ n: number }>('SELECT count(*) AS n FROM demandes WHERE le > ?', t - JOUR)!;
		if (n >= limite) throw new Refus(429, "Beaucoup de jeux ont été demandés aujourd'hui. Réessayez demain.");
		/* Notée avant l'envoi : deux demandes simultanées n'ouvrent pas deux issues. */
		faire('INSERT OR REPLACE INTO demandes VALUES (?, ?, ?)', cle, t, '');
		try {
			const adresse = await deposer({ jeu, lien, decompte });
			faire('UPDATE demandes SET lien = ? WHERE cle = ?', adresse, cle);
			return { lien: adresse, deja: false };
		} catch (e) {
			faire('DELETE FROM demandes WHERE cle = ?', cle);
			console.error(`Demande de jeu impossible : ${(e as Error).message}`);
			throw new Refus(503, "La demande n'est pas partie. Votre texte est toujours là, réessayez dans un moment.");
		}
	}

	/* Routes */

	const acces = creerAcces(
		{ un, faire, freiner, texte, maintenant, ouvrirSession, moi, transaction: (f) => transaction(base, f) },
		config.courriel
	);
	type Traitement = (r: Requete, compte: string, p: string[]) => unknown;
	const publiques: Record<string, (r: Requete) => unknown> = {
		...acces.publiques,
		'GET /etat': () => ({ ok: true, moyens: { email: Boolean(config.courriel) } }),
		'GET /demandes': () => ({ ouvert: Boolean(config.demandes) }),
		'POST /demandes': demanderJeu,

		'POST /inscription': async (r) => {
			freiner(`auth:${r.ip}`, 30);
			const nom = texte(r.corps, 'nom', 40, 'Écrivez un nom de 40 caractères au plus.');
			const compte = nouvelId();
			const options = await optionsCle(compte, nom);
			return { defi: noterDefi(options.challenge, 'inscription', compte, nom), options };
		},
		'POST /inscription/verifier': async (r) => {
			freiner(`auth:${r.ip}`, 30);
			const d = prendreDefi(r.corps, 'inscription');
			const cle = await verifierCle(r.corps, d.defi);
			return transaction(base, () => {
				faire('INSERT INTO comptes VALUES (?, ?, ?)', d.compte, d.nom, maintenant());
				garderCle(d.compte!, cle);
				const secours = nouveauSecours(d.compte!);
				return { session: ouvrirSession(d.compte!), corps: { ...moi(d.compte!), secours } };
			});
		},
		'POST /connexion': async (r) => {
			freiner(`auth:${r.ip}`, 30);
			const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
			return { defi: noterDefi(options.challenge, 'connexion', null, null), options };
		},
		'POST /connexion/verifier': async (r) => {
			freiner(`auth:${r.ip}`, 30);
			const d = prendreDefi(r.corps, 'connexion');
			const response = (r.corps as { reponse: AuthenticationResponseJSON }).reponse;
			const cle = un<{ id: string; compte: string; publique: Uint8Array; compteur: number }>(
				'SELECT * FROM cles WHERE id = ?',
				String(response?.id)
			);
			if (!cle) throw new Refus(401, "Cette clé n'est plus reconnue. Utilisez votre code de secours.");
			const v = await verifyAuthenticationResponse({
				response,
				expectedChallenge: d.defi,
				expectedOrigin: config.origine,
				expectedRPID: rpID,
				credential: { id: cle.id, publicKey: new Uint8Array(cle.publique), counter: cle.compteur }
			}).catch(() => null);
			if (!v?.verified) throw new Refus(401, "La clé d'accès n'a pas été acceptée. Réessayez.");
			faire('UPDATE cles SET compteur = ? WHERE id = ?', v.authenticationInfo.newCounter, cle.id);
			return { session: ouvrirSession(cle.compte), corps: moi(cle.compte) };
		},
		'POST /connexion/secours': (r) => {
			freiner(`secours:${r.ip}`, 10);
			const c = nettoyer(texte(r.corps, 'code', 60, 'Écrivez votre code de secours.'));
			return transaction(base, () => {
				/* Le code sert une fois : un nouveau le remplace aussitôt. */
				const x = un<{ compte: string }>('DELETE FROM secours WHERE empreinte = ? RETURNING compte', empreinte(c));
				if (!x) throw new Refus(401, "Ce code n'est pas reconnu. Vérifiez-le, puis réessayez.");
				const secours = nouveauSecours(x.compte);
				return { session: ouvrirSession(x.compte), corps: { ...moi(x.compte), secours } };
			});
		}
	};

	async function optionsCle(compte: string, nom: string) {
		const deja = tous<{ id: string }>('SELECT id FROM cles WHERE compte = ?', compte);
		return generateRegistrationOptions({
			rpName: 'Marquassin',
			rpID,
			userID: new TextEncoder().encode(compte),
			userName: nom,
			attestationType: 'none',
			excludeCredentials: deja,
			authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
		});
	}
	async function verifierCle(corps: unknown, defi: string) {
		const v = await verifyRegistrationResponse({
			response: (corps as { reponse: RegistrationResponseJSON }).reponse,
			expectedChallenge: defi,
			expectedOrigin: config.origine,
			expectedRPID: rpID
		}).catch(() => null);
		if (!v?.verified) throw new Refus(400, "La clé d'accès n'a pas pu être créée. Réessayez.");
		return v.registrationInfo.credential;
	}
	function garderCle(
		compte: string,
		c: { id: string; publicKey: Uint8Array; counter: number; transports?: string[] }
	) {
		faire(
			'INSERT INTO cles VALUES (?, ?, ?, ?, ?, ?)',
			c.id,
			compte,
			c.publicKey,
			c.counter,
			JSON.stringify(c.transports ?? []),
			maintenant()
		);
	}

	const privees: [string, RegExp, Traitement][] = [
		...acces.privees,
		...liens.privees,
		['GET', /^\/moi$/, (_, c) => ({ ...moi(c), photos: photosDe(c) })],
		['POST', /^\/photo$/, (r, c) => lirePhoto(c, r.corps)],
		[
			'POST',
			/^\/deconnexion$/,
			(r) => {
				faire('DELETE FROM sessions WHERE empreinte = ?', empreinte(r.session!));
				return { session: null, corps: { ok: true } };
			}
		],
		[
			'POST',
			/^\/deconnexion\/partout$/,
			(_, c) => {
				faire('DELETE FROM sessions WHERE compte = ?', c);
				return { session: null, corps: { ok: true } };
			}
		],
		[
			'POST',
			/^\/cles$/,
			async (_, c) => {
				const { nom } = un<{ nom: string }>('SELECT nom FROM comptes WHERE id = ?', c)!;
				const options = await optionsCle(c, nom);
				return { defi: noterDefi(options.challenge, 'cle', c, null), options };
			}
		],
		[
			'POST',
			/^\/cles\/verifier$/,
			async (r, c) => {
				const d = prendreDefi(r.corps, 'cle');
				if (d.compte !== c) throw new Refus(400, 'La demande a expiré. Recommencez.');
				garderCle(c, await verifierCle(r.corps, d.defi));
				return { ok: true };
			}
		],
		['POST', /^\/secours$/, (_, c) => ({ secours: nouveauSecours(c) })],
		[
			'GET',
			/^\/compte\/export$/,
			(_, c) => ({
				...moi(c),
				acces: acces.lire(c),
				liens: liens.etat(c),
				documents: tous<Ligne>(
					"SELECT * FROM documents WHERE portee = ?1 OR auteur = ?2 OR (type = 'partie' AND id IN (SELECT partie FROM vues WHERE compte = ?2 AND masquee = 0))",
					`compte:${c}`,
					c
				).map(
					(l) => ({ type: l.type, portee: l.portee, contenu: JSON.parse(l.contenu) as unknown })
				)
			})
		],
		[
			'DELETE',
			/^\/compte$/,
			(_, c) =>
				transaction(base, () => {
					for (const g of tous<{ groupe: string }>('SELECT groupe FROM membres WHERE compte = ?', c))
						quitter(g.groupe, c);
					liens.leguer(c);
					faire('DELETE FROM documents WHERE portee = ?', `compte:${c}`);
					faire('DELETE FROM retraits WHERE portee = ?', `compte:${c}`);
					faire("UPDATE documents SET auteur = '' WHERE auteur = ?", c);
					faire('DELETE FROM comptes WHERE id = ?', c);
					return { session: null, corps: { ok: true } };
				})
		],
		['POST', /^\/synchro$/, (r, c) => synchroniser(c, r.corps)],
		[
			'POST',
			/^\/groupes$/,
			(r, c) => {
				const nom = texte(r.corps, 'nom', 40, 'Écrivez un nom de 40 caractères au plus.');
				if (moi(c).groupes.length >= 20) throw new Refus(400, 'Vous avez déjà 20 groupes.');
				const id = nouvelId();
				return transaction(base, () => {
					faire('INSERT INTO groupes VALUES (?, ?, ?)', id, nom, maintenant());
					faire("INSERT INTO membres VALUES (?, ?, 'admin', ?)", id, c, maintenant());
					return { id, groupes: moi(c).groupes };
				});
			}
		],
		[
			'GET',
			/^\/groupes\/([0-9a-f]{32})$/,
			(_, c, [g]) => {
				exiger(g!, c);
				const liees = tous<{ id: string; nom: string }>(
					`SELECT id, nom FROM groupes WHERE id IN
					 (SELECT b FROM liens WHERE a = ? UNION SELECT a FROM liens WHERE b = ?) ORDER BY nom`,
					g!,
					g!
				);
				const groupe = un<{ id: string; nom: string }>('SELECT id, nom FROM groupes WHERE id = ?', g!)!;
				const s = statistiques(partiesDuGroupe(g!));
				return {
					groupe: { ...groupe, role: role(g!, c) },
					membres: tous(
						'SELECT c.id, c.nom, m.role FROM membres m JOIN comptes c ON c.id = m.compte WHERE m.groupe = ? ORDER BY m.depuis',
						g!
					),
					familles: liees,
					classement: s,
					ligue: liees.length
						? ligue([groupe, ...liees].map((x) => ({ id: x.id, parties: partiesDuGroupe(x.id) })))
						: null
				};
			}
		],
		[
			'POST',
			/^\/groupes\/([0-9a-f]{32})\/invitations$/,
			(r, c, [g]) => {
				const usage = objet(r.corps) && r.corps.usage === 'ligue' ? 'ligue' : 'membre';
				exiger(g!, c, true);
				faire('DELETE FROM invitations WHERE expire_le < ?', maintenant());
				const x = code(12);
				faire('INSERT INTO invitations VALUES (?, ?, ?, ?)', empreinte(x), usage, g!, maintenant() + DUREE_INVITATION);
				return { code: x.match(/.{4}/g)!.join('-'), expireLe: maintenant() + DUREE_INVITATION };
			}
		],
		[
			'POST',
			/^\/invitations\/lire$/,
			(r, _) => {
				freiner(`code:${r.ip}`, 20);
				const i = invitation(r.corps);
				return { usage: i.usage, groupe: i.nom };
			}
		],
		[
			'POST',
			/^\/invitations\/accepter$/,
			(r, c) => {
				freiner(`code:${r.ip}`, 20);
				const i = invitation(r.corps);
				if (i.usage === 'membre') {
					if (moi(c).groupes.length >= 20) throw new Refus(400, 'Vous avez déjà 20 groupes.');
					faire("INSERT OR IGNORE INTO membres VALUES (?, ?, 'membre', ?)", i.groupe, c, maintenant());
					return { groupe: i.groupe, groupes: moi(c).groupes };
				}
				const avec = texte(r.corps, 'avec', 32, 'Choisissez le groupe à relier.');
				exiger(avec, c, true);
				if (avec === i.groupe) throw new Refus(400, 'Un groupe ne peut pas se comparer à lui-même.');
				const [a, b] = [avec, i.groupe].sort();
				faire('INSERT OR IGNORE INTO liens VALUES (?, ?, ?)', a!, b!, maintenant());
				return { groupe: avec, groupes: moi(c).groupes };
			}
		],
		[
			'DELETE',
			/^\/groupes\/([0-9a-f]{32})\/familles\/([0-9a-f]{32})$/,
			(_, c, [g, autre]) => {
				exiger(g!, c, true);
				const [a, b] = [g!, autre!].sort();
				faire('DELETE FROM liens WHERE a = ? AND b = ?', a!, b!);
				return { ok: true };
			}
		],
		[
			'DELETE',
			/^\/groupes\/([0-9a-f]{32})\/membres\/([0-9a-f]{32})$/,
			(_, c, [g, qui]) => {
				exiger(g!, c, qui !== c);
				transaction(base, () => quitter(g!, qui!));
				return { groupes: moi(c).groupes };
			}
		]
	];

	function invitation(d: unknown) {
		const c = nettoyer(texte(d, 'code', 40, "Écrivez le code d'invitation."));
		const i = un<{ usage: string; groupe: string; nom: string }>(
			`SELECT i.usage, i.groupe, g.nom FROM invitations i JOIN groupes g ON g.id = i.groupe
			 WHERE i.empreinte = ? AND i.expire_le > ?`,
			empreinte(c),
			maintenant()
		);
		if (!i) throw new Refus(404, "Ce code n'existe pas ou a expiré. Demandez-en un nouveau.");
		return i;
	}

	/** Le dernier membre emporte le groupe ; sinon il reste toujours un responsable. */
	function quitter(g: string, c: string) {
		faire('DELETE FROM membres WHERE groupe = ? AND compte = ?', g, c);
		const premier = un<{ compte: string }>(
			"SELECT compte FROM membres WHERE groupe = ? ORDER BY role = 'admin' DESC, depuis LIMIT 1",
			g
		);
		if (!premier) {
			faire('DELETE FROM documents WHERE portee = ?', `groupe:${g}`);
			faire('DELETE FROM retraits WHERE portee = ?', `groupe:${g}`);
			faire('DELETE FROM groupes WHERE id = ?', g);
		} else faire("UPDATE membres SET role = 'admin' WHERE groupe = ? AND compte = ?", g, premier.compte);
	}

	const compteDe = (session: string | undefined) =>
		session
			? un<{ compte: string }>('SELECT compte FROM sessions WHERE empreinte = ? AND expire_le > ?', empreinte(session), maintenant())?.compte
			: undefined;

	async function traiter(r: Requete): Promise<Reponse> {
		try {
			/* Le navigateur envoie toujours Origin sur une écriture : on refuse les autres sites. */
			if (r.methode !== 'GET' && r.origine !== config.origine) throw new Refus(403, 'Origine refusée.');
			let rendu: unknown;
			const publique = publiques[`${r.methode} ${r.chemin}`];
			if (publique) rendu = await publique(r);
			else {
				const route = privees.find(([m, x]) => m === r.methode && x.test(r.chemin));
				if (!route) throw new Refus(404, 'Adresse inconnue.');
				const compte = compteDe(r.session);
				if (!compte) throw new Refus(401, 'Votre session a expiré. Reconnectez-vous.');
				freiner(`compte:${compte}`, 300);
				rendu = await route[2](r, compte, route[1].exec(r.chemin)!.slice(1));
			}
			if (objet(rendu) && 'session' in rendu)
				return { statut: 200, corps: rendu.corps, session: rendu.session as string | null };
			return { statut: 200, corps: rendu };
		} catch (e) {
			if (e instanceof Refus) return { statut: e.statut, corps: { message: e.message } };
			console.error(e);
			return { statut: 500, corps: { message: 'Le serveur a rencontré une erreur. Réessayez plus tard.' } };
		}
	}
	return Object.assign(traiter, { connecte: (session: string | undefined) => compteDe(session) !== undefined });
}
