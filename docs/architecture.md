# Architecture de Marquassin

Une partie se joue, se calcule et s'enregistre dans le navigateur. Le serveur est facultatif : il synchronise plusieurs appareils, partage un groupe et tient ses classements. Pour héberger ou réutiliser Marquassin, voir [integration.md](./integration.md).

## Vue d'ensemble

```mermaid
flowchart TB
  subgraph navigateur["Navigateur"]
    ecrans["Écrans<br/>src/routes, components des domaines"]
    modeles["Modèles, fonctions pures<br/>src/lib/domains/*/model"]
    etat["État et synchronisation<br/>src/lib/shared/state, sync"]
    stockage["Stockage local, IndexedDB<br/>src/lib/shared/storage"]
    sw["Service worker, site en cache<br/>src/service-worker"]
  end
  subgraph serveur["Serveur Node, facultatif"]
    site["Site construit<br/>build"]
    api["API de comptes<br/>server/api.ts"]
    base["Base SQLite<br/>server/shared/database.ts"]
  end
  anthropic["Anthropic, lecture des photos<br/>server/domains/photo/reader.ts"]
  github["GitHub, demandes de jeux<br/>server/domains/game-requests/github.ts"]
  brevo["Brevo, codes par e-mail<br/>server/domains/accounts/mailer.ts"]
  ecrans --> etat
  ecrans --> modeles
  etat --> modeles
  etat <--> stockage
  site -->|fichiers du site| sw
  etat <-->|/api, JSON, même origine| api
  api <--> base
  api -->|si une clé est fournie| anthropic
  api -->|si un jeton est fourni| github
  api -->|si une clé est fournie| brevo
```

Sans serveur, seule la partie « Navigateur » fonctionne, à partir du site construit.

## Dans le navigateur

Le site est écrit avec SvelteKit et entièrement prérendu : `build` ne contient que des fichiers statiques, avec des chemins relatifs. Le même export marche à la racine d'un domaine ou dans un sous-dossier.

Le code est rangé par domaine dans `src/lib/domains` : `games` (feuilles, catalogue, présentation), `match` (déroulement et calcul d'une partie), `players`, `stats`, `draw` (tirages), `print`, `accounts` et `groups`. Un domaine a au plus trois dossiers. `model` contient des fonctions pures : elles ne connaissent ni l'écran ni le réseau, et le serveur utilise les mêmes. `services` charge, enregistre et envoie. `components` contient les morceaux d'écran.

Ce qui sert à plusieurs domaines est dans `src/lib/shared`. `shared/documents` valide, migre et fusionne les trois types de documents. `shared/storage` est la seule partie qui connaît IndexedDB. `shared/state` et `shared/sync` relient les écrans, le stockage et le serveur.

Les modèles ne se connaissent que dans un sens : `shared`, `games`, `players`, `draw`, `match`, `stats`, puis `print`. `tests/unitaires/architecture.test.ts` vérifie ces règles, et refuse un nouveau domaine qui n'en a pas.

Le service worker met tout le site en cache à la première visite. Une nouvelle version attend l'accord de l'utilisateur ou la fermeture des onglets : elle ne remplace jamais une partie ouverte.

## Sur le serveur

Le dossier `server` tient en un seul processus Node, sans framework web. Il sert le site et répond sous `/api/`. Les données sont dans SQLite, par le module intégré à Node. La base se met à niveau seule au démarrage.

Le code est rangé par domaine dans `server/domains` : `accounts` (comptes et façons d'entrer), `groups`, `sync`, `players` (joueurs reliés entre comptes), `photo` et `game-requests`. Chaque domaine apporte ses routes, et `server/api.ts` les assemble. Ce qui sert à tous est dans `server/shared`, les réglages dans `server/config.ts`. Un domaine ne connaît que ceux dont il dépend : `tests/unitaires/architecture.test.ts` le vérifie. Une étape publiée de la base ne se modifie jamais, on en ajoute une.

Deux dossiers à part, `server/legacy` et `src/lib/legacy`, parlent au site d'avant les noms en anglais et convertissent ses données. Aucun domaine ne les importe : ils pourront être supprimés d'un coup. Voir les [données](./architecture/donnees.md#le-format-1-en-français).

Anthropic, GitHub et Brevo sont facultatifs et éteints par défaut. Rien ne part vers eux sans la clé ou le jeton correspondant.

## Les feuilles de jeu

Un jeu est un dossier de fichiers JSON dans `src/lib/domains/games/catalog`, jamais du code. `sheet.json` décrit les champs à saisir, des calculs intermédiaires et le score, sous forme d'arbres d'opérations pris dans une liste fermée. Rien n'est évalué comme du code. Par exemple, le score de Pixies :

```json
"score": { "sum": ["cartes", "spirales", { "negate": "croix" }, "points-zone"] }
```

Les autres fichiers du dossier l'habillent et l'éprouvent : l'écran, l'emblème, la boîte, les parties d'exemple. `npm run games` vérifie tout et écrit dans `src/lib/generated` le catalogue, les couleurs, les emblèmes et un module par jeu. Le site télécharge ce module à l'ouverture du jeu. Une partie s'affiche même si l'habillage tarde ou manque.

Les types complets sont dans `src/lib/domains/games/model/sheet.ts`, la validation dans `sheet-schema.ts`, à côté.

## Les données

Trois types de documents circulent : `match`, `player` et `sheet` (créée par l'utilisateur). Chacun porte un partage, qui dit où il vit : sur l'appareil seulement, dans un compte ou dans un groupe. Un document resté sur l'appareil n'est jamais envoyé par la synchronisation.

La partie garde une copie de sa feuille de jeu : une mise à jour du décompte ne change pas une partie commencée. Chaque saisie porte sa date. Une case vide n'est pas un zéro.

## La synchronisation

1. Toute modification d'un document partagé entre dans une file d'envoi locale.
2. Le navigateur envoie la file à `POST /api/sync`, avec un curseur par compte et par groupe.
3. Le serveur valide chaque document, le fusionne avec sa copie et renvoie ce qui a changé depuis le curseur.
4. Le navigateur fusionne à son tour ce qu'il reçoit.

L'échange part après une modification, au retour du réseau et toutes les 30 secondes tant que la page est visible.

Deux copies d'une partie se réunissent case par case, et la saisie la plus récente l'emporte. L'ordre de synchronisation ne change pas le résultat. Pour un joueur ou une feuille, le dernier enregistrement l'emporte en entier. L'heure des appareils compte donc : le serveur refuse un document daté de plus d'un jour dans le futur.

## Les comptes

Un compte s'ouvre sans mot de passe : avec un code à 6 chiffres reçu par e-mail si Brevo est réglé, ou avec une clé d'accès (WebAuthn). Un code de secours à usage unique les remplace en cas de perte. Deux comptes peuvent aussi relier leurs joueurs, voir `server/domains/players`. La session dure 180 jours, dans un cookie illisible par JavaScript.

Toute écriture dont l'en-tête `Origin` diffère de `ORIGIN` est refusée.
