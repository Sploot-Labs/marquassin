# Exigences

Chaque exigence porte un numéro stable, pour être citée dans une issue ou un test. Une exigence abandonnée garde son numéro et le dit. Les moyens de vérification sont dans le [plan de test](./plan-de-test.md).

## Utilisateurs

La personne qui compte tient le téléphone autour d'une table, souvent d'une main, et le passe à d'autres. Elle n'a pas envie de créer un compte. Ses proches veulent parfois retrouver les parties sur leur propre appareil. La personne qui héberge installe le serveur pour sa famille ou sa communauté. La personne qui contribue ajoute un jeu, le plus souvent sans écrire de code.

## Compter une partie

- EX-01. On choisit un jeu et des joueurs, puis on note les points, sans compte.
- EX-02. Le total suit le décompte du livret cité par la feuille du jeu.
- EX-03. Une case vide se distingue d'un zéro, et une partie incomplète le montre.
- EX-04. Toute saisie peut être annulée puis rétablie, dans la limite des 300 dernières actions.
- EX-05. Une partie commencée garde le décompte de son début, même si la feuille du jeu change.
- EX-06. Une partie peut se jouer seul, chacun pour soi, en équipes ou en coopération, selon le jeu.
- EX-07. On peut créer sa propre feuille, imprimer une feuille vierge et tirer au sort qui commence.
- EX-08. Les statistiques se calculent à partir des parties terminées gardées sur l'appareil.

## Garder les données

- EX-10. Après une première visite, tout ce qui ne demande pas de compte marche sans réseau.
- EX-11. Fermer la page juste après une saisie ne perd pas cette saisie.
- EX-12. Une nouvelle version du site ne remplace jamais une partie ouverte sans accord.
- EX-13. On peut exporter toutes ses données et les réimporter. L'import fusionne et n'écrase rien.
- EX-14. Une donnée enregistrée par une version publiée reste lisible par les suivantes.

## Partager

- EX-20. Le compte est facultatif et s'ouvre sans mot de passe.
- EX-21. Une donnée gardée sur l'appareil n'est jamais envoyée par la synchronisation.
- EX-22. Deux appareils qui ont noté hors ligne la même partie réunissent leurs saisies, et l'ordre des échanges ne change pas le résultat.
- EX-23. Relier un joueur au compte d'une autre personne demande l'accord des deux.
- EX-24. Dans un groupe, seuls l'auteur et les responsables suppriment ou déplacent un document.
- EX-25. On peut exporter puis supprimer son compte soi-même, avec effet immédiat.

## Services facultatifs

- EX-30. Sans clé ni jeton, rien ne part vers Anthropic, Brevo ou GitHub.
- EX-31. Une photo est lue seulement pour un compte autorisé, et les points proposés sont relus avant d'être enregistrés.
- EX-32. Une demande de jeu part sans le nom, le compte ni l'adresse réseau de la personne.

## Qualité

- EX-40. L'interface s'utilise à 320 px de large, au clavier et avec un lecteur d'écran.
- EX-41. Un texte a un contraste d'au moins 4,5 et un contour d'au moins 3, en clair comme en sombre.
- EX-42. Le plus grand élément s'affiche en moins de 2,5 s et une interaction prend moins de 200 ms, dans les conditions de `npm run perf`.
- EX-43. Une page charge moins de 100 Ko de JavaScript compressé. Ce budget est dépassé aujourd'hui sur plusieurs pages, voir le plan de test.
- EX-44. Le site n'utilise ni traceur ni mesure d'audience.
- EX-45. Le même site construit marche à la racine d'un domaine ou dans un sous-dossier.
- EX-46. Le serveur s'installe avec Docker et une seule base SQLite, sans autre service.

## Hors du périmètre

Marquassin n'explique pas les règles des jeux et n'arbitre pas une partie. Il ne montre pas en direct une partie à plusieurs téléphones : les appareils se retrouvent à la synchronisation. Il ne contient aucune image ni aucun texte d'éditeur. Il n'ouvre pas son API à d'autres applications.
