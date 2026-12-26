# Lecture d'une photo de table

Conception du 25 décembre 2026. Les points marqués « choix du concepteur » n'ont pas été décidés explicitement par le demandeur et peuvent être revus.

## Intention

En famille, à la fin d'une manche de Pixies, le compte n'est pas toujours clair : cartes validées, spirales, croix, zone, tout se mélange. On veut photographier la table, laisser Claude remplir la feuille de score, et surtout montrer d'où viennent les points pour que tout le monde soit d'accord.

Le détail du compte est donc aussi important que le total.

## Buts

- Photographier l'aire de jeu d'un joueur et obtenir une proposition pour chaque ligne de la feuille, avec la liste de ce qui a été compté.
- Corriger une erreur de lecture avant d'enregistrer, avec un total qui se recalcule.
- Adapter la demande à chaque jeu par une fiche JSON, sans code propre au jeu.
- Livrer la fiche de Pixies.

## Hors périmètre

- Les fiches des autres jeux. Le mécanisme doit les accepter, elles viendront ensuite.
- Plusieurs joueurs sur une même photo, ou plusieurs photos pour une lecture.
- La clé Anthropic fournie par chaque utilisateur.
- La conservation des photos ou du détail après l'enregistrement.
- La lecture hors ligne ou sur un hébergement statique.

## Ce qui serait un échec

- Un total affiché sans que l'on puisse voir pourquoi.
- Une valeur enregistrée sans validation humaine, ou qui efface une saisie sans prévenir.
- Un inconnu qui dépense le crédit de l'hébergeur.
- Une photo envoyée sans que la personne sache où elle va.
- Une gêne pour ceux qui n'utilisent pas la fonction : sans clé, rien ne change.

## Approches étudiées

1. Une fiche par jeu, sans code. Claude renvoie pour chaque ligne la liste des éléments comptés, l'application additionne et le moteur calcule le score. Ajouter un jeu demande une fiche et quelques photos d'essai. Claude applique lui-même les règles délicates, et une carte mal lue peut se corriger à plusieurs endroits.
2. Une fiche et un petit programme par jeu. Claude décrit les cartes, le programme applique les règles. Plus sûr, mais chaque jeu demande du code et des tests, contre le principe du projet.
3. Une demande unique tirée de la feuille de score. Écartée : les feuilles ne disent pas à quoi ressemble une carte validée.

Approche retenue par le demandeur : la première. Si les essais montrent que la zone de Pixies est souvent fausse, la seconde sera reconsidérée pour ce jeu seul.

Pour l'accès, deux voies étaient possibles : la clé de l'hébergeur pour des comptes autorisés, ou une clé par utilisateur. Le demandeur a retenu la première, avec 50 photos par jour et par compte.

## Parcours

1. Sur l'écran de saisie d'un joueur, un bouton « Compter avec une photo » apparaît si le jeu a une fiche, si le compte connecté est autorisé, si la partie est en cours et si l'écran montre une manche (pas la fin de partie).
2. La boîte de dialogue dit quoi photographier (consigne de la fiche) et où va la photo : « La photo est envoyée à Anthropic pour être lue. Marquassin ne la garde pas. » Le bouton de prise de photo est sous ce texte, à chaque fois.
3. L'utilisateur prend une photo ou en choisit une. Un message d'attente s'affiche, avec un bouton « Annuler ».
4. La proposition s'affiche, avec la photo, le détail par ligne et le total de la manche calculé par le moteur.
5. L'utilisateur corrige si besoin, puis « Enregistrer » ou « Reprendre une photo ».

```
Maman, manche 1            [photo]

Cartes validées   1 + 5 + 7 + 8           21
Spirales          10 sur les cartes
                  + 5 (spéciale : bleues) 15
Croix                                      4
Plus grande zone  bleue : 1, 2, 3, 4       4
Points de zone                             8
                                   Total  40

[Reprendre]                     [Enregistrer]
```

Chaque ligne se déplie pour montrer ses éléments. On peut changer la valeur d'un élément, en retirer un ou en ajouter un. Un élément que Claude signale comme douteux est marqué par un texte « à vérifier », pas seulement par une couleur, et sa ligne est dépliée d'office. Une valeur hors des limites du champ affiche l'avertissement « Inhabituel » déjà utilisé par la saisie.

