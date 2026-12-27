# Intégrer Marquassin

Marquassin s'intègre en l'hébergeant sous votre propre adresse, pas en l'appelant à distance. Trois voies existent : le site seul, le serveur complet, ou le moteur repris dans votre code. Le fonctionnement interne est décrit dans [architecture.md](./architecture.md).

## Le site seul

Il faut Node 24 ou plus récent pour construire, rien ensuite.

```sh
npm ci
npm run build
```

Déposez le contenu de `build` sur un hébergement statique, en HTTPS : le mode hors ligne l'exige. Tout marche, sauf les comptes, les groupes et la lecture de photos.

## Le serveur complet

Le dossier [`deploiement`](../deploiement) contient un exemple avec Caddy, qui obtient le certificat.

1. Copiez `deploiement` sur le serveur et renommez `env.exemple` en `.env`.
2. Renseignez `ADRESSE` (le nom de domaine) et `VERSION` (une [version publiée](https://github.com/Sploot-Labs/marquassin/releases)).
3. Lancez `docker compose up -d`.
4. Vérifiez que `/api/etat` répond avec `"ok":true`.

Choisissez l'adresse définitive dès le départ. Les clés d'accès sont liées au nom de domaine : le changer les rend inutilisables, et il ne reste que les codes de secours et, s'il est réglé, l'e-mail pour ouvrir les comptes.

### Réglages

| Variable | Rôle | Par défaut |
| --- | --- | --- |
| `ORIGINE` | Adresse publique exacte, sans chemin ni barre finale | `http://localhost:4173` |
| `PORT` | Port d'écoute | 4173, 8080 dans l'image |
| `SOUS_DOSSIER` | Chemin public, par exemple `/scores` | racine |
| `MANDATAIRE` | `1` pour lire l'adresse du visiteur transmise par le mandataire | éteint |
| `BASE_DONNEES` | Fichier SQLite | `donnees/marquassin.db`, `/donnees/marquassin.db` dans l'image |
| `VISUELS` | Dossier de votre pack d'images | `visuels`, `/visuels` dans l'image |
| `SITE` | Dossier du site construit | `build` |
| `ANTHROPIC_API_KEY` | Ouvre la lecture de photos | éteinte |
| `PHOTO_COMPTES` | Comptes autorisés, séparés par des virgules | aucun |
| `PHOTO_LIMITE` | Photos par jour et par compte | 50 |
| `BREVO_CLE` | Clé d'API Brevo, ouvre l'entrée par e-mail, avec `MAIL_DE` | éteinte |
| `MAIL_DE` | Expéditeur, par exemple `Marquassin <contact@exemple.fr>` | aucun |
| `MAIL_LIMITE` | Codes par jour pour tout le site | 250 |
| `MAIL_LOCAL` | Boîte Mailpit de développement, refusée en https | aucune |
| `DEMANDES_JETON` | Jeton GitHub, ouvre les demandes de jeux | éteintes |
| `DEMANDES_DEPOT` | Dépôt qui reçoit les demandes | `Sploot-Labs/marquassin` |
| `DEMANDES_LIMITE` | Demandes par jour pour tout le site | 10 |

N'activez `MANDATAIRE` que si le serveur n'est joignable qu'à travers votre mandataire. Sinon, un visiteur peut falsifier son adresse et contourner les freins contre les essais répétés.

L'inscription est ouverte à tous ceux qui atteignent le site. Si vous activez la lecture de photos, chaque image part chez Anthropic et vous est facturée : limitez `PHOTO_COMPTES` et fixez un plafond de dépense. Avec l'entrée par e-mail, l'adresse du destinataire passe par Brevo. Si vous coupez l'envoi plus tard, les comptes qui n'ont qu'une adresse ne s'ouvrent plus.

### Dans un sous-dossier de votre site

Pour servir Marquassin sous `https://exemple.fr/scores/`, donnez `SOUS_DOSSIER=/scores` et `ORIGINE=https://exemple.fr`. Votre mandataire doit transmettre le chemin complet, sans retirer `/scores`.

Jusqu'à la version 0.11.0, la sonde de l'image Docker ignore le sous-dossier et déclare le conteneur en panne, et `compose.yaml` ne transmet pas `SOUS_DOSSIER`. Prenez une version plus récente.

### Sauvegarder et mettre à jour

Toutes les heures, le serveur écrit une copie saine de la base à côté de l'original, `marquassin.db.copie`. Sauvegardez cette copie, sur une autre machine.

Le retour en arrière n'est pas prévu : une version ancienne refuse une base plus récente. Gardez une copie avant chaque mise à jour.

## Ouvrir le bon écran depuis votre site

De simples liens suffisent. `/nouvelle/?jeu=pixies` prépare une partie du jeu choisi, et `/imprimer/?jeu=pixies` ouvre sa feuille vierge. L'identifiant est le nom du fichier dans `src/lib/jeux`.

## Le moteur dans votre code

Copiez `src/lib/moteur` et les feuilles voulues. La seule dépendance externe est Valibot, pour la validation. Node 24 exécute ces fichiers TypeScript directement.

```ts
import { readFileSync } from 'node:fs';
import { calculer } from './moteur/calcul.ts';
import { creerPartie, saisir } from './moteur/partie.ts';
import { lireFeuille } from './moteur/schema.ts';

const lecture = lireFeuille(JSON.parse(readFileSync('pixies.json', 'utf8')));
if (!lecture.ok) throw new Error(lecture.message);

const joueur = (id: string, nom: string) =>
	({ id, nom, couleur: 'rouge', symbole: 'etoile', joueurs: [{ id, nom }] });

let partie = creerPartie(lecture.valeur, [joueur('zoe', 'Zoé'), joueur('ali', 'Ali')], { type: 'appareil' });
partie = saisir(partie, 0, 'zoe', 'cartes', [1, 5, 7]);
partie = saisir(partie, 0, 'zoe', 'spirales', 4);
partie = saisir(partie, 0, 'zoe', 'croix', 1);
partie = saisir(partie, 0, 'zoe', 'zone', 3);

console.log(calculer(partie).participants[0]?.total); // 22
```

Ces fonctions sont internes : aucune stabilité n'est promise d'une version à l'autre. Figez la version que vous copiez.

## Échanger des données

Le seul échange prévu avec l'extérieur est le fichier JSON d'export, que l'utilisateur télécharge et réimporte lui-même. Il contient `application: "marquassin"`, `format: 1`, puis les joueurs, les feuilles, les parties et les favoris. L'import accepte 20 Mo au plus, valide chaque élément et fusionne sans rien écraser.

## Ce qui n'est pas possible

Il n'y a ni API publique, ni jeton pour applications tierces, ni paquet npm. Un autre site ne peut pas appeler l'API : aucun en-tête CORS n'est envoyé. L'affichage dans une iframe est interdit par la politique de sécurité du serveur.

Seuls les clés d'accès, les codes par e-mail et les codes de secours ouvrent un compte : vos comptes existants (SSO, OAuth) ne sont pas reconnus. Le serveur est conçu pour un seul processus, ne lancez pas plusieurs instances sur la même base.

Le serveur n'a subi ni audit de sécurité ni essai de charge. Les autres points non vérifiés sont dans le [README](../README.md#ce-qui-na-pas-été-vérifié).

## Droits

La licence Apache-2.0 permet l'usage commercial. [LICENSING.md](../LICENSING.md) explique vos obligations, et ce que vous pouvez faire du nom et de la marque. Les images des éditeurs de jeux demandent leur accord avant toute mise en ligne publique.

Une faille se signale en privé, voir [SECURITY.md](../SECURITY.md). Pour ajouter un jeu, voir [CONTRIBUTING.md](../CONTRIBUTING.md).
