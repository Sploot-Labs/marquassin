/** Who each player stands for. A person has an account or not; a card ties a player to a person. */
import type { Player } from '../../../src/lib/domains/players/model/player.ts';
import { newId } from '../../shared/codes.ts';
import type { Context } from '../../shared/context.ts';
import { idOfScope } from '../../shared/scope.ts';
import { Refusal } from '../../shared/refusal.ts';
import { linked } from './relatives.ts';

const CARDS_MAX = 500;
export const ALREADY_LINKED = 'Ce joueur est déjà relié à un autre compte.';

export interface Person {
	id: string;
	account: string | null;
}

export type People = ReturnType<typeof createPeople>;
export function createPeople({ one, all, run }: Context) {
	const isMember = (group: string, account: string) => Boolean(one('SELECT 1 FROM members WHERE group_id = ? AND account = ?', group, account));
	/** A living player of one's list or of one of one's groups. */
	const findPlayer = (account: string, id: unknown) =>
		one<{ content: string; scope: string }>(
			`SELECT content, scope FROM documents WHERE type = 'player' AND id = ?1 AND deleted = 0
			 AND (scope = 'account:' || ?2 OR scope IN (SELECT 'group:' || group_id FROM members WHERE account = ?2))`,
			String(id),
			account
		);
	function requirePlayer(account: string, id: unknown): Player {
		const row = findPlayer(account, id);
		if (!row) throw new Refusal(400, "Ce joueur n'est pas encore dans votre compte. Synchronisez, puis réessayez.");
		return JSON.parse(row.content) as Player;
	}
	const personOf = (player: string) =>
		one<Person>('SELECT p.* FROM people p JOIN cards f ON f.person = p.id WHERE f.player = ?', player);
	const personOfAccount = (account: string) => one<Person>('SELECT * FROM people WHERE account = ?', account);

	const cardsFull = (account: string) =>
		one<{ n: number }>('SELECT count(*) AS n FROM cards WHERE account = ?', account)!.n >= CARDS_MAX;
	function addCard(account: string, player: string, person: string) {
		const scope = findPlayer(account, player)!.scope;
		if (scope.startsWith('group:')) {
			run('INSERT INTO cards VALUES (?, NULL, ?, ?)', player, idOfScope(scope), person);
			return;
		}
		if (cardsFull(account)) throw new Refusal(400, 'Vous partagez déjà beaucoup de joueurs. Arrêtez un partage pour en ajouter un.');
		run('INSERT INTO cards VALUES (?, ?, NULL, ?)', player, account, person);
	}
	/** The person a player stands for, created if needed. */
	function designate(account: string, player: string): Person {
		requirePlayer(account, player);
		const known = personOf(player);
		if (known) return known;
		const p = { id: newId(), account: null };
		run('INSERT INTO people VALUES (?, NULL)', p.id);
		addCard(account, player, p.id);
		return p;
	}
	/** Two people are one: all their cards come together. */
	function merge(kept: Person, other: Person): Person {
		if (kept.id === other.id) return kept;
		if (kept.account && other.account && kept.account !== other.account) throw new Refusal(409, ALREADY_LINKED);
		const account = kept.account ?? other.account;
		run('UPDATE cards SET person = ? WHERE person = ?', kept.id, other.id);
		run('DELETE FROM people WHERE id = ?', other.id);
		run('UPDATE people SET account = ? WHERE id = ?', account, kept.id);
		return { id: kept.id, account };
	}
	/** From now on, this player of `account` stands for `person`. */
	function attach(account: string, player: string, person: Person) {
		requirePlayer(account, player);
		const known = personOf(player);
		if (known) merge(person, known);
		else addCard(account, player, person.id);
	}
	/** My living players that stand for someone. For one person, the first is their card: my list before the groups. */
	const cardsOf = (account: string) =>
		all<{ player: string; person: string; account: string | null }>(
			`SELECT f.player, f.person, q.account FROM cards f JOIN people q ON q.id = f.person
			 JOIN documents d ON d.type = 'player' AND d.id = f.player AND d.deleted = 0
			 WHERE f.account = ?1 OR f.group_id IN (SELECT group_id FROM members WHERE account = ?1)
			 ORDER BY f.account IS NULL, f.rowid`,
			account
		);
	/** The player that stands for this account in its own list. */
	const selfIn = (account: string) => cardsOf(account).find((x) => x.account === account)?.player ?? null;
	function ensureSelf(account: string, player: unknown): Person {
		const self = personOfAccount(account);
		if (self && selfIn(account)) return self;
		const id = requirePlayer(account, player).id;
		if (self) {
			attach(account, id, self);
			return self;
		}
		const person = designate(account, id);
		if (person.account) throw new Refusal(409, ALREADY_LINKED);
		run('UPDATE people SET account = ? WHERE id = ?', account, person.id);
		return { id: person.id, account };
	}
	const removeUnused = () =>
		run('DELETE FROM people WHERE account IS NULL AND id NOT IN (SELECT person FROM cards)');
	/** This account and those linked to it, as people. */
	const around = (account: string) =>
		all<{ id: string }>(`SELECT id FROM people WHERE account = ?1 OR (account IS NOT NULL AND ${linked('account', '?1')})`, account).map((p) => p.id);

	return {
		isMember, findPlayer, requirePlayer, personOf, personOfAccount, cardsFull, designate, merge, attach, cardsOf, selfIn, ensureSelf, removeUnused, around
	};
}
