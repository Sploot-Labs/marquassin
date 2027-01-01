# API du serveur

Cette API sert le site, pas d'autres applications : aucune stabilité n'est promise à un tiers, et aucun en-tête CORS n'est envoyé. Elle est décrite ici pour qui modifie le serveur.

## Conventions

Les chemins sont sous `/api`, après `SOUS_DOSSIER` s'il est réglé. Les corps et les réponses sont en JSON. Une réponse n'est jamais mise en cache.

Une erreur renvoie `{ "message": "..." }`, en français, prêt à être affiché. Les statuts utilisés sont 400 (demande mal formée), 401 (session absente ou expirée), 403 (interdit), 404, 409 (conflit), 413 (trop gros), 429 (trop de demandes), 500, 502 et 503.

La session voyage dans un cookie `HttpOnly`, `SameSite=Strict`, nommé `__Host-session` en HTTPS. Toute demande autre que GET doit porter un en-tête `Origin` égal à `ORIGINE`.

Le corps est limité à 20 Mo avec une session et à 64 Ko sans. Chaque compte est limité à 300 demandes par minute.

## Sans session

| Route | Rôle |
| --- | --- |
| `GET /etat` | Sonde. Dit aussi si l'entrée par e-mail est réglée |
| `POST /entrer` | Envoie un code par e-mail |
| `POST /entrer/verifier` | Vérifie le code. Ouvre la session, ou rend une preuve si l'adresse est nouvelle |
| `POST /entrer/creer` | Crée un compte à partir de cette preuve |
| `POST /inscription`, `POST /inscription/verifier` | Crée un compte avec une clé d'accès |
| `POST /connexion`, `POST /connexion/verifier` | Entre avec une clé d'accès |
| `POST /connexion/secours` | Entre avec un code de secours |
| `GET /demandes` | Dit si les demandes de jeux sont ouvertes |
| `POST /demandes` | Crée une issue publique pour un jeu |

## Compte

| Route | Rôle |
| --- | --- |
| `GET /moi` | Compte, groupes et jeux lisibles en photo |
| `GET /compte/export` | Toutes les données du compte |
| `DELETE /compte` | Supprime le compte |
| `GET /acces` | Moyens d'entrer : adresse, clés, secours |
| `POST /acces/email`, `POST /acces/email/verifier` | Ajoute ou change l'adresse |
| `POST /acces/rattacher` | Rattache une adresse déjà prouvée au compte ouvert |
| `POST /cles`, `POST /cles/verifier` | Ajoute une clé d'accès |
| `POST /secours` | Remplace le code de secours |
| `POST /deconnexion`, `POST /deconnexion/partout` | Ferme cette session, ou toutes |

## Synchronisation et photo

| Route | Rôle |
| --- | --- |
| `POST /synchro` | Échange les documents, voir les [scénarios](./scenarios.md#synchroniser) |
| `POST /photo` | Lit une photo et propose des points |

Un échange porte 200 documents au plus, d'un million de caractères au plus chacun. Une portée contient 20 000 documents au plus.

## Groupes

| Route | Rôle |
| --- | --- |
| `POST /groupes` | Crée un groupe |
| `GET /groupes/:id` | Membres, familles reliées, classement et ligue |
| `POST /groupes/:id/invitations` | Crée un code d'invitation, valable 7 jours |
| `POST /invitations/lire`, `POST /invitations/accepter` | Montre puis accepte une invitation |
| `DELETE /groupes/:id/membres/:compte` | Retire un membre, ou quitte le groupe |
| `DELETE /groupes/:id/familles/:groupe` | Sépare deux familles reliées |

## Joueurs reliés

| Route | Rôle |
| --- | --- |
| `GET /liens` | État des liens du compte |
| `GET /bilans` | Statistiques des personnes reliées |
| `POST /liens/demander` | Propose un lien à un compte, ou crée un code |
| `POST /liens/partager` | Partage un joueur avec un proche |
| `POST /liens/lire`, `POST /liens/accepter`, `POST /liens/ignorer` | Traite une proposition |
| `POST /liens/moi` | Dit quel joueur est le titulaire du compte |
| `POST /liens/reunir`, `POST /liens/separer` | Réunit ou sépare deux fiches d'une même personne |
| `POST /liens/groupe` | Copie un joueur dans un groupe |
| `DELETE /liens/joueurs/:id` | Arrête le partage d'un joueur |

## Limites contre les abus

Les essais d'entrée sont limités à 30 par minute et par adresse réseau, ceux d'un code de secours à 10, ceux d'un code d'invitation ou de lien à 20. Ces freins sont en mémoire et repartent de zéro au redémarrage.

Les codes par e-mail ont des limites gardées en base : 3 en 10 minutes et 10 par jour pour une adresse, et `MAIL_LIMITE` par jour pour le site. S'y ajoutent, en mémoire, 10 par heure et 30 par jour pour un même réseau. Un code vaut 10 minutes et 5 essais.

Les demandes de jeux sont limitées à 5 par jour et par adresse réseau, et à `DEMANDES_LIMITE` pour le site.
