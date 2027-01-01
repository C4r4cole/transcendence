# ft_transcendence — Backend Contract

**Version :** 0.7 (brouillon, `feat/lobby`)  
**Statut :** v0.3 validée par les deux développeurs (2026-12-04). La v0.4 remplace le délai après la première arrivée par un **délai global de course**. La v0.5 ajoute le **classement** (`Player.rank`), la **victoire par forfait** et la **fin de course quand il ne reste qu'un coureur**. La v0.6 remplace `MIN_PLAYERS` / `MAX_PLAYERS` par des **limites de joueurs propres à chaque partie** (`createGame(playerLimits)`), ce qui permet le **mode solo** côté engine. La v0.7 envoie `state` aux **membres du lobby** et non plus à tous les joueurs de la `Game` (§7.2), et refuse les espaces autour du pseudo (§6.2). Les v0.4 à v0.7 restent **à valider** par les deux développeurs. Les §1 à §5 (Game Engine) décrivent le comportement attendu de l'engine. Les types des §6 et §7 sont reportés dans `shared/types.ts`, et le comportement du lobby et du protocole est implémenté côté serveur (`feat/lobby`), mais **pas encore côté client**.  
**Périmètre :** Communication entre le serveur WebSocket, le Lobby Manager et le Game Engine, et protocole JSON entre les navigateurs et le serveur.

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

**Lobby Manager** (`backend/src/lobby/`)
- Gérer les joueurs identifiés (id et pseudo).
- Créer, lister, rejoindre, quitter et détruire les lobbys.
- Lancer une course à partir d'un lobby : créer la `Game` et y ajouter les membres **dans l'ordre du lobby**.
- Remettre le lobby en attente à la fin de la course, ou le détruire si le créateur est parti.
- Indiquer au serveur **à qui** envoyer quel message, sans envoyer lui-même de message réseau.

Le Game Engine doit fonctionner indépendamment de WebSocket. Le Lobby Manager aussi : il ne connaît pas les sockets et ne contient **aucune règle de course**. Il délègue tout ce qui concerne la course à l'engine.

```text
Navigateur ⇄ WebSocket Server ⇄ Lobby Manager ⇄ Game Engine
             (transport, JSON,    (lobbys,         (règles de
              validation)          joueurs)          course)
```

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
    rank: number | null;      // 1 = premier arrivé, null = non classé
}

export interface PlayerLimits {
    min: number;              // joueurs minimum pour démarrer
    max: number;              // joueurs maximum dans la partie
}

