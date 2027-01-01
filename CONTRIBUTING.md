# Contribuer à Marquassin

Bienvenue, y compris si c'est ta toute première contribution open source.

## La règle numéro un

On accueille avant de corriger. Aucune question n'est bête, aucune PR n'est trop petite. Si tu bloques, dis-le dans l'issue ou dans la PR.

## Ajouter un jeu

C'est la contribution la plus utile, et elle ne demande pas d'écrire du code. Un jeu est un dossier de fichiers JSON.

1. Dans `src/lib/domains/games/catalog`, copie le dossier d'un jeu qui se compte à peu près pareil. Donne au dossier et à `id` l'identifiant du tien, remets `version` à 1, et retire `video` de `look.json` et `photo.json` s'ils y sont.
2. Dans `sheet.json`, décris les cases, les calculs et la source du décompte : le livret officiel, avec son adresse. Note dans `remarque` ce que tu n'as pas pu vérifier.
3. Dans `examples.json`, mets une partie dont le résultat est connu, si possible l'exemple du livret.
4. Habille le jeu : dans `look.json`, une phrase, un pictogramme et une couleur par ligne ; dans `emblem.json`, un emblème dessiné par toi ; dans `box.json`, les dimensions de la boîte et leur source.
5. Lance `node scripts/check-game.ts <id>`, puis `npm test`.

Si tu corriges un jeu déjà fourni, `npm test` signale que son résultat a changé. Quand c'est voulu, lance `npm run reference`, puis vérifie que seules les lignes de ce jeu ont changé dans `tests/fixtures/score-reference.json`.

Le format est décrit dans le [README](./README.md). Explique le décompte avec tes mots : pas de texte recopié du livret, pas de logo ni d'illustration de l'éditeur.

## Ajouter une fiche photo

Un jeu déjà fourni peut se compter avec une photo si on décrit son matériel dans `photo.json`. Pars de celui de Pixies, puis mesure ta fiche avec `scripts/photo-trial.ts` sur au moins dix photos de vraies parties. L'essai demande ta propre clé Anthropic et coûte un peu d'argent. Donne le résultat dans la PR, sans y joindre les photos : le dépôt n'accepte aucune image d'éditeur.

## Le flow

```sh
git clone https://github.com/<toi>/marquassin.git
cd marquassin
npm install
npm run check && npm test

git checkout -b feat/wingspan
git commit -s -m "feat(jeux): feuille pour Wingspan"
```

## Ce qu'on regarde en review

Les tests passent, et tout comportement nouveau ou corrigé a le sien. Le code se lit et garde le style du fichier voisin. Un changement tient dans une PR. L'interface reste utilisable à 320 px de large, au clavier et avec un lecteur d'écran.

Le titre de la PR suit [Conventional Commits](https://www.conventionalcommits.org/fr/), par exemple `fix(skyjo): le doublement ne compte plus deux fois`. Types acceptés : `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Les PR sont fusionnées en squash et leur titre devient le message du commit.

On laisse des suggestions, jamais des ordres, et rien n'est bloquant sans explication.

## DCO

Signe tes commits avec `git commit -s`. La ligne `Signed-off-by` atteste que tu as le droit de contribuer ce code, selon le [Developer Certificate of Origin](https://developercertificate.org/).

## Sécurité et conduite

Une faille ne s'ouvre pas en issue publique, voir [SECURITY.md](./SECURITY.md). Le [code de conduite](./CODE_OF_CONDUCT.md) s'applique partout dans le projet.
