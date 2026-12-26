# Des comptes pour le grand public : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** entrer dans son compte avec un code reçu par e-mail, un mot de passe ou Google, sans rien perdre des comptes actuels.

**Architecture:** le serveur actuel est étendu, sans nouvelle dépendance. `serveur/acces.ts` porte les nouvelles routes et reçoit de `creerApi` ses outils de base de données. Brevo et Google sont chacun derrière une fonction injectée, donc remplaçables dans les tests.

**Tech Stack:** Node 24+, `node:sqlite`, `node:crypto`, SvelteKit et Svelte 5, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-comptes-grand-public-design.md`

## Global Constraints

- Travailler dans `D:\Source\marquassin-comptes`, branche `feat/comptes-email`. Ne pas toucher à `D:\Source\marquassin`. Ne pas pousser sans demande.
- Aucune nouvelle dépendance. SQLite reste.
- Ne jamais modifier une étape publiée de `ETAPES`. En ajouter une seule, à la fin.
- Sans `BREVO_CLE` ni `GOOGLE_ID`, l'écran et les tests de parcours actuels ne changent pas.
- Être connecté suffit pour modifier ses accès : aucune confirmation d'identité (décision du demandeur).
- Un compte n'est jamais nécessaire pour jouer.
- La réponse à une demande de code est la même pour une adresse connue ou inconnue.
- Jamais d'adresse e-mail, de code, de mot de passe ni de secret dans les journaux. Le domaine du destinataire est permis.
- Aucun test n'appelle le vrai Brevo ni le vrai Google. Aucun réglage d'environnement ne sert aux tests.
- Textes en français, apostrophe droite, guillemets « », sans tiret cadratin, point médian, émoji ni gras d'emphase.
- Au plus 100 Ko de JavaScript compressé par page.

## Review Focus

1. Sur iPhone, on quitte l'application pour lire le courriel et elle se recharge : l'étape du code doit être encore là, avec l'adresse (tâche 4).
2. Le téléphone ajoute une majuscule ou une espace à l'adresse : c'est le même compte (tâche 2).
3. Le code est collé avec une espace ou un retour à la ligne, « 482 913 » : il est accepté (tâche 2).
4. On entre dans un autre compte alors que des saisies de l'ancien ne sont pas parties : elles restent sur l'appareil (tâche 4).
5. On touche deux fois « Créer mon compte », ou deux appareils créent un compte avec la même adresse : un seul compte existe (tâches 2 et 4).

## Fichiers

- `serveur/courriel.ts` : envoi par Brevo et textes des messages.
- `serveur/motdepasse.ts` : hachage et vérification.
- `serveur/google.ts` : adresse de départ, échange du code, contrôle du jeton d'identité.
- `serveur/acces.ts` : règles et routes d'entrée et de gestion des accès.
- `serveur/api.ts`, `serveur/base.ts`, `serveur/index.ts` : branchement, étape de base, configuration.
- `src/lib/compte/Entrer.svelte` : écran d'entrée quand l'e-mail ou Google est configuré.
- `src/lib/compte/Acces.svelte` : liste des moyens d'entrer.
- `src/lib/etat/entree.ts` : demande en cours gardée dans le navigateur.
- `tests/e2e/faux-services.ts` : faux Brevo et faux Google, chargés avant le serveur.

---

## Lot 1 : le code par e-mail

### Task 1: Envoyer un courriel

**Files:**
- Create: `serveur/courriel.ts`
- Modify: `serveur/index.ts` (à côté de `configurerDemandes`), `serveur/api.ts` (`Config`), `deploiement/compose.yaml`, `deploiement/env.exemple`
- Test: `tests/unitaires/courriel.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Message { a: string; objet: string; texte: string; html: string; type: 'code' | 'avis' }
/** Rejette avec un message sans adresse ni contenu. */
export type Envoi = (m: Message) => Promise<void>;
export function creerBrevo(cle: string, de: string, envoyer?: typeof fetch): Envoi;
export function messageCode(a: string, code: string): Message;
export function messageAvis(a: string, fait: 'adresse' | 'motdepasse' | 'sansmotdepasse'): Message;
```

- Produces, dans `Config` : `courriel?: { envoyer: Envoi; limite: number }`.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
test('Brevo reçoit le message, la clé et l’expéditeur', async () => {
	const f = vi.fn(async () => new Response('{}', { status: 201 }));
	await creerBrevo('cle', 'Marquassin <contact@exemple.fr>', f)(messageCode('ana@exemple.fr', '482913'));
	const [url, o] = f.mock.calls[0];
	expect(url).toBe('https://api.brevo.com/v3/smtp/email');
	expect(o.headers['api-key']).toBe('cle');
	expect(JSON.parse(o.body)).toMatchObject({
		sender: { name: 'Marquassin', email: 'contact@exemple.fr' },
		to: [{ email: 'ana@exemple.fr' }],
		subject: 'Votre code Marquassin : 482913'
	});
});
test('un refus ne cite ni adresse ni code', async () => {
	const f = async () => new Response('{"code":"invalid","message":"ana@exemple.fr"}', { status: 400 });
	await expect(creerBrevo('cle', 'a@b.fr', f)(messageCode('ana@exemple.fr', '482913'))).rejects.toThrow(/^Brevo répond 400$/);
});
test('le message dit la durée, et quoi faire si on n’a rien demandé', () => {
	const m = messageCode('ana@exemple.fr', '482913');
	for (const t of [m.texte, m.html]) {
		expect(t).toContain('482913');
		expect(t).toContain('10 minutes');
		expect(t).toContain("Vous n'avez rien demandé ? Ignorez ce message.");
	}
	expect(m.html).not.toMatch(/<img|https?:/);
});
```