Si le joueur a déjà des saisies pour cette manche, l'écran le dit et le bouton devient « Remplacer la saisie ». L'enregistrement forme une seule action du journal : « Annuler » rétablit tout d'un geste. Les saisies portent l'origine `o: 'photo'`, déjà prévue par le format. Cette origine se perd si l'on annule puis rétablit : la garder changerait le format du journal, que les anciennes versions refuseraient.

## Fiche photo

Un fichier par jeu dans `src/lib/photos`, du même nom que la feuille. Il est séparé des feuilles : modifier une fiche n'augmente pas leur `version` et les parties commencées en profitent.

```json
{
  "jeu": "pixies",
  "consigne": "Photographiez d'en haut les 9 emplacements d'un seul joueur. Les cartes du dessous doivent dépasser.",
  "contexte": "Description du matériel et des règles utiles à la lecture, avec les pièges.",
  "champs": {
    "cartes": "Ce qu'est un élément de cette ligne et sa valeur."
  }
}
```

`npm run jeux` valide les fiches : le jeu existe, chaque champ de manche de la feuille a sa description, aucun champ inconnu. Le site charge une fiche à la demande, comme les feuilles.

La fiche de Pixies doit dire, d'après le livret :

- une carte est validée si elle est face visible et recouvre une carte face cachée, qui dépasse ; elle rapporte son chiffre ;
- les spirales et les croix se comptent sur toutes les cartes face visible, validées ou non ;
- une carte spéciale rapporte une spirale par carte face visible de la couleur indiquée ;
- la carte multicolore est de toutes les couleurs à la fois, pour la zone et pour les cartes spéciales ;
- la zone réunit au moins deux cartes face visible de même couleur qui se touchent par un côté, jamais en diagonale ; chaque carte de la plus grande zone est un élément de valeur 1.

## Réponse de Claude

Le schéma est construit depuis les champs de la feuille :

- `lisible` (booléen) et `probleme` (phrase courte en français, vide si tout va bien) ;
- pour chaque champ, `{ lu, doute, elements }` : `lu` est faux si la ligne n'a pas pu être comptée, `doute` est une phrase courte (vide si tout est sûr) et `elements` est une liste de `{ libelle, valeur, sur }`.

Une ligne avec `lu` faux reste vide et se compte à la main : une case vide n'est pas un zéro. Une ligne avec un `doute` non vide est marquée « à vérifier » et dépliée, même sans élément. Zéro croix vue et croix invisibles ne se confondent donc pas.

La fusion des éléments dépend du type du champ, sans code propre au jeu : `nombre` et `compteur` font la somme, `cases` prend la liste des valeurs. Une liste vide sur une ligne lue donne 0, ou aucune case. Pour `cases`, un doublon ou une valeur hors liste bloque l'enregistrement avec un message, jusqu'à correction : le dédoublonner en silence donnerait un total différent du détail. Les types `case` et `choix` ne sont pas pris en charge dans cette version, et la validation refuse une fiche dont la feuille en contient dans ses manches. (Choix du concepteur : aucun besoin pour Pixies.)

L'application fait toutes les additions et le moteur existant calcule le score. Le total n'est jamais demandé à Claude.

Si `lisible` est faux, l'écran montre `probleme` et propose de reprendre la photo, sans proposition de valeurs.

## Serveur

Nouvelle route privée `POST /api/photo`, avec `{ jeu, version, image }`, l'image étant un JPEG en base64. Elle ne reçoit ni nom de joueur, ni identifiant de partie, et n'en transmet aucun à Anthropic. Elle lit la feuille et la fiche fournies avec le serveur, jamais un texte venu du navigateur. Si `version` diffère de celle du serveur, elle répond 409 sans appeler Claude ni compter la demande.

Variables d'environnement :

- `ANTHROPIC_API_KEY` : la clé. Absente, la fonction est éteinte.
- `PHOTO_COMPTES` : identifiants des comptes autorisés, séparés par des virgules. Vide, personne n'est autorisé.
- `PHOTO_LIMITE` : photos par jour et par compte, 50 par défaut.

