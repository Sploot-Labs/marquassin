/** Documents saved in format 1, never regenerated: they stand for what is on people's phones today. */
import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { mergeMatch } from '../../src/lib/domains/match/model/merge.ts';
import { parseDocument } from '../../src/lib/shared/documents/read.ts';
import type { Documents, DocumentType } from '../../src/lib/shared/documents/types.ts';
import type { Share } from '../../src/lib/shared/model/document.ts';
import { type Backup, importBackup } from '../../src/lib/shared/storage/backup-file.ts';
import { openStore } from '../../src/lib/shared/storage/indexeddb.ts';
import { summary } from './aides.ts';

const folder = join(import.meta.dirname, '../fixtures/format-1');
const text = (file: string) => readFileSync(join(folder, file), 'utf8');
const documents = readdirSync(folder)
	.filter((file) => file !== 'backup.json')
	.map((file) => ({ file, ...(JSON.parse(text(file)) as { type: DocumentType; document: Documents[DocumentType] }) }));
const match = (file: string) => documents.find((d) => d.file === file)!.document as Match;
const removed = documents.filter((d) => d.document.supprimeLe);
const alive = documents.filter((d) => !d.document.supprimeLe);

it('every kind of document is there', () => {
	expect(documents.map((d) => d.file).sort()).toEqual([
		'match-final-phase.json',
		'match-finished.json',
		'match-in-progress.json',
		'match-misleading-ids.json',
		'match-teams.json',
		'match-tombstone.json',
		'player-tombstone.json',
		'player.json',
		'sheet-custom.json'
	]);
	expect(removed).toHaveLength(2);
});
it.each(alive)('$file is read without any loss', ({ type, document }) => {
	const read = parseDocument(type, document);
	expect(read).toMatchObject({ ok: true });
	if (read.ok) expect(read.value).toEqual(document);
});
it.each(removed)('$file goes through storage unchanged', async ({ file, type, document }) => {
	const depot = await openStore(`format-1-${file}`);
	await depot.receive(type, document);
	expect(await depot.toSend({ cle: '', type, id: document.id, modifieLe: 0 })).toEqual(document);
	expect(await depot.get(type, document.id)).toBeNull();
});
it.each(alive.filter((d) => d.type === 'partie'))('$file keeps its full result', ({ file, document }) => {
	const results = JSON.parse(readFileSync(join(folder, '../format-1-results.json'), 'utf8')) as Record<string, unknown>;
	expect(results[file]).toBeDefined();
	expect(JSON.parse(JSON.stringify(summary(document as Match)))).toEqual(results[file]);
});
it('fields named like properties still count', () => {
	expect(summary(match('match-misleading-ids.json')).totals).toEqual({ a: 6, b: null });
});
it('a removed team keeps its points but is not ranked', () => {
	const teams = match('match-teams.json');
	const removed = teams.participants.find((p) => p.retire)!.id;
	expect(teams.saisies[`0|${removed}|points`]?.v).toBe(50);
	expect(summary(teams).winners).toEqual(['e1']);
});
it('the matches hold what is easy to lose', () => {
	const current = match('match-in-progress.json');
	expect(Object.values(current.saisies).some((s) => s.o === 'photo')).toBe(true);
	expect(Object.values(current.saisies).some((s) => s.v === null)).toBe(true);
	expect(current.refaire).toHaveLength(1);
	expect(match('match-teams.json').participants.some((p) => p.retire)).toBe(true);
	expect(match('match-final-phase.json').position.manche).toBe('F');
	expect(Object.keys(match('match-final-phase.json').saisies).some((k) => k.startsWith('F|'))).toBe(true);
	expect(match('match-finished.json')).toMatchObject({ statut: 'terminee', partage: { type: 'groupe' } });
	expect(Object.keys(match('match-finished.json').dates).sort()).toEqual(['note', 'partage', 'statut', 'termineeLe']);
});
/* Signing out keeps a local copy with the same date: signing back in must attach it to the account again. */
it.each([
	[{ type: 'appareil' }, { type: 'compte', id: 'c1' }],
	[{ type: 'compte', id: 'c1' }, { type: 'groupe', id: 'g1' }],
	[{ type: 'appareil' }, { type: 'groupe', id: 'g1' }]
] as [Share, Share][])('at the same date, sharing %j loses to %j', (weak, strong) => {
	const p = match('match-in-progress.json');
	const a = { ...p, partage: weak };
	const b = { ...p, partage: strong };
	expect(mergeMatch(a, b).partage).toEqual(strong);
	expect(mergeMatch(b, a).partage).toEqual(strong);
});
it('at the same date, a finished match wins over one in progress', () => {
	const a = { ...match('match-in-progress.json'), statut: 'en-cours' as const };
	const b = { ...a, statut: 'terminee' as const };
	expect(mergeMatch(a, b).statut).toBe('terminee');
	expect(mergeMatch(b, a).statut).toBe('terminee');
});
it('the backup is imported in full', async () => {
	const backup = JSON.parse(text('backup.json')) as Backup;
	const depot = await openStore('format-1-backup');
	const report = await importBackup(depot, text('backup.json'));
	expect(report.rejected).toEqual([]);
	expect(report.added).toBe(backup.joueurs.length + backup.feuilles.length + backup.parties.length);
	expect(report.added).toBeGreaterThan(5);
	expect(await depot.getSetting('favoris')).toEqual(backup.favoris);
});
