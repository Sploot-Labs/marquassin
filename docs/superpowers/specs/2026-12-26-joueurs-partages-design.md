# Des joueurs reliés entre comptes

Conception du 26 décembre 2026. « Choix du concepteur » marque ce que le demandeur n'a pas décidé lui-même.

## Intention

Suivre ses parties d'un compte à l'autre, sans se soucier de qui a tenu la feuille. L'exemple du demandeur : lundi il joue avec sa sœur, mardi sa sœur joue avec lui et leur maman. Chacun retrouve ses parties et voit les statistiques de ses proches. Les groupes actuels ne conviennent pas : une partie n'est que dans un groupe, et on peut avoir plusieurs cercles d'amis.

## Buts

- Relier un joueur de sa liste au compte d'une vraie personne, une fois pour toutes.
- Partager avec un proche un joueur sans compte, comme Maman, qui n'a rien à faire.
- Retrouver chez soi toute partie où l'on a joué, y compris celles d'avant le lien, et la suivre pendant qu'elle se joue.
- Avoir des statistiques justes pour soi, ses proches et les joueurs partagés.

## Hors périmètre

- Reconnaître une même partie saisie deux fois par deux personnes.
- Un annuaire, une recherche de personnes par nom, un fil d'actualité, des notifications.
- Retirer les groupes. Ils restent, mais voir « Une carte par personne » plus bas.

## Ce qui serait un échec

- Devoir penser à partager à chaque partie.
- Un ami qui voit la feuille d'une partie de famille où il n'a pas joué.
- Un compte devenu nécessaire pour jouer, ou pour être un joueur partagé.
- Des parties perdues quand un proche arrête le partage ou supprime son compte.

## Approches étudiées

1. Un joueur commun sur le serveur. La partie existe une fois et apparaît chez ceux qui y ont joué. Corrections et statistiques justes partout, au prix du plus gros changement du serveur.
2. Une copie envoyée à chacun. Rapide, mais les copies divergent à la première correction.
3. Des groupes cachés derrière chaque partage. Une partie ne tient que dans un groupe, donc le problème de départ revient.

Le demandeur a validé l'ensemble comptes puis joueur commun (approche 1).

## Règles

Une personne est soit reliée à un compte, soit sans compte. Chaque compte garde sa propre liste de joueurs, avec ses prénoms, couleurs et symboles. Un joueur de la liste peut désigner une personne, et deux joueurs d'une même liste ne désignent jamais la même.

Qui voit quoi (décision du demandeur) :

- la feuille d'une partie : son auteur, et chaque compte dont la personne y a joué ;
- les statistiques d'une personne : elle-même, les comptes reliés au sien, et ceux qui partagent ce joueur s'il n'a pas de compte. Elles comptent toutes ses parties terminées, même celles dont on ne voit pas la feuille, sans jamais nommer les autres joueurs.

Avec l'exemple : le demandeur voit lundi et mardi. Si sa sœur joue avec Maman sans lui, cette partie compte dans les statistiques de Maman, mais il n'en ouvre pas la feuille.

Le lien ne se propage pas : l'ami d'un proche ne voit rien de plus.

Choix du concepteur :

- Toute personne qui voit une feuille peut corriger les scores, comme dans un groupe aujourd'hui. Seul l'auteur la supprime. Les autres peuvent la retirer de leur historique, elle reste dans les statistiques.
- Chacun de ceux qui ont Maman peut la partager avec ses propres proches. La fiche du joueur dit avec qui.
- Une partie enregistrée « Sur cet appareil » ou dans un groupe garde ses règles actuelles et n'est pas distribuée. Avec un compte, le choix habituel est déjà « Mon compte ».

## Parcours

### Relier un proche

Dans Joueurs, la fiche de Léa montre « Relier à son compte ». Sans compte, le bouton mène à la page Compte. Sinon :

```
Relier Léa
Elle retrouvera chez elle les parties où elle a joué,
et vous verrez vos statistiques l'un de l'autre.

Partager aussi ces joueurs avec elle :
[x] Maman      [ ] Paul

Son identifiant : [ Léa#2075 ]  [ Demander ]
ou              [ Envoyer un lien ]
```

