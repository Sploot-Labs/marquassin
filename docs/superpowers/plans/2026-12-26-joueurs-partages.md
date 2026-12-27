# Des joueurs reliés entre comptes : plan de réalisation

**Goal:** suivre ses parties d'un compte à l'autre en reliant des joueurs à des personnes.

**Architecture:** `serveur/liens.ts` porte les personnes, les demandes et la visibilité des parties. `api.ts` l'appelle à chaque document reçu et ajoute une portée `recues:<compte>` à la synchronisation. Le client garde l'état des liens rendu par `/synchro`.

**Spec:** `docs/superpowers/specs/2026-12-26-joueurs-partages-design.md`

## Global Constraints

- Dossier `D:\Source\marquassin-partage`, branche `feat/comptes-partage`. Ne rien pousser sans demande.
- Aucune dépendance nouvelle, 100 Ko de JavaScript compressé par page au plus.
- Une partie va chez un autre compte seulement si ce compte y a joué et s'il est relié à l'auteur.
- Les statistiques sortent en chiffres, jamais avec le nom d'un tiers.
- Textes : apostrophe droite, « », ni tiret cadratin, ni point médian, ni gras d'emphase.

## Review Focus

1. Deux Maman déjà partagées chacune de son côté : elles se réunissent sans perdre de partie (tâche 1).
2. « Rejouer » depuis la partie d'un proche : la nouvelle partie est la mienne, avec mes joueurs (tâche 2).
3. Une correction faite hors ligne puis une séparation : la saisie reste sur l'appareil (tâche 2).
4. Le lien ouvert sans compte : on revient à l'invitation après l'inscription (tâche 3).
5. Le lien ouvert par son auteur, ou deux fois : message clair, rien de cassé (tâche 1).

## Tâches

- [x] 1. Serveur. Base (`identifiants`, `personnes`, `fiches`, `proches`, `propositions`, `presences`, `vues`), `liens.ts`, branchement dans `api.ts`, `bilanDe` dans `stats.ts`. Tests : `tests/unitaires/liens.test.ts`.
- [x] 2. Client, données. `app.liens`, `synchro` (parties reçues, retraits, envois), `etat/liens.ts` (traduire une partie vers sa liste, bilans), `rejouerPartie`. Tests unitaires de la traduction.
- [x] 3. Écrans. `lib/liens/Relier.svelte`, `lib/liens/Accepter.svelte`, route `/relier`, page Joueurs, historique, statistiques, page Compte, options de partie. Parcours `tests/e2e/liens.spec.ts`.
- [x] 4. Textes : Confidentialité, README. Suite complète, budgets, captures.
