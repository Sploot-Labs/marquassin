/** Settings had French names. An old name that is set wins: the Docker image gives the new ones a default. */
export const OLD_VARIABLES = {
	ORIGINE: 'ORIGIN',
	BASE_DONNEES: 'DATABASE',
	SOUS_DOSSIER: 'SUBFOLDER',
	VISUELS: 'VISUALS',
	MANDATAIRE: 'TRUST_PROXY',
	PHOTO_LIMITE: 'PHOTO_LIMIT',
	PHOTO_COMPTES: 'PHOTO_ACCOUNTS',
	DEMANDES_JETON: 'REQUESTS_TOKEN',
	DEMANDES_LIMITE: 'REQUESTS_LIMIT',
	DEMANDES_DEPOT: 'REQUESTS_REPOSITORY',
	BREVO_CLE: 'BREVO_KEY',
	MAIL_DE: 'MAIL_FROM',
	MAIL_LIMITE: 'MAIL_LIMIT'
};

/** Adds the new names to `env` itself: a copy would carry every secret along with the public settings. */
export function translateVariables(env: NodeJS.ProcessEnv, warn: (text: string) => void = console.warn): void {
	for (const [old, name] of Object.entries(OLD_VARIABLES)) {
		if (!env[old]) continue;
		warn(`${old} s'appelle maintenant ${name}. L'ancien nom est encore lu, remplacez-le.`);
		env[name] = env[old];
	}
}
