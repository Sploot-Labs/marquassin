# Ardoise

Feuilles de score pour jeux de société. On choisit un jeu, on choisit les joueurs, on compte. Le site fonctionne sans compte et sans réseau après la première visite. Un compte facultatif synchronise les appareils et ouvre les classements en famille.

## Démarrer

Il faut Node 24 ou plus récent (développé avec Node 26).

```sh
npm install
npm run build
npm start        # http://localhost:4173, site et comptes
npm run dev      # développement, sans comptes ni mode hors ligne
```

Les contrôles se lancent ainsi, après `npm run build` pour les deux derniers :

```sh
npm run check    # types
npm test         # calcul, stockage, fusion, serveur
npx playwright install chromium   # une seule fois
npm run e2e      # parcours à 360 et 1280 px, axe, clavier, hors ligne
npm run perf     # budgets de performance
```

Sous Windows, `npm run e2e` demande le `sh` fourni avec Git. Sans lui, `npx playwright test` lance les mêmes tests, plus lentement.

## Ajouter un jeu

Un jeu est un fichier JSON dans `src/lib/jeux`, jamais du code. Partez d'un jeu proche, puis ajoutez dans `tests/unitaires/exemples`, sous le même nom de fichier, au moins une partie dont le résultat est connu, si possible l'exemple du livret. La commande `npm run jeux` régénère le catalogue. Elle refuse un fichier invalide, sans source ou sans exemple.

Une feuille décrit ses champs (`nombre`, `compteur`, `cases`, `case`, `choix`), des calculs intermédiaires, puis le score. Les formules sont des arbres d'opérations prises dans une liste fermée : somme, produit, minimum, maximum, division entière, condition, table de points, comparaison avec les autres joueurs. Rien n'est évalué comme du code. Une case vide n'est pas un zéro. Changer une feuille impose d'augmenter `version` : une partie commencée garde celle de son début.

Quand une victoire ne dépend pas des points (finale gagnée, suprématie militaire), `victoires` la désigne : elle passe devant le total et clôt la partie. `node outils/verifier-jeu.ts <id>` contrôle un jeu seul.

Le créateur du site produit exactement ce format, sans `victoires`.

## Ambiances

Chaque feuille peut citer une ambiance, décrite dans `src/lib/ambiances.json` : couleurs claires et sombres, motif de fond, paysage au pied de l'écran et police des titres. Il y en a treize : `table`, `sous-bois`, `mosaique`, `salon`, `haute-mer`, `antiquite`, `nuit-etoilee`, `prairie`, `jungle`, `fete`, `rails`, `metropole` et `galaxie`. Elles sont proposées aussi dans le créateur de feuilles.

À l'intérieur d'une ambiance, `src/lib/univers.json` donne à chaque jeu son emblème, ses deux couleurs et, sous `visuel`, les couleurs relevées sur sa boîte. Avec un visuel, la bibliothèque montre la boîte du jeu (`-couverture.webp`, illustration et logo réunis), l'écran de lancement montre le vrai logo sur l'illustration du jeu, et les pages prennent ses couleurs. Un jeu qui n'y figure pas garde le symbole de sa feuille. `npm run jeux` écrit la feuille de style et les emblèmes, et refuse un contraste inférieur à 4,5 pour le texte ou à 3 pour les contours.

Les logos et les illustrations de `src/visuels` appartiennent aux éditeurs des jeux. L'origine et les réserves de chaque image sont dans `src/visuels/sources.json`. Ils conviennent à un usage privé : avant une mise en ligne publique, il faut l'accord des éditeurs, ou retirer les clés `visuel` et le dossier d'images. Le site dessine alors ses emblèmes. La photo du labyrinthe est d'Alexander Hermes (Wikimedia Commons, CC BY-SA 3.0), créditée sur l'écran de lancement.

