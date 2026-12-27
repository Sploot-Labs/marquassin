/**
 * Joueurs reliés entre comptes. Une personne a un compte ou non ; chaque compte garde sa liste de
 * joueurs, et une fiche dit quelle personne désigne un joueur. Une partie se montre à un autre
 * compte s'il y a joué et s'il est relié à l'auteur.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { objet } from '../src/lib/moteur/lecture.ts';
import { bilanDe, type Bilan } from '../src/lib/moteur/stats.ts';
import type { Joueur, Partie } from '../src/lib/moteur/types.ts';
import type { Requete } from './api.ts';
import { Refus } from './refus.ts';

interface Outils {
	un: <T>(sql: string, ...p: SQLInputValue[]) => T | undefined;
	tous: <T>(sql: string, ...p: SQLInputValue[]) => T[];
	faire: (sql: string, ...p: SQLInputValue[]) => unknown;
	freiner: (cle: string, max: number, duree?: number, message?: string) => void;
	texte: (d: unknown, cle: string, max: number, message: string) => string;
	maintenant: () => number;
	suivante: () => number;
	code: (n: number) => string;
	nettoyer: (c: string) => string;
	transaction: <T>(f: () => T) => T;
}
interface Proposition {
	id: string;
	de: string;
	vers: string | null;
	cible: string | null;
	joueurs: string;
}
interface Personne {
	id: string;
	compte: string | null;
}

const JOUR = 86_400_000;
const PROCHES_MAX = 100;
const FICHES_MAX = 500;
const DEJA = 'Ce joueur est déjà relié à un autre compte.';
/** Vrai si les comptes `x` et `y`, des expressions SQL, sont reliés. */
const relies = (x: string, y: string) => `EXISTS (SELECT 1 FROM proches WHERE a = min(${x}, ${y}) AND b = max(${x}, ${y}))`;

