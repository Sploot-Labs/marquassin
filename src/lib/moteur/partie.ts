import { aUneFinale, champsDe, cle, type Manche } from './calcul.ts';
import { commencerPar } from './tirage.ts';
import { FORMAT_PARTIE } from './types.ts';
import type {
	ActionJournal,
	Changement,
	Feuille,
	Partage,
	Participant,
	Partie,
	Propriete,
	Valeur
} from './types.ts';

export const JOURNAL_MAX = 300;
export const MANCHES_MAX = 100;

export function nouvelId(): string {
	/* randomUUID exige HTTPS ; getRandomValues marche aussi sur un réseau local. */
	const octets = crypto.getRandomValues(new Uint8Array(16));
	return Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('');
}

export function creerPartie(
	feuille: Feuille,
	participants: Participant[],
	partage: Partage,
	maintenant = Date.now()
): Partie {
	return {
		id: nouvelId(),
		format: FORMAT_PARTIE,
		partage,
		creeLe: maintenant,
		modifieLe: maintenant,
		feuille: structuredClone(feuille),
		participants: structuredClone(participants),
		manches: 1,
		saisies: {},
		note: '',
		statut: 'en-cours',
		termineeLe: null,
		dates: {},
		journal: [],
		refaire: [],
		position: { vue: 'saisie', participant: participants[0]?.id ?? '', manche: 0 }
	};
}

function poser(partie: Partie, c: Changement, valeur: unknown, t: number): Partie {
	if (c.c.startsWith('s:')) {
		const k = c.c.slice(2);
		return { ...partie, saisies: { ...partie.saisies, [k]: { v: valeur as Valeur | null, t } } };
	}
	return {
		...partie,
		[c.c]: valeur,
		dates: { ...partie.dates, [c.c as Propriete]: t }
	};
}

/** Une date toujours postérieure à la dernière, même si l'horloge recule. */
function instant(partie: Partie, maintenant: number): number {
	return Math.max(maintenant, partie.modifieLe + 1);
}

/**
 * Applique des changements et les inscrit au journal. Deux actions portant la
 * même `fusion` n'en font qu'une : taper « 1 » puis « 12 » s'annule d'un geste.
 */
export function appliquer(
	partie: Partie,
	libelle: string,
	changements: Changement[],
	fusion?: string,
	maintenant = Date.now()
): Partie {
	const utiles = changements.filter((c) => JSON.stringify(c.avant) !== JSON.stringify(c.apres));
	if (utiles.length === 0) return partie;
	const t = instant(partie, maintenant);
	let suite = partie;
	for (const c of utiles) suite = poser(suite, c, c.apres, t);

	const derniere = partie.journal.at(-1);
	let action: ActionJournal = { id: fusion ?? nouvelId(), t, libelle, changements: utiles };
	let journal = partie.journal;
	if (fusion && derniere?.id === fusion) {
		const reunis = derniere.changements.map((c) => ({ ...c }));
		for (const c of utiles) {
			const deja = reunis.find((r) => r.c === c.c);
			if (deja) deja.apres = c.apres;
			else reunis.push(c);
		}
		action = { ...action, changements: reunis };
		journal = journal.slice(0, -1);
	}
	return {
		...suite,
		modifieLe: t,
		journal: [...journal, action].slice(-JOURNAL_MAX),
		refaire: []
	};
}

export function annuler(partie: Partie, maintenant = Date.now()): Partie {
	const action = partie.journal.at(-1);
	if (!action) return partie;
	const t = instant(partie, maintenant);
	let suite = partie;
	for (const c of [...action.changements].reverse()) suite = poser(suite, c, c.avant, t);
	return {
		...suite,
		modifieLe: t,
		journal: partie.journal.slice(0, -1),
		refaire: [...partie.refaire, action]
	};
}

export function retablir(partie: Partie, maintenant = Date.now()): Partie {
	const action = partie.refaire.at(-1);
	if (!action) return partie;
	const t = instant(partie, maintenant);
	let suite = partie;
	for (const c of action.changements) suite = poser(suite, c, c.apres, t);
	return {
		...suite,
		modifieLe: t,
		journal: [...partie.journal, action],
		refaire: partie.refaire.slice(0, -1)
	};
}

export function lireSaisie(
	partie: Partie,
	manche: Manche,
	participant: string,
	champ: string
): Valeur | null {
	return partie.saisies[cle(manche, participant, champ)]?.v ?? null;
}

export function nomManche(feuille: Feuille, manche: Manche): string {
	if (manche === 'F') return 'Fin de partie';
	return `${feuille.nomManche ?? 'Manche'} ${manche + 1}`;
}