Pour changer un visuel, `python -I outils/visuels.py <dossier>` lit un sous-dossier par jeu (`logo.png`, `fond.jpg`, `fiche.json`) et écrit les images réduites. Sans dossier, il refait seulement les couvertures. Il demande Pillow. Lancez ensuite `npm run jeux`. Les vignettes sont gardées dès la première visite pour le hors ligne, les couvertures, les logos et les illustrations dès qu'ils ont été affichés.

Les polices des titres sont libres, leurs licences sont dans `src/polices`. Les fonds disparaissent à l'impression et quand l'appareil demande un contraste renforcé.

## Présentation de chaque jeu

`src/lib/presentations.json` habille l'écran de partie sans toucher au décompte : une phrase au-dessus du tableau, un pictogramme et une couleur par ligne, la règle propre à chaque manche, et les nombres en tuiles (`colonnes`) quand il y en a beaucoup. Les pictogrammes sont dans `src/lib/composants/Picto.svelte`, les couleurs permises dans `src/app.css`. Un jeu sans présentation, comme une feuille créée par l'utilisateur, garde l'affichage simple. Un test vérifie que chaque ligne de chaque jeu fourni est habillée.

## Feuilles imprimées

L'écran « Imprimer » propose une feuille vierge à la taille de la boîte du jeu. Les dimensions extérieures sont dans `src/lib/boites.json`, avec leur source ; `sur: false` signale celles à mesurer soi-même, et l'écran permet de les corriger. `src/lib/impression.ts` retire l'épaisseur des parois, puis cherche la feuille la plus simple à préparer : à plat plutôt que pliée, une page A4 entière plutôt qu'une découpe, plusieurs exemplaires par page quand il faut couper.

Après `npm run build`, `node outils/pdf.ts feuilles-pdf` écrit un PDF par jeu et signale tout texte qui sort de sa feuille. Imprimez à 100 %, sans « ajuster à la page ».

## Jeux fournis

Le décompte a été vérifié dans les livrets, dont l'adresse figure dans chaque fichier et sous « À savoir sur ce décompte ».

- Pixies (Bombyx), avec l'exemple du livret en test.
- Skyjo (Magilano). Le livret lu est une copie hébergée par une boutique. Le nombre de joueurs vient d'une fiche de ludothèque.
- Yahtzee (Hasbro). Les versions anglaise et française divergent sur le bonus (plus de 63, ou 63 et plus) : 63 et plus est retenu. Le maximum de 10 joueurs est un choix du site.
- Skull King (Grandpa Beck's Games), décompte classique.
- 7 Wonders, première édition et édition de 2020, 7 Wonders Duel, 7 Wonders Architects.
- Trois feuilles libres : le plus haut gagne, le plus bas gagne, par équipes.

Avec décompte aussi : 1754 La Conquête, 6 qui prend !, Abyss (Kraken et Leviathan compris), Agricola, Akropolis (Athena comprise), Ark Nova, Brass Birmingham, Carcassonne (Ponts, forteresses et bazars compris), Celestia, Challengers!, Collect!, Colorado, Concept, Courtisans, Destins, Dinosaur Island Rawr 'n Write, Dinosaur World, Dog Park, Dune Imperium, Dune Imperium Insurrection, Esquissé ?, La Guerre de l'Anneau (deuxième édition), Hanabi, Harmonies (Crescendo compris), Imperial Steam, Les Hauts Fourneaux, Love Letter, Piña Coladice, Rummikub, Sabika, Salade 2 points, Small World, Small World of Warcraft, Space Aztecs, Sub Terra, Sub Terra II, Suburbia, Symbiose, Terraforming Mars, That's Not a Hat, Twilight Imperium (quatrième édition), UNO, Verdant et le labyrinthe en bois.

Sans points, une feuille simple compte les victoires ou les missions réussies : Black Stories, Bomb Busters, Caesar!, Gloomhaven, Jenga, Kronologic, Lucioles, Mr. Jack, Not Alone, Orages d'acier, Pandemic Legacy saison 1, Quoridor, Revolver Noir, Risk Star Wars, Sky Team, Stacking Chairs, Star Wars Rebellion, Star Wars Villainous et Wonder Book.

Les réserves sont écrites dans la `remarque` de chaque source. Les plus importantes :

- Destins : la notice française ancienne est introuvable, la feuille suit les règles américaines de 1977 et 1991.
- Agricola : le barème vient de l'annexe polonaise de la même édition, l'annexe française étant introuvable.
- That's Not a Hat (livret de l'édition Pop Culture), Stacking Chairs et le labyrinthe en bois suivent la règle d'un jeu voisin.
- Rummikub : notice Lemada, pas la notice Parker. Le joker y vaut 25 en français et 30 en anglais.
- Sabika, Colorado, Collect!, Verdant, Dog Park et Suburbia ont été lus en anglais : les termes de la boîte française peuvent différer.
- Lucioles : le livret public ne dit pas ce que devient un chapitre raté.