export interface Game {
    id: string;
    players: Player[];
    status: GameStatus;
    finishDistance: number;
    countdownEndsAt: number | null;
    startedAt: number | null;
    raceEndsAt: number | null;
    winnerId: string | null;  // null = pas (encore) de vainqueur
    playerLimits: PlayerLimits; // limites de joueurs de la partie (§3.1)
}
```

Les instants temporels sont exprimés en millisecondes. Ils sont fournis par l'appelant via le paramètre `now` de chaque fonction. Le serveur utilise `performance.now()`.

Le moteur ne lit jamais l'horloge lui-même, ce qui le rend déterministe et testable.

`dnf` signifie *Did Not Finish* : le joueur était encore en course quand la partie s'est terminée (délai expiré, ou fin de course décrite au §4).

**Classement et vainqueur** sont deux notions distinctes (`game_rules.md` §5.5) :
- `rank` mesure la **performance** : il n'est attribué qu'aux joueurs qui franchissent la ligne, dans l'ordre de franchissement. Un joueur classé a toujours un `finishedAt`.
- `winnerId` donne le **résultat** du match. C'est le joueur de rang 1, sauf en cas de **victoire par forfait** (§4) : le vainqueur n'a alors ni rang ni `finishedAt`.
- Invariant : si un joueur a `rank === 1`, alors `winnerId` vaut son `id`.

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
| `GAME_FULL` | Ajout d'un joueur alors que `game.playerLimits.max` est atteint |
| `NOT_ENOUGH_PLAYERS` | Démarrage avec moins de `game.playerLimits.min` joueurs |
| `UNKNOWN_PLAYER` | `playerId` absent de la partie |

Toute autre exception est un bug : du moteur, ou de son appelant quand celui-ci passe des paramètres invalides (par exemple des limites de joueurs incohérentes à `createGame`, §3.1). Ce n'est pas un refus de jeu : elle n'est pas envoyée au client sous forme de code.

### 2.2. Constantes

Fichier : `backend/src/game/constants.ts` (valeurs provisoires, à équilibrer).

| Constante | Valeur | Rôle |
|---|---|---|
| `FINISH_DISTANCE` | `100` | Distance à parcourir |
| `COUNTDOWN_MS` | `3000` | Durée du compte à rebours |
| `BLOCK_MS` | `500` | Durée du blocage après trébuchement |
| `RACE_TIMEOUT_MS` | `60000` | Durée maximale d'une course, comptée depuis la fin du compte à rebours |

Les limites de joueurs dépendent du type de partie (`game_rules.md` §2). Elles sont définies dans le même fichier, et l'appelant choisit celle qu'il passe à `createGame` (§3.1) :

| Constante | Valeur (`PlayerLimits`) | Type de partie |
|---|---|---|
| `SOLO_LIMITS` | `{ min: 1, max: 1 }` | Solo |
| `LOCAL_LIMITS` | `{ min: 2, max: 2 }` | Multijoueur local |
| `ONLINE_LIMITS` | `{ min: 2, max: 4 }` | Multijoueur en ligne |

## 3. Fonctions du Game Engine

Les fonctions suivantes sont exportées depuis `backend/src/game/engine.ts`.

### 3.1. createGame

**Signature :**
```typescript
createGame(playerLimits: PlayerLimits): Game
```

**Paramètre :** les limites de joueurs de la partie. L'appelant passe l'une des constantes du §2.2, selon le type de partie, par exemple `createGame(ONLINE_LIMITS)`.

L'engine ne connaît pas le type de partie : il n'applique que ces limites. Savoir si une partie est solo, locale ou en ligne (par exemple pour décider de l'enregistrer) reste du ressort du serveur.

**Comportement :**
- Vérifier que les limites sont cohérentes : deux entiers, avec `1 <= min <= max`. Sinon, lever une `RangeError` : c'est une erreur de programmation de l'appelant (§2.1), et non une `GameError`.
- Créer une partie avec un identifiant unique (`randomUUID()`).
- Initialiser un tableau `players` vide.
- Initialiser `status` à `"waiting"`.
- Initialiser `finishDistance` à `FINISH_DISTANCE`.
- Initialiser les propriétés temporelles et `winnerId` à `null`.
- Enregistrer une **copie** des limites dans `playerLimits`. Une copie, et non l'objet reçu, pour qu'une modification de la partie ne puisse pas modifier la constante partagée par toutes les parties.
- Retourner la partie créée.

### 3.2. addPlayer

**Signature :**
```typescript
addPlayer(game: Game, playerId: string): Player
```

**Comportement :**
- Si le joueur est déjà dans la partie, le retourner tel quel (appel idempotent).
- Vérifier que la partie est en attente, sinon `GAME_NOT_WAITING`.
- Vérifier qu'elle contient moins de `game.playerLimits.max` joueurs, sinon `GAME_FULL`.
- Créer un joueur avec :
  - `position = 0`
  - `lastKey = null`
  - `blockedUntil = 0`
  - `status = "active"`
  - `finishedAt = null`
  - `rank = null`
- Ajouter le joueur à `game.players`.
- Retourner le joueur créé.

### 3.3. startGame

**Signature :**
```typescript
startGame(game: Game, now: number): Game
```

**Comportement :**
- Vérifier que la partie est en attente, sinon `GAME_NOT_WAITING`.
- Vérifier qu'au moins `game.playerLimits.min` joueurs sont présents, sinon `NOT_ENOUGH_PLAYERS`.
- Passer `status` à `"countdown"`.
- Définir `countdownEndsAt = now + COUNTDOWN_MS`.
- Définir `raceEndsAt = countdownEndsAt + RACE_TIMEOUT_MS` (délai global, voir §4).
- Retourner la partie mise à jour.

Le délai part de la fin du compte à rebours : la course dure donc réellement `RACE_TIMEOUT_MS`, compte à rebours **non inclus**.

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
- Si le joueur atteint `finishDistance` :
  - marquer son statut `"finished"` et enregistrer `finishedAt = now` ;
  - lui attribuer le rang suivant (plus grand rang déjà attribué + 1) ;
  - s'il est rang 1, définir `winnerId` = son `id` ;
  - puis évaluer la fin de course (§4).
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
- Si la partie est en `"running"`, évaluer la fin de course (§4) : délai global expiré, ou un seul coureur restant.
- Retourner la partie mise à jour.

L'évaluation a lieu à chaque appel, pas seulement après une arrivée ou un abandon. C'est ce qui applique un abandon survenu pendant le compte à rebours dès le départ de la course (§4).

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

La fin de course n'est évaluée que lorsque la partie est en `"running"`. Les mêmes règles valent quel que soit le nombre de joueurs, sauf la règle 2, qui ne concerne que les courses **à plusieurs** (`game.players.length > 1`). Elles sont vérifiées dans cet ordre :

**1. Délai global expiré :**
- `raceEndsAt = countdownEndsAt + RACE_TIMEOUT_MS` est fixé par `startGame`. Il ne change plus ensuite (la première arrivée ne le modifie pas).
- À son expiration, les joueurs encore actifs sont marqués `"dnf"` et la partie passe à `"finished"`.
- `winnerId` n'est pas modifié : si personne n'est arrivé avant l'expiration, il reste à `null` et il n'y a pas de vainqueur.

**2. Course à plusieurs, il ne reste qu'un coureur actif :** la partie passe à `"finished"`.
- **Quelqu'un est déjà arrivé** (`winnerId` défini) : le dernier coureur encore actif est marqué `"dnf"`, sans rang. À 2 joueurs, c'est ce qui termine la partie dès la première arrivée.
- **Personne n'est arrivé** (`winnerId === null`) et il reste un seul coureur, parce que tous les autres ont abandonné : il gagne **par forfait**. `winnerId` = son `id`, il garde le statut `"active"`, et il n'a ni `rank` ni `finishedAt`.

**3. Plus aucun coureur actif** (tous sont arrivés ou ont abandonné) : la partie passe à `"finished"`, sans autre changement.

**Course solo :** la règle 2 ne s'applique pas, puisque le joueur n'a pas d'adversaire. Il court jusqu'à ce qu'il franchisse la ligne, abandonne, ou que le délai expire. S'il franchit la ligne, il obtient `rank = 1` et devient `winnerId`, comme le premier arrivé d'une course à plusieurs (l'invariant du §2 est conservé).

**Abandon pendant le compte à rebours :** le joueur est marqué `"abandoned"` tout de suite, mais la fin de course n'est évaluée qu'au passage en `"running"`. S'il ne reste alors qu'un coureur, il gagne par forfait au départ de la course.

**Exemples :**

| Situation | Résultat |
|---|---|
| 2 joueurs, A arrive | A rang 1 et vainqueur, B `dnf`, partie terminée |
| 2 joueurs, B abandonne | A vainqueur par forfait (sans rang), partie terminée |
| 2 joueurs, délai expiré | A et B `dnf`, `winnerId = null` |
| 3 joueurs, A puis B arrivent | A rang 1 et vainqueur, B rang 2, C `dnf`, partie terminée |
| 3 joueurs, A arrive puis B abandonne | A vainqueur, C `dnf`, partie terminée |
| 3 joueurs, A et B abandonnent | C vainqueur par forfait (sans rang), partie terminée |
| 3 joueurs, A abandonne | B et C continuent |
| Solo, A arrive | A rang 1 et vainqueur, partie terminée |
| Solo, A abandonne | A `"abandoned"`, `winnerId = null`, partie terminée |
| Solo, délai expiré | A `dnf`, `winnerId = null` |

## 5. Convention d'implémentation

- Les fonctions travaillent sur l'objet `Game` fourni.
- Elles peuvent modifier directement `Game` et ses joueurs.
- Les fonctions qui retournent `Game` renvoient le même objet mis à jour.
- Toutes les fonctions dépendant du temps reçoivent `now` en paramètre.
- Le Game Engine ne gère aucune connexion WebSocket.
- Le Game Engine n'envoie aucun message réseau.
- Le serveur WebSocket et le Lobby Manager n'implémentent aucune règle de déplacement ou de victoire.
- Les `GameError` et `LobbyError` sont remontées au serveur, qui les traite en envoyant un message `error` au client.
- **Concurrence :** Node.js traite les messages un par un (un seul thread). Chaque message doit être traité **de façon synchrone**, sans `await` entre la vérification d'une condition et la modification de l'état. Par exemple, entre « le lobby a moins de 4 joueurs » et « j'ajoute le joueur ». Cette règle suffit à éviter que deux joueurs prennent la même place.

## 6. Lobby

Règles fonctionnelles : `game_rules.md` §2.3, §5.5 et §6.

### 6.1. Structures

À ajouter dans `shared/types.ts`.

```typescript
export type LobbyStatus = "open" | "racing";

