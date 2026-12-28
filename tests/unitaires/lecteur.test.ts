import Anthropic from '@anthropic-ai/sdk';
import { expect, test, vi } from 'vitest';
import { loadPhotoGames, createPhotoReader, ReadingFailure } from '../../server/domains/photo/reader.ts';
import { readingJsonSchema } from '../../src/lib/domains/match/model/photo-sheet.ts';

const jeu = loadPhotoGames().get('pixies')!;
const vide = { lu: true, doute: '', elements: [] };
const lecture = { lisible: true, probleme: '', champs: { cartes: vide, spirales: vide, croix: vide, zone: vide } };
const usage = { input_tokens: 5000, output_tokens: 800 };

function monter(reponse: unknown) {
	const create = vi.fn(async (_corps: Record<string, unknown>, _options?: unknown) => {
		if (reponse instanceof Error) throw reponse;
		return reponse;
	});
	const surUsage = vi.fn();
	const lire = createPhotoReader({ beta: { messages: { create } } } as unknown as Anthropic, surUsage);
	return { create, surUsage, lire: () => lire(jeu, '/9j/AAAA') };
}
const reponse = (texte: string, stop_reason = 'end_turn') => ({ stop_reason, usage, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: texte }] });
const echec = (r: unknown) => monter(r).lire().then(() => null, (e: unknown) => e as ReadingFailure);

test('seuls les jeux qui ont une fiche se lisent', () => {
	expect([...loadPhotoGames().keys()]).toEqual(['pixies']);
});
test('envoie la photo, la fiche et le schéma', async () => {
	const { create, lire } = monter(reponse(JSON.stringify(lecture)));
	await lire();
	const [corps, options] = create.mock.calls[0]!;
	/* Une demande comptée ne doit être facturée qu'une fois. */
	expect(options).toMatchObject({ maxRetries: 0 });
	expect(corps).toMatchObject({
		model: 'claude-opus-5-6',
		max_tokens: 16000,
		betas: ['server-side-fallback-2026-07-01'],
		fallbacks: 'default',
		output_config: { effort: 'medium', format: { type: 'json_schema', schema: readingJsonSchema(jeu.feuille) } }
	});
	const [{ content }] = corps.messages as [{ content: { type: string; source?: unknown }[] }];
	expect(content.map((b) => b.type)).toEqual(['image', 'text']);
	expect(content[0]!.source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: '/9j/AAAA' });
	expect(corps.system).toContain(jeu.fiche.contexte);
	for (const d of Object.values(jeu.fiche.champs)) expect(corps.system).toContain(d);
});
test("rend la lecture et ce qu'elle a consommé", async () => {
	const { surUsage, lire } = monter(reponse(JSON.stringify(lecture)));
	expect(await lire()).toEqual(lecture);
	expect(surUsage).toHaveBeenCalledWith(usage);
});
test.each(['refusal', 'max_tokens', 'schema_enforcement_failed'])('refuse une fin « %s »', async (fin) => {
	const e = await echec(reponse(JSON.stringify(lecture), fin));
	expect(e).toBeInstanceOf(ReadingFailure);
	expect(e).toMatchObject({ reason: 'reponse', message: `fin : ${fin}` });
});
test('refuse un JSON coupé ou hors schéma', async () => {
	expect(await echec(reponse('{"lisible": tr'))).toMatchObject({ reason: 'reponse' });
	expect(await echec(reponse('{"lisible": true}'))).toMatchObject({ reason: 'reponse' });
});
test('distingue une panne du service, sans en recopier le message', async () => {
	const e = await echec(new Anthropic.APIConnectionError({ message: 'secret' }));
	expect(e).toBeInstanceOf(ReadingFailure);
	expect(e).toMatchObject({ reason: 'service' });
	expect(e!.message).not.toContain('secret');
});