const empreinte = (s: string) => createHash('sha256').update(s).digest('hex');
const nouvelId = () => randomBytes(16).toString('hex');
/** Majuscules, accents et espaces ne comptent pas. */
const simplifier = (nom: string) => nom.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function creerLiens(o: Outils) {
	const { un, tous, faire, maintenant } = o;

	const nomDe = (c: string) => un<{ nom: string }>('SELECT nom FROM comptes WHERE id = ?', c)?.nom ?? '';
	const proche = (x: string, y: string) => Boolean(un(`SELECT 1 WHERE ${relies('?1', '?2')}`, x, y));

	function identifiant(c: string): string {
		const nom = nomDe(c);
		const cle = simplifier(nom);
		const deja = un<{ cle: string; chiffres: string }>('SELECT cle, chiffres FROM identifiants WHERE compte = ?', c);
		if (deja?.cle === cle) return `${nom}#${deja.chiffres}`;
		/* Le compte a changé de nom : il garde ses chiffres s'ils sont libres. */
		if (deja && !un('SELECT 1 FROM identifiants WHERE cle = ? AND chiffres = ?', cle, deja.chiffres)) {
			faire('UPDATE identifiants SET cle = ? WHERE compte = ?', cle, c);
			return `${nom}#${deja.chiffres}`;
		}
		faire('DELETE FROM identifiants WHERE compte = ?', c);
		/* Quatre chiffres, puis davantage si ce nom est très porté. */
		for (let essai = 0; ; essai++) {
			const taille = 4 + Math.floor(essai / 20);
			const chiffres = String(randomInt(10 ** taille)).padStart(taille, '0');
			if (un('SELECT 1 FROM identifiants WHERE cle = ? AND chiffres = ?', cle, chiffres)) continue;
			faire('INSERT INTO identifiants VALUES (?, ?, ?)', c, cle, chiffres);
			return `${nom}#${chiffres}`;
		}
	}
	function chercher(ecrit: string): string | undefined {
		const i = ecrit.lastIndexOf('#');
		if (i < 0) throw new Refus(400, 'Un identifiant ressemble à Léa#2075.');
		return un<{ compte: string }>(
			'SELECT compte FROM identifiants WHERE cle = ? AND chiffres = ?',
			simplifier(ecrit.slice(0, i)),
			ecrit.slice(i + 1).replace(/\s/g, '')
		)?.compte;
	}

	/* Personnes et fiches */

	function joueurDe(c: string, id: unknown): Joueur {
		const l = un<{ contenu: string }>(
			"SELECT contenu FROM documents WHERE type = 'joueur' AND id = ? AND portee = ? AND supprime = 0",
			String(id),
			`compte:${c}`
		);
		if (!l) throw new Refus(400, "Ce joueur n'est pas encore dans votre compte. Synchronisez, puis réessayez.");
		return JSON.parse(l.contenu) as Joueur;
	}
	const personneDe = (joueur: string) =>
		un<Personne>('SELECT p.* FROM personnes p JOIN fiches f ON f.personne = p.id WHERE f.joueur = ?', joueur);
	const personneDuCompte = (c: string) => un<Personne>('SELECT * FROM personnes WHERE compte = ?', c);
	function noterFiche(c: string, joueur: string, personne: string) {
		if (un<{ n: number }>('SELECT count(*) AS n FROM fiches WHERE compte = ?', c)!.n >= FICHES_MAX)
			throw new Refus(400, 'Vous partagez déjà beaucoup de joueurs. Arrêtez un partage pour en ajouter un.');
		faire('INSERT INTO fiches VALUES (?, ?, ?)', joueur, c, personne);
	}
	/** La personne que désigne un joueur, créée au besoin. */
	function designer(c: string, joueur: string): Personne {
		joueurDe(c, joueur);
		const deja = personneDe(joueur);
		if (deja) return deja;
		const p = { id: nouvelId(), compte: null };
		faire('INSERT INTO personnes VALUES (?, NULL)', p.id);
		noterFiche(c, joueur, p.id);
		return p;
	}
	/** Deux personnes n'en font qu'une : toutes leurs fiches se rejoignent. */
	function reunir(garde: Personne, autre: Personne): Personne {
		if (garde.id === autre.id) return garde;
		if (garde.compte && autre.compte && garde.compte !== autre.compte) throw new Refus(409, DEJA);
		const compte = garde.compte ?? autre.compte;
		faire('UPDATE fiches SET personne = ? WHERE personne = ?', garde.id, autre.id);
		faire('DELETE FROM personnes WHERE id = ?', autre.id);
		faire('UPDATE personnes SET compte = ? WHERE id = ?', compte, garde.id);
		return { id: garde.id, compte };
	}
	/** Le joueur `joueur` de `c` désigne désormais `p`. */
	function attacher(c: string, joueur: string, p: Personne) {
		joueurDe(c, joueur);
		const deja = personneDe(joueur);
		if (deja) reunir(p, deja);
		else noterFiche(c, joueur, p.id);
	}
	/** Le joueur vivant qui représente ce compte dans sa propre liste. */
	const moiDans = (c: string) =>
		un<{ joueur: string }>(
			`SELECT f.joueur FROM fiches f JOIN personnes p ON p.id = f.personne AND p.compte = f.compte
			 JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.supprime = 0
			 WHERE f.compte = ? ORDER BY f.rowid LIMIT 1`,
			c
		)?.joueur ?? null;
	function etreMoi(c: string, joueur: unknown): Personne {
		const p = personneDuCompte(c);
		if (p && moiDans(c)) return p;
		const j = joueurDe(c, joueur).id;
		if (p) {
			attacher(c, j, p);
			return p;
		}
		const q = designer(c, j);
		if (q.compte) throw new Refus(409, DEJA);
		faire('UPDATE personnes SET compte = ? WHERE id = ?', c, q.id);
		return { id: q.id, compte: c };
	}
	const nettoyerPersonnes = () =>
		faire('DELETE FROM personnes WHERE compte IS NULL AND id NOT IN (SELECT personne FROM fiches)');

	/* Visibilité des parties */

	const recues = (c: string) => `recues:${c}`;
	function noterRetrait(c: string, partie: string) {
		faire("INSERT OR REPLACE INTO retraits VALUES (?, 'partie', ?, ?)", recues(c), partie, o.suivante());
	}
	/** Met à jour qui voit la partie. `changee` : son contenu aussi, il repart chez tous. */
	function distribuer(partie: string, changee: boolean) {
		const d = un<{ portee: string; supprime: number }>("SELECT portee, supprime FROM documents WHERE type = 'partie' AND id = ?", partie);
		const auteur = d?.portee.startsWith('compte:') ? d.portee.slice(7) : null;
		const vues = tous<{ compte: string; masquee: number }>('SELECT compte, masquee FROM vues WHERE partie = ?', partie);
		if (!auteur) {
			for (const v of vues) noterRetrait(v.compte, partie);
			faire('DELETE FROM vues WHERE partie = ?', partie);
			return;
		}
		const voulus = new Set(
			tous<{ compte: string }>(
				`SELECT DISTINCT q.compte FROM presences p JOIN fiches f ON f.joueur = p.joueur JOIN personnes q ON q.id = f.personne
				 WHERE p.partie = ?1 AND q.compte IS NOT NULL AND q.compte <> ?2 AND ${relies('q.compte', '?2')}
				 AND (f.compte = ?2 OR ${relies('f.compte', '?2')})`,
				partie,
				auteur
			).map((x) => x.compte)
		);
		for (const v of vues) {
			const garde = voulus.delete(v.compte);
			/* Après une séparation, la feuille déjà reçue reste, sans plus changer. */
			if (!proche(v.compte, auteur)) continue;
			if (garde || d!.supprime) {
				if (changee && !v.masquee) faire('UPDATE vues SET seq = ? WHERE compte = ? AND partie = ?', o.suivante(), v.compte, partie);
			} else {
				faire('DELETE FROM vues WHERE compte = ? AND partie = ?', v.compte, partie);
				noterRetrait(v.compte, partie);
			}
		}
		for (const c of voulus) {
			faire('DELETE FROM retraits WHERE portee = ? AND id = ?', recues(c), partie);
			faire('INSERT INTO vues VALUES (?, ?, 0, ?)', c, partie, o.suivante());
		}
	}
	/** À appeler après chaque écriture d'une partie. */
	function partieChangee(partie: string) {
		faire('DELETE FROM presences WHERE partie = ?', partie);
		faire(
			`INSERT OR IGNORE INTO presences
			 SELECT d.id, substr(d.portee, 8), json_extract(j.value, '$.id')
			 FROM documents d, json_each(d.contenu, '$.participants') p, json_each(p.value, '$.joueurs') j
			 WHERE d.type = 'partie' AND d.id = ? AND d.supprime = 0 AND d.portee LIKE 'compte:%' AND json_extract(p.value, '$.retire') IS NOT 1`,
			partie
		);
		distribuer(partie, true);
	}
	/** Après un nouveau lien, les parties passées trouvent leur place. */
	function redistribuer(personnes: string[]) {
		const ids = new Set(
			personnes.flatMap((p) =>
				tous<{ partie: string }>('SELECT DISTINCT p.partie FROM presences p JOIN fiches f ON f.joueur = p.joueur WHERE f.personne = ?', p).map((x) => x.partie)
			)
		);
		for (const id of ids) distribuer(id, false);
	}
	const voit = (c: string, partie: string) =>
		un<{ auteur: string }>(
			`SELECT substr(d.portee, 8) AS auteur FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie
			 WHERE v.compte = ? AND v.partie = ? AND v.masquee = 0`,
			c,
			partie
		);
	const peutCorriger = (c: string, partie: string) => {
		const v = voit(c, partie);
		return Boolean(v && proche(c, v.auteur));
	};
	/** Retirée de son historique seulement. Rend faux si ce compte ne la voyait pas. */
	function masquer(c: string, partie: string): boolean {
		if (!voit(c, partie)) return false;
		faire('UPDATE vues SET masquee = 1 WHERE compte = ? AND partie = ?', c, partie);
		noterRetrait(c, partie);
		return true;
	}
	/** Une correction refusée devient une copie sur l'appareil : la feuille du serveur ne doit pas la doubler. */
	function lacher(c: string, partie: string) {
		if (!voit(c, partie)) return;
		faire('DELETE FROM vues WHERE compte = ? AND partie = ?', c, partie);
		noterRetrait(c, partie);
	}

	/* Arrêter */

	const retenir = (c: string, x: string, mien: string) => faire('INSERT OR REPLACE INTO souvenirs VALUES (?, ?, ?)', c, x, mien);

	function arreter(c: string, joueur: string) {
		const p = personneDe(joueur);
		if (!p || !un('SELECT 1 FROM fiches WHERE joueur = ? AND compte = ?', joueur, c) || p.compte === c) return;
		const touches = new Set([c, ...tous<{ compte: string }>('SELECT compte FROM fiches WHERE personne = ?', p.id).map((x) => x.compte)]);
		if (p.compte) touches.add(p.compte);
		const avant = [...touches].map((x) => [x, alias(x)] as const);
		if (p.compte) {
			/* Les joueurs sans compte partagés avec cette personne ne passent plus non plus. */
			faire(
				`DELETE FROM fiches WHERE compte = ?1 AND personne IN (
					SELECT f.personne FROM fiches f JOIN personnes q ON q.id = f.personne WHERE f.compte = ?2 AND q.compte IS NULL)`,
				c,
				p.compte
			);
			const [a, b] = [c, p.compte].sort() as [string, string];
			faire('DELETE FROM proches WHERE a = ? AND b = ?', a, b);
			const moi = personneDuCompte(c);
			if (moi) faire('DELETE FROM fiches WHERE compte = ? AND personne = ?', p.compte, moi.id);
			faire('DELETE FROM propositions WHERE (de = ?1 AND vers = ?2) OR (de = ?2 AND vers = ?1)', c, p.compte);
		}
		faire('DELETE FROM fiches WHERE compte = ? AND personne = ?', c, p.id);
		nettoyerPersonnes();
		for (const [x, l] of avant) {
			const apres = alias(x);
			for (const [autre, mien] of Object.entries(l)) if (!apres[autre]) retenir(x, autre, mien);
		}
	}
	/** Les parties d'un compte supprimé restent chez ceux qui les voyaient. */
	function leguer(c: string) {
		const noms = new Map(
			tous<{ compte: string }>(
				"SELECT DISTINCT v.compte FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie WHERE d.portee = ?",
				`compte:${c}`
			).map((v) => [v.compte, alias(v.compte)])
		);
		for (const [v, l] of noms) for (const [x, mien] of Object.entries(l)) retenir(v, x, mien);
		for (const { partie } of tous<{ partie: string }>(
			"SELECT DISTINCT v.partie FROM vues v JOIN documents d ON d.type = 'partie' AND d.id = v.partie WHERE d.portee = ? AND d.supprime = 0 AND v.masquee = 0",
			`compte:${c}`
		)) {
			const { compte: h } = un<{ compte: string }>('SELECT compte FROM vues WHERE partie = ? AND masquee = 0 ORDER BY rowid LIMIT 1', partie)!;
			const doc = JSON.parse(un<{ contenu: string }>("SELECT contenu FROM documents WHERE type = 'partie' AND id = ?", partie)!.contenu) as Partie;
			const t = Math.max(maintenant(), doc.modifieLe + 1);
			doc.partage = { type: 'compte', id: h };
			doc.modifieLe = doc.dates.partage = t;
			const mien = noms.get(h)!;
			const autres = tous<{ compte: string }>('SELECT compte FROM vues WHERE partie = ? AND compte <> ?', partie, h);
			for (const j of doc.participants.flatMap((p) => p.joueurs)) {
				const nouveau = mien[j.id];
				if (!nouveau) continue;
				for (const { compte: v } of autres) if (noms.get(v)?.[j.id]) retenir(v, nouveau, noms.get(v)![j.id]!);
				j.id = nouveau;
			}
			faire('DELETE FROM vues WHERE compte = ? AND partie = ?', h, partie);
			faire(
				"UPDATE documents SET portee = ?, auteur = ?, contenu = ?, seq = ? WHERE type = 'partie' AND id = ?",
				`compte:${h}`, h, JSON.stringify(doc), o.suivante(), partie
			);
			faire('DELETE FROM presences WHERE partie = ?', partie);
			for (const j of doc.participants.filter((p) => !p.retire).flatMap((p) => p.joueurs))
				faire('INSERT OR IGNORE INTO presences VALUES (?, ?, ?)', partie, h, j.id);
		}
		faire('DELETE FROM presences WHERE auteur = ?', c);
	}

	/* État rendu à chaque synchronisation */

	/** Les joueurs des autres listes, vus dans mes parties, vers les miens. */
	const alias = (c: string): Record<string, string> =>
		Object.fromEntries([
			...tous<{ x: string; mien: string }>(
				`SELECT s.joueur AS x, s.mien FROM souvenirs s
				 JOIN documents d ON d.type = 'joueur' AND d.id = s.mien AND d.supprime = 0 WHERE s.compte = ?`,
				c
			),
			...tous<{ x: string; mien: string }>(
				`SELECT f.joueur AS x, min(m.joueur) AS mien FROM fiches f
				 JOIN fiches m ON m.personne = f.personne AND m.compte = ?1 AND m.joueur <> f.joueur
				 JOIN documents d ON d.type = 'joueur' AND d.id = m.joueur AND d.supprime = 0
				 WHERE f.compte <> ?1 AND EXISTS (
					SELECT 1 FROM presences p WHERE p.joueur = f.joueur
					AND (p.auteur = ?1 OR EXISTS (SELECT 1 FROM vues v WHERE v.compte = ?1 AND v.partie = p.partie)))
				 GROUP BY f.joueur`,
				c
			)
		].map((l) => [l.x, l.mien]));
	function etat(c: string) {
		const fiches = tous<{ joueur: string; personne: string; compte: string | null }>(
			'SELECT f.joueur, f.personne, p.compte FROM fiches f JOIN personnes p ON p.id = f.personne WHERE f.compte = ?',
			c
		);
		return {
			identifiant: identifiant(c),
			moi: moiDans(c),
			proches: tous<{ id: string; nom: string }>(
				`SELECT id, nom FROM comptes WHERE id IN (SELECT b FROM proches WHERE a = ?1 UNION SELECT a FROM proches WHERE b = ?1) ORDER BY nom`,
				c
			),
			fiches: Object.fromEntries(
				fiches.map((f) => [
					f.joueur,
					{
						compte: f.compte,
						/* Avec qui ce joueur sans compte est partagé. */
						avec: f.compte ? [] : tous<{ nom: string }>(
							'SELECT DISTINCT c.nom FROM fiches f JOIN comptes c ON c.id = f.compte WHERE f.personne = ? AND f.compte <> ? ORDER BY c.nom',
							f.personne, c
						).map((x) => x.nom)
					}
				])
			),
			alias: alias(c),
			demandes: tous<{ id: string; de: string; cible: string | null }>(
				`SELECT p.id, c.nom AS de, p.cible FROM propositions p JOIN comptes c ON c.id = p.de
				 WHERE p.vers = ? AND p.ignoree = 0 AND p.expire_le > ? ORDER BY p.expire_le`,
				c, maintenant()
			).map(({ id, de, cible }) => ({ id, de, relier: cible !== null }))
		};
	}

	/** Le bilan de chacun de mes joueurs reliés ou partagés, ou qui l'ont été. */
	function bilans(c: string): Record<string, Bilan> {
		const fiches = new Map(
			tous<{ joueur: string; personne: string; compte: string | null }>(
				'SELECT f.joueur, f.personne, p.compte FROM fiches f JOIN personnes p ON p.id = f.personne WHERE f.compte = ?',
				c
			).map((f) => [f.joueur, f])
		);
		const noms = alias(c);
		const lues = (sql: string, ...p: string[]) => tous<{ id: string; contenu: string }>(sql, ...p).map((x) => [x.id, x.contenu] as const);
		const l: Record<string, Bilan> = {};
		for (const mien of new Set([...fiches.keys(), ...Object.values(noms)])) {
			const f = fiches.get(mien);
			const ids = new Set([mien, ...Object.keys(noms).filter((x) => noms[x] === mien)]);
			/* D'abord les feuilles que ce compte peut ouvrir ou a retirées de son historique. */
			const parties = new Map(
				lues(
					`SELECT DISTINCT d.id, d.contenu FROM presences p JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE p.joueur IN (SELECT value FROM json_each(?1))
					 AND (p.auteur = ?2 OR EXISTS (SELECT 1 FROM vues v WHERE v.compte = ?2 AND v.partie = p.partie))`,
					JSON.stringify([...ids]),
					c
				)
			);
			if (f && (!f.compte || f.compte === c || proche(f.compte, c))) {
				for (const x of tous<{ joueur: string }>('SELECT joueur FROM fiches WHERE personne = ?', f.personne)) ids.add(x.joueur);
				for (const [id, contenu] of lues(
					`SELECT DISTINCT d.id, d.contenu FROM fiches f JOIN presences p ON p.joueur = f.joueur
					 JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE f.personne = ? AND (f.compte = p.auteur OR ${relies('f.compte', 'p.auteur')})`,
					f.personne
				))
					parties.set(id, contenu);
			}
			l[mien] = bilanDe([...parties.values()].map((x) => JSON.parse(x) as Partie), ids);
		}
		return l;
	}

	/* Demandes */

	const lister = (d: unknown): string[] => (Array.isArray(d) ? [...new Set(d.map(String))].slice(0, 50) : []);
	/** Un joueur que l'on peut confier : le mien, et sans compte. */
	function partageable(c: string, joueur: string) {
		joueurDe(c, joueur);
		if (personneDe(joueur)?.compte) throw new Refus(409, "Ce joueur a son propre compte : c'est à cette personne de se relier.");
	}
	function proposer(de: string, vers: string | null, cible: string | null, joueurs: string[], duree: number, e: string | null = null) {
		faire('DELETE FROM propositions WHERE expire_le < ?', maintenant());
		faire('INSERT INTO propositions VALUES (?, ?, ?, ?, ?, ?, 0, ?)', nouvelId(), de, vers, e, cible, JSON.stringify(joueurs), maintenant() + duree);
	}
	function trouver(c: string, corps: unknown): Proposition {
		const parCode = objet(corps) && typeof corps.code === 'string';
		const p = parCode
			? un<Proposition>('SELECT * FROM propositions WHERE empreinte = ? AND expire_le > ?', empreinte(o.nettoyer(texteDe(corps, 'code'))), maintenant())
			: un<Proposition>('SELECT * FROM propositions WHERE id = ? AND vers = ? AND ignoree = 0 AND expire_le > ?', texteDe(corps, 'id'), c, maintenant());
		const present = (id: string) => un("SELECT 1 FROM documents WHERE type = 'joueur' AND id = ? AND portee = ? AND supprime = 0", id, `compte:${p?.de}`);
		if (!p || (p.cible && !present(p.cible))) throw new Refus(404, 'Cette invitation a déjà servi ou a expiré. Demandez-en une nouvelle.');
		if (p.de === c) throw new Refus(400, "C'est votre propre invitation. Envoyez le lien à la personne à relier.");
		return p;
	}
	const texteDe = (d: unknown, cle: string) => o.texte(d, cle, 64, 'Demande incomplète.');
	/** Ceux qui partagent déjà le joueur que cette personne va devenir. */
	const autresGardiens = (p: Proposition, c: string) => {
		const q = p.cible ? personneDe(p.cible) : undefined;
		return q
			? tous<{ id: string; nom: string }>(
					'SELECT DISTINCT c.id, c.nom FROM fiches f JOIN comptes c ON c.id = f.compte WHERE f.personne = ? AND f.compte NOT IN (?, ?) ORDER BY c.nom',
					q.id, p.de, c
				)
			: [];
	};
	function relierComptes(x: string, y: string) {
		if (x === y || proche(x, y)) return;
		for (const c of [x, y])
			if (un<{ n: number }>('SELECT count(*) AS n FROM proches WHERE a = ?1 OR b = ?1', c)!.n >= PROCHES_MAX)
				throw new Refus(400, `La limite de ${PROCHES_MAX} proches est atteinte.`);
		const [a, b] = [x, y].sort() as [string, string];
		faire('INSERT INTO proches VALUES (?, ?, ?)', a, b, maintenant());
	}

	function lire(c: string, corps: unknown) {
		const p = trouver(c, corps);
		const montrer = (id: string) => {
			const { nom, couleur, symbole } = joueurDe(p.de, id);
			return { id, nom, couleur, symbole };
		};
		const vivants = (JSON.parse(p.joueurs) as string[]).filter((id) =>
			un("SELECT 1 FROM documents WHERE type = 'joueur' AND id = ? AND portee = ? AND supprime = 0", id, `compte:${p.de}`)
		);
		return {
			de: nomDe(p.de),
			/* Le nom sous lequel cette personne figure dans la liste de l'autre. */
			cible: p.cible ? montrer(p.cible).nom : null,
			joueurs: vivants.map(montrer),
			aussi: autresGardiens(p, c).map((x) => x.nom),
			moi: moiDans(c)
		};
	}

	const accepter = (c: string, corps: unknown) =>
		o.transaction(() => {
			const p = trouver(c, corps);
			const d = corps as Record<string, unknown>;
			const choix = objet(d.joueurs) ? d.joueurs : {};
			const touchees: string[] = [];
			const pris = new Set<string>();
			/** Un même joueur ne peut pas désigner deux personnes. */
			const choisir = (j: unknown) => {
				const id = joueurDe(c, j).id;
				if (pris.has(id)) throw new Refus(400, 'Choisissez un joueur différent pour chaque personne.');
				pris.add(id);
				return id;
			};
			if (p.cible) {
				const cible = designer(p.de, p.cible);
				if (cible.compte && cible.compte !== c) throw new Refus(409, DEJA);
				const gardiens = autresGardiens(p, c);
				const auteur = personneDuCompte(p.de);
				if (!auteur) throw new Refus(409, 'Cette invitation ne marche plus. Demandez-en une nouvelle.');
				const present = moiDans(c);
				if (present) pris.add(present);
				const de = choisir(d.de);
				const moi = present ? personneDuCompte(c)! : etreMoi(c, choisir(d.moi));
				const reuni = reunir(personneDe(present ?? String(d.moi)) ?? moi, personneDe(p.cible)!);
				attacher(c, de, personneDuCompte(p.de)!);
				relierComptes(c, p.de);
				for (const g of gardiens) relierComptes(c, g.id);
				touchees.push(reuni.id, personneDuCompte(p.de)!.id);
			} else if (!proche(c, p.de)) throw new Refus(409, "Vous n'êtes plus relié à cette personne.");
			for (const id of JSON.parse(p.joueurs) as string[]) {
				if (typeof choix[id] !== 'string') continue;
				partageable(p.de, id);
				const q = designer(p.de, id);
				const mien = choisir(choix[id]);
				if (personneDe(mien)?.compte) throw new Refus(409, DEJA);
				attacher(c, mien, q);
				touchees.push(q.id);
			}
			faire('DELETE FROM propositions WHERE id = ?', p.id);
			nettoyerPersonnes();
			redistribuer(touchees);
			return etat(c);
		});

	const privees: [string, RegExp, (r: Requete, compte: string, p: string[]) => unknown][] = [
		['GET', /^\/liens$/, (_, c) => etat(c)],
		['GET', /^\/bilans$/, (_, c) => (o.freiner(`bilans:${c}`, 30), bilans(c))],
		[
			'POST',
			/^\/liens\/demander$/,
			(r, c) => {
				const d = objet(r.corps) ? r.corps : {};
				const cible = texteDe(d, 'joueur');
				const joueurs = lister(d.joueurs).filter((x) => x !== cible);
				return o.transaction(() => {
					etreMoi(c, d.moi);
					const moi = moiDans(c);
					if (cible === moi || joueurs.includes(moi!)) throw new Refus(400, 'Ce joueur, c\'est vous. Choisissez-en un autre.');
					if (personneDe(cible)?.compte) throw new Refus(409, 'Ce joueur est déjà relié à un compte.');
					joueurDe(c, cible);
					for (const j of joueurs) partageable(c, j);
					if (d.identifiant === undefined) {
						o.freiner(`invitations:${c}`, 50, JOUR);
						const x = o.code(12);
						proposer(c, null, cible, joueurs, 7 * JOUR, empreinte(x));
						return { code: x.match(/.{4}/g)!.join('-') };
					}
					o.freiner(`demandes:${c}`, 20, JOUR, "Vous avez envoyé beaucoup de demandes aujourd'hui. Envoyez plutôt un lien.");
					const vers = chercher(o.texte(d, 'identifiant', 60, 'Un identifiant ressemble à Léa#2075.'));
					if (vers === c) throw new Refus(400, "C'est votre propre identifiant. Écrivez celui de la personne à relier.");
					if (vers && proche(c, vers)) throw new Refus(409, 'Vous êtes déjà reliés.');
					const ignoree = vers && un('SELECT 1 FROM propositions WHERE de = ? AND vers = ? AND ignoree = 1 AND expire_le > ?', c, vers, maintenant());
					if (vers && !ignoree) {
						faire('DELETE FROM propositions WHERE de = ? AND vers = ?', c, vers);
						proposer(c, vers, cible, joueurs, 30 * JOUR);
					}
					/* Même réponse que l'identifiant existe, n'existe pas ou nous ignore. */
					return { ok: true };
				});
			}
		],
		[
			'POST',
			/^\/liens\/partager$/,
			(r, c) => {
				const avec = texteDe(r.corps, 'avec');
				const joueur = texteDe(r.corps, 'joueur');
				if (!proche(c, avec)) throw new Refus(404, "Vous n'êtes pas relié à cette personne.");
				return o.transaction(() => {
					partageable(c, joueur);
					const p = personneDe(joueur);
					if (p && un('SELECT 1 FROM fiches WHERE personne = ? AND compte = ?', p.id, avec)) throw new Refus(409, 'Ce joueur est déjà partagé avec cette personne.');
					faire('DELETE FROM propositions WHERE de = ? AND vers = ? AND cible IS NULL AND joueurs = ?', c, avec, JSON.stringify([joueur]));
					proposer(c, avec, null, [joueur], 30 * JOUR);
					return { ok: true };
				});
			}
		],
		['POST', /^\/liens\/lire$/, (r, c) => (o.freiner(`code:${r.ip}`, 20), lire(c, r.corps))],
		['POST', /^\/liens\/accepter$/, (r, c) => (o.freiner(`code:${r.ip}`, 20), accepter(c, r.corps))],
		[
			'POST',
			/^\/liens\/ignorer$/,
			(r, c) => {
				faire('UPDATE propositions SET ignoree = 1, expire_le = ? WHERE id = ? AND vers = ?', maintenant() + 30 * JOUR, texteDe(r.corps, 'id'), c);
				return etat(c);
			}
		],
		['DELETE', /^\/liens\/joueurs\/([\w-]{1,64})$/, (_, c, [j]) => o.transaction(() => (arreter(c, j!), etat(c)))]
	];
	return { privees, etat, recues, partieChangee, peutCorriger, masquer, lacher, arreter, leguer };
}