- [ ] **Step 2: Lancer `npx vitest run tests/unitaires/courriel.test.ts`.** Attendu : échec, module introuvable.
- [ ] **Step 3: Écrire `serveur/courriel.ts`.** Délai de 10 secondes par `AbortSignal.timeout`. Une panne de réseau donne `Brevo ne répond pas`. S'inspirer de `D:\Source\Pengou\packages\mail\src\brevo.ts`, en plus court.
- [ ] **Step 4: Ajouter `configurerCourriel()` dans `index.ts`.** `BREVO_CLE` et `MAIL_DE` : les deux ou aucun, sinon `BREVO_CLE et MAIL_DE vont ensemble.` `MAIL_LIMITE` vaut 250 par défaut, sinon `MAIL_LIMITE doit être un nombre entier, 1 au moins.` Transmettre les trois variables dans `compose.yaml` et les décrire dans `env.exemple`.
- [ ] **Step 5: Lancer `npm test` et `npm run check`.** Attendu : tout passe.
- [ ] **Step 6: Commit** `feat: envoyer un courriel par Brevo`

### Task 2: Entrer avec un code, côté serveur

**Files:**
- Create: `serveur/acces.ts`
- Modify: `serveur/base.ts` (nouvelle étape), `serveur/api.ts`
- Test: `tests/unitaires/acces.test.ts`

**Interfaces:**
- Consumes: `Config['courriel']`, `messageCode` (tâche 1).
- Produces, la nouvelle étape de base, complète pour les trois lots :

