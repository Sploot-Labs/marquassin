/** Invitations to be linked, by code or by identifier, and offers to share a player. */
import { isObject } from '../../../src/lib/shared/model/parse.ts';
import { groupByFour, hash, newCode, newId, normalizeCode } from '../../shared/codes.ts';
import { readText, type Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import { DAY } from '../../shared/time.ts';
import { ALREADY_LINKED, type People } from './people.ts';
import type { Relatives } from './relatives.ts';
import type { Visibility } from './visibility.ts';

interface Proposal {
	id: string;
	de: string;
	vers: string | null;
	cible: string | null;
	joueurs: string;
}

/** Reads a short required value, usually an id. */
export const readKey = (body: unknown, key: string) => readText(body, key, 64, 'Demande incomplète.');

export function createProposals(ctx: Context, relatives: Relatives, people: People, visibility: Visibility) {
	const { one, all, run, now } = ctx;

	const readIds = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.map(String))].slice(0, 50) : []);
	/** A player one can share: one's own, and without an account. */
	function requireShareable(account: string, player: string) {
		people.requirePlayer(account, player);
		if (people.personOf(player)?.compte) throw new Refusal(409, "Ce joueur a son propre compte : c'est à cette personne de se relier.");
	}
	function save(from: string, to: string | null, target: string | null, players: string[], duration: number, codeHash: string | null = null) {
		run('DELETE FROM propositions WHERE expire_le < ?', now());
		run('INSERT INTO propositions VALUES (?, ?, ?, ?, ?, ?, 0, ?)', newId(), from, to, codeHash, target, JSON.stringify(players), now() + duration);
	}
	function find(account: string, body: unknown): Proposal {
		const byCode = isObject(body) && typeof body.code === 'string';
		const p = byCode
			? one<Proposal>('SELECT * FROM propositions WHERE empreinte = ? AND expire_le > ?', hash(normalizeCode(readKey(body, 'code'))), now())
			: one<Proposal>('SELECT * FROM propositions WHERE id = ? AND vers = ? AND ignoree = 0 AND expire_le > ?', readKey(body, 'id'), account, now());
		if (!p || (p.cible && !people.findPlayer(p.de, p.cible))) throw new Refusal(404, 'Cette invitation a déjà servi ou a expiré. Demandez-en une nouvelle.');
		if (p.de === account) throw new Refusal(400, "C'est votre propre invitation. Envoyez le lien à la personne à relier.");
		return p;
	}
	/** Those who already share the player this person is about to become. */
	const otherKeepers = (p: Proposal, account: string) => {
		const person = p.cible ? people.personOf(p.cible) : undefined;
		return person
			? all<{ id: string; nom: string }>(
					'SELECT DISTINCT c.id, c.nom FROM fiches f JOIN comptes c ON c.id = f.compte WHERE f.personne = ? AND f.compte NOT IN (?, ?) ORDER BY c.nom',
					person.id, p.de, account
				)
			: [];
	};

	/** Invites the person behind one of my players, by a code to send or by their identifier. */
	function invite(account: string, body: unknown) {
		const d = isObject(body) ? body : {};
		const target = readKey(d, 'joueur');
		const players = readIds(d.joueurs).filter((x) => x !== target);
		return ctx.transaction(() => {
			people.ensureSelf(account, d.moi);
			const self = people.selfIn(account);
			if (target === self || players.includes(self!)) throw new Refusal(400, 'Ce joueur, c\'est vous. Choisissez-en un autre.');
			const owner = people.personOf(target)?.compte;
			if (owner && relatives.areLinked(account, owner)) throw new Refusal(409, 'Ce joueur est déjà relié à son compte.');
			people.requirePlayer(account, target);
			for (const player of players) requireShareable(account, player);
			if (d.identifiant === undefined) {
				ctx.brake(`invitations:${account}`, 50, DAY);
				const code = newCode(12);
				save(account, null, target, players, 7 * DAY, hash(code));
				return { code: groupByFour(code) };
			}
			ctx.brake(`demandes:${account}`, 20, DAY, "Vous avez envoyé beaucoup de demandes aujourd'hui. Envoyez plutôt un lien.");
			const to = relatives.findByIdentifier(readText(d, 'identifiant', 60, 'Un identifiant ressemble à Léa#2075.'));
			if (to === account) throw new Refusal(400, "C'est votre propre identifiant. Écrivez celui de la personne à relier.");
			if (to && relatives.areLinked(account, to)) throw new Refusal(409, 'Vous êtes déjà reliés.');
			const ignored = to && one('SELECT 1 FROM propositions WHERE de = ? AND vers = ? AND ignoree = 1 AND expire_le > ?', account, to, now());
			if (to && !ignored) {
				run('DELETE FROM propositions WHERE de = ? AND vers = ?', account, to);
				save(account, to, target, players, 30 * DAY);
			}
			/* Same answer whether the identifier exists, does not exist or ignores us. */
			return { ok: true };
		});
	}
	/** Offers a player without an account to someone already linked. */
	function share(account: string, body: unknown) {
		const withAccount = readKey(body, 'avec');
		const player = readKey(body, 'joueur');
		if (!relatives.areLinked(account, withAccount)) throw new Refusal(404, "Vous n'êtes pas relié à cette personne.");
		return ctx.transaction(() => {
			requireShareable(account, player);
			const p = people.personOf(player);
			if (p && one('SELECT 1 FROM fiches WHERE personne = ? AND compte = ?', p.id, withAccount)) throw new Refusal(409, 'Ce joueur est déjà partagé avec cette personne.');
			run('DELETE FROM propositions WHERE de = ? AND vers = ? AND cible IS NULL AND joueurs = ?', account, withAccount, JSON.stringify([player]));
			save(account, withAccount, null, [player], 30 * DAY);
			return { ok: true };
		});
	}
	function read(account: string, body: unknown) {
		const p = find(account, body);
		const show = (id: string) => {
			const { nom, couleur, symbole } = people.requirePlayer(p.de, id);
			return { id, nom, couleur, symbole };
		};
		const living = (JSON.parse(p.joueurs) as string[]).filter((id) => people.findPlayer(p.de, id));
		return {
			de: relatives.nameOf(p.de),
			/* The name this person has in the other's list. */
			cible: p.cible ? show(p.cible).nom : null,
			/* Their avatars in the other's list, to recognise each other at a glance. */
			visages: [people.selfIn(p.de), p.cible].map((x) => (x && people.findPlayer(p.de, x) ? show(x) : null)),
			joueurs: living.map(show),
			aussi: otherKeepers(p, account).map((x) => x.nom),
			moi: people.selfIn(account)
		};
	}
	/** Call within a transaction. */
	function accept(account: string, body: unknown) {
		const p = find(account, body);
		const d = body as Record<string, unknown>;
		const choices = isObject(d.joueurs) ? d.joueurs : {};
		const touched: string[] = [];
		const taken = new Set<string>();
		/** One player cannot stand for two people. */
		const choose = (player: unknown) => {
			const id = people.requirePlayer(account, player).id;
			if (taken.has(id)) throw new Refusal(400, 'Choisissez un joueur différent pour chaque personne.');
			taken.add(id);
			return id;
		};
		if (p.cible) {
			const target = people.designate(p.de, p.cible);
			if (target.compte && target.compte !== account) throw new Refusal(409, ALREADY_LINKED);
			const keepers = otherKeepers(p, account);
			const author = people.personOfAccount(p.de);
			if (!author) throw new Refusal(409, 'Cette invitation ne marche plus. Demandez-en une nouvelle.');
			const present = people.selfIn(account);
			if (present) taken.add(present);
			const from = choose(d.de);
			const self = present ? people.personOfAccount(account)! : people.ensureSelf(account, choose(d.moi));
			const merged = people.merge(people.personOf(present ?? String(d.moi)) ?? self, people.personOf(p.cible)!);
			people.attach(account, from, people.personOfAccount(p.de)!);
			relatives.link(account, p.de);
			for (const keeper of keepers) relatives.link(account, keeper.id);
			touched.push(merged.id, people.personOfAccount(p.de)!.id);
		} else if (!relatives.areLinked(account, p.de)) throw new Refusal(409, "Vous n'êtes plus relié à cette personne.");
		for (const id of JSON.parse(p.joueurs) as string[]) {
			if (typeof choices[id] !== 'string') continue;
			requireShareable(p.de, id);
			const person = people.designate(p.de, id);
			const mine = choose(choices[id]);
			if (people.personOf(mine)?.compte) throw new Refusal(409, ALREADY_LINKED);
			people.attach(account, mine, person);
			touched.push(person.id);
		}
		run('DELETE FROM propositions WHERE id = ?', p.id);
		people.removeUnused();
		visibility.redistribute(touched);
	}
	/** Kept for a while, so that asking again stays without effect. */
	const ignore = (account: string, body: unknown) =>
		run('UPDATE propositions SET ignoree = 1, expire_le = ? WHERE id = ? AND vers = ?', now() + 30 * DAY, readKey(body, 'id'), account);
	const pendingFor = (account: string) =>
		all<{ id: string; de: string; cible: string | null }>(
			`SELECT p.id, c.nom AS de, p.cible FROM propositions p JOIN comptes c ON c.id = p.de
				 WHERE p.vers = ? AND p.ignoree = 0 AND p.expire_le > ? ORDER BY p.expire_le`,
			account, now()
		).map(({ id, de, cible }) => ({ id, de, relier: cible !== null }));

	return { invite, share, read, accept, ignore, pendingFor };
}
