/** Demandes de nouveaux jeux : chacune devient une issue publique. Seule partie qui connaît GitHub. */
export interface Demande {
	jeu: string;
	/** Adresse du livret, en https, ou vide. */
	lien: string;
	decompte: string;
}
/** Crée l'issue et rend son adresse. */
export type Depot = (d: Demande) => Promise<string>;

/** Le texte d'un inconnu reste du texte : dans un bloc, ni mention, ni lien, ni image. */
export function bloc(texte: string): string {
	const plus = Math.max(2, ...[...texte.matchAll(/`+/g)].map((m) => m[0].length)) + 1;
	const cloture = '`'.repeat(plus);
	return `${cloture}text\n${texte}\n${cloture}`;
}
/** Mêmes titres que .github/ISSUE_TEMPLATE/nouveau_jeu.yml. */
export const issue = (d: Demande) => ({
	title: `Nouveau jeu : ${d.jeu}`,
	labels: ['jeu'],
	body: [
		"Demande envoyée depuis l'application, sans compte GitHub.",
		`### Jeu, édition et éditeur\n\n${bloc(d.jeu)}`,
		`### Lien vers le livret officiel\n\n${d.lien ? bloc(d.lien) : '_Aucun_'}`,
		`### Comment les points se comptent\n\n${bloc(d.decompte)}`
	].join('\n\n')
});

export function creerDepot(jeton: string, depot: string, envoyer: typeof fetch = fetch): Depot {
	return async (d) => {
		const r = await envoyer(`https://api.github.com/repos/${depot}/issues`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${jeton}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'marquassin',
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(issue(d)),
			signal: AbortSignal.timeout(15_000)
		});
		if (!r.ok) throw new Error(`GitHub répond ${r.status}`);
		const adresse = ((await r.json()) as { html_url?: unknown }).html_url;
		if (typeof adresse !== 'string' || !adresse.startsWith(`https://github.com/${depot}/issues/`)) throw new Error('GitHub ne donne pas de lien');
		return adresse;
	};
}
