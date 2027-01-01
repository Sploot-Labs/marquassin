import { expect, test, vi } from 'vitest';
import { createLocalMailbox, createBrevo, codeMail } from '../../server/domains/accounts/mailer.ts';

const faux = (r: () => Response) => vi.fn<typeof fetch>(async () => r());

test("Brevo reçoit le message, la clé et l'expéditeur", async () => {
	const f = faux(() => new Response('{}', { status: 201 }));
	await createBrevo('cle', 'Marquassin <contact@exemple.fr>', f)(codeMail('ana@exemple.fr', '482913'));
	const [url, o] = f.mock.calls[0]!;
	expect(url).toBe('https://api.brevo.com/v3/smtp/email');
	expect(o!.headers).toMatchObject({ 'api-key': 'cle' });
	expect(JSON.parse(o!.body as string)).toMatchObject({
		sender: { name: 'Marquassin', email: 'contact@exemple.fr' },
		to: [{ email: 'ana@exemple.fr' }],
		subject: 'Votre code Marquassin : 482913'
	});
});
test('la boîte locale reçoit le même message', async () => {
	const f = faux(() => new Response('{}'));
	await createLocalMailbox('http://localhost:8026', 'essai@exemple.fr', f)(codeMail('ana@exemple.fr', '482913'));
	const [url, o] = f.mock.calls[0]!;
	expect(url).toBe('http://localhost:8026/api/v1/send');
	expect(JSON.parse(o!.body as string)).toMatchObject({ From: { Email: 'essai@exemple.fr' }, To: [{ Email: 'ana@exemple.fr' }] });
});
test('un refus ou une panne ne cite ni adresse ni code', async () => {
	const refus = faux(() => new Response('{"message":"ana@exemple.fr"}', { status: 400 }));
	await expect(createBrevo('cle', 'a@b.fr', refus)(codeMail('ana@exemple.fr', '482913'))).rejects.toThrow(/^Brevo répond 400$/);
	const panne = vi.fn<typeof fetch>(async () => Promise.reject(new Error('ana@exemple.fr')));
	await expect(createBrevo('cle', 'a@b.fr', panne)(codeMail('ana@exemple.fr', '482913'))).rejects.toThrow(/^Brevo ne répond pas$/);
	expect(() => createBrevo('cle', 'Marquassin')).toThrow(/MAIL_FROM/);
});
test("le message dit la durée, et quoi faire si on n'a rien demandé", () => {
	const m = codeMail('ana@exemple.fr', '482913');
	for (const t of [m.text, m.html]) {
		expect(t).toContain('482913');
		expect(t).toContain('10 minutes');
		expect(t).toContain("Vous n'avez rien demandé ? Ignorez ce message.");
	}
	expect(m.html).not.toMatch(/<img|https?:/);
});
