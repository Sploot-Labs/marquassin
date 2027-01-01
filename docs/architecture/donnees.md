# Données

Les noms de champs, de tables et de types sont en anglais dans tout ce qui est enregistré. Ils étaient en français au format 1, voir [plus bas](#le-format-1-en-français).

## Les documents

```mermaid
classDiagram
  class Document {
    id
    share
    createdAt
    updatedAt
    deletedAt
  }
  class Player {
    name
    color
    symbol
  }
  class CustomSheet {
    sheet
  }
  class Match {
    format
    sheet
    participants
    rounds
    entries
    note
    status
    dates
    log
    redo
    position
  }
  Document <|-- Player
  Document <|-- CustomSheet
  Document <|-- Match
  Match *-- Sheet : copie
  CustomSheet *-- Sheet
```

Un document supprimé n'a plus que les champs communs : cette trace apprend la suppression aux autres appareils. Un document jamais partagé est effacé tout de suite, sans trace.

`share` vaut `device`, `account` ou `group`, avec l'identifiant du compte ou du groupe. Côté serveur il devient une portée, par exemple `group:3f2a...`, qui décide de qui peut lire et écrire.

## La partie

`sheet` est une copie complète de la feuille du jeu, prise au début. `participants` contient des joueurs, ou des équipes qui listent leurs joueurs.

`entries` associe à chaque case sa valeur `v` et sa date `t`. Une case effacée garde une entrée, avec `v` à `null` : sans elle, une fusion ferait revenir l'ancienne valeur. `dates` joue le même rôle pour les propriétés simples, comme la note ou le statut.

`log` et `redo` contiennent les actions, avec la valeur d'avant et d'après. C'est ce qui permet d'annuler, même après une fermeture. Le journal garde les 300 dernières.

Les totaux ne sont jamais enregistrés. `computeScores` les recalcule à partir des saisies et de la feuille.

## La fusion

Deux copies d'une partie se réunissent case par case, puis propriété par propriété, et la date la plus récente l'emporte. À date égale, on compare le texte JSON des valeurs : ce départage est arbitraire, mais identique partout. L'opération donne le même résultat dans les deux sens et peut être répétée sans effet.

Changer l'ordre des clés d'un document changerait ce départage. Le code qui crée un document garde donc le même ordre.

Pour un joueur ou une feuille personnelle, la copie la plus récente l'emporte en entier. Une suppression l'emporte toujours.

## Dans le navigateur

La base IndexedDB s'appelle `marquassin`. Elle a cinq magasins : `match`, `player`, `sheet`, `setting` pour les réglages et les curseurs de synchronisation, et `outgoing` pour la file des documents à envoyer.

`src/lib/shared/storage/store.ts` décrit la seule porte vers ces données. Le reste du site ignore qu'il s'agit d'IndexedDB.

`localStorage` contient quelques réglages lus avant l'affichage, comme le thème, et les copies de secours des parties sous `draft:<id>`.

## Sur le serveur

La base SQLite est décrite étape par étape dans `server/shared/database.ts`. `PRAGMA user_version` donne la dernière étape appliquée. Les tables se lisent par domaine.

Les comptes occupent `accounts`, `passkeys`, `recovery_codes`, `sessions`, `challenges`, `addresses`, `codes`, `proofs` et `counters`. Les groupes occupent `groups`, `members`, `invitations` et `group_links` (familles reliées).

La synchronisation occupe `documents`, `withdrawals` et `sequence`. Chaque écriture prend un numéro croissant dans `sequence` : un appareil demande ce qui a changé depuis le dernier numéro qu'il connaît. `withdrawals` signale qu'un document a quitté une portée.

Les joueurs reliés entre comptes occupent `people`, `cards`, `identifiers`, `relatives`, `proposals`, `presences`, `views` et `memories`. Une personne réunit les fiches d'un même joueur dans plusieurs listes, et `views` dit quelles parties des autres un compte reçoit.

`photos` et `game_requests` comptent l'usage des services facultatifs.

Effacer un compte efface en cascade ce qui en dépend. Les parties laissées dans un groupe y restent, sans auteur.

## Faire évoluer un format

Dans le navigateur et sur le serveur, on ajoute une étape à la fin de `STEPS`, sans toucher aux précédentes. Pour un document, on augmente `MATCH_FORMAT` ou `SHEET_FORMAT` et on ajoute la fonction correspondante dans `src/lib/shared/documents/migrations.ts`. Un document plus récent que le site est refusé avec un message qui invite à mettre à jour.

## Le format 1, en français

Les noms des deux formats sont dans une seule table, `src/lib/shared/documents/names.ts`, lue dans les deux sens par `convert.ts`. Ce convertisseur reste pour toujours : un vieux fichier d'export doit encore s'ouvrir. L'ordre des clés ne change pas, pour que le départage d'une fusion donne le même résultat avant et après. Chaque document est converti puis reconverti, et n'est accepté que si l'on retrouve l'original.

Sur un appareil, l'ancienne base s'appelle `ardoise`. `src/lib/legacy` la reconnaît sans la créer, montre un bouton, puis écrit tout dans la nouvelle base en une seule transaction. L'ancienne n'est pas effacée : elle sert si l'on revient au site précédent, et garde les documents impossibles à convertir. La préférence `conversion` dit ce qui a été fait. Les copies de secours laissées par un onglet resté sur l'ancien site sont reprises à chaque démarrage.

Sur le serveur, l'étape 7 convertit la base au démarrage. Elle est d'abord copiée et vérifiée dans `marquassin.db.format-1`, gardée 7 jours. Si la copie échoue, le serveur ne démarre pas et la base reste intacte. Un document impossible à convertir va dans la table `unconverted`.

Tout ce qui parle à l'ancien site est dans `server/legacy` et `src/lib/legacy`, pour pouvoir être supprimé d'un coup.
