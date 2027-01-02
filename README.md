<div align="center">

<img src="static/icone.svg" width="112" alt="" />

# Marquassin

### Il marque les points, vous jouez.

[![CI](https://github.com/Sploot-Labs/marquassin/actions/workflows/ci.yml/badge.svg)](https://github.com/Sploot-Labs/marquassin/actions/workflows/ci.yml)
[![Licence Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-3F7D57?style=flat-square)](./LICENSE)

</div>

Feuilles de score open source pour jeux de société. On choisit un jeu, on choisit les joueurs, on compte. Le site fonctionne sans compte et sans réseau après la première visite. Un compte facultatif synchronise les appareils, relie vos joueurs aux comptes de vos proches pour que chacun retrouve ses parties, et ouvre les classements en famille.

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

Un jeu est un dossier de fichiers JSON dans `src/lib/domains/games/catalog`, jamais du code. Son nom est l'identifiant du jeu. `sheet.json` est la feuille et son décompte, `examples.json` contient au moins une partie dont le résultat est connu, si possible l'exemple du livret. `look.json` habille l'écran, `emblem.json` donne l'emblème et les couleurs, `box.json` les dimensions de la boîte. `photo.json` est facultatif. Ajouter un jeu ne touche rien d'autre.

La commande `npm run games` vérifie ces dossiers et écrit dans `src/lib/generated` le catalogue, les couleurs et les emblèmes, que Git ne suit pas. Elle se lance seule avant le développement, les contrôles, les tests et la construction. Elle refuse un fichier manquant, inconnu ou invalide.

Une feuille décrit ses champs (`nombre`, `compteur`, `cases`, `case`, `choix`), des calculs intermédiaires, puis le score. Les formules sont des arbres d'opérations prises dans une liste fermée : somme, produit, minimum, maximum, division entière, condition, table de points, comparaison avec les autres joueurs. Rien n'est évalué comme du code. Une case vide n'est pas un zéro. Un calcul dont l'identifiant commence par `interne-` sert au score sans être affiché. Changer une feuille impose d'augmenter `version` : une partie commencée garde celle de son début.

Quand une victoire ne dépend pas des points (finale gagnée, suprématie militaire), `victoires` la désigne : elle passe devant le total et clôt la partie. `node scripts/check-game.ts <id>` contrôle un jeu seul.

Le créateur du site produit exactement ce format, sans `victoires`.

## Ambiances

Chaque feuille peut citer une ambiance, décrite dans `src/lib/domains/games/themes.json` : couleurs claires et sombres, motif de fond, paysage au pied de l'écran et police des titres. Il y en a treize : `table`, `sous-bois`, `mosaique`, `salon`, `haute-mer`, `antiquite`, `nuit-etoilee`, `prairie`, `jungle`, `fete`, `rails`, `metropole` et `galaxie`. Elles sont proposées aussi dans le créateur de feuilles.

À l'intérieur d'une ambiance, le fichier `emblem.json` d'un jeu donne son emblème, ses deux couleurs et, sous `boite`, trois couleurs accordées à sa boîte. Une feuille créée par l'utilisateur garde son symbole. `npm run games` écrit la feuille de style et les emblèmes, et refuse un contraste inférieur à 4,5 pour le texte ou à 3 pour les contours.

Le dépôt et l'image Docker ne contiennent aucune image d'éditeur, et n'en accepteront pas : chaque jeu y porte un emblème original.

### Images des éditeurs

Le serveur peut montrer votre propre pack de logos et d'illustrations. Donnez-lui son dossier dans `VISUALS` ; par défaut il lit `visuels`, à la racine, que Git ignore. Sans pack, rien ne change. Le serveur en lit `visuels.js` et les images `.webp`, et refuse le reste. `python -I scripts/artwork.py <dossier>` le fabrique à partir d'un sous-dossier par jeu (`logo.png`, `fond.jpg`, `fiche.json`), avec Pillow, puis `npm run games` écrit `visuels.js`.

Ces images appartiennent aux éditeurs. Avant de les montrer sur un site ouvert au public, demandez leur accord.

Les polices des titres sont libres, leurs licences sont dans `src/polices`. Les fonds disparaissent à l'impression et quand l'appareil demande un contraste renforcé.

## Présentation de chaque jeu

`look.json` habille l'écran de partie sans toucher au décompte : une phrase au-dessus du tableau, un pictogramme et une couleur par ligne, la règle propre à chaque manche, et les nombres en tuiles (`columns`) quand il y en a beaucoup. Les pictogrammes sont dans `src/lib/domains/games/components/Pictogram.svelte`, les couleurs permises dans `src/app.css`. Un jeu sans présentation, comme une feuille créée par l'utilisateur, garde l'affichage simple. Un test vérifie que chaque ligne de chaque jeu fourni est habillée.

## Règles en vidéo

L'écran de préparation d'un jeu et les options d'une partie proposent un lien vers YouTube, sans lecteur intégré. Dans `look.json`, `video` désigne la vidéo choisie : `"video": "<les 11 caractères après v=>"`. Sans vidéo choisie, le lien lance une recherche avec le nom du jeu. Avant d'en ajouter une, vérifiez la langue parlée (YouTube traduit les titres), l'édition du jeu et qu'elle explique bien les règles. Les feuilles libres ou créées par l'utilisateur n'ont pas de lien.

## Tirer au sort

Deux tirages, sans compte et sans réseau. Depuis l'accueil, `/tirage` désigne un premier joueur ou forme des groupes avec les doigts posés sur l'écran, ou d'après le nombre de joueurs s'il n'est pas tactile. Dans « Qui joue ? », le bouton « Qui commence ? » lance une course de sangliers aux couleurs des joueurs, et le gagnant passe en tête du tour. Une partie relancée saute cet écran : le même bouton est dans la barre du bas de la feuille, jusqu'à la première action.

Le résultat est tiré avant l'animation, dans `src/lib/domains/draw/model/draw.ts`. Les dessins sont dans `src/lib/domains/draw/services`. Quand l'appareil demande moins d'animations, le résultat de la course s'affiche directement.

## Lecture d'une photo

Pour les jeux qui ont un fichier `photo.json`, Claude peut lire la photo d'une aire de jeu et proposer les valeurs d'une manche, avec le détail de ce qu'il a compté. Rien n'est enregistré sans validation. Pixies est le premier jeu concerné. La fonction demande le serveur, un compte autorisé et une clé Anthropic, voir « Mettre en ligne ».

Cette fiche ne contient pas de code : `consigne` dit au joueur quoi photographier, `contexte` décrit le matériel, les règles et les pièges, et `champs` dit, pour chaque ligne, ce qu'est un élément et sa valeur. L'application additionne les éléments, puis le site calcule le score. Seules les lignes `nombre`, `compteur` et `cases` se lisent. `npm run games` refuse une fiche qui ne suit pas sa feuille. Modifier une fiche ne change pas la `version` de la feuille.

Pour mesurer une fiche, rangez des photos JPEG de 2576 pixels au plus dans un dossier, par exemple `essais-photo`, que Git ignore, avec un fichier `attendu.json` :

```json
{ "01.jpg": { "cartes": [1, 5, 7, 8], "spirales": 15, "croix": 4, "zone": 4 } }
```

Puis lancez `node --env-file=.env scripts/photo-trial.ts pixies essais-photo`, avec `ANTHROPIC_API_KEY` dans `.env`. Chaque photo est envoyée à Anthropic et facturée.

## Feuilles imprimées

L'écran « Imprimer » propose une feuille vierge à la taille de la boîte du jeu. Les dimensions extérieures sont dans `box.json`, avec leur source ; `sur: false` signale celles à mesurer soi-même, et l'écran permet de les corriger. `src/lib/domains/print/model/layout.ts` retire l'épaisseur des parois, puis cherche la feuille la plus simple à préparer : à plat plutôt que pliée, une page A4 entière plutôt qu'une découpe, plusieurs exemplaires par page quand il faut couper.

Après `npm run build`, `node scripts/pdf.ts feuilles-pdf` écrit un PDF par jeu et signale tout texte qui sort de sa feuille. Imprimez à 100 %, sans « ajuster à la page ».

## Jeux fournis

Le décompte a été vérifié dans les livrets, dont l'adresse figure dans chaque fichier et sous « À savoir sur ce décompte ».

- Pixies (Bombyx), avec l'exemple du livret en test.
- Skyjo (Magilano). Le livret lu est une copie hébergée par une boutique. Le nombre de joueurs vient d'une fiche de ludothèque.
- Yahtzee (Hasbro). Les versions anglaise et française divergent sur le bonus (plus de 63, ou 63 et plus) : 63 et plus est retenu. Le maximum de 10 joueurs est un choix du site.
- Skull King (Grandpa Beck's Games), décompte classique.
- 7 Wonders, première édition et édition de 2020, 7 Wonders Duel, 7 Wonders Architects.
- Tarot à trois, quatre ou cinq, selon le règlement de la fédération. Le preneur remplit la donne, l'application répartit les points.
- Scrabble classique, tour par tour, lettres restantes comprises. Pas de duplicate.
- Rami : faute de livret, la feuille suit un site de règles, avec 100 points pour qui n'a rien posé et 200 après un rami sec.
- Belote classique, sans coinche. Faute de livret, la feuille suit un site de règles recoupé avec un autre : 1000 points, et litige à égalité.
- Trois feuilles libres : le plus haut gagne, le plus bas gagne, par équipes. Leurs couvertures, dessinées pour Marquassin, sont dans `static/couvertures`.

Avec décompte aussi : 1754 La Conquête, 6 qui prend !, Abyss (Kraken et Leviathan compris), Agricola, Akropolis (Athena comprise), Ark Nova, Athlètes de Compète, Les Aventuriers du Rail Europe, Azul, Brass Birmingham, Carcassonne (Ponts, forteresses et bazars compris), Catan, Celestia, Challengers!, Collect!, Colorado, Concept, Courtisans, Destins, Dinosaur Island Rawr 'n Write, Dinosaur World, Dog Park, Dune Imperium, Dune Imperium Insurrection, Esquissé ?, La Guerre de l'Anneau (deuxième édition), Hanabi, Harmonies (Crescendo compris), Les Hauts Fourneaux, Hitster, Imperial Steam, L'Imposteur, Love Letter, La Main du Roi, Mito, Monopoly, Monopoly Pokémon, Mouton Mouton, Otys, La Petite Mort, Piña Coladice, Rummikub, Sabika, Salade 2 points, Small World, Small World of Warcraft, Space Aztecs, Sub Terra, Sub Terra II, Suburbia, Symbiose, Terraforming Mars, Texas Hold'em, That's Not a Hat, The Mind, Twilight Imperium (quatrième édition), UNO, Verdant, Wyrmspan et le labyrinthe en bois.

Sans points, une feuille simple compte les victoires ou les missions réussies : Andor, Attention chat méchant !, BANG!, Black Stories, Bomb Busters, Caesar!, Dobble, Exploding Kittens, Flow, Gloomhaven, Jenga, Kronologic, Loup-Garou pour une nuit, Les Loups-Garous de Thiercelieux, Lucioles, Mr. Jack, Not Alone, Orages d'acier, Pandemic Legacy saison 1, Potion ou Poison, Quoridor, Revolver Noir, Risk Star Wars, Sky Team, Soupçons, Stacking Chairs, Star Wars Rebellion, Star Wars Villainous, Unlock! et Wonder Book.

Les réserves sont écrites dans la `remarque` de chaque source. Les plus importantes :

- Destins : la notice française ancienne est introuvable, la feuille suit les règles américaines de 1977 et 1991.
- Agricola : le barème vient de l'annexe polonaise de la même édition, l'annexe française étant introuvable.
- That's Not a Hat (livret de l'édition Pop Culture), Stacking Chairs et le labyrinthe en bois suivent la règle d'un jeu voisin.
- Rummikub : notice Lemada, pas la notice Parker. Le joker y vaut 25 en français et 30 en anglais.
- Sabika, Colorado, Collect!, Verdant, Dog Park et Suburbia ont été lus en anglais : les termes de la boîte française peuvent différer.
- Attention chat méchant ! : livret introuvable, la feuille suit le but annoncé par les librairies.
- Athlètes de Compète, Hitster et Soupçons : livret français non lu, la règle vient d'un site tiers ou de la page de l'éditeur.
- Andor, La Main du Roi, Otys et, pour ses valeurs, Wyrmspan ont été lus en anglais.
- Monopoly : le compte de la fortune vient d'une ancienne règle française. Le livret de Monopoly Pokémon ne prévoit que la faillite.
- Texas Hold'em : le solde de jetons de la soirée est un choix du site.
- Les Loups-Garous de Thiercelieux : la boîte va jusqu'à 28, la feuille s'arrête à 20.
- Lucioles : le livret public ne dit pas ce que devient un chapitre raté.

- Sub Terra II, Gloomhaven, Star Wars Rebellion et Twilight Imperium ont été lus en anglais, faute de livret français en ligne.
- Dune Imperium Insurrection : le mode à six en équipes n'est pas calculé.

Les dix premiers jeux du classement général de BoardGameGeek, relevé le 25 décembre 2026, sont tous fournis.

Les livrets de Skyjo, Yahtzee et Skull King ne disent rien des égalités : la victoire y est partagée.

## Mettre en ligne

Le serveur est un seul programme Node, avec une base SQLite dans un fichier. Les clés d'accès exigent HTTPS, donc placez-le derrière un mandataire qui gère le certificat.

Le dossier `deploy` contient un exemple complet avec Caddy, qui obtient le certificat. Copiez-le sur le serveur, renommez `env.example` en `.env`, renseignez l'adresse et la version, puis lancez `docker compose up -d`.

`ORIGIN` est l'adresse publique exacte, sans chemin ni barre finale : le serveur refuse de démarrer sinon. La changer plus tard rend les clés d'accès inutilisables, seuls les codes de secours ouvriront encore les comptes. `TRUST_PROXY=1` lit l'adresse du visiteur transmise par le mandataire : à n'activer que si le serveur n'est pas joignable directement. `PORT`, `DATABASE`, `VISUALS`, `SITE` et `SUBFOLDER` (par exemple `/scores`) règlent le reste. `/api/status` répond quand le serveur est prêt.

L'entrée par e-mail est facultative. Elle envoie un code à 6 chiffres par [Brevo](https://www.brevo.com/fr/). `BREVO_KEY` est la clé d'API et `MAIL_FROM` l'expéditeur, par exemple `Marquassin <contact@exemple.fr>` : les deux, ou aucune. `MAIL_LIMIT` borne les codes par jour pour tout le site, 250 par défaut. Dans Brevo, authentifiez votre domaine (DKIM et DMARC, sans retirer le SPF en place) et coupez le suivi des ouvertures et des clics. Sans ces variables, on entre avec une clé d'accès ou un code de secours. Si vous coupez l'envoi plus tard, les comptes qui n'ont qu'une adresse ne s'ouvrent plus.

Gardez une copie de la base avant chaque mise à jour : une ancienne version du serveur refuse une base plus récente.

En développement, `MAIL_LOCAL=http://localhost:8026` envoie les codes à une boîte [Mailpit](https://mailpit.axllent.org) locale, par son API. Le serveur refuse ce réglage sur une adresse https.

Trois variables facultatives ouvrent la lecture des photos. `ANTHROPIC_API_KEY` est votre clé : sans elle, la fonction est éteinte. `PHOTO_ACCOUNTS` liste les comptes autorisés, séparés par des virgules ; une fois la clé en place, chacun trouve son identifiant sur la page Compte. `PHOTO_LIMIT` borne les photos par jour et par compte, 50 par défaut. L'inscription est ouverte à tous, mais un compte absent de la liste ne dépense rien. Fixez tout de même un plafond de dépense dans la console Anthropic.

`REQUESTS_TOKEN` ouvre la page « Demander un jeu » : c'est un jeton GitHub qui n'a que le droit d'écrire des issues dans `REQUESTS_REPOSITORY`, par défaut `Sploot-Labs/marquassin`. Sans lui, la page renvoie vers GitHub. `REQUESTS_LIMIT` borne les demandes par jour pour tout le site, 10 par défaut. La suite est décrite dans [docs/demandes-de-jeux.md](./docs/demandes-de-jeux.md).

Toutes les heures, le serveur écrit à côté de la base une copie saine, `marquassin.db.copy`. C'est elle qu'il faut sauvegarder et restaurer, pas `marquassin.db`, qui peut être en cours d'écriture.

Pousser une étiquette `vX.Y.Z` publie l'image `ghcr.io/sploot-labs/marquassin:X.Y.Z`.

### Sans serveur

Le dossier `build` peut aussi être déposé seul sur un hébergement statique. Tout fonctionne alors, sauf les comptes et les groupes.

## Organisation

[docs/architecture.md](./docs/architecture.md) décrit les composants et leurs échanges, [docs/integration.md](./docs/integration.md) explique comment héberger ou réutiliser Marquassin. Le reste de la documentation technique (plan de développement, exigences, plan de test, données, API, sécurité, décisions) part de [docs/README.md](./docs/README.md).

Le code du site est rangé par domaine dans `src/lib/domains` (jeux, parties, joueurs, statistiques, tirage, impression, comptes, groupes), et ce qui sert à tous est dans `src/lib/shared`. Dans chaque domaine, `model` contient des fonctions pures, que `server` réutilise pour valider, fusionner et classer. `src/lib/shared/storage` est la seule partie qui connaît IndexedDB.

Quelques choix à connaître. Chaque case porte sa date : quand deux appareils ont marqué hors ligne, les cases se réunissent, et la dernière saisie l'emporte si c'est la même. L'autre valeur reste dans le journal de la partie. Une nouvelle version du site attend que l'on quitte la partie. Un fichier importé est limité à 20 Mo, validé champ par champ et affiché comme du texte.

Les dépendances livrées sont Svelte, Valibot (validation des fichiers importés et des envois au serveur), SimpleWebAuthn (clés d'accès, chargé seulement sur la page Compte) et le SDK d'Anthropic (lecture des photos, sur le serveur seulement). Les polices Sansita et Atkinson Hyperlegible Next sont servies par le site, leurs licences sont dans `src/polices`.

## Mesures

Relevé du 25 décembre 2026 avec `npm run perf` : Chromium sur un ordinateur, processeur ralenti quatre fois, réseau à 1,6 Mbit/s et 150 ms, serveur local. Ce n'est pas un vrai téléphone.

Le plus grand élément s'affiche en 2,1 s sur l'accueil, en 2,3 s sur le lancement d'un jeu illustré et en 1,6 s sur les statistiques (budget 2,5 s). L'interaction la plus lente d'une partie de Yahtzee à 8 joueurs prend 80 ms (budget 200 ms). Aucun décalage de page n'a été relevé (budget 0,1). Une page charge 75 Ko de JavaScript compressé (budget 100 Ko).

## Ce qui n'a pas été vérifié

Aucun audit d'accessibilité n'a eu lieu, et la page Accessibilité du site le dit. Les tests automatiques n'ont utilisé que Chromium, donc ni Safari ni Firefox. Les clés d'accès ont été essayées avec une clé simulée. Le serveur n'a pas subi d'audit de sécurité ni d'essai de charge. L'impression a été contrôlée en PDF, pas sur papier. La lecture d'une photo n'a pas encore été mesurée sur de vraies parties : ses tests utilisent des réponses simulées.

## Tests manuels à faire

- [ ] NVDA avec Firefox et Chrome : créer une partie de Pixies, saisir, corriger depuis le tableau, vérifier que les totaux sont annoncés sans excès.
- [ ] VoiceOver sur iPhone : même parcours, puis la feuille d'options et le changement de manche.
- [ ] TalkBack sur Android : même parcours.
- [ ] iPhone et Android d'entrée de gamme : usage à une main, faible lumière, texte agrandi dans les réglages du téléphone.
- [ ] Installation sur l'écran d'accueil, puis usage en mode avion.
- [ ] Écran maintenu allumé pendant une partie.
- [ ] Clé d'accès réelle : création, connexion depuis un second appareil, code de secours.
- [ ] Impression sur papier : A4, A5, une partie finie, et une feuille à la taille d'une boîte, coupée puis rangée dedans.
- [ ] Lecture d'une photo sur iPhone et Android : prise de vue, photo de la galerie, sens de l'image.
- [ ] Contraste élevé de Windows.
- [ ] Une vraie soirée à 4 joueurs ou plus, avec le téléphone qui circule.

## Contribuer

Ajouter un jeu ne demande pas d'écrire du code : voir [CONTRIBUTING.md](./CONTRIBUTING.md), le [code de conduite](./CODE_OF_CONDUCT.md) et la politique de [sécurité](./SECURITY.md).

## Licence

[Apache-2.0](./LICENSE), Sploot Labs. [LICENSING.md](./LICENSING.md) dit en clair ce qu'elle permet. Les noms des jeux appartiennent à leurs éditeurs, auxquels Marquassin n'est pas affilié.