Deux chemins mènent au même écran d'acceptation.

L'identifiant (idée du demandeur) sert quand on est autour de la table. Chaque compte en a un, son nom suivi de quatre chiffres tirés au sort, affiché en haut des pages Compte et Joueurs avec un bouton pour le copier. On l'écrit, et la demande apparaît en haut de la page Joueurs de l'autre, qui accepte ou ignore. Majuscules, accents et espaces ne comptent pas. Changer de nom garde les chiffres s'ils sont libres.

Choix du concepteur : l'identifiant ne sert pas à se connecter, l'e-mail suffit. Il ne donne accès à rien sans acceptation. La réponse est la même qu'il existe ou non : « Si cet identifiant existe, la demande est partie. » Les demandes sont limitées à 20 par jour et par compte, une seule en attente par personne, et ignorer une demande bloque les suivantes du même compte pendant 30 jours.

Le lien sert à distance, ou quand l'autre n'a pas encore de compte.

Le lien vaut 7 jours et sert une fois. Son code voyage après le `#`, comme les invitations de groupe. La première fois, l'application demande qui l'on est dans sa propre liste, avec le joueur du même nom que le compte déjà choisi, ou « Aucun, m'ajouter ».

Léa ouvre le lien. Si elle n'a pas de compte, elle en crée un par e-mail et revient au même écran :

```
Julien vous invite

Vous serez relié à : Julien        [ Julien, déjà dans ma liste v ]
Il partage aussi   : Maman         [ Maman, déjà dans ma liste v ]
Et vous êtes       : Léa           [ Moi v ]

[ Accepter ]   [ Ignorer ]
```

Chaque menu propose ses joueurs et « Ajouter comme nouveau joueur ». Un joueur du même nom est choisi d'avance. Accepter fait le lien dans les deux sens.

### Partager un joueur ensuite

Sur la fiche d'un joueur sans compte : « Partager avec », puis la liste des proches déjà reliés, sans nouveau lien. L'autre voit en haut de sa page Joueurs « Léa partage Maman avec vous », choisit qui c'est dans sa liste et accepte.

### Jouer

Rien ne change. Les joueurs reliés portent une petite marque. La partie apparaît chez les autres à la synchronisation suivante, 30 secondes au plus quand l'application est ouverte et en ligne, même si elle n'est pas finie. Dans l'historique, une partie saisie par un proche dit « Saisie par Léa ». Les noms écrits sur la feuille restent ceux de l'auteur, sauf ceux des joueurs que l'on a soi-même, montrés sous le nom de sa liste.

### Voir

La carte d'un joueur relié ou partagé montre ses victoires et ses parties, toutes sources comprises. Sa fiche ajoute ses jeux, avec parties, victoires et record pour chacun. La page Statistiques reste celle des parties que l'on peut ouvrir, et le dit. (Choix du concepteur.)

Hors ligne, les derniers chiffres reçus restent affichés.

### Maman prend un compte

« Relier à son compte » sur la fiche de Maman crée le même lien. En l'acceptant, elle devient cette personne : ses parties passées, chez Léa et chez Julien, arrivent chez elle. Si son compte désigne déjà une personne, les deux n'en font plus qu'une.

### Arrêter

« Ne plus partager » se trouve sur la fiche. Les nouvelles parties et statistiques ne passent plus. Les feuilles déjà reçues restent des deux côtés. Pour un joueur sans compte, on quitte seul le partage, les autres le gardent. Supprimer un joueur de sa liste a le même effet.

Si un auteur supprime son compte, ses parties vues par d'autres passent à l'un d'eux au lieu de disparaître. Le dialogue de suppression le dit.

## Données et serveur

Une étape de base ajoute : l'identifiant de chaque compte, donné aussi aux comptes existants, les personnes (avec leur compte éventuel, unique), les fiches (compte, joueur, personne, chacune unique par compte), les liens entre comptes, les invitations et propositions en attente, et pour chaque compte la liste des parties d'autrui qu'il voit.

