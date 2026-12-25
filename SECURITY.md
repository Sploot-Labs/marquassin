# Politique de sécurité

N'ouvrez pas d'issue publique pour une faille : elle exposerait toutes les instances avant le correctif. Utilisez [GitHub Security Advisories](https://github.com/Sploot-Labs/marquassin/security/advisories/new), un canal privé.

Décrivez le problème, les étapes pour le reproduire, l'impact estimé et la version concernée. Testez uniquement contre votre propre instance.

## Notre engagement

Vous recevez un accusé de réception sous 72 heures et une première évaluation sous 7 jours. Nous publions l'avis une fois le correctif disponible, et nous vous créditons, sauf si vous préférez rester anonyme.

## Périmètre

En particulier : contournement de la connexion, accès aux données d'un autre compte ou d'un autre groupe, injection, exécution de code depuis un fichier importé ou une feuille créée, exposition de secrets.

## Héberger prudemment

Servez le site en HTTPS et donnez à `ORIGINE` l'adresse publique exacte. N'activez `MANDATAIRE` que si le serveur n'est joignable qu'à travers votre mandataire. Sauvegardez la base ailleurs que sur le serveur.
