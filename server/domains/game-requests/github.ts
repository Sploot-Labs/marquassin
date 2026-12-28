/** Each request for a new game becomes a public issue. The only part that knows GitHub. */
export interface GameRequest {
	game: string;
	/** Address of the rulebook, in https, or empty. */
	link: string;
	scoring: string;
}
/** Opens the issue and returns its address. */
export type SubmitRequest = (request: GameRequest) => Promise<string>;

/** A stranger's text stays text: in a block there is no mention, no link and no image. */
export function textBlock(text: string): string {
	const length = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length)) + 1;
	const fence = '`'.repeat(length);
	return `${fence}text\n${text}\n${fence}`;
}
/** Same headings as .github/ISSUE_TEMPLATE/nouveau_jeu.yml. */
export const issue = (request: GameRequest) => ({
	title: `Nouveau jeu : ${request.game}`,
	labels: ['jeu'],
	body: [
		"Demande envoyée depuis l'application, sans compte GitHub.",
		`### Jeu, édition et éditeur\n\n${textBlock(request.game)}`,
		`### Lien vers le livret officiel\n\n${request.link ? textBlock(request.link) : '_Aucun_'}`,
		`### Comment les points se comptent\n\n${textBlock(request.scoring)}`
	].join('\n\n')
});

export function createSubmitter(token: string, repository: string, send: typeof fetch = fetch): SubmitRequest {
	return async (request) => {
		const r = await send(`https://api.github.com/repos/${repository}/issues`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'marquassin',
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(issue(request)),
			signal: AbortSignal.timeout(15_000)
		});
		if (!r.ok) throw new Error(`GitHub répond ${r.status}`);
		const address = ((await r.json()) as { html_url?: unknown }).html_url;
		if (typeof address !== 'string' || !address.startsWith(`https://github.com/${repository}/issues/`)) throw new Error('GitHub ne donne pas de lien');
		return address;
	};
}
