/** Sends e-mails. Errors never quote the address or the code. */
export interface Mail {
	to: string;
	subject: string;
	text: string;
	html: string;
	kind: 'code' | 'avis';
}
export type SendMail = (mail: Mail) => Promise<void>;

const TIMEOUT = 10_000;

function parseSender(from: string) {
	const x = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(from);
	const email = x ? x[2]! : from.trim();
	if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('MAIL_FROM doit ressembler à Marquassin <contact@exemple.fr>.');
	return { name: x?.[1] || 'Marquassin', email };
}

async function post(service: string, send: typeof fetch, url: string, headers: Record<string, string>, body: unknown) {
	const r = await send(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(TIMEOUT)
	}).catch(() => {
		throw new Error(`${service} ne répond pas`);
	});
	await r.body?.cancel();
	if (!r.ok) throw new Error(`${service} répond ${r.status}`);
}

export function createBrevo(key: string, from: string, send: typeof fetch = fetch): SendMail {
	const { name, email } = parseSender(from);
	return (mail) =>
		post('Brevo', send, 'https://api.brevo.com/v3/smtp/email', { 'api-key': key }, {
			sender: { name, email },
			to: [{ email: mail.to }],
			subject: mail.subject,
			textContent: mail.text,
			htmlContent: mail.html
		});
}

/** Fake mailbox for development (Mailpit): nothing goes out to the internet. */
export function createLocalMailbox(url: string, from: string, send: typeof fetch = fetch): SendMail {
	const { name, email } = parseSender(from);
	return (mail) =>
		post('La boîte locale', send, new URL('/api/v1/send', url).href, {}, {
			From: { Name: name, Email: email },
			To: [{ Email: mail.to }],
			Subject: mail.subject,
			Text: mail.text,
			HTML: mail.html
		});
}

/** Every text comes from this file: nothing to escape. */
function write(to: string, kind: Mail['kind'], subject: string, lines: string[], code?: string): Mail {
	const paragraphs = lines.map((line) => `<p style="margin:0 0 16px">${line}</p>`);
	if (code) paragraphs.splice(1, 0, `<p style="margin:0 0 16px;font-size:32px;font-weight:bold;letter-spacing:4px">${code}</p>`);
	const text = code ? [lines[0], code, ...lines.slice(1)] : lines;
	return {
		to,
		kind,
		subject,
		text: `${text.join('\n\n')}\n`,
		html: `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f7f1e6;color:#1c120c;font-family:sans-serif;font-size:16px;line-height:1.5"><div style="max-width:480px;margin:auto">${paragraphs.join('')}</div></body></html>`
	};
}

export const codeMail = (to: string, code: string): Mail =>
	write(to, 'code', `Votre code Marquassin : ${code}`, [
		'Bonjour, voici votre code pour Marquassin :',
		'Il est valable 10 minutes et ne sert qu\'une fois. Ne le donnez à personne.',
		"Vous n'avez rien demandé ? Ignorez ce message."
	], code);

export const addressChangedMail = (to: string): Mail =>
	write(to, 'avis', "L'adresse de votre compte Marquassin a changé", [
		"Bonjour, une autre adresse e-mail vient de remplacer celle-ci sur votre compte Marquassin. Celle-ci n'ouvre plus le compte.",
		"Si ce n'est pas vous, répondez à ce message."
	]);
