# Des comptes pour le grand public

Conception du 26 décembre 2026. Les points marqués « choix du concepteur » n'ont pas été décidés explicitement par le demandeur et peuvent être revus.

## Intention

Aujourd'hui, un compte Marquassin s'ouvre avec une clé d'accès ou un code de secours. Le demandeur trouve l'idée de clé trop technique : tout le monde ne la connaît pas, et Marquassin doit convenir au grand public. Son point de départ était le niveau de gestion de compte de Pengou (e-mail et mot de passe).

On veut donc que quelqu'un qui n'a jamais entendu parler de clé d'accès crée un compte et y revienne sans aide.

## Buts

- Entrer avec son e-mail et un code à 6 chiffres, avec son e-mail et un mot de passe, ou avec Google.
- Garder les comptes, les clés d'accès et les codes de secours existants, et permettre d'ajouter un e-mail, un mot de passe ou Google à un compte existant.
- Garder un site complet pour l'hébergeur qui ne configure ni envoi d'e-mails ni Google : l'écran et le comportement actuels.

## Hors périmètre

- PostgreSQL. Rien ici n'en a besoin, SQLite reste.
- Les clés API et l'accès des assistants IA de Pengou.
- Les invitations de groupe par e-mail, le rôle de propriétaire et l'acceptation de conditions d'utilisation, que Pengou possède. Ils ne rendent pas la connexion plus simple. (Choix du concepteur.)
- La réunion de deux comptes existants.
- L'envoi par SMTP. Seul Brevo est livré, derrière une interface qui permet d'en ajouter un autre.
- La connexion avec Apple, Microsoft ou Facebook.

## Ce qui serait un échec

- Un compte devenu nécessaire pour jouer.
- Une personne qui prend le compte d'une autre en connaissant seulement son adresse.
- Une personne qui perd ses parties ou l'accès à son compte actuel après la mise à jour.
- Un écran de connexion plus compliqué que l'actuel, parce qu'il montre tous les moyens à égalité.
- Un inconnu qui apprend si une adresse a un compte, ou qui vide le quota d'envoi.

## Approches étudiées

1. E-mail et mot de passe, comme Pengou. Connu de tous, et sans attente d'un courriel, mais il faut gérer les mots de passe faibles ou oubliés.
2. E-mail et code à 6 chiffres. Rien à retenir, un seul écran pour s'inscrire et se connecter, mais il dépend de l'arrivée du courriel. Un code convient mieux qu'un lien : sur iPhone, un lien s'ouvre dans le navigateur et pas dans l'application installée.
3. Google. Le plus rapide pour ceux qui ont un compte, mais il demande une configuration par hébergeur et une autre solution pour les autres.

Le demandeur a retenu les trois ensemble, avec Brevo pour l'envoi.

Pour les réunir sans tripler les écrans, le code par e-mail est la base : il crée le compte et prouve l'adresse. Le mot de passe est un raccourci facultatif, que l'on choisit une fois l'adresse prouvée. Un mot de passe oublié se règle en entrant avec un code, donc sans parcours séparé. (Choix du concepteur.)

Pour la réalisation, deux voies : étendre le serveur actuel, ou adopter Better Auth comme Pengou. On étend le serveur actuel. Better Auth imposerait ses tables, ses sessions et la reprise des comptes existants, pour remplacer un code court qui marche. (Choix du concepteur.)

## Parcours

### Entrer

```
Compte

[ Continuer avec Google ]

ou avec votre e-mail
[ prenom@exemple.fr      ]
[ Recevoir un code ]
Utiliser mon mot de passe

> Autres moyens : clé d'accès, code de secours,
  compte sans e-mail
```

Google n'apparaît que s'il est configuré, l'e-mail que si l'envoi l'est. Sans l'un ni l'autre, la page reste celle d'aujourd'hui. Si seul Google est configuré, il s'affiche au-dessus de la page actuelle.

Avec un code :

1. La personne écrit son adresse et demande un code. La réponse est la même, que le compte existe ou non : « Nous avons envoyé un code à prenom@exemple.fr. »
2. Elle recopie le code. Le champ accepte le collage et porte `autocomplete="one-time-code"`. Elle peut corriger l'adresse, ou renvoyer un code après 60 secondes.
3. Si l'adresse a un compte, elle est connectée. Sinon, un dernier écran demande son nom ou pseudonyme, avec l'aide actuelle, et crée le compte.

