# Sécurité

Une faille se signale en privé, voir [SECURITY.md](../../SECURITY.md). Ce document décrit les protections en place et leurs limites.

## Ce qui est protégé

Les parties, les noms de joueurs et les liens entre proches sont des données personnelles, parfois celles d'enfants. Les moyens d'entrer dans un compte et les clés des services payants sont les biens les plus sensibles.

## À qui on ne fait pas confiance

Le serveur ne croit rien de ce que le navigateur envoie. Chaque document est validé champ par champ, puis soumis aux droits du compte. Le navigateur traite de la même façon un fichier importé.

Une feuille de jeu est une donnée, même créée par un inconnu. Ses formules sont des arbres d'opérations pris dans une liste fermée, et rien n'est évalué comme du code.

Le texte d'une demande de jeu et le contenu d'une photo peuvent contenir des instructions destinées au modèle qui les lit. Pour la photo, la consigne demande de les ignorer, la réponse doit suivre un schéma, et la personne relit les points. Pour une demande, la rédaction et le contrôle sont deux travaux séparés, et le travail qui parle au modèle n'a que des droits de lecture sur le dépôt.

## Entrer dans un compte

Il n'y a pas de mot de passe à voler. On entre avec un code reçu par e-mail, une clé d'accès ou un code de secours à usage unique.

La base ne contient que l'empreinte des sessions, des codes de secours, des codes reçus et des invitations. Une copie volée de la base ne permet donc pas d'ouvrir directement un compte. Un code à 6 chiffres se devine toutefois vite à partir de son empreinte : seules sa durée de 10 minutes et sa limite de 5 essais le protègent.

Une session dure 180 jours, pour que l'on n'ait pas à se reconnecter à table. Elle se ferme depuis la page Compte, sur un appareil ou sur tous.

## Dans le navigateur

La politique de sécurité du contenu n'autorise que les scripts du site, désignés par leur empreinte. Aucun script tiers n'est chargé. Le cookie est illisible par JavaScript, et `SameSite=Strict` avec le contrôle de `Origin` empêche un autre site d'agir au nom d'une personne connectée. L'affichage dans une iframe est interdit.

Les données gardées dans le navigateur ne sont pas chiffrées. Qui a accès au téléphone déverrouillé y a accès.

## Les droits

Un document appartient à une portée : un compte ou un groupe. Le titulaire du compte et les membres du groupe y accèdent. Dans un groupe, seuls l'auteur et les responsables suppriment ou déplacent. Une partie reçue d'un proche peut être corrigée ou masquée, pas supprimée chez les autres.

Relier un joueur à un compte demande l'accord des deux personnes. Les statistiques montrées aux proches ne nomment pas les autres joueurs.

## Services extérieurs

Un service n'est appelé que si sa clé est fournie. Chacun n'est connu que d'un seul fichier, et `architecture.test.ts` le vérifie pour Anthropic et SimpleWebAuthn. Une photo part sans nom de joueur ni identifiant de compte, après retrait des informations ajoutées par l'appareil. Marquassin ne la garde pas.

Le jeton GitHub ne doit avoir que le droit d'écrire des issues.

## À la charge de l'hébergeur

Servir le site en HTTPS, donner à `ORIGIN` l'adresse exacte, n'activer `TRUST_PROXY` que derrière un mandataire de confiance, et sauvegarder ailleurs que sur le serveur. La base et ses copies ne sont pas chiffrées : leur accès se limite au niveau du système.

## Ce qui n'est pas couvert

Aucun audit extérieur ni essai de charge n'a eu lieu. Les freins en mémoire ne résistent pas à une attaque répartie sur beaucoup d'adresses. L'inscription est ouverte à qui atteint le site, sans moyen intégré de la fermer.