export interface LobbyMember {
    id: string;          // même identifiant que Player.id dans la Game
    name: string;        // pseudo choisi au message "hello"
}

export interface Lobby {
    id: string;
    creatorId: string;
    members: LobbyMember[];   // dans l'ordre d'arrivée dans le lobby
    status: LobbyStatus;
    gameId: string | null;    // course en cours, null si "open"
}

// Version allégée, envoyée dans la liste des lobbys.
export interface LobbySummary {
    id: string;
    creatorName: string;
    playerCount: number;
    maxPlayers: number;       // ONLINE_LIMITS.max
    status: LobbyStatus;
}

export type LobbyErrorCode =
    | "NOT_IDENTIFIED"        // message envoyé avant "hello"
    | "ALREADY_IDENTIFIED"    // second "hello"
    | "INVALID_NAME"
    | "NAME_TAKEN"
    | "INVALID_MESSAGE"       // JSON invalide ou message mal formé
    | "ALREADY_IN_LOBBY"
    | "NOT_IN_LOBBY"
    | "LOBBY_NOT_FOUND"
    | "LOBBY_FULL"
    | "LOBBY_RACING"
    | "NOT_CREATOR";

export type ErrorCode = GameErrorCode | LobbyErrorCode;
```

Le Lobby Manager lève une `LobbyError(code)`, construite sur le même modèle que `GameError`.

### 6.2. Pseudo

- **Format :** 3 à 16 caractères, parmi les lettres, les chiffres, `_` et `-`. Le pseudo est validé tel qu’il est saisi. Tout espace entraîne une erreur `INVALID_NAME`, y compris au début ou à la fin du pseudo.
- La validation se fait **côté client et côté serveur** (exigence obligatoire du sujet).
- Le pseudo est **unique parmi les joueurs connectés**. Sinon : `NAME_TAKEN`.
- Le pseudo est libéré à la déconnexion.
- C'est une solution temporaire : l'authentification remplacera plus tard le pseudo par le compte utilisateur.

### 6.3. Règles

| Action | Conditions | Effet |
|---|---|---|
| Créer | Être identifié et ne pas déjà être dans un lobby | Nouveau lobby `"open"`. Le créateur en est le premier membre. |
| Rejoindre | Être identifié, ne pas être dans un lobby. Le lobby doit exister, être `"open"` et avoir moins de 4 membres (limite en ligne, §3.1). | Le joueur est ajouté **à la fin** de `members`. |
| Quitter (lobby `"open"`) | Être dans un lobby | Un membre est retiré de `members`. Si c'est **le créateur**, le lobby est **détruit**. |
| Quitter (lobby `"racing"`) | Être dans un lobby | Appel de `leaveGame`, donc **abandon définitif**, puis le joueur est retiré de `members`. Si c'est le créateur, la course **continue**, et le lobby est détruit **à la fin de la course**. |
| Lancer | Être **le créateur**, lobby `"open"`, au moins 2 membres (limite en ligne, §3.1) | `createGame(ONLINE_LIMITS)`, puis `addPlayer` pour chaque membre **dans l'ordre de `members`**, puis `startGame`. Le lobby passe en `"racing"` avec `gameId` renseigné. |
| Fin de course | La `Game` passe à `"finished"` (détecté dans le tick) | Si le créateur est toujours membre, le lobby repasse en `"open"` avec `gameId = null`. Sinon, il est détruit. |
| Déconnexion | — | Même effet que « Quitter », puis le joueur est oublié et son pseudo est libéré. |

Comme les joueurs sont ajoutés dans l'ordre de `members`, **l'ordre de `game.players` est l'ordre du lobby**. C'est dans cet ordre que sont affichés les joueurs non classés (`game_rules.md` §5.5).

Un joueur est dans **au plus un lobby** à la fois.

## 7. Protocole client ↔ serveur

Tous les messages sont des objets JSON avec un champ `type`. Le serveur **valide chaque message reçu** avec un type guard avant de l'utiliser.

### 7.1. Client → serveur

```typescript
export type ClientMessage =
    | HelloMessage
    | ListLobbiesMessage
    | CreateLobbyMessage
    | JoinLobbyMessage
    | LeaveLobbyMessage
    | StartRaceMessage
    | InputMessage;