```sql
CREATE TABLE adresses (
	compte TEXT PRIMARY KEY REFERENCES comptes ON DELETE CASCADE,
	email TEXT NOT NULL UNIQUE, verifiee_le INTEGER NOT NULL, motdepasse TEXT
) STRICT;
CREATE TABLE google (
	sub TEXT PRIMARY KEY, compte TEXT NOT NULL UNIQUE REFERENCES comptes ON DELETE CASCADE, relie_le INTEGER NOT NULL
) STRICT;
CREATE TABLE codes (
	id TEXT PRIMARY KEY, empreinte TEXT NOT NULL, email TEXT NOT NULL,
	usage TEXT NOT NULL CHECK (usage IN ('entrer', 'adresse', 'google')),
	compte TEXT REFERENCES comptes ON DELETE CASCADE, sub TEXT, essais INTEGER NOT NULL, expire_le INTEGER NOT NULL
) STRICT;
/* Adresse ou compte Google prouvé, en attente d'un nom ou d'un compte. */
CREATE TABLE preuves (id TEXT PRIMARY KEY, email TEXT NOT NULL, sub TEXT, expire_le INTEGER NOT NULL) STRICT;
CREATE TABLE compteurs (cle TEXT PRIMARY KEY, n INTEGER NOT NULL, fin INTEGER NOT NULL) STRICT;
```

- Produces, dans `acces.ts` : `creerAcces(outils: Outils, config: Config)` qui rend `{ publiques, privees }`, aux types de routes de `api.ts`, fusionnées dans `creerApi`. `Outils` regroupe `un`, `tous`, `faire`, `freiner`, `texte`, `maintenant`, `ouvrirSession`, `nouveauSecours`, `moi`, `transaction`. Déplacer `Refus` dans un fichier importable par les deux.
- Produces, les routes :
  - `GET /etat` rend `{ ok: true, moyens: { email: boolean, google: boolean } }`.
  - `POST /entrer` `{ email, demande? }` rend `{ demande, email }`. `demande` est la précédente, annulée.
  - `POST /entrer/verifier` `{ demande, code }` rend une session et `moi`, ou `{ preuve, nom: '' }` si l'adresse est libre.
  - `POST /entrer/creer` `{ preuve, nom }` rend une session et `moi`, avec `secours` seulement si l'envoi n'est pas configuré. La preuve vaut 30 minutes et ne sert qu'une fois.

- [ ] **Step 1: Écrire les tests qui échouent**, avec un faux `envoyer` qui garde les messages et une horloge réglable, comme dans `serveur.test.ts`.

```ts
it('crée un compte, puis y revient, malgré majuscules et espaces', async () => {
	const a = await entrer(' Ana@Exemple.FR ', ' 482 913\n'); // code reçu, reformaté par l'aide de test
	expect(a.corps).toMatchObject({ nom: '' });
	const c = await appel(0, 'POST', '/entrer/creer', { preuve: a.corps.preuve, nom: 'Ana' });
	expect(c.corps.compte.nom).toBe('Ana');
	expect(c.corps.secours).toBeUndefined();
	expect((await entrer('ana@exemple.fr')).corps.compte.id).toBe(c.corps.compte.id);
});
it('répond pareil pour une adresse connue ou inconnue', async () => { /* mêmes clés, même statut, un message envoyé dans les deux cas */ });
```

Autres tests, un par ligne, avec ces attentes exactes :
  - Code faux cinq fois : 400, puis le bon code donne 400 `Ce code ne marche plus. Demandez-en un nouveau.`
  - Code faux une fois : 400 `Ce code n'est pas le bon. Il reste 4 essais.`
  - Code après 10 minutes, code déjà utilisé, code d'une demande remplacée : 400, même message que ci-dessus.
  - 4e demande en 10 minutes pour une adresse, 11e du jour : 429 `Trop de codes demandés pour cette adresse. Réessayez plus tard, ou utilisez un autre moyen.`
  - 11e demande en une heure depuis une adresse réseau, avec des adresses e-mail différentes : 429. Deux IPv6 du même /64 comptent ensemble.
  - `limite: 2`, 3e envoi du jour : 429, et le journal contient `Plafond d'envoi du jour atteint`.
  - Les compteurs tiennent après la création d'une nouvelle `creerApi` sur la même base.
  - Envoi en échec : 503 `Le courriel n'est pas parti. Réessayez dans un moment.`, et l'essai ne compte pas pour l'adresse. Le journal ne contient ni adresse ni code.
  - Deux `/entrer/creer` avec deux preuves de la même adresse : le second donne 409 `Cette adresse a déjà un compte. Demandez un nouveau code pour y entrer.` et `comptes` n'a qu'une ligne de plus.
  - Sans `courriel` dans la configuration : `/entrer` donne 404 et `moyens.email` vaut `false`.
  - Une base arrêtée à l'étape précédente, avec un compte, une clé et une session, s'ouvre et garde les trois. Exporter `ETAPES` pour la construire.

