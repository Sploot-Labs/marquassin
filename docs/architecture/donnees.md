# Données

Les noms de champs, de tables et de types sont en français dans tout ce qui est enregistré. Ce choix d'origine sera changé en une seule fois, voir les [décisions](./decisions.md).

## Les documents

```mermaid
classDiagram
  class Document {
    id
    partage
    creeLe
    modifieLe
    supprimeLe
  }
  class Joueur {
    nom
    couleur
    symbole
  }
  class FeuillePerso {
    feuille
  }
  class Partie {
    format
    feuille
    participants
    manches
    saisies
    note
    statut
    dates
    journal
    refaire
    position
  }
  Document <|-- Joueur
  Document <|-- FeuillePerso
  Document <|-- Partie
  Partie *-- Feuille : copie
  FeuillePerso *-- Feuille
```

Un document supprimé n'a plus que les champs communs : cette trace apprend la suppression aux autres appareils. Un document jamais partagé est effacé tout de suite, sans trace.

`partage` vaut `appareil`, `compte` ou `groupe`, avec l'identifiant du compte ou du groupe. Côté serveur il devient une portée, par exemple `groupe:3f2a...`, qui décide de qui peut lire et écrire.

## La partie

`feuille` est une copie complète de la feuille du jeu, prise au début. `participants` contient des joueurs, ou des équipes qui listent leurs joueurs.

`saisies` associe à chaque case sa valeur `v` et sa date `t`. Une case effacée garde une entrée, avec `v` à `null` : sans elle, une fusion ferait revenir l'ancienne valeur. `dates` joue le même rôle pour les propriétés simples, comme la note ou le statut.

`journal` et `refaire` contiennent les actions, avec la valeur d'avant et d'après. C'est ce qui permet d'annuler, même après une fermeture. Le journal garde les 300 dernières.

Les totaux ne sont jamais enregistrés. `computeScores` les recalcule à partir des saisies et de la feuille.

## La fusion

Deux copies d'une partie se réunissent case par case, puis propriété par propriété, et la date la plus récente l'emporte. À date égale, on compare le texte JSON des valeurs : ce départage est arbitraire, mais identique partout. L'opération donne le même résultat dans les deux sens et peut être répétée sans effet.

Changer l'ordre des clés d'un document changerait ce départage. Le code qui crée un document garde donc le même ordre.

Pour un joueur ou une feuille personnelle, la copie la plus récente l'emporte en entier. Une suppression l'emporte toujours.

## Dans le navigateur

La base IndexedDB s'appelle `ardoise`, premier nom du site. La renommer ferait disparaître les parties enregistrées. Elle a cinq magasins : `partie`, `joueur`, `feuille`, `reglage` pour les réglages et les curseurs de synchronisation, et `envoi` pour la file des documents à envoyer.

`src/lib/shared/storage/store.ts` décrit la seule porte vers ces données. Le reste du site ignore qu'il s'agit d'IndexedDB.

`localStorage` contient quelques réglages lus avant l'affichage, comme le thème, et les copies de secours des parties sous `secours:<id>`.

## Sur le serveur

La base SQLite est décrite étape par étape dans `server/shared/database.ts`. `PRAGMA user_version` donne la dernière étape appliquée. Les tables se lisent par domaine.

Les comptes occupent `comptes`, `cles` (clés d'accès), `secours`, `sessions`, `defis`, `adresses`, `codes`, `preuves` et `compteurs`. Les groupes occupent `groupes`, `membres`, `invitations` et `liens` (familles reliées).

La synchronisation occupe `documents`, `retraits` et `sequence`. Chaque écriture prend un numéro croissant dans `sequence` : un appareil demande ce qui a changé depuis le dernier numéro qu'il connaît. `retraits` signale qu'un document a quitté une portée.

Les joueurs reliés entre comptes occupent `personnes`, `fiches`, `identifiants`, `proches`, `propositions`, `presences`, `vues` et `souvenirs`. Une personne réunit les fiches d'un même joueur dans plusieurs listes, et `vues` dit quelles parties des autres un compte reçoit.

`photos` et `demandes` comptent l'usage des services facultatifs.

Effacer un compte efface en cascade ce qui en dépend. Les parties laissées dans un groupe y restent, sans auteur.

## Faire évoluer un format

Dans le navigateur et sur le serveur, on ajoute une étape à la fin de `STEPS`, sans toucher aux précédentes. Pour un document, on augmente `MATCH_FORMAT` ou `SHEET_FORMAT` et on ajoute la fonction correspondante dans `src/lib/shared/documents/migrations.ts`. Un document plus récent que le site est refusé avec un message qui invite à mettre à jour.
