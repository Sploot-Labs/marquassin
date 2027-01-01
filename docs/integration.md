# Intégrer Marquassin

Marquassin s'intègre en l'hébergeant sous votre propre adresse, pas en l'appelant à distance. Trois voies existent : le site seul, le serveur complet, ou le calcul des scores repris dans votre code. Le fonctionnement interne est décrit dans [architecture.md](./architecture.md).

## Le site seul

Il faut Node 24 ou plus récent pour construire, rien ensuite.

```sh
npm ci
npm run build
```

Déposez le contenu de `build` sur un hébergement statique, en HTTPS : le mode hors ligne l'exige. Tout marche, sauf les comptes, les groupes et la lecture de photos.

## Le serveur complet

Le dossier [`deploy`](../deploy) contient un exemple avec Caddy, qui obtient le certificat.

1. Copiez `deploy` sur le serveur et renommez `env.example` en `.env`.
2. Renseignez `ADRESSE` (le nom de domaine) et `VERSION` (une [version publiée](https://github.com/Sploot-Labs/marquassin/releases)).
3. Lancez `docker compose up -d`.
4. Vérifiez que `/api/status` répond `{"ok":true}`.

Choisissez l'adresse définitive dès le départ. Les clés d'accès sont liées au nom de domaine : le changer les rend inutilisables, et seuls un code reçu par e-mail ou un code de secours ouvrent encore les comptes. Les parties enregistrées sans compte, elles, restent dans le navigateur à l'ancienne adresse.

### Réglages

| Variable | Rôle | Par défaut |
| --- | --- | --- |
| `ORIGIN` | Adresse publique exacte, sans chemin ni barre finale | `http://localhost:4173` |
| `PORT` | Port d'écoute | 4173, 8080 dans l'image |
| `SUBFOLDER` | Chemin public, par exemple `/scores` | racine |
| `TRUST_PROXY` | `1` pour lire l'adresse du visiteur transmise par le mandataire | éteint |
| `DATABASE` | Fichier SQLite | `donnees/marquassin.db`, `/donnees/marquassin.db` dans l'image |
| `VISUALS` | Dossier de votre pack d'images | `visuels`, `/visuels` dans l'image |
| `SITE` | Dossier du site construit | `build` |
| `ANTHROPIC_API_KEY` | Ouvre la lecture de photos | éteinte |
| `PHOTO_ACCOUNTS` | Comptes autorisés, séparés par des virgules | aucun |
| `PHOTO_LIMIT` | Photos par jour et par compte | 50 |
| `BREVO_KEY` | Clé Brevo, ouvre l'entrée par e-mail, avec `MAIL_FROM` | éteinte |
| `MAIL_FROM` | Expéditeur des codes | aucun |
| `MAIL_LIMIT` | Codes par jour pour tout le site | 250 |
| `REQUESTS_TOKEN` | Jeton GitHub, ouvre les demandes de jeux | éteintes |
| `REQUESTS_REPOSITORY` | Dépôt qui reçoit les demandes | `Sploot-Labs/marquassin` |
| `REQUESTS_LIMIT` | Demandes par jour pour tout le site | 10 |

N'activez `TRUST_PROXY` que si le serveur n'est joignable qu'à travers votre mandataire. Sinon, un visiteur peut falsifier son adresse et contourner les freins contre les essais répétés.

L'inscription est ouverte à tous ceux qui atteignent le site. Si vous activez la lecture de photos, chaque image part chez Anthropic et vous est facturée : limitez `PHOTO_ACCOUNTS` et fixez un plafond de dépense.

### Dans un sous-dossier de votre site

Pour servir Marquassin sous `https://exemple.fr/scores/`, donnez `SUBFOLDER=/scores` et `ORIGIN=https://exemple.fr`. Votre mandataire doit transmettre le chemin complet, sans retirer `/scores`.

Jusqu'à la version 0.12.0, la sonde de l'image Docker ignore le sous-dossier et déclare le conteneur en panne, et `compose.yaml` ne transmet pas `SUBFOLDER`. Prenez une version plus récente.

### Sauvegarder et mettre à jour

Toutes les heures, le serveur écrit une copie saine de la base à côté de l'original, `marquassin.db.copy`. Sauvegardez cette copie, sur une autre machine. Elle existe aussi sous son ancien nom, `marquassin.db.copie`, le temps que les sauvegardes changent.

Le retour en arrière n'est pas prévu : une version ancienne refuse une base plus récente. Gardez une copie avant chaque mise à jour.

La version qui passe les noms en anglais convertit la base à son premier démarrage. Elle en garde d'abord une copie, `marquassin.db.format-1`, pendant 7 jours : prévoyez cinq fois la taille de la base, avec les copies de chaque heure. Pour revenir en arrière, arrêtez le serveur, remettez cette copie à la place de la base et relancez la version précédente. Ce qui a été écrit entre-temps est perdu. Les anciens noms des variables d'environnement sont encore lus, avec un avertissement au démarrage.

`node server/legacy/report.ts`, dans le conteneur, compte les appareils connectés qui utilisent encore l'ancien site ou attendent la conversion. Le serveur écrit aussi ce compte au démarrage.

## Ouvrir le bon écran depuis votre site

De simples liens suffisent. `/nouvelle/?jeu=pixies` prépare une partie du jeu choisi, et `/imprimer/?jeu=pixies` ouvre sa feuille vierge. L'identifiant est le nom du dossier dans `src/lib/domains/games/catalog`.

## Le calcul des scores dans votre code

Copiez dans votre projet, sans changer leurs chemins, `src/lib/shared/model` et le dossier `model` des domaines `games`, `players`, `draw` et `match`, avec le `sheet.json` des jeux voulus. Ajoutez à votre `package.json` les lignes `"type": "module"` et `"imports": { "#lib/*": "./src/lib/*" }`. La seule dépendance externe est Valibot, pour la validation. Node 24 exécute ces fichiers TypeScript directement.

```ts
import { readFileSync } from 'node:fs';
import { parseSheet } from '#lib/domains/games/model/sheet-schema.ts';
import { createMatch, enterValue } from '#lib/domains/match/model/play.ts';
import { computeScores } from '#lib/domains/match/model/scoring.ts';

const sheet = parseSheet(JSON.parse(readFileSync('sheet.json', 'utf8')));
if (!sheet.ok) throw new Error(sheet.message);

const player = (id: string, nom: string) =>
	({ id, nom, couleur: 'rouge', symbole: 'etoile', joueurs: [{ id, nom }] });

let match = createMatch(sheet.value, [player('zoe', 'Zoé'), player('ali', 'Ali')], { type: 'appareil' });
match = enterValue(match, 0, 'zoe', 'cartes', [1, 5, 7]);
match = enterValue(match, 0, 'zoe', 'spirales', 4);
match = enterValue(match, 0, 'zoe', 'croix', 1);
match = enterValue(match, 0, 'zoe', 'zone', 3);

console.log(computeScores(match).participants[0]?.total); // 22
```

Ces fonctions sont internes : aucune stabilité n'est promise d'une version à l'autre. Figez la version que vous copiez.

## Échanger des données

Le seul échange prévu avec l'extérieur est le fichier JSON d'export, que l'utilisateur télécharge et réimporte lui-même. Il contient `application: "marquassin"`, `format: 1`, puis les joueurs, les feuilles, les parties et les favoris. L'import accepte 20 Mo au plus, valide chaque élément et fusionne sans rien écraser.

## Ce qui n'est pas possible

Il n'y a ni API publique, ni jeton pour applications tierces, ni paquet npm. Un autre site ne peut pas appeler l'API : aucun en-tête CORS n'est envoyé. L'affichage dans une iframe est interdit par la politique de sécurité du serveur.

Un compte s'ouvre avec un code reçu par e-mail, une clé d'accès ou un code de secours : vos comptes existants (SSO, OAuth) ne sont pas reconnus. Le serveur est conçu pour un seul processus, ne lancez pas plusieurs instances sur la même base.

Le serveur n'a subi ni audit de sécurité ni essai de charge. Les autres points non vérifiés sont dans le [README](../README.md#ce-qui-na-pas-été-vérifié).

## Droits

La licence Apache-2.0 permet l'usage commercial. [LICENSING.md](../LICENSING.md) explique vos obligations, et ce que vous pouvez faire du nom et de la marque. Les images des éditeurs de jeux demandent leur accord avant toute mise en ligne publique.

Une faille se signale en privé, voir [SECURITY.md](../SECURITY.md). Pour ajouter un jeu, voir [CONTRIBUTING.md](../CONTRIBUTING.md).
