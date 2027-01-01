# Plan de test

## Niveaux

Les types sont vérifiés par `npm run check`, qui refuse aussi les avertissements.

Les tests unitaires, `npm test`, couvrent le calcul, le stockage, la fusion, le serveur, l'image et le déploiement. Ils utilisent une vraie base SQLite et un IndexedDB simulé.

Les parcours, `npm run e2e`, pilotent Chromium à 360 et 1280 px contre le vrai serveur, avec une base en mémoire. Ils couvrent la partie complète, les comptes, les liens entre proches, la photo, la mise à jour du site, le mode hors ligne, le clavier et les règles automatiques d'axe.

Les mesures, `npm run perf`, se lancent à la main, car un résultat dépend de la machine.

L'intégration continue lance les trois premiers niveaux à chaque demande de fusion, un travail par fichier de parcours, et vérifie que l'image Docker démarre et répond. CodeQL cherche des failles connues à chaque demande de fusion et chaque semaine. `npm audit` tourne chaque semaine.

## Filets particuliers

Certains tests protègent une promesse plutôt qu'une fonction.

`score-reference.test.ts` compare les totaux de tous les exemples de jeux à une référence enregistrée. Un écart voulu se valide avec `npm run reference`, puis se relit ligne par ligne.

`format-1.test.ts` relit des parties enregistrées au format d'origine. Si ce test échoue, des utilisateurs perdent des parties : on corrige le code, pas le test.

`architecture.test.ts` lit les imports et refuse une dépendance interdite entre deux parties du code.

`site-contract.test.ts` et `server-contract.test.ts` fixent ce que les téléphones déjà installés attendent : clés de stockage, routes et formes des réponses.

## Vérifier un changement

Une correction commence par un test qui reproduit le défaut et que l'on voit échouer. Un comportement nouveau a son test. Un changement de présentation se regarde à 320, 360 et 1280 px, en clair et en sombre.

Un changement de structure ne modifie pas les tests existants, sauf leurs imports. S'il touche un écran, on compare le balisage et des captures avant et après.

Un changement du format des données s'essaie en plus sur un navigateur rempli par la version précédente, et sur une copie d'une base réelle.

## Couverture des exigences

Les exigences EX-01 à EX-08 sont couvertes par les tests du moteur, de la partie, des exemples et par `parcours`. EX-10 à EX-14 le sont par `stockage`, `format-1`, `parcours` et `mise-a-jour`. EX-20 à EX-25 le sont par `serveur`, `liens`, `acces`, `comptes` et `entree`. EX-30 à EX-32 le sont par `photo`, `courriel`, `demandes` et `demande`. EX-40 et EX-41 le sont en partie par `accessibilite` et par la génération des ambiances, qui refuse un contraste trop faible. EX-45 et EX-46 le sont par `deploiement` et le travail `image`. EX-42 et EX-43 se mesurent à la main, EX-44 se vérifie en relecture.

## Écarts connus

Le budget de 100 Ko de JavaScript n'est pas tenu. Mesurés le 29 décembre 2026, l'accueil charge environ 107 Ko, la préparation d'une partie 110 Ko et la partie elle-même 134 Ko. L'intégration continue ne contrôle pas ce budget.

Les parcours n'utilisent que Chromium. Ni Safari ni Firefox ne sont testés, alors que beaucoup de téléphones utilisent Safari. Aucun audit d'accessibilité, de sécurité ou de charge n'a eu lieu. Les essais à faire à la main sont listés dans le [README](../../README.md#tests-manuels-à-faire).
