# ft_transcendence — Backend Contract

**Version :** 0.2  
**Statut :** Validé par les deux développeurs — aligné sur l'implémentation  
**Périmètre :** Communication interne entre le serveur WebSocket et le Game Engine.

## 1. Architecture

Le backend comporte deux responsabilités distinctes.

**WebSocket Server** (`backend/src/server.ts`)
- Gérer les connexions et déconnexions.
- Identifier les joueurs connectés et leur partie.
- Recevoir et valider les messages réseau.
- Appeler les fonctions du Game Engine.
- Diffuser les états du jeu aux navigateurs.

**Game Engine** (`backend/src/game/engine.ts`)
- Créer les parties et les joueurs.
- Appliquer les règles de déplacement.
- Gérer les trébuchements.
- Gérer le compte à rebours.
- Déterminer les arrivées, les abandons et les victoires.
- Mettre à jour l'état de chaque partie.

Le Game Engine doit fonctionner indépendamment de WebSocket.

## 2. Structures communes

Fichier : `shared/types.ts` (à la racine du repo, partagé entre le backend et le frontend).

```typescript
export type Key = "left" | "right";

export type GameStatus =
    "waiting" | "countdown" | "running" | "finished";

export type PlayerStatus =
    "active" | "finished" | "abandoned" | "dnf";

export type GameErrorCode =
    | "GAME_NOT_WAITING"
    | "GAME_FULL"
    | "NOT_ENOUGH_PLAYERS"
    | "UNKNOWN_PLAYER";

export interface Player {
    id: string;
    position: number;
    lastKey: Key | null;
    blockedUntil: number;
    status: PlayerStatus;
    finishedAt: number | null;
}

export interface Game {
    id: string;
    players: Player[];
    status: GameStatus;
    finishDistance: number;
    countdownEndsAt: number | null;
    startedAt: number | null;
    winnerId: string | null;
    raceEndsAt: number | null;
}
```

Les instants temporels sont exprimés en millisecondes. Ils sont fournis par l'appelant via le paramètre `now` de chaque fonction. Le serveur utilise `performance.now()`.

Le moteur ne lit jamais l'horloge lui-même, ce qui le rend déterministe et testable.

`dnf` signifie *Did Not Finish* : le joueur n'a pas terminé dans le délai imparti.

### 2.1. Erreurs

Le moteur signale un refus en levant une `GameError`, exportée depuis `engine.ts` :

```typescript
export class GameError extends Error {
    readonly code: GameErrorCode;
}
```

| Code | Cause |
|---|---|
| `GAME_NOT_WAITING` | Ajout d'un joueur ou démarrage alors que la partie n'est plus en attente |
| `GAME_FULL` | Ajout d'un joueur alors que `MAX_PLAYERS` est atteint |
| `NOT_ENOUGH_PLAYERS` | Démarrage avec moins de `MIN_PLAYERS` joueurs |
| `UNKNOWN_PLAYER` | `playerId` absent de la partie |

Toute autre exception est un bug du moteur.

### 2.2. Constantes

Fichier : `backend/src/game/constants.ts` (valeurs provisoires, à équilibrer).

| Constante | Valeur | Rôle |
|---|---|---|
| `FINISH_DISTANCE` | `100` | Distance à parcourir |
| `COUNTDOWN_MS` | `3000` | Durée du compte à rebours |
| `BLOCK_MS` | `500` | Durée du blocage après trébuchement |
| `MIN_PLAYERS` | `2` | Joueurs minimum pour démarrer |
| `MAX_PLAYERS` | `4` | Joueurs maximum par partie |
| `RACE_ENDS_MS` | `10000` | Délai après la première arrivée (courses à 3 ou 4) |

## 3. Fonctions du Game Engine

Les fonctions suivantes sont exportées depuis `backend/src/game/engine.ts`.

### 3.1. createGame

**Signature :**
```typescript
createGame(): Game
```

**Comportement :**
- Créer une partie avec un identifiant unique (`randomUUID()`).
- Initialiser un tableau `players` vide.
- Initialiser `status` à `"waiting"`.
- Initialiser `finishDistance` à `FINISH_DISTANCE`.
- Initialiser les propriétés temporelles et `winnerId` à `null`.
- Retourner la partie créée.

### 3.2. addPlayer

**Signature :**
```typescript
addPlayer(game: Game, playerId: string): Player
```

**Comportement :**
- Si le joueur est déjà dans la partie, le retourner tel quel (appel idempotent).
- Vérifier que la partie est en attente, sinon `GAME_NOT_WAITING`.
- Vérifier qu'elle contient moins de `MAX_PLAYERS` joueurs, sinon `GAME_FULL`.
- Créer un joueur avec :
  - `position = 0`
  - `lastKey = null`
  - `blockedUntil = 0`
  - `status = "active"`
  - `finishedAt = null`
- Ajouter le joueur à `game.players`.
- Retourner le joueur créé.

### 3.3. startGame

**Signature :**
```typescript
startGame(game: Game, now: number): Game
```

**Comportement :**
- Vérifier que la partie est en attente, sinon `GAME_NOT_WAITING`.
- Vérifier qu'au moins `MIN_PLAYERS` joueurs sont présents, sinon `NOT_ENOUGH_PLAYERS`.
- Passer `status` à `"countdown"`.
- Définir `countdownEndsAt = now + COUNTDOWN_MS`.
- Retourner la partie mise à jour.

Le mode solo sera pris en charge ultérieurement.

### 3.4. handleInput