/** Saisit une valeur, ou vide la case avec `null`. */
export function saisir(
	partie: Partie,
	manche: Manche,
	participantId: string,
	champId: string,
	valeur: Valeur | null,
	fusion?: string,
	maintenant = Date.now()
): Partie {
	const champ = partie.feuille.champs.find((c) => c.id === champId);
	const participant = partie.participants.find((p) => p.id === participantId);
	if (!champ || !participant) return partie;
	const k = cle(manche, participantId, champId);
	const changements: Changement[] = [
		{ c: `s:${k}`, avant: partie.saisies[k]?.v ?? null, apres: valeur }
	];
	if (champ.type === 'case' && champ.exclusive && valeur === true)
		for (const autre of partie.participants) {
			const ka = cle(manche, autre.id, champId);
			if (autre.id !== participantId && partie.saisies[ka]?.v === true)
				changements.push({ c: `s:${ka}`, avant: true, apres: false });
		}
	const ou = partie.feuille.manches === 1 ? '' : `, ${nomManche(partie.feuille, manche).toLowerCase()}`;
	return appliquer(
		partie,
		`${champ.libelle} de ${participant.nom}${ou}`,
		changements,
		fusion,
		maintenant
	);
}

/** Remplit une manche d'après une photo, en une seule action. `null` vide la case. */
export function saisirPhoto(
	partie: Partie,
	manche: Manche,
	participantId: string,
	valeurs: Record<string, Valeur | null>,
	maintenant = Date.now()
): Partie {
	const participant = partie.participants.find((p) => p.id === participantId);
	if (!participant) return partie;
	const changements = champsDe(partie.feuille, manche)
		.filter((c) => Object.hasOwn(valeurs, c.id))
		.map((c) => {
			const k = cle(manche, participantId, c.id);
			return { c: `s:${k}`, avant: partie.saisies[k]?.v ?? null, apres: valeurs[c.id]! };
		});
	const ou = partie.feuille.manches === 1 ? '' : `, ${nomManche(partie.feuille, manche).toLowerCase()}`;
	const suite = appliquer(partie, `Photo de ${participant.nom}${ou}`, changements, undefined, maintenant);
	if (suite === partie) return partie;
	const saisies = { ...suite.saisies };
	for (const [k, s] of Object.entries(saisies)) if (s !== partie.saisies[k]) saisies[k] = { ...s, o: 'photo' };
	return { ...suite, saisies };
}

export function peutAjouterManche(partie: Partie): boolean {
	return partie.manches < Math.min(partie.feuille.manches ?? MANCHES_MAX, MANCHES_MAX);
}

export function ajouterManche(partie: Partie, maintenant = Date.now()): Partie {
	if (!peutAjouterManche(partie)) return partie;
	return appliquer(
		partie,
		`${nomManche(partie.feuille, partie.manches)} ajoutée`,
		[{ c: 'manches', avant: partie.manches, apres: partie.manches + 1 }],
		undefined,
		maintenant
	);
}

/** Retire la dernière manche et vide ses cases, le tout annulable d'un geste. */
export function retirerManche(partie: Partie, maintenant = Date.now()): Partie {
	if (partie.manches <= 1) return partie;
	const derniere = partie.manches - 1;
	const changements: Changement[] = [{ c: 'manches', avant: partie.manches, apres: derniere }];
	for (const [k, s] of Object.entries(partie.saisies))
		if (k.startsWith(`${derniere}|`) && s.v !== null)
			changements.push({ c: `s:${k}`, avant: s.v, apres: null });
	const suite = appliquer(
		partie,
		`${nomManche(partie.feuille, derniere)} retirée`,
		changements,
		undefined,
		maintenant
	);
	const manche = suite.position.manche;
	return typeof manche === 'number' && manche >= derniere
		? { ...suite, position: { ...suite.position, manche: derniere - 1 } }
		: suite;
}

export function changerParticipants(
	partie: Partie,
	participants: Participant[],
	libelle: string,
	maintenant = Date.now()
): Partie {
	return appliquer(
		partie,
		libelle,
		[{ c: 'participants', avant: partie.participants, apres: participants }],
		undefined,
		maintenant
	);
}

/** Met un participant en tête du tour. Les autres suivent dans l'ordre de la table, les retirés à la fin. */
export function faireCommencer(partie: Partie, id: string, maintenant = Date.now()): Partie {
	const actifs = partie.participants.filter((p) => !p.retire);
	const i = actifs.findIndex((p) => p.id === id);
	if (i < 0) return partie;
	const ordre = i ? [...commencerPar(actifs, i), ...partie.participants.filter((p) => p.retire)] : partie.participants;
	const suite = changerParticipants(partie, ordre, `${actifs[i]!.nom} en tête du tour`, maintenant);
	return { ...suite, position: { ...suite.position, participant: id } };
}