- À chaque partie reçue, le serveur retrouve les personnes à partir des identifiants de joueurs de l'auteur, puis met à jour qui la voit. Accepter un lien refait ce calcul pour les parties passées.
- Un joueur ajouté dans la partie par un correcteur se lit dans la liste de l'auteur ou dans la sienne.
- La synchronisation gagne une portée « parties reçues », avec son curseur et ses retraits. Le partage de la partie reste celui de l'auteur : le client doit accepter et renvoyer un document qui appartient à un autre compte. Un correcteur ne peut ni changer ce partage, ni supprimer.
- La réponse donne la correspondance entre les joueurs des parties reçues et ceux de sa propre liste, pour les statistiques sur l'appareil.
- Les statistiques d'une personne se calculent sur le serveur avec le moteur actuel et ne sortent que sous forme de chiffres par jeu. Le droit de les lire est contrôlé à chaque demande.
- Limites : 100 proches et 500 personnes par compte.

## Vie privée

L'écran d'acceptation dit ce qui sera visible avant d'accepter. La page Confidentialité explique le lien, ce que voient les proches, et ce que deviennent les parties après une séparation. L'export du compte contient ses liens et les parties reçues.

## Vérification

- Serveur : l'exemple lundi et mardi, avec Maman sans compte, feuille par feuille et chiffre par chiffre ; deux cercles d'amis étanches ; parties d'avant le lien ; fusion de deux Maman ; Maman qui prend un compte ; correction à deux hors ligne ; suppression refusée à un correcteur ; séparation ; suppression du compte de l'auteur ; lien périmé, réutilisé ou ouvert par son auteur ; identifiant inconnu, mal accentué, répété ou bloqué ; statistiques refusées à un inconnu et sans nom de tiers.
- Migration d'une base de la version en ligne.
- Parcours à 360 et 1280 px avec axe : deux appareils, du lien envoyé à la partie retrouvée.
- Budget de 100 Ko de JavaScript par page, et comptes, groupes et parties actuels inchangés.

## Laissé au réalisateur

Noms des tables et des routes, découpage des fichiers, dessin précis des écrans dans le style existant, textes exacts.

## Une carte par personne

Ajout du 27 décembre 2026, après usage : les groupes et les liens s'ignoraient, ce qui créait des doublons, et personne ne pouvait dire « c'est moi » sur un joueur de groupe.

- Un joueur de groupe désigne une personne, comme un joueur de sa liste. Une personne n'a qu'une carte : celle de sa liste, sinon celle du groupe.
- « C'est moi » se dit sur tout joueur sans compte, ou en rejoignant un groupe. Les membres d'un groupe qui se sont reconnus sont reliés entre eux, et l'écran le dit avant.
- Deux cartes se réunissent sans modifier aucune partie, donc elles se séparent aussi. Un même nom est signalé, jamais réuni sans accord.
- Toute la liste est proposée dans une partie de groupe. Un joueur qui n'y était pas y entre, pour la même personne.
- Un membre qui ne connaît une personne que par le groupe ne voit que ses parties du groupe.

## Une seule question

Ajout du 27 décembre 2026, après usage : relier un joueur demandait trop de décisions. Maquette validée par le demandeur le même jour.

La fiche d'un joueur pose une question, « Qui est-ce ? », avec trois réponses : un proche, c'est moi, un joueur sans compte. Inviter un proche ouvre le partage du téléphone, ou montre un code à scanner. Son identifiant à dicter reste possible, au second plan. Les joueurs qui ont déjà joué avec cette personne sont proposés d'office au partage.

Accepter tient en un bouton. Les prénoms identiques sont associés, « corriger » montre qui est qui, et l'écran dit toujours ce que chacun verra de l'autre.

Les familles et groupes d'amis se trouvent dans la page Joueurs. Réunir, séparer, arrêter le partage et supprimer sont sous « Plus ».

Les joueurs portent un animal parmi 36. Le champ `symbole` des fiches ne change pas de nom : ses douze anciennes valeurs se lisent comme douze animaux, donc aucune fiche n'est réécrite. Le mode daltonien, éteint au départ, ajoute à chaque couleur un symbole qui lui est propre.
