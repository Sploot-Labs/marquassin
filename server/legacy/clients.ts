/** How many devices still use the old site, among those signed in. */
import type { DatabaseSync } from 'node:sqlite';
import { DAY } from '../shared/time.ts';

/** Old site, new site whose data waits for the button, new site. */
export const CLIENTS = ['old', 'waiting', 'converted'] as const;
export type Client = (typeof CLIENTS)[number];

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const LABELS: Record<Client, string> = { old: 'ancien site', waiting: 'en attente du bouton', converted: 'à jour' };

export function countClients(db: DatabaseSync, days: number, now = Date.now()): Record<Client, number> {
	const count = { old: 0, waiting: 0, converted: 0 };
	const rows = db
		.prepare('SELECT client, count(*) AS n FROM sessions WHERE seen_on > ? AND client IS NOT NULL GROUP BY client')
		.all(day(now - days * DAY)) as { client: Client; n: number }[];
	for (const { client, n } of rows) count[client] = n;
	return count;
}
/** One line per period, without any name or address. */
export const report = (db: DatabaseSync, now = Date.now()): string =>
	[7, 30]
		.map((days) => {
			const count = countClients(db, days, now);
			return `Appareils connectés sur ${days} jours : ${CLIENTS.map((c) => `${count[c]} ${LABELS[c]}`).join(', ')}.`;
		})
		.join('\n');
