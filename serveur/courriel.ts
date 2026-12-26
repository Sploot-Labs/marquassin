/** Envoi des courriels. Les erreurs ne citent jamais l'adresse ni le code. */
export interface Message {
	a: string;
	objet: string;
	texte: string;
	html: string;
	type: 'code' | 'avis';
}
export type Envoi = (m: Message) => Promise<void>;

const DELAI = 10_000;

function lireExpediteur(de: string) {
	const x = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(de);
	const email = x ? x[2]! : de.trim();
	if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('MAIL_DE doit ressembler à Marquassin <contact@exemple.fr>.');
	return { nom: x?.[1] || 'Marquassin', email };
}

async function poster(qui: string, envoyer: typeof fetch, url: string, entetes: Record<string, string>, corps: unknown) {
	const r = await envoyer(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json', accept: 'application/json', ...entetes },
		body: JSON.stringify(corps),
		signal: AbortSignal.timeout(DELAI)
	}).catch(() => {
		throw new Error(`${qui} ne répond pas`);
	});
	await r.body?.cancel();
	if (!r.ok) throw new Error(`${qui} répond ${r.status}`);
}

export function creerBrevo(cle: string, de: string, envoyer: typeof fetch = fetch): Envoi {
	const { nom, email } = lireExpediteur(de);
	return (m) =>
		poster('Brevo', envoyer, 'https://api.brevo.com/v3/smtp/email', { 'api-key': cle }, {
			sender: { name: nom, email },
			to: [{ email: m.a }],
			subject: m.objet,
			textContent: m.texte,
			htmlContent: m.html
		});
}

/** Boîte factice de développement (Mailpit) : rien ne part sur internet. */
export function creerBoiteLocale(url: string, de: string, envoyer: typeof fetch = fetch): Envoi {
	const { nom, email } = lireExpediteur(de);
	return (m) =>
		poster('La boîte locale', envoyer, new URL('/api/v1/send', url).href, {}, {
			From: { Name: nom, Email: email },
			To: [{ Email: m.a }],
			Subject: m.objet,
			Text: m.texte,
			HTML: m.html
		});
}

/** Tous les textes viennent de ce fichier : rien à échapper. */
function rediger(a: string, type: Message['type'], objet: string, lignes: string[], code?: string): Message {
	const p = lignes.map((l) => `<p style="margin:0 0 16px">${l}</p>`);
	if (code) p.splice(1, 0, `<p style="margin:0 0 16px;font-size:32px;font-weight:bold;letter-spacing:4px">${code}</p>`);
	const texte = code ? [lignes[0], code, ...lignes.slice(1)] : lignes;
	return {
		a,
		type,
		objet,
		texte: `${texte.join('\n\n')}\n`,
		html: `<!doctype html><html lang="fr"><body style="margin:0;padding:24px;background:#f7f1e6;color:#1c120c;font-family:sans-serif;font-size:16px;line-height:1.5"><div style="max-width:480px;margin:auto">${p.join('')}</div></body></html>`
	};
}

export const messageCode = (a: string, code: string): Message =>
	rediger(a, 'code', `Votre code Marquassin : ${code}`, [
		'Bonjour, voici votre code pour Marquassin :',
		'Il est valable 10 minutes et ne sert qu\'une fois. Ne le donnez à personne.',
		"Vous n'avez rien demandé ? Ignorez ce message."
	], code);

export const messageAdresseChangee = (a: string): Message =>
	rediger(a, 'avis', "L'adresse de votre compte Marquassin a changé", [
		"Bonjour, une autre adresse e-mail vient de remplacer celle-ci sur votre compte Marquassin. Celle-ci n'ouvre plus le compte.",
		"Si ce n'est pas vous, répondez à ce message."
	]);