- Sub Terra II, Gloomhaven, Star Wars Rebellion et Twilight Imperium ont été lus en anglais, faute de livret français en ligne.
- Dune Imperium Insurrection : le mode à six en équipes n'est pas calculé.

Les dix premiers jeux du classement général de BoardGameGeek, relevé le 25 décembre 2026, sont tous fournis.

Les livrets de Skyjo, Yahtzee et Skull King ne disent rien des égalités : la victoire y est partagée.

## Mettre en ligne

Le serveur est un seul programme Node, avec une base SQLite dans un fichier. Les clés d'accès exigent HTTPS, donc placez-le derrière un mandataire qui gère le certificat.

```sh
docker build -t ardoise .
docker run -d -p 8080:8080 -v ardoise:/donnees \
  -e ORIGINE=https://scores.exemple.fr -e MANDATAIRE=1 ardoise
```

`ORIGINE` est l'adresse publique exacte. La changer plus tard rend les clés d'accès inutilisables, seuls les codes de secours ouvriront encore les comptes. `MANDATAIRE=1` lit l'adresse du visiteur transmise par le mandataire : à n'activer que si le serveur n'est pas joignable directement. `PORT`, `BASE_DONNEES`, `SITE` et `SOUS_DOSSIER` (par exemple `/scores`) règlent le reste.

Sauvegardez la base avec `sqlite3 ardoise.db ".backup copie.db"`, pas en copiant le fichier pendant que le serveur tourne.

### Avec GitHub

`.github/workflows/livraison.yml` vérifie chaque envoi : types, calculs, puis parcours et accessibilité dans Chromium. Sur `main`, il construit ensuite l'image Docker, l'essaie et l'envoie au registre du dépôt (`ghcr.io`). Gardez le dépôt et l'image privés tant que les visuels des éditeurs s'y trouvent. Les mesures de `npm run perf` restent à lancer à la main, elles varient trop sur des machines partagées.

La dernière étape met à jour un serveur par SSH. Elle ne fait rien tant que la variable `SERVEUR` n'existe pas. Il faut un serveur Linux avec Docker Compose, les ports 80 et 443 ouverts et un nom de domaine qui pointe dessus :

