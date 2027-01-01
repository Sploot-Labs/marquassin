# Décisions

Les choix de fond, leurs raisons et ce qu'ils coûtent. Une décision remplacée reste ici, avec un renvoi vers la nouvelle. Pour en ajouter une, prenez le numéro suivant et gardez la même forme.

## D1. Le navigateur d'abord, le serveur ensuite

Une partie se joue, se calcule et s'enregistre sur l'appareil. On joue souvent sans réseau, et compter des points ne devrait pas demander de compte. Le prix est une fusion entre appareils, plus délicate qu'une base unique, et des versions anciennes qui restent longtemps en service.

## D2. Un jeu est une donnée

Un jeu est un dossier de fichiers JSON, avec des formules prises dans une liste fermée d'opérations. On peut ajouter un jeu sans savoir programmer, importer la feuille d'un inconnu sans danger, et vérifier toutes les feuilles de la même façon. Un décompte qui demande une opération nouvelle attend qu'elle soit ajoutée au moteur.

## D3. La partie emporte sa feuille

Chaque partie garde une copie complète de la feuille de son début. Une correction du décompte ne change pas une partie en cours, et une vieille partie reste lisible même si le jeu disparaît du catalogue. Les parties prennent un peu plus de place.

## D4. Fusionner case par case, par date

La saisie la plus récente l'emporte, case par case. C'est simple à expliquer et suffisant autour d'une table. Une structure de données conçue pour l'édition simultanée a été jugée trop lourde pour ce besoin. L'heure des appareils compte donc, et le serveur refuse une date trop loin dans le futur.

## D5. Un serveur sans cadre logiciel, sur SQLite

Le serveur tient en un processus Node, avec le module HTTP et le module SQLite intégrés. L'installation se réduit à une image et un fichier. En échange, on ne lance pas plusieurs instances sur la même base, et le SQL s'écrit à la main.

## D6. Des comptes sans mot de passe

Un code reçu par e-mail ou une clé d'accès, et un code de secours. Il n'y a pas de mot de passe à retenir, à voler ni à réinitialiser. Les clés d'accès sont liées au nom de domaine, que l'hébergeur doit donc choisir dès le départ.

## D7. Des domaines, avec des couches légères

Le code est rangé par domaine du jeu (feuilles, partie, joueurs), et chaque domaine sépare les fonctions pures, les services et les écrans. Une approche stricte, avec des couches et des interfaces partout, aurait ajouté du code et des détours pour un projet de cette taille. Garder les anciens dossiers aurait laissé les domaines invisibles. Un test lit les imports pour que le rangement tienne dans le temps.

## D8. Les mêmes modèles sur le site et le serveur

Le serveur valide, fusionne et classe avec les fonctions du site. Les deux côtés ne peuvent pas diverger. Ces fonctions ne doivent connaître ni l'écran, ni le réseau, ni le stockage.

## D9. Une nouvelle version attend

Le site ne se met jamais à jour sous une partie ouverte. La personne accepte la mise à jour, ou elle se fait quand les onglets sont fermés. Le serveur doit donc accepter des versions anciennes.

## D10. Le code en anglais, l'application en français

Les noms et les commentaires sont en anglais, pour ouvrir le projet à plus de contributeurs. Les textes affichés et les adresses des pages restent en français.

Les noms enregistrés sont passés à l'anglais eux aussi, en une fois : un bouton convertit les données de chaque appareil, et le serveur comprend l'ancien site pendant 60 jours après la mise en ligne. Garder des champs français aurait évité ce passage, mais laissé deux langues dans chaque fichier pour toujours. Le nombre d'utilisateurs était encore petit, c'était le moment le moins risqué. Les identifiants des jeux et de leurs champs, comme `cartes` ou `points-zone`, restent en français : ce sont des données.

## D11. Les classes CSS restent en français pour l'instant

Les classes, les variables CSS et les attributs `data-*` gardent leurs noms français, car les parcours automatiques s'appuient dessus. Les traduire pendant le découpage des écrans aurait empêché de prouver que rien ne changeait. Leur traduction est prévue avec le rangement des jeux en dossiers.