- [ ] **Step 2: Lancer `npx vitest run tests/unitaires/acces.test.ts`.** Attendu : échec.
- [ ] **Step 3: Ajouter l'étape de base et écrire `acces.ts`.** Adresse : `trim().toLowerCase()`, 254 caractères au plus, une seule arobase et un point dans le domaine, sinon 400 `Vérifiez votre adresse e-mail.` Code : `randomInt(1_000_000)` complété à six chiffres ; à la lecture, on retire tout ce qui n'est pas un chiffre. Un essai se compte en une instruction `UPDATE ... SET essais = essais + 1 WHERE essais < 5 RETURNING`, avant de comparer. Les clés de `compteurs` sont des empreintes. Vérifier toutes les limites avant d'en augmenter une. Effacer les lignes périmées de `codes`, `preuves` et `compteurs` à chaque demande.
- [ ] **Step 4: Lancer `npm test` et `npm run check`.** Attendu : tout passe, `serveur.test.ts` sans changement.
- [ ] **Step 5: Commit** `feat: entrer avec un code reçu par e-mail`

### Task 3: Gérer son adresse, côté serveur

**Files:**
- Modify: `serveur/acces.ts`, `serveur/api.ts` (export)
- Test: `tests/unitaires/acces.test.ts`

**Interfaces:**
- Produces, routes privées :
  - `GET /acces` rend `Acces = { email: string | null; motdepasse: boolean; google: boolean; cles: number; secours: boolean }`.
  - `POST /acces/email` `{ email, demande? }` rend `{ demande, email }`.
  - `POST /acces/email/verifier` `{ demande, code }` rend `Acces`.
  - `POST /acces/rattacher` `{ preuve }` rend `Acces`. Ajoute au compte ouvert l'adresse prouvée s'il n'en a pas, et le compte Google prouvé s'il n'en a pas.
- `GET /compte/export` contient `acces: Acces`.

- [ ] **Step 1: Écrire les tests qui échouent**
  - Un compte existant sans e-mail ajoute une adresse, puis entre avec elle : même `compte.id`.
  - Changer d'adresse : l'ancienne reçoit un message de type `avis`, la nouvelle ouvre le compte, l'ancienne ne l'ouvre plus. La session en cours et les autres restent ouvertes.
  - Adresse d'un autre compte : le code part, puis `/verifier` donne 409 `Cette adresse appartient à un autre compte. Entrez dans celui-ci avec elle, ou choisissez-en une autre.`
  - Un code demandé par le compte 1 est refusé (400) au compte 2, et refusé par `/entrer/verifier`.
  - `rattacher` : une preuve va au compte 1, puis ne marche plus. Un compte qui a déjà une adresse garde la sienne.
  - L'avis en échec ne fait pas échouer le changement.
  - `DELETE /compte` vide `adresses`, et la même adresse peut créer un nouveau compte.
- [ ] **Step 2: Lancer le fichier de tests.** Attendu : les nouveaux échouent.
- [ ] **Step 3: Écrire les quatre routes et l'export.** Les avis partent sans être attendus et ignorent les limites d'envoi.
- [ ] **Step 4: Lancer `npm test` et `npm run check`.** Attendu : tout passe.
- [ ] **Step 5: Commit** `feat: ajouter ou changer l'e-mail d'un compte`

### Task 4: L'écran du lot 1