1. Sur le serveur, créez un dossier `ardoise` chez un utilisateur qui a le droit d'utiliser Docker, et copiez-y `deploiement/env.exemple` sous le nom `.env`, avec votre adresse.
2. Créez une clé réservée à cet usage (`ssh-keygen -t ed25519 -f cle-ardoise -N ""`) et ajoutez `cle-ardoise.pub` au fichier `~/.ssh/authorized_keys` du serveur.
3. Dans les réglages du dépôt, sous Secrets and variables puis Actions, ajoutez les variables `SERVEUR` et `UTILISATEUR` (et `DOSSIER` si ce n'est pas `ardoise`), puis les secrets `CLE_SSH` (la clé privée) et `EMPREINTE_SSH` (le résultat de `ssh-keyscan votre-serveur`, à comparer avec l'empreinte affichée par l'hébergeur).
4. Relancez Livraison depuis l'onglet Actions.

Caddy obtient le certificat HTTPS. Avant chaque mise à jour, la base est copiée dans `/donnees/copies` (les dix dernières), et si la nouvelle version ne démarre pas, la précédente revient. Ces copies restent sur le même disque : gardez-en aussi une ailleurs.

### Sans serveur

Le dossier `build` peut aussi être déposé seul sur un hébergement statique. Tout fonctionne alors, sauf les comptes et les groupes.

## Organisation

`src/lib/moteur` contient des fonctions pures : calcul, partie, fusion, migrations, statistiques. `src/lib/stockage` est la seule partie qui connaît IndexedDB. `src/lib/etat` relie le tout à l'écran et à la synchronisation. `serveur` réutilise le moteur pour valider, fusionner et classer.

Quelques choix à connaître. Chaque case porte sa date : quand deux appareils ont marqué hors ligne, les cases se réunissent, et la dernière saisie l'emporte si c'est la même. L'autre valeur reste dans le journal de la partie. Une nouvelle version du site attend que l'on quitte la partie. Un fichier importé est limité à 20 Mo, validé champ par champ et affiché comme du texte.

Les dépendances livrées sont Svelte, Valibot (validation des fichiers importés et des envois au serveur) et SimpleWebAuthn (clés d'accès, chargé seulement sur la page Compte). Les polices Sansita et Atkinson Hyperlegible Next sont servies par le site, leurs licences sont dans `src/polices`.

## Mesures

Relevé du 25 décembre 2026 avec `npm run perf` : Chromium sur un ordinateur, processeur ralenti quatre fois, réseau à 1,6 Mbit/s et 150 ms, serveur local. Ce n'est pas un vrai téléphone.

Le plus grand élément s'affiche en 2,1 s sur l'accueil, en 2,3 s sur le lancement d'un jeu illustré et en 1,6 s sur les statistiques (budget 2,5 s). L'interaction la plus lente d'une partie de Yahtzee à 8 joueurs prend 80 ms (budget 200 ms). Aucun décalage de page n'a été relevé (budget 0,1). Une page charge 75 Ko de JavaScript compressé (budget 100 Ko).

## Ce qui n'a pas été vérifié

Aucun audit d'accessibilité n'a eu lieu, et la page Accessibilité du site le dit. Les tests automatiques n'ont utilisé que Chromium, donc ni Safari ni Firefox. Les clés d'accès ont été essayées avec une clé simulée. Le serveur n'a pas subi d'audit de sécurité ni d'essai de charge. L'impression a été contrôlée en PDF, pas sur papier. La lecture d'une photo de table n'existe pas encore : seul le format des saisies la prévoit.

## Tests manuels à faire

- [ ] NVDA avec Firefox et Chrome : créer une partie de Pixies, saisir, corriger depuis le tableau, vérifier que les totaux sont annoncés sans excès.
- [ ] VoiceOver sur iPhone : même parcours, puis la feuille d'options et le changement de manche.
- [ ] TalkBack sur Android : même parcours.
- [ ] iPhone et Android d'entrée de gamme : usage à une main, faible lumière, texte agrandi dans les réglages du téléphone.
- [ ] Installation sur l'écran d'accueil, puis usage en mode avion.
- [ ] Écran maintenu allumé pendant une partie.
- [ ] Clé d'accès réelle : création, connexion depuis un second appareil, code de secours.
- [ ] Impression sur papier : A4, A5, une partie finie, et une feuille à la taille d'une boîte, coupée puis rangée dedans.
- [ ] Contraste élevé de Windows.
- [ ] Une vraie soirée à 4 joueurs ou plus, avec le téléphone qui circule.
