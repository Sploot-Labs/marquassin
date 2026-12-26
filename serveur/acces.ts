/** Entrer avec un code reçu par e-mail, et gérer l'adresse d'un compte. */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { objet } from '../src/lib/moteur/lecture.ts';
import type { Requete } from './api.ts';
import { messageAdresseChangee, messageCode, type Envoi, type Message } from './courriel.ts';
import { Refus } from './refus.ts';

export interface ConfigCourriel {
	envoyer: Envoi;
	/** Codes par jour, pour tout le site. */
	limite: number;
}
export interface Acces {
	email: string | null;
	cles: number;
	secours: boolean;
}
interface Outils {
	un: <T>(sql: string, ...p: SQLInputValue[]) => T | undefined;
	faire: (sql: string, ...p: SQLInputValue[]) => unknown;
	freiner: (cle: string, max: number, duree?: number, message?: string) => void;
	texte: (d: unknown, cle: string, max: number, message: string) => string;
	maintenant: () => number;
	ouvrirSession: (compte: string) => string;
	moi: (compte: string) => object;
	transaction: <T>(f: () => T) => T;
}

const MINUTE = 60_000;
const JOUR = 86_400_000;
const ESSAIS = 5;
const PERIME = 'Ce code ne marche plus. Demandez-en un nouveau.';
const TROP = 'Trop de codes demandés pour cette adresse. Réessayez plus tard, ou utilisez un autre moyen.';
const TROP_SITE = 'Trop de codes demandés pour le moment. Réessayez plus tard, ou utilisez un autre moyen.';

const empreinte = (s: string) => createHash('sha256').update(s).digest('hex');
const nouvelId = () => randomBytes(16).toString('hex');

/** Un abonné IPv6 reçoit un bloc /64 : on compte le bloc, pas l'adresse. */
export function blocReseau(ip: string): string {
	if (!ip.includes(':') || ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);
	const [debut = '', fin] = ip.split('%')[0]!.split('::');
	const a = debut ? debut.split(':') : [];
	const b = fin ? fin.split(':') : [];
	const zeros = fin === undefined ? [] : Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0');
	return [...a, ...zeros, ...b].slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':');
}