**Files:**
- Create: `src/lib/compte/Entrer.svelte`, `src/lib/compte/Acces.svelte`, `src/lib/etat/entree.ts`, `tests/e2e/faux-services.ts`, `tests/e2e/entree.spec.ts`
- Modify: `src/routes/compte/+page.svelte`, `src/lib/etat/synchro.svelte.ts` (`connecte`), `playwright.config.ts`, `outils/e2e.sh`, `.github/workflows/ci.yml` (ajouter `entree`), `src/routes/confidentialite/+page.svelte`, `src/routes/accessibilite/+page.svelte`, `README.md`

**Interfaces:**
- Consumes: les routes des tâches 2 et 3.
- Produces, dans `entree.ts` :

```ts
export type Etape =
	| { nom: 'code'; demande: string; email: string; expireLe: number }
	| { nom: 'nom'; preuve: string; prenom: string; expireLe: number };
/** Dans localStorage : sur iPhone, l'application se recharge quand on va lire le courriel. */
export function garderEtape(e: Etape | null): void;
/** null si rien, ou si l'étape est périmée. */
export function lireEtape(): Etape | null;
```

- Produces : `Entrer.svelte` avec `{ moyens, entrer: (d: Entree) => Promise<void> }`, et des blocs pour la clé, le code de secours et l'inscription sans e-mail, que la page actuelle continue d'utiliser quand aucun moyen n'est configuré.

- [ ] **Step 1: Préparer les faux services.** `faux-services.ts` remplace `globalThis.fetch` pour `api.brevo.com` seulement, et ajoute chaque message, en JSON, à `test-results/courriels-<PORT>.jsonl`. `playwright.config.ts` lance un second serveur au port + 1000 avec `node --import ./tests/e2e/faux-services.ts serveur/index.ts`, `BREVO_CLE=essai`, `MAIL_DE=essai@exemple.fr`, `MANDATAIRE=1` et `BASE_DONNEES=:memory:`. `entree.spec.ts` vise ce serveur et envoie un `X-Forwarded-For` différent par test, pour ne pas atteindre la limite par adresse réseau. Vérifier que `PORT_E2E` + 1000 reste libre pour chaque processus de `e2e.sh`.
- [ ] **Step 2: Écrire les parcours qui échouent**, à 360 et 1280 px :
  - Inscription : adresse, « Recevoir un code », code collé avec une espace, écran du nom, « Créer mon compte » touché deux fois, titre au nom du compte. Puis déconnexion et retour par code.
  - La page rechargée après l'envoi montre encore le champ du code et l'adresse. « Corriger l'adresse » revient au début, avec l'adresse dans le champ.
  - « Renvoyer un code » reste inactif 60 secondes (`page.clock`), et l'écran dit que le code vaut 10 minutes et de regarder les indésirables.
  - Compte sans e-mail : créé avec une clé simulée, puis déconnecté. L'entrée par une adresse nouvelle mène à l'écran du nom, « J'ai déjà un compte » ouvre la clé, puis la page Compte montre l'adresse ajoutée. Un seul compte.
  - Session expirée sur un appareil qui se souvient d'Ana : le titre est « Reconnectez-vous, Ana », une adresse inconnue ne propose pas de créer un compte, « Changer de compte » ouvre le dialogue de déconnexion.
  - Entrer dans le compte de Bob sur cet appareil avec une saisie d'Ana non envoyée : la partie d'Ana reste lisible, comme copie locale.
  - « Accès et données » : ajouter puis changer l'adresse. L'invitation à ajouter son e-mail se ferme et ne revient pas après rechargement.
  - axe et `sansDebordement` sur chaque étape. Après chaque changement d'étape, le focus est sur le titre.
