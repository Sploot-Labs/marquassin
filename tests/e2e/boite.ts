/** Imite l'envoi de Mailpit : garde les messages en mémoire et rend le dernier d'une adresse. */
import { createServer } from 'node:http';

const messages: { To: { Email: string }[]; Subject: string }[] = [];
createServer((q, r) => {
	const url = new URL(q.url!, 'http://localhost');
	if (q.method !== 'POST') return void r.end(JSON.stringify(messages.findLast((m) => m.To[0]!.Email === url.searchParams.get('a')) ?? null));
	let corps = '';
	q.on('data', (x) => (corps += x)).on('end', () => {
		messages.push(JSON.parse(corps));
		r.end('{}');
	});
}).listen(Number(process.env.PORT));