**Signature :**
```typescript
handleInput(
    game: Game,
    playerId: string,
    key: Key,
    now: number
): Player
```

**Comportement :**
- Rechercher le joueur. S'il n'existe pas, lever `UNKNOWN_PLAYER`.
- Faire avancer l'état temporel de la partie (fin du compte à rebours, délai de fin de course), comme `updateGame`.
- Ignorer la commande si la course n'est pas en cours, si le joueur n'est plus actif, ou s'il est bloqué (`now < blockedUntil`).
- Si la touche est différente de `lastKey` (ou si `lastKey` vaut `null`), alors l'alternance est correcte : `position` augmente de 1 et `lastKey` prend la valeur de la touche.
- Si la touche est identique à `lastKey`, le joueur trébuche : `blockedUntil = now + BLOCK_MS`, et **`lastKey` repasse à `null`**.
- Si le joueur atteint `finishDistance`, marquer son statut `"finished"` et enregistrer `finishedAt = now`, puis évaluer la fin de course (§4).
- Retourner le joueur actualisé.

**Règles retenues :**
- Pendant un trébuchement, les commandes sont ignorées.
- Après un trébuchement, `lastKey` vaut `null`. Le premier appui après le blocage est donc toujours valide, quelle que soit la touche.

### 3.5. updateGame

**Signature :**
```typescript
updateGame(game: Game, now: number): Game
```

**Comportement :**
- Si la partie est en `"countdown"` et que `now >= countdownEndsAt`, la passer à `"running"`, avec `startedAt = countdownEndsAt`. On prend l'instant théorique du départ et non `now`, pour ne pas dépendre de la fréquence du tick.
- Si la partie est en `"running"`, qu'un délai de fin (`raceEndsAt`) est actif et qu'il a expiré, marquer les joueurs encore actifs comme `"dnf"` et passer la partie à `"finished"`.
- Retourner la partie mise à jour.

Le serveur est responsable d'appeler régulièrement `updateGame()` (toutes les `TICK_MS` ms).

Le moteur reste responsable de décider des changements d'état.

### 3.6. abandonPlayer

**Signature :**
```typescript
abandonPlayer(game: Game, playerId: string, now: number): Player
```

**Comportement :**
- Rechercher le joueur. S'il n'existe pas, lever `UNKNOWN_PLAYER`.
- Faire avancer l'état temporel de la partie.
- Si la partie n'est pas terminée et que le joueur est actif, marquer son statut `"abandoned"`, puis évaluer la fin de course (§4).
- Retourner le joueur actualisé.

### 3.7. leaveGame

**Signature :**
```typescript
leaveGame(game: Game, playerId: string, now: number): void
```

Point d'entrée utilisé par le serveur à la déconnexion d'un joueur.

**Comportement :**
- Si le joueur n'existe pas, lever `UNKNOWN_PLAYER`.
- Si la partie est en `"waiting"`, retirer le joueur de `game.players`. Il libère sa place et n'apparaît pas dans les résultats.
- Sinon (compte à rebours, course ou partie terminée), déléguer à `abandonPlayer`.

## 4. Règles communes de fin de course

**Course à deux joueurs :**
- Le premier arrivé remporte immédiatement la partie.
- Un abandon entraîne la victoire de l'autre joueur encore actif, y compris pendant le compte à rebours.
- Dans tous les cas, `Game.status` passe à `"finished"`.

**Course à trois ou quatre joueurs :**
- Le premier arrivé devient le vainqueur.
- Un délai `raceEndsAt = now + RACE_ENDS_MS` démarre à cette première arrivée.
- Les autres joueurs continuent.
- La partie se termine lorsqu'il ne reste plus aucun joueur actif (tous ont terminé ou abandonné), ou lorsque le délai expire.
- Les joueurs encore actifs à l'expiration du délai sont marqués `"dnf"`.

## 5. Convention d'implémentation

- Les fonctions travaillent sur l'objet `Game` fourni.
- Elles peuvent modifier directement `Game` et ses joueurs.
- Les fonctions qui retournent `Game` renvoient le même objet mis à jour.
- Toutes les fonctions dépendant du temps reçoivent `now` en paramètre.
- Le Game Engine ne gère aucune connexion WebSocket.
- Le Game Engine n'envoie aucun message réseau.
- Le serveur WebSocket n'implémente aucune règle de déplacement ou de victoire.
- Les `GameError` sont remontées au serveur, qui les traite (par exemple en envoyant un message `error` au client).

## 6. Hors périmètre du contrat actuel

Les éléments suivants seront développés ultérieurement :

- Matchmaking automatique.
- Gestion simultanée de plusieurs parties (aujourd'hui, une seule partie globale côté serveur).
- Mode solo.
- Gestion des comptes utilisateurs.
- PostgreSQL et Prisma.
- Historique et statistiques.
- Mode deux joueurs sur un même clavier.
- Paramètres définitifs d'équilibrage.

Le protocole JSON entre les navigateurs et le serveur (`InputMessage`, `WelcomeMessage`, `StateMessage`, `ErrorMessage`) est défini dans `shared/types.ts`.

## 7. Répartition du travail

**Développeur A — `feat/websocket`**

Implémentation du serveur WebSocket, gestion des connexions, routage des commandes vers le Game Engine et diffusion des états.

**Développeur B — `feat/game-engine`**

Implémentation et tests des fonctions définies dans ce contrat.

Les deux développeurs doivent valider ensemble toute modification du contrat partagé.

---

**Fin du contrat — Version 0.2**