`GET /api/moi` rend `photos`, les jeux lisibles par ce compte avec la version de leur feuille, ou un objet vide si le compte n'est pas autorisé. Le site l'interroge à l'ouverture d'une partie, seulement si un compte est connecté et si le jeu a une fiche. Hors ligne, le bouton n'apparaît donc pas. La page Compte affiche l'identifiant du compte, à copier dans la configuration.

Le quota est gardé dans SQLite, par une nouvelle étape de migration, pour survivre à un redémarrage. Le jour est compté en UTC. Une demande est comptée juste avant l'appel, même s'il échoue, car elle peut être facturée. (Choix du concepteur.)

L'appel utilise le SDK officiel `@anthropic-ai/sdk` :

- modèle `claude-opus-5-6`, effort `medium` réglé explicitement, à comparer sur les photos d'essai ;
- sortie structurée par schéma JSON, revalidée avec Valibot avant d'être renvoyée ;
- repli côté serveur `fallbacks: "default"` en cas de refus du modèle ;
- toute fin autre que `end_turn` est traitée comme un échec.

Le client Anthropic est injecté dans `creerApi`, pour que les tests n'appellent jamais le vrai service.

Messages d'erreur en français, distincts : pas de réseau, limite du jour atteinte, service indisponible, photo illisible. Le journal du serveur garde le type d'erreur, jamais la photo ni la clé.

## Navigateur

- Prise de vue par un champ de fichier (`accept="image/*"`, `capture="environment"`), et un second bouton pour choisir une photo existante. L'en-tête `Permissions-Policy` actuel n'a pas à changer.
- La photo est réduite avant l'envoi à 2576 pixels sur le grand côté, limite utile du modèle, et réencodée en JPEG. Le réencodage retire aussi la position GPS et les autres métadonnées.
- L'aperçu utilise une adresse `data:`, permise par la politique de sécurité actuelle.
- La boîte de dialogue est chargée à la demande, pour tenir le budget de 100 Ko de JavaScript par page.
- Si l'utilisateur change de joueur, ferme ou annule, la réponse tardive est ignorée.

## Confidentialité et documentation

La page Confidentialité ne pourra plus dire « ni service tiers » sans nuance. Elle expliquera que la lecture d'une photo est facultative, qu'elle envoie la photo à Anthropic, que Marquassin ne la garde pas, et qu'Anthropic peut la conserver 30 jours (condition d'usage de ce modèle, formulation à vérifier dans la documentation d'Anthropic au moment de l'écrire). Elle conseillera de ne cadrer que la table.

Le README décrira les trois variables et l'écriture d'une fiche, et perdra la phrase qui dit que la lecture d'une photo n'existe pas. `env.exemple`, `compose.yaml` et `CONTRIBUTING.md` suivront. Il sera conseillé de fixer aussi un plafond de dépense dans la console Anthropic.

## Vérification

- Tests unitaires : validation des fiches, construction du schéma, fusion des éléments, application en une seule action annulable, exemple du livret (40 points).
- Tests du serveur avec un faux client : compte absent, non autorisé, quota atteint, refus, réponse invalide, clé absente.
- Test de parcours avec une réponse simulée, à 360 et 1280 px, au clavier et avec axe.
- Essai réel, avant de construire l'écran, sur au moins dix photos de parties de Pixies, prises par le demandeur, avec le compte juste noté à la main. On relève les lignes fausses, le coût et la durée. Ces photos ne sont pas ajoutées au dépôt, public et sans image d'éditeur. Cet essai dépense du crédit et demande l'accord du demandeur.

La fonction est jugée prête quand le demandeur trouve que les erreurs restantes se voient et se corrigent facilement. S'il faut un seuil : au moins neuf lignes sur dix justes, et la zone fausse sur deux photos au plus. (Choix du concepteur.)

## Laissé au réalisateur

Le découpage des fichiers, le texte exact de la demande à Claude, la qualité JPEG, la taille maximale acceptée par la route, le délai d'attente et le dessin précis de la boîte de dialogue, dans le style existant.