« Utiliser mon mot de passe » remplace le bouton par un champ de mot de passe. En cas d'erreur, le message est toujours « Adresse ou mot de passe incorrect », suivi de « Recevoir un code à la place ». C'est aussi la réponse pour un compte sans mot de passe.

Avec Google, la personne revient sur la page Compte, connectée, ou sur l'écran du nom, prérempli avec son prénom.

Les parties locales ne partent pas d'elles-mêmes : « Tout ajouter à mon compte » reste le geste qui les envoie.

Un compte créé par e-mail ou Google ne montre pas de code de secours, l'adresse en tient lieu. Exception : si l'envoi n'est pas configuré, un compte créé par Google en reçoit un, car l'adresse n'ouvre alors rien. « Compte sans e-mail » garde l'inscription actuelle, avec une clé et un code de secours.

### Gérer ses accès

La section « Accès et données » de la page Compte montre les moyens d'entrer :

```
E-mail         prenom@exemple.fr       [Changer]
Mot de passe   aucun                   [Choisir]
Google         relié                   [Retirer]
Clés d'accès   1                       [Ajouter]
Code de secours                        [Nouveau]
```

Être connecté suffit pour modifier ses accès. Le demandeur a refusé une confirmation d'identité avant chaque changement : Marquassin n'est pas un site de banque. On accepte donc qu'une personne qui tient un appareil déverrouillé et connecté puisse changer les accès du compte.

- Ajouter ou changer l'e-mail : un code est envoyé à la nouvelle adresse, pour vérifier qu'elle est juste et qu'elle appartient bien à la personne. L'ancienne reçoit un avis.
- Choisir, changer ou retirer le mot de passe : les autres sessions sont fermées et un avis est envoyé. Un mot de passe exige un e-mail sur le compte.
- Retirer Google : refusé si c'est le seul moyen d'entrer. Une clé ou un code de secours compte comme un moyen. Un e-mail aussi, mais seulement si l'envoi est configuré.
- Un e-mail se change mais ne se retire pas. Pour s'en passer, on supprime le compte. (Choix du concepteur.)

Un compte dont l'e-mail est le seul moyen est perdu si la boîte l'est. La page Compte le dit et propose un second moyen (Google, clé ou code de secours), sans l'imposer. (Choix du concepteur.)

Un compte existant sans e-mail voit sur la page Compte une invitation, que l'on peut fermer pour de bon : « Ajoutez votre e-mail pour retrouver votre compte plus facilement. »

### Ne pas créer un second compte par erreur

Les comptes actuels n'ont pas d'e-mail. Leur titulaire risque donc de créer un compte vide en suivant le nouvel écran.

- L'écran du nom, qui précède toute création, demande d'abord : « Vous avez déjà un compte Marquassin ? » Oui mène à la clé ou au code de secours. L'adresse ou le compte Google qui vient d'être prouvé est alors ajouté au compte ouvert, s'il n'en a pas déjà.
- Si l'appareil se souvient d'un compte dont la session a expiré, la page dit « Reconnectez-vous, Ana » et ne propose pas d'en créer un autre. Un lien « Changer de compte » passe par la déconnexion actuelle, qui demande s'il faut garder une copie.
- Si la personne entre malgré tout dans un autre compte que celui dont l'appareil se souvient, les données de l'ancien, y compris les modifications non envoyées, deviennent des copies locales avant le changement. Rien n'est effacé.

## Règles de rattachement

Une adresse appartient à un seul compte, et un compte a une adresse au plus. Elle n'est enregistrée qu'après la saisie du code, jamais avant : personne ne peut préparer un compte avec l'adresse d'un autre. Elle est comparée en minuscules et sans espaces autour. Les points et les suffixes `+` ne sont pas retirés.

Un compte Google est reconnu par son identifiant `sub`, jamais par son adresse, qui peut changer.

À la première entrée avec Google :

