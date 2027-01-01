/** Documents saved in format 1, never regenerated: they stand for what is on people's phones today. */
import 'fake-indexeddb/auto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Match } from '../../src/lib/domains/match/model/match.ts';
import { mergeMatch } from '../../src/lib/domains/match/model/merge.ts';
import { parseDocument, upgradeAny } from '../../src/lib/shared/documents/read.ts';
import { type OldType, toFrench } from '../../src/lib/shared/documents/convert.ts';
import { DOCUMENT_TYPES } from '../../src/lib/shared/documents/names.ts';
import type { Documents, DocumentType } from '../../src/lib/shared/documents/types.ts';
import type { Raw } from '../../src/lib/shared/model/parse.ts';
import type { Share } from '../../src/lib/shared/model/document.ts';
import { importBackup } from '../../src/lib/shared/storage/backup-file.ts';
import { openStore } from '../../src/lib/shared/storage/indexeddb.ts';
import { summary } from './aides.ts';

const folder = join(import.meta.dirname, '../fixtures/format-1');
const text = (file: string) => readFileSync(join(folder, file), 'utf8');
const documents = readdirSync(folder)
	.filter((file) => file !== 'backup.json')
	.map((file) => {
		const old = JSON.parse(text(file)) as { type: OldType; document: Raw };
		const type: DocumentType = DOCUMENT_TYPES[old.type];
		return { file, old, type, document: upgradeAny(type, old.document) as unknown as Documents[DocumentType] };
	});
const match = (file: string) => documents.find((d) => d.file === file)!.document as Match;
const removed = documents.filter((d) => d.document.deletedAt);
const alive = documents.filter((d) => !d.document.deletedAt);

it('every kind of document is there', () => {
	expect(documents.map((d) => d.file).sort()).toEqual([
		'match-cooperative.json',
		'match-every-computation.json',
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
it.each(alive)('$file is read without any loss', ({ type, old }) => {
	const read = parseDocument(type, old.document);
	expect(read).toMatchObject({ ok: true });
	if (read.ok) expect(toFrench(old.type, { ...read.value })).toEqual(old.document);
});
it.each(removed)('$file goes through storage unchanged', async ({ file, type, document }) => {
	const depot = await openStore(`format-1-${file}`);
	await depot.receive(type, document);
	expect(await depot.toSend({ key: '', type, id: document.id, updatedAt: 0 })).toEqual(document);
	expect(await depot.get(type, document.id)).toBeNull();
});
it.each(alive.filter((d) => d.type === 'match'))('$file keeps its full result', ({ file, document }) => {
	const results = JSON.parse(readFileSync(join(folder, '../format-1-results.json'), 'utf8')) as Record<string, unknown>;
	expect(results[file]).toBeDefined();
	expect(JSON.parse(JSON.stringify(summary(document as Match)))).toEqual(results[file]);
});
it('fields named like properties still count', () => {
	expect(summary(match('match-misleading-ids.json')).totals).toEqual({ a: 6, b: null });
});
it('a removed team keeps its points but is not ranked', () => {
	const teams = match('match-teams.json');
	const removed = teams.participants.find((p) => p.removed)!.id;
	expect(teams.entries[`0|${removed}|points`]?.v).toBe(50);
	expect(summary(teams).winners).toEqual(['e1']);
});
it('the matches hold what is easy to lose', () => {
	const current = match('match-in-progress.json');
	expect(Object.values(current.entries).some((s) => s.o === 'photo')).toBe(true);
	expect(Object.values(current.entries).some((s) => s.v === null)).toBe(true);
	expect(current.redo).toHaveLength(1);
	expect(match('match-teams.json').participants.some((p) => p.removed)).toBe(true);
	expect(match('match-final-phase.json').position.round).toBe('F');
	expect(Object.keys(match('match-final-phase.json').entries).some((k) => k.startsWith('F|'))).toBe(true);
	expect(match('match-finished.json')).toMatchObject({ status: 'finished', share: { type: 'group' } });
	expect(Object.keys(match('match-finished.json').dates).sort()).toEqual(['finishedAt', 'note', 'share', 'status']);
});
/* Signing out keeps a local copy with the same date: signing back in must attach it to the account again. */
it.each([
	[{ type: 'device' }, { type: 'account', id: 'c1' }],
	[{ type: 'account', id: 'c1' }, { type: 'group', id: 'g1' }],
	[{ type: 'device' }, { type: 'group', id: 'g1' }]
] as [Share, Share][])('at the same date, sharing %j loses to %j', (weak, strong) => {
	const p = match('match-in-progress.json');
	const a = { ...p, share: weak };
	const b = { ...p, share: strong };
	expect(mergeMatch(a, b).share).toEqual(strong);
	expect(mergeMatch(b, a).share).toEqual(strong);
});
it('at the same date, a finished match wins over one in progress', () => {
	const a = { ...match('match-in-progress.json'), status: 'in-progress' as const };
	const b = { ...a, status: 'finished' as const };
	expect(mergeMatch(a, b).status).toBe('finished');
	expect(mergeMatch(b, a).status).toBe('finished');
});
it('the backup is imported in full', async () => {
	const backup = JSON.parse(text('backup.json')) as { joueurs: Raw[]; feuilles: Raw[]; parties: Raw[]; favoris: string[] };
	const depot = await openStore('format-1-backup');
	const report = await importBackup(depot, text('backup.json'));
	expect(report.rejected).toEqual([]);
	expect(report.added).toBe(backup.joueurs.length + backup.feuilles.length + backup.parties.length);
	expect(report.added).toBeGreaterThan(5);
	expect(await depot.getSetting('favorites')).toEqual(backup.favoris);
	/* A file never puts a document in an account or a group. */
	for (const [old, list] of [['joueur', backup.joueurs], ['feuille', backup.feuilles], ['partie', backup.parties]] as const)
		for (const d of list) {
			const saved = await depot.get(DOCUMENT_TYPES[old], String(d.id));
			expect(toFrench(old, { ...saved! }), String(d.id)).toEqual({ ...d, partage: { type: 'appareil' } });
		}
});
