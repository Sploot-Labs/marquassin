# Documentation technique

Ce dossier s'adresse à qui développe, héberge ou relit Marquassin. Pour découvrir le projet, commencez par le [README](../README.md). Pour proposer un changement ou un jeu, voir [CONTRIBUTING.md](../CONTRIBUTING.md).

## Conduire le projet

- [Plan de développement](./sdp/plan-de-developpement.md) : le périmètre, l'organisation, le cycle d'un changement, les versions, les risques et la suite.
- [Exigences](./sdp/exigences.md) : ce que Marquassin doit faire, et avec quelle qualité.
- [Plan de test](./sdp/plan-de-test.md) : ce qui est vérifié, comment, et ce qui ne l'est pas.

## Comprendre l'architecture

- [Vue d'ensemble](./architecture.md) : à lire en premier.
- [Données](./architecture/donnees.md) : les documents, le stockage du navigateur et la base du serveur.
- [Scénarios](./architecture/scenarios.md) : ce qui se passe quand on note des points, synchronise ou met le site à jour.
- [API du serveur](./architecture/api.md) : les routes, leurs règles et leurs limites.
- [Sécurité](./architecture/securite.md) : ce qui est protégé, contre quoi, et ce qui reste à vérifier.
- [Décisions](./architecture/decisions.md) : les choix de fond et leurs raisons.

## Héberger ou réutiliser

- [Intégration](./integration.md) : installer, régler, sauvegarder, reprendre le calcul des scores.

`demandes-de-jeux.md` décrit l'automate qui prépare une feuille à partir d'une demande. `superpowers` garde les conceptions et les plans de travail, datés : ils racontent comment une décision a été prise, pas l'état actuel du code.

## Tenir ces documents à jour

Un changement qui rend un document faux le corrige dans la même demande de fusion. En cas de désaccord entre un document et le code, le code et ses tests font foi.