export interface HelloMessage       { type: "hello"; name: string; }
export interface ListLobbiesMessage { type: "listLobbies"; }
export interface CreateLobbyMessage { type: "createLobby"; }
export interface JoinLobbyMessage   { type: "joinLobby"; lobbyId: string; }
export interface LeaveLobbyMessage  { type: "leaveLobby"; }
export interface StartRaceMessage   { type: "startRace"; }
export interface InputMessage       { type: "input"; key: Key; }   // inchangé
```

| Message | Erreurs possibles | Réponse en cas de succès |
|---|---|---|
| `hello` | `ALREADY_IDENTIFIED`, `INVALID_NAME`, `NAME_TAKEN` | `welcome` au joueur, puis `lobbyList` |
| `listLobbies` | `NOT_IDENTIFIED` | `lobbyList` au joueur |
| `createLobby` | `NOT_IDENTIFIED`, `ALREADY_IN_LOBBY` | `lobbyState` au joueur, et `lobbyList` à ceux qui ne sont dans aucun lobby |
| `joinLobby` | `NOT_IDENTIFIED`, `ALREADY_IN_LOBBY`, `LOBBY_NOT_FOUND`, `LOBBY_FULL`, `LOBBY_RACING` | `lobbyState` à tous les membres, et `lobbyList` à ceux qui ne sont dans aucun lobby |
| `leaveLobby` | `NOT_IDENTIFIED`, `NOT_IN_LOBBY` | `lobbyState` (ou `lobbyClosed`) aux membres restants, `lobbyList` au joueur qui part et à ceux qui ne sont dans aucun lobby |
| `startRace` | `NOT_IDENTIFIED`, `NOT_IN_LOBBY`, `NOT_CREATOR`, `LOBBY_RACING`, `NOT_ENOUGH_PLAYERS` | `lobbyState` (`"racing"`) aux membres, puis des `state` à chaque tick |
| `input` | `NOT_IDENTIFIED`. Un input reçu hors course est **ignoré** (pas d'erreur). | Aucune réponse directe. Le prochain `state` reflète le déplacement. |

Un message qui n'est pas du JSON valide, ou dont le `type` ou les champs sont incorrects, donne `INVALID_MESSAGE`.

### 7.2. Serveur → client

```typescript
export type ServerMessage =
    | WelcomeMessage
    | LobbyListMessage
    | LobbyStateMessage
    | LobbyClosedMessage
    | StateMessage
    | ErrorMessage;

