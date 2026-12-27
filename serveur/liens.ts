/**
 * Joueurs reliés entre comptes. Une personne a un compte ou non ; chaque compte garde sa liste de
 * joueurs, et une fiche dit quelle personne désigne un joueur. Une partie se montre à un autre
 * compte s'il y a joué et s'il est relié à l'auteur.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { objet } from '../src/lib/moteur/lecture.ts';
import { bilanDe, type Bilan } from '../src/lib/moteur/stats.ts';
import { traduire } from '../src/lib/moteur/partie.ts';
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
/** Vrai si le compte `c` peut ouvrir la partie de la présence `p`, ou l'a retirée de son historique. */
const visible = (c: string) => `(p.auteur = ${c} OR p.auteur IN (SELECT 'groupe:' || groupe FROM membres WHERE compte = ${c})
	OR EXISTS (SELECT 1 FROM vues v WHERE v.compte = ${c} AND v.partie = p.partie))`;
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

	const membre = (g: string, c: string) => Boolean(un('SELECT 1 FROM membres WHERE groupe = ? AND compte = ?', g, c));
	/** Un joueur vivant de sa liste ou d'un de ses groupes. */
	const lireJoueur = (c: string, id: unknown) =>
		un<{ contenu: string; portee: string }>(
			`SELECT contenu, portee FROM documents WHERE type = 'joueur' AND id = ?1 AND supprime = 0
			 AND (portee = 'compte:' || ?2 OR portee IN (SELECT 'groupe:' || groupe FROM membres WHERE compte = ?2))`,
			String(id),
			c
		);
	function joueurDe(c: string, id: unknown): Joueur {
		const l = lireJoueur(c, id);
		if (!l) throw new Refus(400, "Ce joueur n'est pas encore dans votre compte. Synchronisez, puis réessayez.");
		return JSON.parse(l.contenu) as Joueur;
	}
	const personneDe = (joueur: string) =>
		un<Personne>('SELECT p.* FROM personnes p JOIN fiches f ON f.personne = p.id WHERE f.joueur = ?', joueur);
	const personneDuCompte = (c: string) => un<Personne>('SELECT * FROM personnes WHERE compte = ?', c);
	function noterFiche(c: string, joueur: string, personne: string) {
		const portee = lireJoueur(c, joueur)!.portee;
		if (portee.startsWith('groupe:')) {
			faire('INSERT INTO fiches VALUES (?, NULL, ?, ?)', joueur, portee.slice(7), personne);
			return;
		}
		if (un<{ n: number }>('SELECT count(*) AS n FROM fiches WHERE compte = ?', c)!.n >= FICHES_MAX)
			throw new Refus(400, 'Vous partagez déjà beaucoup de joueurs. Arrêtez un partage pour en ajouter un.');
		faire('INSERT INTO fiches VALUES (?, ?, NULL, ?)', joueur, c, personne);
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
	/** Mes joueurs vivants qui désignent quelqu'un. Pour une même personne, le premier est sa carte : ma liste avant les groupes. */
	const cartes = (c: string) =>
		tous<{ joueur: string; personne: string; compte: string | null }>(
			`SELECT f.joueur, f.personne, q.compte FROM fiches f JOIN personnes q ON q.id = f.personne
			 JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.supprime = 0
			 WHERE f.compte = ?1 OR f.groupe IN (SELECT groupe FROM membres WHERE compte = ?1)
			 ORDER BY f.compte IS NULL, f.rowid`,
			c
		);
	/** La carte qui représente ce compte. */
	const moiDans = (c: string) => cartes(c).find((x) => x.compte === c)?.joueur ?? null;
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
				 AND (f.compte = ?2 OR ${relies('f.compte', '?2')} OR f.groupe IN (SELECT groupe FROM membres WHERE compte = ?2))`,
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
	function partieChangee(partie: string, compte?: string) {
		faire('DELETE FROM presences WHERE partie = ?', partie);
		faire(
			`INSERT OR IGNORE INTO presences
			 SELECT d.id, CASE WHEN d.portee LIKE 'compte:%' THEN substr(d.portee, 8) ELSE d.portee END, json_extract(j.value, '$.id')
			 FROM documents d, json_each(d.contenu, '$.participants') p, json_each(p.value, '$.joueurs') j
			 WHERE d.type = 'partie' AND d.id = ? AND d.supprime = 0 AND json_extract(p.value, '$.retire') IS NOT 1`,
			partie
		);
		if (compte)
			for (const { joueur, auteur } of tous<{ joueur: string; auteur: string }>('SELECT joueur, auteur FROM presences WHERE partie = ?', partie))
				if (auteur.startsWith('groupe:')) copier(compte, auteur.slice(7), joueur);
		distribuer(partie, true);
	}
	/** Fait entrer un joueur dans un groupe, sans en faire quelqu'un d'autre : les deux désignent la même personne. */
	function copier(c: string, groupe: string, joueur: string) {
		const l = lireJoueur(c, joueur);
		if (!l || !membre(groupe, c) || l.portee === `groupe:${groupe}`) return;
		if (!personneDe(joueur) && un<{ n: number }>('SELECT count(*) AS n FROM fiches WHERE compte = ?', c)!.n >= FICHES_MAX) return;
		const p = designer(c, joueur);
		if (un("SELECT 1 FROM fiches f JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.supprime = 0 WHERE f.groupe = ? AND f.personne = ?", groupe, p.id)) return;
		const { nom, couleur, symbole } = JSON.parse(l.contenu) as Joueur;
		const t = maintenant();
		const copie: Joueur = { id: nouvelId(), nom, couleur, symbole, partage: { type: 'groupe', id: groupe }, creeLe: t, modifieLe: t };
		faire("INSERT INTO documents VALUES ('joueur', ?, ?, ?, ?, 0, ?)", copie.id, `groupe:${groupe}`, c, JSON.stringify(copie), o.suivante());
		faire('INSERT INTO fiches VALUES (?, NULL, ?, ?)', copie.id, groupe, p.id);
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

	/** Le joueur a changé de liste, ou de groupe. */
	function deplacer(joueur: string, portee: string) {
		const [type, id] = portee.split(':') as [string, string];
		faire('UPDATE fiches SET compte = ?, groupe = ? WHERE joueur = ?', type === 'compte' ? id : null, type === 'groupe' ? id : null, joueur);
	}
	/** Supprimer une carte en trop n'arrête pas le partage : une autre désigne encore cette personne. */
	function joueurSupprime(c: string, joueur: string) {
		const p = personneDe(joueur);
		if (p && !cartes(c).some((x) => x.personne === p.id)) arreter(c, joueur);
	}
	/** Ce joueur ne désigne plus la même personne que les autres. */
	function detacher(c: string, joueur: string) {
		joueurDe(c, joueur);
		const f = un<{ compte: string | null }>('SELECT compte FROM fiches WHERE joueur = ?', joueur);
		if (!f) return;
		const p = personneDe(joueur)!;
		if (!f.compte && p.compte && p.compte !== c) throw new Refus(403, 'Ce joueur est relié à un compte : seule cette personne peut le séparer.');
		faire('DELETE FROM fiches WHERE joueur = ?', joueur);
		nettoyerPersonnes();
		for (const { partie } of tous<{ partie: string }>('SELECT partie FROM presences WHERE joueur = ?', joueur)) distribuer(partie, false);
	}
	/** Dans un groupe, ceux qui ont dit « C'est moi » sont reliés entre eux. */
	function relierGroupes(c: string) {
		for (const { compte } of tous<{ compte: string }>(
			`SELECT DISTINCT q.compte FROM fiches f JOIN personnes p ON p.id = f.personne AND p.compte = ?1
			 JOIN membres m ON m.groupe = f.groupe AND m.compte = ?1
			 JOIN fiches g ON g.groupe = f.groupe JOIN personnes q ON q.id = g.personne AND q.compte <> ?1
			 JOIN membres n ON n.groupe = f.groupe AND n.compte = q.compte`,
			c
		))
			relierComptes(c, compte);
	}
	const personnesProches = (c: string) =>
		tous<{ id: string }>(`SELECT id FROM personnes WHERE compte = ?1 OR (compte IS NOT NULL AND ${relies('compte', '?1')})`, c).map((p) => p.id);
	function arreter(c: string, joueur: string) {
		const p = personneDe(joueur);
		const f = un<{ compte: string | null; groupe: string | null }>('SELECT compte, groupe FROM fiches WHERE joueur = ?', joueur);
		if (!p || !f || p.compte === c || !(f.compte === c || (f.groupe && membre(f.groupe, c)))) return;
		const touches = new Set([c, ...tous<{ compte: string }>('SELECT compte FROM fiches WHERE personne = ? AND compte IS NOT NULL', p.id).map((x) => x.compte)]);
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

	/** Tout joueur qui désigne quelqu'un de ma liste, vers sa carte : mes doublons réunis, et ceux des autres listes vus dans mes parties. */
	function alias(c: string): Record<string, string> {
		const miens = cartes(c);
		const carte = new Map<string, string>();
		for (const x of miens) if (!carte.has(x.personne)) carte.set(x.personne, x.joueur);
		const connus = new Map(miens.map((x) => [x.joueur, carte.get(x.personne)!]));
		const l: Record<string, string> = {};
		for (const s of tous<{ joueur: string; mien: string }>('SELECT joueur, mien FROM souvenirs WHERE compte = ?', c))
			if (!connus.has(s.joueur) && lireJoueur(c, s.mien)) l[s.joueur] = connus.get(s.mien) ?? s.mien;
		for (const f of tous<{ joueur: string; personne: string }>(
			`SELECT f.joueur, f.personne FROM fiches f
			 WHERE f.personne IN (SELECT value FROM json_each(?2)) AND EXISTS (SELECT 1 FROM presences p WHERE p.joueur = f.joueur AND ${visible('?1')})`,
			c,
			JSON.stringify([...carte.keys()])
		))
			l[f.joueur] = carte.get(f.personne)!;
		for (const [x, mien] of connus)
			if (x === mien) delete l[x];
			else l[x] = mien;
		return l;
	}
	function etat(c: string) {
		const fiches = cartes(c);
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
							`SELECT DISTINCT c.nom FROM fiches f JOIN comptes c ON c.id = f.compte WHERE f.personne = ?1 AND f.compte <> ?2
							 AND EXISTS (SELECT 1 FROM fiches m WHERE m.personne = ?1 AND m.compte = ?2) ORDER BY c.nom`,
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

	/** Dans les parties d'un groupe, une personne n'a qu'un nom : celui de son joueur dans ce groupe. */
	function unifier(groupe: string, parties: Partie[]): Partie[] {
		const l = tous<{ joueur: string; personne: string; contenu: string | null }>(
			`SELECT f.joueur, f.personne, d.contenu FROM fiches f
			 LEFT JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.portee = ?1 AND d.supprime = 0
			 WHERE f.personne IN (SELECT g.personne FROM presences p JOIN fiches g ON g.joueur = p.joueur WHERE p.auteur = ?1)
			 ORDER BY d.contenu IS NULL, f.rowid`,
			`groupe:${groupe}`
		);
		const garde = new Map<string, string>();
		const noms = new Map<string, string>();
		const vers: Record<string, string> = {};
		for (const x of l) {
			if (!garde.has(x.personne)) garde.set(x.personne, x.joueur);
			const g = garde.get(x.personne)!;
			if (g !== x.joueur) vers[x.joueur] = g;
			else if (x.contenu) noms.set(g, (JSON.parse(x.contenu) as Joueur).nom);
		}
		return parties.map((p) => traduire(p, vers, noms));
	}

	/** Le bilan de chacun de mes joueurs reliés ou partagés, ou qui l'ont été. */
	function bilans(c: string): Record<string, Bilan> {
		const noms = alias(c);
		const fiches = new Map(cartes(c).filter((f) => !noms[f.joueur]).map((f) => [f.joueur, f]));
		const lues = (sql: string, ...p: string[]) => tous<{ id: string; contenu: string }>(sql, ...p).map((x) => [x.id, x.contenu] as const);
		const l: Record<string, Bilan> = {};
		for (const mien of new Set([...fiches.keys(), ...Object.values(noms)])) {
			const f = fiches.get(mien);
			const ids = new Set([mien, ...Object.keys(noms).filter((x) => noms[x] === mien)]);
			/* D'abord les feuilles que ce compte peut ouvrir ou a retirées de son historique. */
			const parties = new Map(
				lues(
					`SELECT DISTINCT d.id, d.contenu FROM presences p JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE p.joueur IN (SELECT value FROM json_each(?1)) AND ${visible('?2')}`,
					JSON.stringify([...ids]),
					c
				)
			);
			/* Un joueur connu du seul groupe s'en tient aux parties que l'on peut ouvrir. */
			const partage = f && (f.compte ? f.compte === c || proche(f.compte, c) : un('SELECT 1 FROM fiches WHERE compte = ? AND personne = ?', c, f.personne));
			if (f && partage) {
				for (const x of tous<{ joueur: string }>('SELECT joueur FROM fiches WHERE personne = ?', f.personne)) ids.add(x.joueur);
				for (const [id, contenu] of lues(
					`SELECT DISTINCT d.id, d.contenu FROM fiches f JOIN presences p ON p.joueur = f.joueur
					 JOIN documents d ON d.type = 'partie' AND d.id = p.partie AND d.supprime = 0
					 WHERE f.personne = ? AND (f.compte = p.auteur OR ${relies('f.compte', 'p.auteur')} OR p.auteur = 'groupe:' || f.groupe
					 OR EXISTS (SELECT 1 FROM membres m WHERE (m.groupe = f.groupe AND m.compte = p.auteur)
						OR ('groupe:' || m.groupe = p.auteur AND m.compte = f.compte)))`,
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
		if (!p || (p.cible && !lireJoueur(p.de, p.cible))) throw new Refus(404, 'Cette invitation a déjà servi ou a expiré. Demandez-en une nouvelle.');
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
		const vivants = (JSON.parse(p.joueurs) as string[]).filter((id) => lireJoueur(p.de, id));
		return {
			de: nomDe(p.de),
			/* Le nom sous lequel cette personne figure dans la liste de l'autre. */
			cible: p.cible ? montrer(p.cible).nom : null,
			/* Leurs avatars dans la liste de l'autre, pour se reconnaître d'un coup d'œil. */
			visages: [moiDans(p.de), p.cible].map((x) => (x && lireJoueur(p.de, x) ? montrer(x) : null)),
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
					const sien = personneDe(cible)?.compte;
					if (sien && proche(c, sien)) throw new Refus(409, 'Ce joueur est déjà relié à son compte.');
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
		[
			'POST',
			/^\/liens\/moi$/,
			(r, c) => {
				const joueur = texteDe(r.corps, 'joueur');
				return o.transaction(() => {
					const deja = personneDe(joueur);
					if (deja?.compte && deja.compte !== c) throw new Refus(409, DEJA);
					const p = personneDuCompte(c);
					if (p) attacher(c, joueur, p);
					else faire('UPDATE personnes SET compte = ? WHERE id = ?', c, designer(c, joueur).id);
					nettoyerPersonnes();
					relierGroupes(c);
					redistribuer(personnesProches(c));
					return etat(c);
				});
			}
		],
		[
			'POST',
			/^\/liens\/reunir$/,
			(r, c) => {
				const [a, b] = [texteDe(r.corps, 'joueur'), texteDe(r.corps, 'avec')];
				return o.transaction(() => {
					const x = designer(c, a);
					const y = designer(c, b);
					if (x.compte && y.compte && x.compte !== y.compte) throw new Refus(409, 'Ces deux joueurs ont chacun leur compte : ce sont deux personnes.');
					const p = reunir(x, y);
					if (p.compte === c) relierGroupes(c);
					redistribuer(p.compte === c ? personnesProches(c) : [p.id]);
					return etat(c);
				});
			}
		],
		['POST', /^\/liens\/separer$/, (r, c) => o.transaction(() => (detacher(c, texteDe(r.corps, 'joueur')), etat(c)))],
		[
			'POST',
			/^\/liens\/groupe$/,
			(r, c) => {
				const groupe = texteDe(r.corps, 'groupe');
				if (!membre(groupe, c)) throw new Refus(404, "Ce groupe n'existe pas, ou vous n'en faites pas partie.");
				return o.transaction(() => {
					joueurDe(c, texteDe(r.corps, 'joueur'));
					copier(c, groupe, texteDe(r.corps, 'joueur'));
					return etat(c);
				});
			}
		],
		['DELETE', /^\/liens\/joueurs\/([\w-]{1,64})$/, (_, c, [j]) => o.transaction(() => (arreter(c, j!), etat(c)))]
	];
	return { privees, etat, recues, partieChangee, peutCorriger, masquer, lacher, deplacer, joueurSupprime, leguer, unifier };
}