- `sub` connu : la personne est connectée ;
- `sub` inconnu et adresse libre, vérifiée par Google : l'écran du nom, puis un compte avec Google et cette adresse ;
- `sub` inconnu et adresse déjà utilisée : on demande un code envoyé à cette adresse, puis Google est relié au compte. Si l'envoi n'est pas configuré, on demande d'entrer avec un moyen existant, puis de relier Google depuis la page Compte ;
- adresse non vérifiée par Google : refus, avec le conseil d'utiliser l'e-mail.

Ajouter à son compte une adresse ou un compte Google qui appartient déjà à un autre est refusé, après la preuve, avec le conseil d'entrer dans cet autre compte.

## Sécurité

Codes :

- 6 chiffres tirés par `node:crypto`, valables 10 minutes, 5 essais, une seule utilisation. Un nouveau code annule le précédent de la même demande.
- Un code est lié à la demande du navigateur qui l'a reçu (identifiant aléatoire, comme les défis actuels), à son usage et à son adresse. Seule son empreinte est gardée.
- Limites d'envoi : 3 codes par 10 minutes et 10 par jour pour une adresse, 10 par heure et 30 par jour pour une adresse réseau (un bloc /64 en IPv6), et un plafond quotidien pour tout le serveur, `MAIL_LIMITE`, 250 par défaut (à accorder à l'offre Brevo). Les compteurs par adresse e-mail et celui du serveur sont en base, pour survivre à un redémarrage. Ceux par adresse réseau restent en mémoire, une journée au plus. Les avis de sécurité ne sont pas bloqués par le plafond.
- Une limite atteinte se voit : « Trop de codes demandés », avec le délai et les autres moyens d'entrer. La réponse est la même pour une adresse connue ou inconnue.
- Conséquence acceptée : quelqu'un peut épuiser les codes du jour d'une adresse et, avec une dizaine d'adresses réseau, ceux de tout le serveur. Le mot de passe, Google et les clés marchent toujours, et le journal signale le plafond atteint. (Choix du concepteur.)

Mots de passe :

- De 12 à 128 caractères, sans règle de composition. Refus s'il est identique à l'adresse ou au nom. Le collage et les gestionnaires de mots de passe marchent.
- Hachés par `scrypt` de `node:crypto`, sans nouvelle dépendance, avec un sel par mot de passe et les paramètres gardés à côté de l'empreinte pour pouvoir les durcir. Paramètres : ceux que recommande l'OWASP au moment de l'écriture. Le calcul est asynchrone et limité à deux à la fois, car il prend beaucoup de mémoire.
- Un calcul factice a lieu si l'adresse n'a pas de compte ou de mot de passe, pour que la durée ne le révèle pas.
- Après 10 échecs en 15 minutes pour une adresse, le mot de passe est refusé pour elle jusqu'à la fin des 15 minutes. Le message reste le même et le code par e-mail marche toujours.

Google :

- OpenID Connect par code d'autorisation, avec PKCE, `state` et `nonce`. Portées : `openid email profile`. L'échange se fait de serveur à serveur, et aucun script de Google n'est chargé : la politique de sécurité du site ne change pas.
- Le retour est la page Compte elle-même. Elle retire aussitôt `code` et `state` de l'adresse, puis les envoie au serveur, qui fait l'échange. L'API n'a donc ni redirection ni cookie à ajouter. Le code seul ne sert à rien : il faut aussi le secret et la demande gardée par le serveur.
- La demande en cours est un défi à usage unique, valable 10 minutes, comme pour les clés d'accès. Son identifiant reste dans le navigateur qui l'a commencée.
- Le jeton d'identité vient directement de Google en HTTPS. On vérifie émetteur, destinataire, expiration et `nonce`. Aucun jeton Google n'est gardé.

Envoi :

- Un code part pour toute adresse, connue ou non : attendre Brevo, 10 secondes au plus, ne révèle donc rien. En cas d'échec, l'écran le dit et propose de réessayer, et l'envoi raté ne compte pas dans la limite de l'adresse. Les avis de sécurité, eux, partent sans faire attendre.
- Un échec est journalisé avec le type de message et le domaine du destinataire, jamais l'adresse ni le code.
- L'écran dit que le courriel peut prendre une minute et qu'il faut regarder les indésirables.
- Les courriels sont en français, en texte et en HTML simple, sans image distante ni suivi. L'objet contient le code. Le suivi des ouvertures et des clics doit être coupé dans Brevo.