export interface WelcomeMessage     { type: "welcome"; playerId: string; name: string; }
export interface LobbyListMessage   { type: "lobbyList"; lobbies: LobbySummary[]; }
export interface LobbyStateMessage  { type: "lobbyState"; lobby: Lobby; }
export interface LobbyClosedMessage { type: "lobbyClosed"; lobbyId: string; reason: "creatorLeft"; }
export interface StateMessage       { type: "state"; game: Game; }        // inchangé
export interface ErrorMessage       { type: "error"; code: ErrorCode; }   // élargi
```

| Message | Destinataires | Quand |
|---|---|---|
| `welcome` | Le joueur | Après un `hello` réussi. Le serveur **n'envoie plus** `welcome` dès la connexion. |
| `lobbyList` | Le joueur qui le demande, **et automatiquement** tous les joueurs identifiés qui ne sont dans aucun lobby, à chaque changement de la liste | Création ou destruction d'un lobby, changement du nombre de joueurs ou du statut. La liste reste ainsi à jour en temps réel. |
| `lobbyState` | Tous les membres du lobby | À chaque changement du lobby : arrivée, départ, début ou fin de course |
| `lobbyClosed` | Les membres restants | Destruction du lobby parce que le créateur est parti. Les joueurs reviennent alors à la liste. |
| `state` | Les membres du lobby dont la course est en cours. Un joueur qui a quitté le lobby n'en reçoit plus, même s'il reste dans `Game.players` (`"abandoned"`). | À chaque tick pendant le compte à rebours et la course, plus un dernier `state` quand la partie est `"finished"`. |
| `error` | Le joueur concerné | Une requête refusée |

**Noms des joueurs pendant la course :** `Game.players` ne contient que des identifiants. Le client fait le lien avec les pseudos grâce au dernier `lobbyState` reçu, et doit **conserver les pseudos** des joueurs partis en cours de route, pour les afficher dans les résultats.

## 8. Scénarios de référence

Ces scénarios servent à vérifier le contrat, et plus tard de base aux tests.

**A. Course normale à 3**
1. Alice, Bob et Chloé envoient `hello`. Chacun reçoit `welcome` puis `lobbyList` (vide).
2. Alice envoie `createLobby` : elle reçoit `lobbyState` (`members: [Alice]`), et Bob et Chloé reçoivent `lobbyList` (1 lobby).
3. Bob, puis Chloé, envoient `joinLobby`. Les membres reçoivent `lobbyState` (`[Alice, Bob, Chloé]`).
4. Bob envoie `startRace` et reçoit `error NOT_CREATOR`.
5. Alice envoie `startRace`. Les trois reçoivent `lobbyState` (`"racing"`), puis des `state`.
6. Course : Bob arrive (rang 1, `winnerId = Bob`), puis Alice (rang 2). Chloé est la dernière en course : la partie se termine et Chloé est `dnf`, sans rang. Les trois reçoivent le dernier `state`, puis `lobbyState` (`"open"`). Ils peuvent relancer une course.

**B. Le créateur part avant la course**
1. Le lobby d'Alice contient `[Alice, Bob]`. Alice envoie `leaveLobby` (ou ferme l'onglet).
2. Bob reçoit `lobbyClosed` (`"creatorLeft"`) puis `lobbyList`.

**C. Le créateur part pendant la course à 3**
1. Alice se déconnecte en pleine course : elle est `abandoned` (non classée) et retirée de `members`. Bob et Chloé reçoivent `lobbyState`, et la course continue.
2. Fin de course : Bob et Chloé reçoivent le dernier `state`, puis `lobbyClosed`.

**D. Déconnexion dans une course à 2**
1. Bob se déconnecte : l'engine fait gagner Alice par forfait et termine la partie.
2. Alice reçoit le dernier `state` (`winnerId = Alice`, `rank = null`), puis `lobbyState` (`"open"`, `[Alice]`).

**E. Deux joueurs veulent la 4ᵉ place**
1. Le lobby contient 3 joueurs. Dan et Eve envoient `joinLobby` au même moment.
2. Les messages sont traités l'un après l'autre (§5) : le premier entre, le second reçoit `LOBBY_FULL`.

## 9. Hors périmètre du contrat actuel

Les éléments suivants seront développés ultérieurement :

- **Reconnexion** (`feat/reconnection`) : identifier un joueur au-delà de sa connexion, par exemple avec un token, pour qu'il retrouve son lobby et voie les résultats. Il faudra étendre `hello` et `welcome`.
- Mode solo côté serveur et protocole : créer une partie solo depuis le client. L'engine le gère déjà (§3.1, §4).
- Mode deux joueurs sur un même clavier : une connexion pilote deux joueurs. L'engine le gère déjà avec `createGame(LOCAL_LIMITS)`, mais le serveur et le protocole restent à définir.
- Gestion des comptes utilisateurs (le compte remplacera le pseudo).
- Système d'amis.
- PostgreSQL et Prisma.
- Historique, statistiques et classements.
- Paramètres définitifs d'équilibrage.

## 10. Répartition du travail

**Piste A — `echatela` : Game Engine**

Engine, tests, classement final (`feat/ranking`), délai global de course, mode solo.

**Piste B — `C4r4cole` : WebSocket Server et Lobby Manager**

Lobby Manager, routage et validation des messages du §7, diffusion vers les bons destinataires, et suppression de la partie globale actuelle.

Les deux développeurs doivent valider ensemble toute modification du contrat partagé, et en particulier les structures de `shared/types.ts`.

---

**Fin du contrat — Version 0.7 (brouillon)**
