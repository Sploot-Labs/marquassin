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
	sender: string;
	recipient: string | null;
	target: string | null;
	players: string;
}

/** Reads a short required value, usually an id. */
export const readKey = (body: unknown, key: string) => readText(body, key, 64, 'Demande incomplète.');

export function createProposals(ctx: Context, relatives: Relatives, people: People, visibility: Visibility) {
	const { one, all, run, now } = ctx;

	const readIds = (value: unknown): string[] => (Array.isArray(value) ? [...new Set(value.map(String))].slice(0, 50) : []);
	/** A player one can share: one's own, and without an account. */
	function requireShareable(account: string, player: string) {
		people.requirePlayer(account, player);
		if (people.personOf(player)?.account) throw new Refusal(409, "Ce joueur a son propre compte : c'est à cette personne de se relier.");
	}
	function save(from: string, to: string | null, target: string | null, players: string[], duration: number, codeHash: string | null = null) {
		run('DELETE FROM proposals WHERE expires_at < ?', now());
		run('INSERT INTO proposals VALUES (?, ?, ?, ?, ?, ?, 0, ?)', newId(), from, to, codeHash, target, JSON.stringify(players), now() + duration);
	}
	function find(account: string, body: unknown): Proposal {
		const byCode = isObject(body) && typeof body.code === 'string';
		const p = byCode
			? one<Proposal>('SELECT * FROM proposals WHERE hash = ? AND expires_at > ?', hash(normalizeCode(readKey(body, 'code'))), now())
			: one<Proposal>('SELECT * FROM proposals WHERE id = ? AND recipient = ? AND ignored = 0 AND expires_at > ?', readKey(body, 'id'), account, now());
		if (!p || (p.target && !people.findPlayer(p.sender, p.target))) throw new Refusal(404, 'Cette invitation a déjà servi ou a expiré. Demandez-en une nouvelle.');
		if (p.sender === account) throw new Refusal(400, "C'est votre propre invitation. Envoyez le lien à la personne à relier.");
		return p;
	}
	/** Those who already share the player this person is about to become. */
	const otherKeepers = (p: Proposal, account: string) => {
		const person = p.target ? people.personOf(p.target) : undefined;
		return person
			? all<{ id: string; name: string }>(
					'SELECT DISTINCT c.id, c.name FROM cards f JOIN accounts c ON c.id = f.account WHERE f.person = ? AND f.account NOT IN (?, ?) ORDER BY c.name',
					person.id, p.sender, account
				)
			: [];
	};

	/** Invites the person behind one of my players, by a code to send or by their identifier. */
	function invite(account: string, body: unknown) {
		const d = isObject(body) ? body : {};
		const target = readKey(d, 'player');
		const players = readIds(d.players).filter((x) => x !== target);
		return ctx.transaction(() => {
			people.ensureSelf(account, d.me);
			const self = people.selfIn(account);
			if (target === self || players.includes(self!)) throw new Refusal(400, 'Ce joueur, c\'est vous. Choisissez-en un autre.');
			const owner = people.personOf(target)?.account;
			if (owner && relatives.areLinked(account, owner)) throw new Refusal(409, 'Ce joueur est déjà relié à son compte.');
			people.requirePlayer(account, target);
			for (const player of players) requireShareable(account, player);
			if (d.identifier === undefined) {
				ctx.brake(`invitations:${account}`, 50, DAY);
				const code = newCode(12);
				save(account, null, target, players, 7 * DAY, hash(code));
				return { code: groupByFour(code) };
			}
			ctx.brake(`demandes:${account}`, 20, DAY, "Vous avez envoyé beaucoup de demandes aujourd'hui. Envoyez plutôt un lien.");
			const to = relatives.findByIdentifier(readText(d, 'identifier', 60, 'Un identifiant ressemble à Léa#2075.'));
			if (to === account) throw new Refusal(400, "C'est votre propre identifiant. Écrivez celui de la personne à relier.");
			if (to && relatives.areLinked(account, to)) throw new Refusal(409, 'Vous êtes déjà reliés.');
			const ignored = to && one('SELECT 1 FROM proposals WHERE sender = ? AND recipient = ? AND ignored = 1 AND expires_at > ?', account, to, now());
			if (to && !ignored) {
				run('DELETE FROM proposals WHERE sender = ? AND recipient = ?', account, to);
				save(account, to, target, players, 30 * DAY);
			}
			/* Same answer whether the identifier exists, does not exist or ignores us. */
			return { ok: true };
		});
	}
	/** Offers a player without an account to someone already linked. */
	function share(account: string, body: unknown) {
		const withAccount = readKey(body, 'with');
		const player = readKey(body, 'player');
		if (!relatives.areLinked(account, withAccount)) throw new Refusal(404, "Vous n'êtes pas relié à cette personne.");
		return ctx.transaction(() => {
			requireShareable(account, player);
			const p = people.personOf(player);
			if (p && one('SELECT 1 FROM cards WHERE person = ? AND account = ?', p.id, withAccount)) throw new Refusal(409, 'Ce joueur est déjà partagé avec cette personne.');
			run('DELETE FROM proposals WHERE sender = ? AND recipient = ? AND target IS NULL AND players = ?', account, withAccount, JSON.stringify([player]));
			save(account, withAccount, null, [player], 30 * DAY);
			return { ok: true };
		});
	}
	function read(account: string, body: unknown) {
		const p = find(account, body);
		const show = (id: string) => {
			const { name, color, symbol } = people.requirePlayer(p.sender, id);
			return { id, name, color, symbol };
		};
		const living = (JSON.parse(p.players) as string[]).filter((id) => people.findPlayer(p.sender, id));
		return {
			from: relatives.nameOf(p.sender),
			/* The name this person has in the other's list. */
			target: p.target ? show(p.target).name : null,
			/* Their avatars in the other's list, to recognise each other at a glance. */
			faces: [people.selfIn(p.sender), p.target].map((x) => (x && people.findPlayer(p.sender, x) ? show(x) : null)),
			players: living.map(show),
			alsoLinked: otherKeepers(p, account).map((x) => x.name),
			me: people.selfIn(account)
		};
	}
	/** Call within a transaction. */
	function accept(account: string, body: unknown) {
		const p = find(account, body);
		const d = body as Record<string, unknown>;
		const choices = isObject(d.players) ? d.players : {};
		const touched: string[] = [];
		const taken = new Set<string>();
		/** One player cannot stand for two people. */
		const choose = (player: unknown) => {
			const id = people.requirePlayer(account, player).id;
			if (taken.has(id)) throw new Refusal(400, 'Choisissez un joueur différent pour chaque personne.');
			taken.add(id);
			return id;
		};
		if (p.target) {
			const target = people.designate(p.sender, p.target);
			if (target.account && target.account !== account) throw new Refusal(409, ALREADY_LINKED);
			const keepers = otherKeepers(p, account);
			const author = people.personOfAccount(p.sender);
			if (!author) throw new Refusal(409, 'Cette invitation ne marche plus. Demandez-en une nouvelle.');
			const present = people.selfIn(account);
			if (present) taken.add(present);
			const from = choose(d.from);
			const self = present ? people.personOfAccount(account)! : people.ensureSelf(account, choose(d.me));
			const merged = people.merge(people.personOf(present ?? String(d.me)) ?? self, people.personOf(p.target)!);
			people.attach(account, from, people.personOfAccount(p.sender)!);
			relatives.link(account, p.sender);
			for (const keeper of keepers) relatives.link(account, keeper.id);
			touched.push(merged.id, people.personOfAccount(p.sender)!.id);
		} else if (!relatives.areLinked(account, p.sender)) throw new Refusal(409, "Vous n'êtes plus relié à cette personne.");
		for (const id of JSON.parse(p.players) as string[]) {
			if (typeof choices[id] !== 'string') continue;
			requireShareable(p.sender, id);
			const person = people.designate(p.sender, id);
			const mine = choose(choices[id]);
			if (people.personOf(mine)?.account) throw new Refusal(409, ALREADY_LINKED);
			people.attach(account, mine, person);
			touched.push(person.id);
		}
		run('DELETE FROM proposals WHERE id = ?', p.id);
		people.removeUnused();
		visibility.redistribute(touched);
	}
	/** Kept for a while, so that asking again stays without effect. */
	const ignore = (account: string, body: unknown) =>
		run('UPDATE proposals SET ignored = 1, expires_at = ? WHERE id = ? AND recipient = ?', now() + 30 * DAY, readKey(body, 'id'), account);
	const pendingFor = (account: string) =>
		all<{ id: string; sender: string; target: string | null }>(
			`SELECT p.id, c.name AS sender, p.target FROM proposals p JOIN accounts c ON c.id = p.sender
				 WHERE p.recipient = ? AND p.ignored = 0 AND p.expires_at > ? ORDER BY p.expires_at`,
			account, now()
		).map(({ id, sender, target }) => ({ id, from: sender, link: target !== null }));

	return { invite, share, read, accept, ignore, pendingFor };
}