export function changerNote(partie: Partie, note: string, fusion: string, t = Date.now()): Partie {
	return appliquer(partie, 'Note', [{ c: 'note', avant: partie.note, apres: note }], fusion, t);
}

export function terminer(partie: Partie, maintenant = Date.now()): Partie {
	return appliquer(
		partie,
		'Fin de partie',
		[
			{ c: 'statut', avant: partie.statut, apres: 'terminee' },
			{ c: 'termineeLe', avant: partie.termineeLe, apres: maintenant }
		],
		undefined,
		maintenant
	);
}

export function rouvrir(partie: Partie, maintenant = Date.now()): Partie {
	return appliquer(
		partie,
		'Partie reprise',
		[
			{ c: 'statut', avant: partie.statut, apres: 'en-cours' },
			{ c: 'termineeLe', avant: partie.termineeLe, apres: null }
		],
		undefined,
		maintenant
	);
}

export function changerPartage(partie: Partie, partage: Partage, maintenant = Date.now()): Partie {
	const t = instant(partie, maintenant);
	return { ...partie, partage, modifieLe: t, dates: { ...partie.dates, partage: t } };
}

/** Une partie neuve avec la même feuille et les mêmes participants actifs. */
export function rejouer(partie: Partie, feuille = partie.feuille, maintenant = Date.now()): Partie {
	const actifs = partie.participants.filter((p) => !p.retire);
	return creerPartie(feuille, actifs, partie.partage, maintenant);
}

/**
 * Les joueurs de la partie la plus récente, si le jeu les accepte et s'ils
 * existent tous encore. Sinon, ceux de la partie d'avant.
 */
export function derniereTablee(parties: Partie[], connus: string[], places: { min: number; max: number }): string[] {
	for (const p of parties.toSorted((a, b) => b.creeLe - a.creeLe)) {
		const ids = p.participants.filter((x) => !x.retire).flatMap((x) => x.joueurs.map((j) => j.id));
		if (new Set(ids).size === ids.length && ids.length >= places.min && ids.length <= places.max && ids.every((x) => connus.includes(x))) return ids;
	}
	return [];
}

/** Étapes de saisie, dans l'ordre de la table. */
export function etapes(partie: Partie): Manche[] {
	const manches: Manche[] = Array.from({ length: partie.manches }, (_, i) => i);
	return aUneFinale(partie.feuille) ? [...manches, 'F'] : manches;
}

export type Suite =
	| { type: 'aller'; participant: string; manche: Manche }
	| { type: 'nouvelle-manche'; participant: string }
	| { type: 'terminer' };

/** Ce que propose le bouton principal après la saisie en cours. */
export function suivant(partie: Partie, seuilAtteint = false): Suite {
	const actifs = partie.participants.filter((p) => !p.retire);
	const { participant, manche } = partie.position;
	const i = actifs.findIndex((p) => p.id === participant);
	const apres = actifs[i + 1];
	if (apres) return { type: 'aller', participant: apres.id, manche };
	const premier = actifs[0]?.id ?? '';
	if (manche === 'F') return { type: 'terminer' };
	if (manche + 1 < partie.manches)
		return { type: 'aller', participant: premier, manche: manche + 1 };
	if (peutAjouterManche(partie) && !seuilAtteint)
		return { type: 'nouvelle-manche', participant: premier };
	if (champsDe(partie.feuille, 'F').length > 0)
		return { type: 'aller', participant: premier, manche: 'F' };
	return { type: 'terminer' };
}

/** Remplace les joueurs d'une autre liste par les miens, avec mes prénoms. Pour lire, jamais pour enregistrer. */
export function traduire(p: Partie, alias: Record<string, string>, noms: ReadonlyMap<string, string>): Partie {
	if (!p.participants.some((x) => x.joueurs.some((j) => alias[j.id]))) return p;
	return {
		...p,
		participants: p.participants.map((x) => {
			const joueurs = x.joueurs.map((j) => {
				const mien = alias[j.id];
				return mien ? { id: mien, nom: noms.get(mien) ?? j.nom } : j;
			});
			const seul = x.joueurs.length === 1 && x.nom === x.joueurs[0]!.nom;
			return { ...x, joueurs, nom: seul ? joueurs[0]!.nom : x.nom };
		})
	};
}
