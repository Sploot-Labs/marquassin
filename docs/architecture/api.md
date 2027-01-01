# API du serveur

Cette API sert le site, pas d'autres applications : aucune stabilité n'est promise à un tiers, et aucun en-tête CORS n'est envoyé. Elle est décrite ici pour qui modifie le serveur.

## Conventions

Les chemins sont sous `/api`, après `SUBFOLDER` s'il est réglé. Les corps et les réponses sont en JSON. Une réponse n'est jamais mise en cache.

Une erreur renvoie `{ "message": "..." }`, en français, prêt à être affiché. Les statuts utilisés sont 400 (demande mal formée), 401 (session absente ou expirée), 403 (interdit), 404, 409 (conflit), 413 (trop gros), 429 (trop de demandes), 500, 502 et 503.

La session voyage dans un cookie `HttpOnly`, `SameSite=Strict`, nommé `__Host-session` en HTTPS. Toute demande autre que GET doit porter un en-tête `Origin` égal à `ORIGIN`.

Le corps est limité à 20 Mo avec une session et à 64 Ko sans. Chaque compte est limité à 300 demandes par minute.

## Sans session

| Route | Rôle |
| --- | --- |
| `GET /status` | Sonde. Dit aussi si l'entrée par e-mail est réglée |
| `POST /email-sign-in` | Envoie un code par e-mail |
| `POST /email-sign-in/verify` | Vérifie le code. Ouvre la session, ou rend une preuve si l'adresse est nouvelle |
| `POST /email-sign-in/create` | Crée un compte à partir de cette preuve |
| `POST /sign-up`, `POST /sign-up/verify` | Crée un compte avec une clé d'accès |
| `POST /sign-in`, `POST /sign-in/verify` | Entre avec une clé d'accès |
| `POST /sign-in/recovery` | Entre avec un code de secours |
| `GET /game-requests` | Dit si les demandes de jeux sont ouvertes |
| `POST /game-requests` | Crée une issue publique pour un jeu |

## Compte

| Route | Rôle |
| --- | --- |
| `GET /me` | Compte, groupes et jeux lisibles en photo |
| `GET /account/export` | Toutes les données du compte |
| `DELETE /account` | Supprime le compte |
| `GET /access` | Moyens d'entrer : adresse, clés, secours |
| `POST /access/email`, `POST /access/email/verify` | Ajoute ou change l'adresse |
| `POST /access/attach` | Rattache une adresse déjà prouvée au compte ouvert |
| `POST /passkeys`, `POST /passkeys/verify` | Ajoute une clé d'accès |
| `POST /recovery-code` | Remplace le code de secours |
| `POST /sign-out`, `POST /sign-out/everywhere` | Ferme cette session, ou toutes |
| `POST /client` | Note qu'un appareil attend encore la conversion de ses données |

## Synchronisation et photo

| Route | Rôle |
| --- | --- |
| `POST /sync` | Échange les documents, voir les [scénarios](./scenarios.md#synchroniser) |
| `POST /photo/read` | Lit une photo et propose des points |

Un échange porte 200 documents au plus, d'un million de caractères au plus chacun. Une portée contient 20 000 documents au plus.

## Groupes

| Route | Rôle |
| --- | --- |
| `POST /groups` | Crée un groupe |
| `GET /groups/:id` | Membres, familles reliées, classement et ligue |
| `POST /groups/:id/invitations` | Crée un code d'invitation, valable 7 jours |
| `POST /invitations/read`, `POST /invitations/accept` | Montre puis accepte une invitation |
| `DELETE /groups/:id/members/:account` | Retire un membre, ou quitte le groupe |
| `DELETE /groups/:id/families/:group` | Sépare deux familles reliées |

## Joueurs reliés

| Route | Rôle |
| --- | --- |
| `GET /links` | État des liens du compte |
| `GET /records` | Statistiques des personnes reliées |
| `POST /links/request` | Propose un lien à un compte, ou crée un code |
| `POST /links/share` | Partage un joueur avec un proche |
| `POST /links/read`, `POST /links/accept`, `POST /links/ignore` | Traite une proposition |
| `POST /links/me` | Dit quel joueur est le titulaire du compte |
| `POST /links/merge`, `POST /links/detach` | Réunit ou sépare deux fiches d'une même personne |
| `POST /links/group` | Copie un joueur dans un groupe |
| `DELETE /links/players/:id` | Arrête le partage d'un joueur |

## Limites contre les abus

Les essais d'entrée sont limités à 30 par minute et par adresse réseau, ceux d'un code de secours à 10, ceux d'un code d'invitation ou de lien à 20. Ces freins sont en mémoire et repartent de zéro au redémarrage.

Les codes par e-mail ont des limites gardées en base : 3 en 10 minutes et 10 par jour pour une adresse, et `MAIL_LIMIT` par jour pour le site. S'y ajoutent, en mémoire, 10 par heure et 30 par jour pour un même réseau. Un code vaut 10 minutes et 5 essais.

Les demandes de jeux sont limitées à 5 par jour et par adresse réseau, et à `REQUESTS_LIMIT` pour le site.

## L'ancien site

Jusqu'à la fin de la compatibilité, `server/legacy/routes.ts` répond aussi au site d'avant les noms en anglais, pour ce qui garde les parties à l'abri : `GET /etat`, `GET /moi`, `POST /synchro`, `POST /deconnexion` et `POST /deconnexion/partout`. Il traduit la demande et la réponse, et appelle les mêmes fonctions. Les autres anciennes routes répondent 426, avec un message qui invite à mettre le site à jour.
