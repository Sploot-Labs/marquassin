/** Serves the built site and the optional pack of images. */
import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { Settings } from './config.ts';

const VISUAL = /^\/visuels\/(visuels\.js|[a-z0-9-]+\.webp)$/;
const TYPES: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.webmanifest': 'application/manifest+json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.woff2': 'font/woff2',
	'.txt': 'text/plain; charset=utf-8'
};

/** Sent with every answer, API included. */
export const commonHeaders = (secure: boolean): Record<string, string> => ({
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer',
	'Content-Security-Policy': "frame-ancestors 'none'",
	'Cross-Origin-Opener-Policy': 'same-origin',
	'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
	...(secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {})
});

function fileAt(path: string) {
	try {
		const s = statSync(path);
		return s.isFile() ? s : null;
	} catch {
		return null;
	}
}

export function createStaticSite({ site, visuals, prefix, secure }: Pick<Settings, 'site' | 'visuals' | 'prefix' | 'secure'>) {
	const common = commonHeaders(secure);

	return (req: IncomingMessage, res: ServerResponse, path: string): void => {
		if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405, common).end();
		let target: string;
		try {
			target = normalize(join(site, decodeURIComponent(path)));
		} catch {
			return void res.writeHead(400, common).end();
		}
		if ((target !== site && !target.startsWith(site + sep)) || target.includes('\0'))
			return void res.writeHead(404, common).end();
		let status = 200;
		const image = VISUAL.exec(path)?.[1];
		if (image && fileAt(join(visuals, image))) target = join(visuals, image);
		if (path.endsWith('/')) target = join(target, 'index.html');
		else if (!fileAt(target) && fileAt(join(target, 'index.html')))
			return void res.writeHead(308, { ...common, Location: `${prefix}${path}/${/\?.*/.exec(req.url ?? '')?.[0] ?? ''}` }).end();
		if (!fileAt(target)) {
			status = 404;
			target = join(site, '404.html');
			if (!fileAt(target)) return void res.writeHead(404, common).end('Page introuvable');
		}
		const accepted = String(req.headers['accept-encoding'] ?? '');
		const encoding = (['br', 'gzip'] as const).find(
			(e) => accepted.includes(e) && fileAt(`${target}.${e === 'gzip' ? 'gz' : e}`)
		);
		const sent = encoding ? `${target}.${encoding === 'gzip' ? 'gz' : encoding}` : target;
		const s = fileAt(sent)!;
		const etag = `W/"${s.size.toString(36)}-${Math.trunc(s.mtimeMs).toString(36)}"`;
		const headers: Record<string, string | number> = {
			...common,
			'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream',
			'Cache-Control': path.includes('/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache',
			ETag: etag,
			Vary: 'Accept-Encoding',
			...(encoding ? { 'Content-Encoding': encoding } : {})
		};
		if (status === 200 && req.headers['if-none-match'] === etag) return void res.writeHead(304, headers).end();
		res.writeHead(status, { ...headers, 'Content-Length': s.size });
		if (req.method === 'HEAD') return void res.end();
		createReadStream(sent).on('error', () => res.destroy()).pipe(res);
	};
}
