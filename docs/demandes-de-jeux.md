# Les demandes de jeux

Quelqu'un cherche un jeu, ne le trouve pas et remplit la page « Demander un jeu ». Le serveur ouvre une issue avec l'étiquette `jeu`. Un automate GitHub (`.github/workflows/nouveau-jeu.yml`) la transforme en feuille, en trois étapes.

1. Écrire. Claude cherche le livret sur le web et rend la feuille, ses exemples et son habillage, ou pose une question. Il n'a aucun outil sur la machine et ne rend que du texte.
2. Contrôler. Du code sans IA et sans secret valide ce texte, rejoue les exemples, range les fichiers et lance les contrôles du dépôt.
3. Publier. La seule étape qui peut écrire vérifie que le patch ne touche que le dossier du nouveau jeu, puis ouvre la PR.

La PR est fusionnée sans relecture si trois choses sont vraies : la source est chez un éditeur de `scripts/game-request/publishers.json`, le passage cité se retrouve mot pour mot dans le livret téléchargé, et ce passage contient tous les totaux de l'exemple rejoué. Sinon, elle attend une personne. Un barème mal compris peut quand même passer si l'exemple du livret ne l'éprouve pas.

## Mettre en service

Rien ne tourne tant que ces réglages manquent.

- [ ] Créer l'étiquette `jeu` dans le dépôt.
- [ ] Protéger `main` : PR obligatoire, contrôles `quality`, `e2e` et `image` exigés.
- [ ] Créer un jeton GitHub limité à ce dépôt, avec le seul droit d'écrire des issues. Le donner au serveur dans `REQUESTS_TOKEN`.
- [ ] Créer une clé Anthropic réservée à cet usage, avec un plafond de dépense. La mettre dans le secret `JEUX_ANTHROPIC_API_KEY`.
- [ ] Créer l'environnement GitHub `publication`, limité à `main`. Y mettre `PUBLICATION_JETON`, un jeton limité à ce dépôt avec les droits d'écriture sur le contenu et les PR, et la lecture des contrôles.
- [ ] Passer la variable `JEUX_ACTIF` à `oui`. L'automate ouvre alors des PR.
- [ ] Passer la variable `JEUX_AUTO` à `oui`. Les PR qui remplissent la règle sont fusionnées seules.

`JEUX_LIMITE` borne les préparations par jour, 10 par défaut. Pour relancer une demande après une réponse, retirer puis remettre l'étiquette `jeu`.

Une feuille fusionnée arrive chez les joueurs à la prochaine version de l'application : la mise en ligne reste un geste à part.