export function creerAcces(o: Outils, courriel: ConfigCourriel | undefined) {
	const { un, faire, freiner, texte, maintenant, moi } = o;

	function lireEmail(corps: unknown): string {
		const e = texte(corps, 'email', 254, 'Vérifiez votre adresse e-mail.').toLowerCase();
		if (!/^[^\s@<>"(),:;\\]+@[^\s@<>"(),:;\\]+\.[^\s@.<>"(),:;\\]+$/.test(e)) throw new Refus(400, 'Vérifiez votre adresse e-mail.');
		return e;
	}

	/* Compteurs en base : ils tiennent après un redémarrage. La clé est une empreinte. */
	const compte = (cle: string) =>
		un<{ n: number }>('SELECT n FROM compteurs WHERE cle = ? AND fin > ?', cle, maintenant())?.n ?? 0;
	const compter = (cle: string, duree: number) =>
		faire(
			`INSERT INTO compteurs VALUES (?1, 1, ?2 + ?3) ON CONFLICT (cle) DO UPDATE
			 SET n = CASE WHEN fin > ?2 THEN n + 1 ELSE 1 END, fin = CASE WHEN fin > ?2 THEN fin ELSE excluded.fin END`,
			cle,
			maintenant(),
			duree
		);

	async function envoyer(m: Message) {
		try {
			await courriel!.envoyer(m);
		} catch (e) {
			console.error(`Courriel non envoyé (${m.type}, ${m.a.split('@')[1]}) : ${(e as Error).message}`);
			throw e;
		}
	}

	async function envoyerCode(r: Requete, usage: 'entrer' | 'adresse', pour: string | null) {
		if (!courriel) throw new Refus(404, "Ce site n'envoie pas de courriel.");
		const email = lireEmail(r.corps);
		const t = maintenant();
		for (const table of ['codes', 'preuves']) faire(`DELETE FROM ${table} WHERE expire_le < ?`, t);
		faire('DELETE FROM compteurs WHERE fin < ?', t);

		const cles = [`minutes:${empreinte(email)}`, `jour:${empreinte(email)}`] as const;
		if (compte(cles[0]) >= 3 || compte(cles[1]) >= 10) throw new Refus(429, TROP);
		if (compte('site') >= courriel.limite) {
			console.error("Plafond d'envoi du jour atteint.");
			throw new Refus(429, TROP_SITE);
		}
		const bloc = blocReseau(r.ip);
		freiner(`courriel-jour:${bloc}`, 30, JOUR, TROP_SITE);
		freiner(`courriel-heure:${bloc}`, 10, 60 * MINUTE, TROP_SITE);
		/* Comptés avant l'envoi : des demandes simultanées ne dépassent pas la limite. */
		compter(cles[0], 10 * MINUTE);
		compter(cles[1], JOUR);
		compter('site', JOUR);

		const demande = nouvelId();
		const code = String(randomInt(1_000_000)).padStart(6, '0');
		faire(
			'INSERT INTO codes VALUES (?, ?, ?, ?, ?, 0, ?)',
			demande, empreinte(demande + code), email, usage, pour, t + 10 * MINUTE
		);
		try {
			await envoyer(messageCode(email, code));
		} catch {
			faire('DELETE FROM codes WHERE id = ?', demande);
			for (const c of cles) faire('UPDATE compteurs SET n = n - 1 WHERE cle = ? AND n > 0', c);
			throw new Refus(503, "Le courriel n'est pas parti. Réessayez dans un moment.");
		}
		const avant = objet(r.corps) ? r.corps.demande : undefined;
		if (typeof avant === 'string') faire('DELETE FROM codes WHERE id = ? AND usage = ? AND compte IS ?', avant, usage, pour);
		return { demande, email };
	}

	/** Rend l'adresse prouvée. Un essai se compte avant de comparer. */
	function verifierCode(r: Requete, usage: 'entrer' | 'adresse', pour: string | null): string {
		freiner(`auth:${r.ip}`, 30);
		const demande = texte(r.corps, 'demande', 64, 'Demande incomplète.');
		const code = texte(r.corps, 'code', 40, 'Écrivez le code reçu par e-mail.').replace(/\D/g, '');
		if (code.length !== 6) throw new Refus(400, 'Le code compte 6 chiffres.');
		const x = un<{ empreinte: string; email: string; essais: number }>(
			`UPDATE codes SET essais = essais + 1
			 WHERE id = ? AND usage = ? AND compte IS ? AND essais < ? AND expire_le > ? RETURNING empreinte, email, essais`,
			demande, usage, pour, ESSAIS, maintenant()
		);
		if (!x) throw new Refus(400, PERIME);
		if (x.empreinte !== empreinte(demande + code)) {
			const reste = ESSAIS - x.essais;
			throw new Refus(400, reste ? `Ce code n'est pas le bon. Il reste ${reste} essai${reste > 1 ? 's' : ''}.` : PERIME);
		}
		faire('DELETE FROM codes WHERE id = ?', demande);
		return x.email;
	}

	const titulaire = (email: string) => un<{ compte: string }>('SELECT compte FROM adresses WHERE email = ?', email)?.compte;
	const adresseDe = (c: string) => un<{ email: string }>('SELECT email FROM adresses WHERE compte = ?', c)?.email ?? null;
	const lire = (c: string): Acces => ({
		email: adresseDe(c),
		cles: un<{ n: number }>('SELECT count(*) AS n FROM cles WHERE compte = ?', c)!.n,
		secours: Boolean(un('SELECT 1 FROM secours WHERE compte = ?', c))
	});
	function prendrePreuve(corps: unknown): string {
		const x = un<{ email: string; expire_le: number }>(
			'DELETE FROM preuves WHERE id = ? RETURNING *',
			texte(corps, 'preuve', 64, 'Demande incomplète.')
		);
		if (!x || x.expire_le < maintenant()) throw new Refus(400, 'La demande a expiré. Demandez un nouveau code.');
		return x.email;
	}

	const publiques: Record<string, (r: Requete) => unknown> = {
		/* Même réponse pour une adresse connue ou inconnue. */
		'POST /entrer': (r) => envoyerCode(r, 'entrer', null),
		'POST /entrer/verifier': (r) => {
			const email = verifierCode(r, 'entrer', null);
			const c = titulaire(email);
			if (c) return { session: o.ouvrirSession(c), corps: moi(c) };
			const preuve = nouvelId();
			faire('INSERT INTO preuves VALUES (?, ?, ?)', preuve, email, maintenant() + 30 * MINUTE);
			return { preuve };
		},
		'POST /entrer/creer': (r) => {
			freiner(`auth:${r.ip}`, 30);
			const nom = texte(r.corps, 'nom', 40, 'Écrivez un nom de 40 caractères au plus.');
			return o.transaction(() => {
				const email = prendrePreuve(r.corps);
				if (titulaire(email)) throw new Refus(409, 'Cette adresse a déjà un compte. Demandez un nouveau code pour y entrer.');
				const c = nouvelId();
				faire('INSERT INTO comptes VALUES (?, ?, ?)', c, nom, maintenant());
				faire('INSERT INTO adresses VALUES (?, ?, ?)', c, email, maintenant());
				return { session: o.ouvrirSession(c), corps: moi(c) };
			});
		}
	};

	const privees: [string, RegExp, (r: Requete, compte: string) => unknown][] = [
		['GET', /^\/acces$/, (_, c) => lire(c)],
		['POST', /^\/acces\/email$/, (r, c) => envoyerCode(r, 'adresse', c)],
		[
			'POST',
			/^\/acces\/email\/verifier$/,
			(r, c) => {
				const email = verifierCode(r, 'adresse', c);
				const autre = titulaire(email);
				if (autre && autre !== c)
					throw new Refus(409, 'Cette adresse appartient à un autre compte. Entrez dans celui-ci avec elle, ou choisissez-en une autre.');
				const ancienne = adresseDe(c);
				faire(
					`INSERT INTO adresses VALUES (?, ?, ?) ON CONFLICT (compte) DO UPDATE
					 SET email = excluded.email, verifiee_le = excluded.verifiee_le`,
					c, email, maintenant()
				);
				/* L'avis part sans faire attendre ; son échec est journalisé. */
				if (ancienne && ancienne !== email) envoyer(messageAdresseChangee(ancienne)).catch(() => {});
				return lire(c);
			}
		],
		[
			'POST',
			/^\/acces\/rattacher$/,
			(r, c) =>
				o.transaction(() => {
					const email = prendrePreuve(r.corps);
					const autre = titulaire(email);
					if (autre && autre !== c) throw new Refus(409, 'Cette adresse appartient à un autre compte.');
					faire('INSERT OR IGNORE INTO adresses VALUES (?, ?, ?)', c, email, maintenant());
					return lire(c);
				})
		]
	];
	return { publiques, privees, lire };
}
