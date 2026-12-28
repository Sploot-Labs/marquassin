# Scénarios

Ce document suit le code dans quatre moments où l'ordre des opérations compte.

## Noter des points

```mermaid
sequenceDiagram
  actor J as Personne qui compte
  participant E as Entry.svelte
  participant P as Page de partie
  participant M as model/play.ts
  participant S as MatchSaver
  participant L as localStorage
  participant B as IndexedDB
  J->>E: touche un chiffre
  E->>P: onEnter(champ, valeur, mergeKey)
  P->>M: enterValue(partie, ...)
  M-->>P: nouvelle partie, action au journal
  P->>S: save(partie)
  S->>L: copie de secours, tout de suite
  S->>B: enregistrement, à son tour
  B-->>S: terminé
  S->>L: retire la copie si rien ne l'a remplacée
```

La partie n'est jamais modifiée sur place : chaque action en rend une nouvelle, et les totaux se recalculent à partir d'elle. Les chiffres tapés à la suite dans une même case portent la même `mergeKey` et s'annulent d'un seul geste.

Les enregistrements passent l'un après l'autre. IndexedDB écrit plus tard, et fermer la page peut l'interrompre : la copie de secours couvre ce moment. Au démarrage, les copies restantes sont fusionnées avec les parties enregistrées.

L'annonce du total pour les lecteurs d'écran attend 900 ms sans nouvelle saisie, pour ne pas lire chaque chiffre.

## Synchroniser

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant A as Serveur
  participant D as SQLite
  N->>N: une modification partagée entre dans la file
  N->>A: POST /api/synchro (curseurs, documents, retraits)
  A->>D: ouvre une transaction
  loop chaque document
    A->>A: valide, vérifie les droits, fusionne
    A->>D: écrit avec un nouveau numéro
  end
  D-->>A: ce qui a changé depuis les curseurs
  A-->>N: documents, retraits, refus, curseurs, encore
  N->>N: fusionne, vide la file, garde les curseurs
  Note over N,A: recommence tant que « encore » est vrai
```

Un document modifié pendant l'échange reste dans la file, car sa date ne correspond plus à celle qui a été envoyée. Les curseurs sont gardés en dernier : une coupure fait relire des documents, ce qui est sans effet, et n'en saute aucun.

Un refus dit au navigateur quoi faire. `acces` garde le document sur l'appareil et le détache du compte. `suppression` et `deplacement` rendent la copie du serveur. `horloge` laisse tout dans la file, en attendant que l'heure soit réglée. `format` et `limite` affichent la raison.

Une session expirée arrête les échanges et le dit. Rien n'est effacé, et les échanges reprennent à la reconnexion.

## Mettre le site à jour

Le service worker met tout le site en cache sous un nom propre à la version. Une nouvelle version se télécharge à côté, puis attend. Elle prend la main quand la personne l'accepte, ou quand tous les onglets sont fermés. Le cache précédent est gardé, car un onglet encore ouvert peut en avoir besoin.

Le serveur peut donc recevoir longtemps des demandes d'anciennes versions du site. Une route publiée ne change pas de sens.

## Ajouter une route au serveur

La route va dans le domaine concerné, sous `server/domains`. Elle s'ajoute à `publicRoutes`, sans session, ou à `privateRoutes`, qui reçoit le compte déjà vérifié. `server/api.ts` assemble les domaines et ne contient aucune règle métier.

Une entrée se valide avant usage. Un refus se lance avec `Refusal(statut, message)`, et le message, en français, s'affiche tel quel. Plusieurs écritures liées passent par `ctx.transaction`. Une route qui peut servir à deviner un code passe par `ctx.brake`.

La nouvelle route s'ajoute aussi à [api.md](./api.md) et à `server-contract.test.ts`.