La protection actuelle par l'en-tête `Origin` couvre les nouvelles routes d'écriture.

## Données

Une nouvelle étape dans `ETAPES`, après celle des demandes de jeux, crée les tables. Les étapes publiées ne changent pas et aucun compte existant n'est modifié. On y garde :

- pour un compte : l'adresse (unique), la date de sa preuve, et le mot de passe haché s'il existe ;
- les liens Google : `sub` (unique) et compte ;
- les codes en cours : empreinte, adresse, usage, essais, expiration ;
- les compteurs d'envoi et d'échecs. L'adresse y figure sous forme d'empreinte.

Tout ce qui appartient au compte disparaît avec lui. Les codes et les compteurs périmés sont effacés au fil des demandes. L'export du compte contient l'adresse et la liste des moyens d'entrer, jamais une empreinte.

Une ancienne version du serveur refusera la base après la mise à jour. Le README dira de garder une copie de la base avant de mettre à jour.

## Configuration

- `BREVO_CLE` et `MAIL_DE` (par exemple `Marquassin <contact@marquassin.fr>`) : les deux, ou aucun.
- `MAIL_LIMITE` : envois par jour, 250 par défaut.
- `GOOGLE_ID` et `GOOGLE_SECRET` : les deux, ou aucun.

Une configuration à moitié remplie empêche le démarrage, avec un message clair. `GET /api/etat` annonce les moyens disponibles, et la page Compte s'y adapte.

À faire par l'hébergeur : authentifier le domaine d'envoi dans Brevo (DKIM et DMARC, sans retirer le SPF existant), et créer un identifiant client dans la console Google avec l'adresse de retour. Pour `app.marquassin.fr`, ces réglages et les secrets sont à la charge du demandeur, et la stack de `splootlabs-ops` devra transmettre les variables.

## Textes à revoir

La page Confidentialité dit que le site ne demande ni e-mail ni mot de passe, et qu'un seul service tiers peut intervenir. Elle devra dire que l'e-mail est facultatif, à quoi il sert, que Brevo envoie les messages et ce qu'il en garde, ce que Google transmet et apprend, et que les adresses ne servent à aucune publicité. La durée de garde de l'adresse réseau y passe de quelques minutes à une journée. La durée de conservation chez Brevo sera vérifiée au moment de l'écrire. La page Accessibilité, le README (dont ce qui arrive aux comptes si l'on coupe ensuite l'envoi), `env.exemple` et `compose.yaml` suivront.

## Accessibilité

Le parcours marche au clavier et au lecteur d'écran. Chaque changement d'étape déplace le focus vers son titre, et les erreurs sont annoncées. Le code tient dans un seul champ, pas six. Il n'y a pas de test visuel de type captcha. Le délai de 10 minutes est écrit, et demander un autre code ne fait pas perdre l'adresse saisie.

## Vérification

- Tests du serveur avec un faux envoi et un faux Google : inscription et retour par code, code faux, expiré, réutilisé, essais épuisés, limites d'envoi, réponse identique avec ou sans compte, mot de passe et blocage, fermeture des autres sessions, chaque règle de rattachement, second compte évité, dernier moyen protégé, `state` ou `nonce` faux.
- Migration d'une base de la version précédente : comptes, clés et sessions intacts.
- Tests de parcours à 360 et 1280 px, avec axe, contre un faux Brevo et un faux Google locaux. Les tests actuels, qui n'ont ni l'un ni l'autre, doivent passer sans changement.
- À la main, avant la mise en ligne : un vrai envoi vers Gmail, Outlook et Orange, et une vraie connexion Google sur iPhone et Android, dans le navigateur et dans l'application installée.

## Ordre de livraison

Trois étapes, chacune publiable seule : le code par e-mail, puis le mot de passe, puis Google. Le travail part de la branche `feat/marque`, car la base doit suivre les étapes des photos et des demandes de jeux. Celle-ci doit être fusionnée avant.

## Laissé au réalisateur

Le découpage des fichiers et des routes, les noms des tables, le texte exact des courriels et des messages, le dessin précis des écrans dans le style existant, et la façon de brancher les faux services dans les tests, tant qu'aucun réglage de test ne peut affaiblir un serveur en production.