- [ ] **Step 3: Lancer `npm run build && npx playwright test entree`.** Attendu : échec.
- [ ] **Step 4: Écrire `entree.ts`, `Entrer.svelte` et `Acces.svelte`, et brancher la page.** Disposition et textes de la conception, partie « Parcours ». Champ de l'adresse : `type="email"`, `autocomplete="email"`. Champ du code : `inputmode="numeric"`, `autocomplete="one-time-code"`. Dans `connecte`, si `app.compte` existe et n'est pas `d.compte`, appeler d'abord `oublierCompte(true)`. Si l'e-mail est le seul moyen, `Acces.svelte` affiche : « Si vous perdez cette boîte e-mail, vous perdez ce compte. Ajoutez un second moyen d'entrer. »
- [ ] **Step 5: Revoir les textes.** Confidentialité et README selon la conception, partie « Textes à revoir ». La durée de conservation chez Brevo se vérifie dans sa documentation, avec un lien. Le README dit aussi : garder une copie de la base avant la mise à jour, authentifier le domaine dans Brevo sans retirer le SPF existant, couper le suivi des ouvertures et des clics, et ce que deviennent les comptes si l'envoi est coupé.
- [ ] **Step 6: Lancer `npm run check`, `npm test`, `npm run build`, `npm run e2e`.** Attendu : tout passe, `comptes.spec.ts` sans changement. Vérifier le budget de 100 Ko.
- [ ] **Step 7: Commit** `feat: entrer avec son e-mail depuis la page Compte`

## Lot 2 : le mot de passe

### Task 5: Mot de passe

**Files:**
- Create: `serveur/motdepasse.ts`
- Modify: `serveur/acces.ts`, `src/lib/compte/Entrer.svelte`, `src/lib/compte/Acces.svelte`, `src/routes/confidentialite/+page.svelte`
- Test: `tests/unitaires/motdepasse.test.ts`, `tests/unitaires/acces.test.ts`, `tests/e2e/entree.spec.ts`

**Interfaces:**
- Produces:

```ts
/** scrypt$ln$r$p$sel$empreinte, en base64url. */
export function hacher(motdepasse: string): Promise<string>;
/** Sans empreinte, fait un calcul de même durée et rend faux. */
export function verifier(motdepasse: string, empreinte: string | null): Promise<boolean>;
```

- Produces, les routes : `POST /entrer/motdepasse` `{ email, motdepasse }` rend une session et `moi`. `POST /acces/motdepasse` `{ motdepasse }` et `DELETE /acces/motdepasse` rendent `Acces`.

