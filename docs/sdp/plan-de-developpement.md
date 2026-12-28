# Plan de développement

Ce document dit comment Marquassin est développé, livré et maintenu. Les [exigences](./exigences.md) disent ce qu'il doit faire, le [plan de test](./plan-de-test.md) comment on le vérifie. État au 28 décembre 2026.

## Objet

Marquassin compte les points des jeux de société. Il fonctionne dans un navigateur, sans compte et sans réseau après la première visite. Un serveur facultatif synchronise les appareils, relie les joueurs entre proches et tient les classements des groupes.

Le projet livre trois choses : le code source sous licence Apache-2.0, une image Docker publiée sur GitHub, et ces documents. Il ne livre ni application de magasin, ni API publique, ni paquet npm.

## Organisation

Le dépôt appartient à Sploot Labs. Le propriétaire du code est nommé dans `.github/CODEOWNERS`, c'est lui qui accepte ou refuse un changement. Toute personne peut proposer une issue ou une demande de fusion, dans les conditions de [CONTRIBUTING.md](../../CONTRIBUTING.md).

Un automate peut préparer la feuille d'un jeu demandé par une issue, voir [demandes-de-jeux.md](../demandes-de-jeux.md). Son travail passe par les mêmes contrôles que les autres.

## Outils

Il faut Node 24 ou plus récent ; l'intégration continue utilise la version de `.nvmrc`. Tout le reste s'installe avec `npm install`. Le code est en TypeScript, exécuté tel quel par Node côté serveur et construit par Vite côté site.

`npm run dev` suffit pour travailler sur un écran, sans comptes ni mode hors ligne. `npm run build` puis `npm start` donnent le site complet, avec une base SQLite locale.

## Cycle d'un changement

1. Le besoin est décrit dans une issue ou une conception courte. Un changement de structure ou de données demande une conception écrite avant le code.
2. Le travail se fait sur une branche partie de `main`. Un défaut se corrige avec un test qui échoue d'abord.
3. La demande de fusion porte un seul sujet et un titre conforme à Conventional Commits, vérifié par `pr-title.yml`.
4. L'intégration continue contrôle les fichiers générés, les types, les tests unitaires, les parcours et le démarrage de l'image.
5. Après relecture, la demande est fusionnée en un seul commit, qui reprend son titre.

`main` doit toujours pouvoir être publiée. Un chantier long est découpé en livraisons qui tiennent chacune debout.

## Règles de code

Les noms et les commentaires sont en anglais, les textes de l'application et les adresses des pages en français. Les noms des champs enregistrés sont encore en français, voir la suite prévue plus bas.

Le code est rangé par domaine, avec des règles de dépendance décrites dans la [vue d'ensemble](../architecture.md) et vérifiées par `tests/unitaires/architecture.test.ts`. Un changement de ces règles se discute dans la demande de fusion, il ne se glisse pas dans un autre sujet.

Une dépendance s'ajoute seulement si elle évite un code difficile à écrire juste. Dependabot propose les mises à jour. Les actions GitHub sont désignées par leur empreinte et non par leur étiquette.

## Versions et publication

Les versions suivent la forme `majeur.mineur.correctif`. Poser une étiquette `v1.2.3` déclenche `release.yml`, qui construit l'image et la publie sur `ghcr.io/sploot-labs/marquassin` avec sa provenance.

Avant une publication :

- [ ] `main` est verte et sa version est à jour dans `package.json`
- [ ] une étape de base de données ou un format de document changé a été essayé sur une copie de données réelles
- [ ] les documents et la page Confidentialité décrivent toujours ce que fait le site

Le retour en arrière n'est pas prévu après un changement de base : une version ancienne refuse une base plus récente. Un défaut se corrige par une nouvelle version. [integration.md](../integration.md#sauvegarder-et-mettre-à-jour) décrit la sauvegarde à faire avant chaque mise à jour.

## Compatibilité

Un téléphone peut rester des mois sur une ancienne version du site, avec des parties jamais envoyées. Trois règles en découlent. Une étape publiée de la base, du navigateur ou du serveur ne se modifie jamais, on en ajoute une. Un document d'un format ancien doit rester lisible. Un document plus récent que le site est refusé avec un message clair, jamais tronqué.

## Risques

Perdre une partie est le risque le plus grave, car beaucoup d'utilisateurs n'ont aucune copie ailleurs. Il est réduit par la copie de secours posée à chaque saisie, la fusion case par case, l'export, et des parties témoins à l'ancien format dans les tests.

Un décompte faux fait perdre la confiance. Chaque feuille cite sa source et porte un exemple au résultat connu, et les totaux de tous les exemples sont comparés à une référence.

Le projet dépend d'une seule personne pour accepter les changements et publier. Ces documents et l'automatisation des contrôles réduisent ce risque sans le supprimer.

La lecture de photos et l'automate des jeux appellent un service payant. Ils sont éteints par défaut et limités par jour.

Le serveur fonctionne en un seul processus sur une seule base. Il convient à une famille ou à une communauté, et n'a pas subi d'essai de charge.

## Suite prévue

Le code est en cours de rangement pour la diffusion publique, en huit livraisons. Les quatre premières sont écrites : le filet de sécurité, le serveur par domaines, le site par domaines, et le découpage des grands écrans.

Restent un dossier par jeu, puis le passage des données enregistrées à l'anglais, avec un bouton de conversion sur chaque téléphone. C'est la seule livraison visible, et la plus risquée. Viennent ensuite la documentation technique en anglais, puis, soixante jours après la conversion, le retrait de la compatibilité avec l'ancien format.
