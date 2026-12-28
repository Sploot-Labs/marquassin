/** Who each player stands for. A person has an account or not; a card ties a player to a person. */
import type { Player } from '../../../src/lib/domains/players/model/player.ts';
import { newId } from '../../shared/codes.ts';
import type { Context } from '../../shared/context.ts';
import { Refusal } from '../../shared/refusal.ts';
import { linked } from './relatives.ts';

const CARDS_MAX = 500;
export const ALREADY_LINKED = 'Ce joueur est déjà relié à un autre compte.';

export interface Person {
	id: string;
	compte: string | null;
}

export type People = ReturnType<typeof createPeople>;
export function createPeople({ one, all, run }: Context) {
	const isMember = (group: string, account: string) => Boolean(one('SELECT 1 FROM membres WHERE groupe = ? AND compte = ?', group, account));
	/** A living player of one's list or of one of one's groups. */
	const findPlayer = (account: string, id: unknown) =>
		one<{ contenu: string; portee: string }>(
			`SELECT contenu, portee FROM documents WHERE type = 'joueur' AND id = ?1 AND supprime = 0
			 AND (portee = 'compte:' || ?2 OR portee IN (SELECT 'groupe:' || groupe FROM membres WHERE compte = ?2))`,
			String(id),
			account
		);
	function requirePlayer(account: string, id: unknown): Player {
		const row = findPlayer(account, id);
		if (!row) throw new Refusal(400, "Ce joueur n'est pas encore dans votre compte. Synchronisez, puis réessayez.");
		return JSON.parse(row.contenu) as Player;
	}
	const personOf = (player: string) =>
		one<Person>('SELECT p.* FROM personnes p JOIN fiches f ON f.personne = p.id WHERE f.joueur = ?', player);
	const personOfAccount = (account: string) => one<Person>('SELECT * FROM personnes WHERE compte = ?', account);

	const cardsFull = (account: string) =>
		one<{ n: number }>('SELECT count(*) AS n FROM fiches WHERE compte = ?', account)!.n >= CARDS_MAX;
	function addCard(account: string, player: string, person: string) {
		const scope = findPlayer(account, player)!.portee;
		if (scope.startsWith('groupe:')) {
			run('INSERT INTO fiches VALUES (?, NULL, ?, ?)', player, scope.slice(7), person);
			return;
		}
		if (cardsFull(account)) throw new Refusal(400, 'Vous partagez déjà beaucoup de joueurs. Arrêtez un partage pour en ajouter un.');
		run('INSERT INTO fiches VALUES (?, ?, NULL, ?)', player, account, person);
	}
	/** The person a player stands for, created if needed. */
	function designate(account: string, player: string): Person {
		requirePlayer(account, player);
		const known = personOf(player);
		if (known) return known;
		const p = { id: newId(), compte: null };
		run('INSERT INTO personnes VALUES (?, NULL)', p.id);
		addCard(account, player, p.id);
		return p;
	}
	/** Two people are one: all their cards come together. */
	function merge(kept: Person, other: Person): Person {
		if (kept.id === other.id) return kept;
		if (kept.compte && other.compte && kept.compte !== other.compte) throw new Refusal(409, ALREADY_LINKED);
		const compte = kept.compte ?? other.compte;
		run('UPDATE fiches SET personne = ? WHERE personne = ?', kept.id, other.id);
		run('DELETE FROM personnes WHERE id = ?', other.id);
		run('UPDATE personnes SET compte = ? WHERE id = ?', compte, kept.id);
		return { id: kept.id, compte };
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
		all<{ joueur: string; personne: string; compte: string | null }>(
			`SELECT f.joueur, f.personne, q.compte FROM fiches f JOIN personnes q ON q.id = f.personne
			 JOIN documents d ON d.type = 'joueur' AND d.id = f.joueur AND d.supprime = 0
			 WHERE f.compte = ?1 OR f.groupe IN (SELECT groupe FROM membres WHERE compte = ?1)
			 ORDER BY f.compte IS NULL, f.rowid`,
			account
		);
	/** The player that stands for this account in its own list. */
	const selfIn = (account: string) => cardsOf(account).find((x) => x.compte === account)?.joueur ?? null;
	function ensureSelf(account: string, player: unknown): Person {
		const self = personOfAccount(account);
		if (self && selfIn(account)) return self;
		const id = requirePlayer(account, player).id;
		if (self) {
			attach(account, id, self);
			return self;
		}
		const person = designate(account, id);
		if (person.compte) throw new Refusal(409, ALREADY_LINKED);
		run('UPDATE personnes SET compte = ? WHERE id = ?', account, person.id);
		return { id: person.id, compte: account };
	}
	const removeUnused = () =>
		run('DELETE FROM personnes WHERE compte IS NULL AND id NOT IN (SELECT personne FROM fiches)');
	/** This account and those linked to it, as people. */
	const around = (account: string) =>
		all<{ id: string }>(`SELECT id FROM personnes WHERE compte = ?1 OR (compte IS NOT NULL AND ${linked('compte', '?1')})`, account).map((p) => p.id);

	return {
		isMember, findPlayer, requirePlayer, personOf, personOfAccount, cardsFull, designate, merge, attach, cardsOf, selfIn, ensureSelf, removeUnused, around
	};
}