- [ ] **Step 1: Écrire les tests qui échouent**
  - `hacher` deux fois donne deux textes différents, tous deux acceptés par `verifier`. Un autre mot de passe et `null` donnent `false`. Une empreinte faite avec `ln` plus petit reste vérifiable. Cinq vérifications simultanées réussissent, deux calculs au plus à la fois.
  - 11 caractères ou 129 : 400 `Choisissez un mot de passe de 12 à 128 caractères.` Identique à l'adresse ou au nom, sans tenir compte de la casse : 400 `Choisissez un mot de passe différent de votre nom et de votre adresse.` Compte sans adresse : 400 `Ajoutez d'abord votre e-mail.`
  - Mauvais mot de passe, adresse inconnue, compte sans mot de passe : 401 et le même texte, `Adresse ou mot de passe incorrect.`
  - Après 10 échecs, le bon mot de passe donne ce même 401. 15 minutes plus tard, il marche. Le code par e-mail marche pendant le blocage. Une réussite remet le compteur à zéro.
  - Choisir, changer et retirer ferment les autres sessions, gardent celle qui demande et envoient un avis.
  - Parcours : choisir un mot de passe, se déconnecter, « Utiliser mon mot de passe », entrer. Avec une erreur, « Recevoir un code à la place » envoie le code à l'adresse déjà écrite.
- [ ] **Step 2: Lancer les tests.** Attendu : échec.
- [ ] **Step 3: Écrire `motdepasse.ts`, les routes et l'écran.** `scrypt` asynchrone, N = 2^17, r = 8, p = 1, sel de 16 octets, empreinte de 32, `maxmem` de 256 Mio. Revoir ces valeurs dans l'aide-mémoire de l'OWASP avant d'écrire. Comparer avec `timingSafeEqual`. Normaliser en NFKC. Champs : `autocomplete="current-password"` ou `new-password`, avec un bouton « Afficher ».
- [ ] **Step 4: Compléter la page Confidentialité** : le mot de passe est facultatif et gardé sous une forme qui ne permet pas de le relire.
- [ ] **Step 5: Lancer `npm run check`, `npm test`, `npm run build`, `npm run e2e`.** Attendu : tout passe.
- [ ] **Step 6: Commit** `feat: entrer avec un mot de passe`

## Lot 3 : Google

### Task 6: Google, côté serveur

**Files:**
- Create: `serveur/google.ts`
- Modify: `serveur/acces.ts`, `serveur/api.ts` (`Config`, durée de `noterDefi`), `serveur/index.ts`, `deploiement/compose.yaml`, `deploiement/env.exemple`
- Test: `tests/unitaires/google.test.ts`, `tests/unitaires/acces.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Identite { sub: string; email: string; verifiee: boolean; prenom: string }
export interface Google {
	/** Adresse de Google où envoyer le navigateur. */
	depart(o: { state: string; nonce: string; verificateur: string }): string;
	/** Rejette si l'échange échoue ou si le jeton n'est pas le bon. */
	echanger(code: string, o: { nonce: string; verificateur: string }): Promise<Identite>;
}
export function creerGoogle(id: string, secret: string, retour: string, maintenant?: () => number, envoyer?: typeof fetch): Google;
```

- Produces, dans `Config` : `google?: Google`. `retour` vaut `${origine}${prefixe}/compte/`, barre finale comprise : sans elle, le serveur redirige et perd les paramètres.
- Produces, les routes :
  - `POST /google/depart` `{ relier: boolean }` rend `{ defi, adresse }`. Publique, mais avec `relier`, une session est exigée et le compte est noté dans le défi.
  - `POST /google/verifier` `{ defi, state, code }` rend l'un de : session et `moi` ; `{ preuve, nom }` ; `{ demande, email }`, un code d'usage `google` étant parti ; `{ relie: true }`.
  - `DELETE /acces/google` rend `Acces`.
- `/entrer/verifier` accepte aussi l'usage `google` : il relie `sub`, puis ouvre la session.

- [ ] **Step 1: Écrire les tests qui échouent**
  - `depart` : `https://accounts.google.com/o/oauth2/v2/auth`, `response_type=code`, `scope=openid email profile`, `code_challenge_method=S256`, `state`, `nonce`, et `redirect_uri` exact.
  - `echanger` refuse un `iss`, un `aud` ou un `nonce` faux, et un `exp` passé. Il accepte `https://accounts.google.com` et `accounts.google.com` comme émetteurs.
  - `sub` connu, avec une adresse Google qui a changé : même compte.
  - `sub` inconnu et adresse libre : `preuve` et prénom, puis `/entrer/creer` relie Google et l'adresse. Sans `courriel` configuré, la réponse contient un `secours`.
  - `sub` inconnu et adresse prise : aucune session, un code part, et le bon code relie Google. Sans `courriel` : 409 `Cette adresse a déjà un compte. Entrez-y avec un autre moyen, puis reliez Google depuis la page Compte.`
  - Adresse non vérifiée : 403 `Google n'a pas vérifié cette adresse. Entrez avec votre e-mail.`
  - `state` faux, défi réutilisé ou vieux de plus de 10 minutes : 400, sans appel à Google.
  - Relier un Google déjà pris : 409. Compte qui en a déjà un autre : 409 `Retirez d'abord le compte Google actuel.`
  - Retirer Google : 400 `C'est votre seul moyen d'entrer. Ajoutez-en un autre avant.` sans clé, ni code de secours, ni e-mail utilisable. L'e-mail ne compte pas si `courriel` manque.
- [ ] **Step 2: Lancer les tests.** Attendu : échec.
- [ ] **Step 3: Écrire `google.ts` et les routes.** `state`, `nonce` et vérificateur PKCE sont gardés en JSON dans `defis`, usage `google`. Échange avec `https://oauth2.googleapis.com/token`, délai de 10 secondes. Aucun jeton n'est gardé ni journalisé. `GOOGLE_ID` et `GOOGLE_SECRET` : les deux ou aucun, sinon `GOOGLE_ID et GOOGLE_SECRET vont ensemble.`
- [ ] **Step 4: Lancer `npm test` et `npm run check`.** Attendu : tout passe.
- [ ] **Step 5: Commit** `feat: relier un compte Google`

### Task 7: « Continuer avec Google »

**Files:**
- Modify: `src/lib/compte/Entrer.svelte`, `src/lib/compte/Acces.svelte`, `src/lib/etat/entree.ts`, `src/routes/compte/+page.svelte`, `tests/e2e/faux-services.ts`, `playwright.config.ts`, `src/routes/confidentialite/+page.svelte`, `README.md`
- Test: `tests/e2e/entree.spec.ts`

**Interfaces:**
- Consumes: les routes de la tâche 6.
- Produces, dans `entree.ts` : `garderGoogle(defi: string): void` et `prendreGoogle(): string | null`, qui l'efface.

- [ ] **Step 1: Compléter les faux services.** `faux-services.ts` répond aussi pour `oauth2.googleapis.com` : le `code` est un JSON en base64url avec `sub`, `email`, `prenom` et `nonce`, dont il fait le jeton. Le test intercepte `accounts.google.com` par `page.route` et renvoie vers `redirect_uri` avec ce code et le `state` reçu.
- [ ] **Step 2: Écrire les parcours qui échouent**
  - Nouveau compte : le nom est prérempli avec le prénom, puis la page est connectée. L'adresse du navigateur ne contient plus `code` ni `state`, même après un retour en arrière.
  - Adresse déjà utilisée : l'écran du code s'affiche, le code relie Google, la fois suivante entre directement.
  - Refus chez Google (`error=access_denied`) : « La connexion avec Google a été annulée. », et l'écran d'entrée reste utilisable.
  - Relier puis retirer Google depuis « Accès et données ».
  - axe sur l'écran avec les trois moyens.
- [ ] **Step 3: Lancer `npx playwright test entree`.** Attendu : échec.
- [ ] **Step 4: Écrire l'écran.** Au chargement, si l'adresse porte `code` ou `error` avec `state`, appeler `replaceState` avant toute requête. Le bouton suit les règles de marque de Google, avec un logo servi par le site. Google seul, sans envoi : le bouton s'affiche au-dessus de la page actuelle.
- [ ] **Step 5: Compléter la page Confidentialité** (ce que Google transmet et apprend) et le README (création de l'identifiant client, adresse de retour).
- [ ] **Step 6: Lancer `npm run check`, `npm test`, `npm run build`, `npm run e2e`.** Attendu : tout passe.
- [ ] **Step 7: Commit** `feat: continuer avec Google`

## Avant la mise en ligne, avec le demandeur

- [ ] Domaine `marquassin.fr` authentifié dans Brevo, suivi coupé, `MAIL_LIMITE` accordée à l'offre.
- [ ] Identifiant client Google, avec le retour `https://app.marquassin.fr/compte/`.
- [ ] Variables transmises par la stack `marquassin` de `splootlabs-ops`, secrets dans le `.env` du serveur.
- [ ] Copie de la base avant la mise à jour : l'ancienne version ne pourra plus l'ouvrir.
- [ ] Vrai envoi vers Gmail, Outlook et Orange. Vraie connexion Google sur iPhone et Android, dans le navigateur et dans l'application installée.
