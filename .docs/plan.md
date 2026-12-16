# ft_transcendence — Plan des prochains jours

**Rédigé le :** 2026-12-04  
**Pour :** `echatela` et `C4r4cole` (2 nouveaux coéquipiers arrivent bientôt)  
**Horizon :** ~2 semaines, en 3 phases  
**Référence modules :** `transcendence_modules.md` (15 points visés)

---

## 1. Où on en est

### Ce qui marche
- Le **Game Engine** (`backend/src/game/engine.ts`) est complet pour une course en ligne : alternance, trébuchement, compte à rebours, arrivée, abandon, `dnf`. Il est aligné sur `backend_contract.md` v0.2.
- Le **serveur WebSocket** (`backend/src/server.ts`) valide les inputs avec un type guard, appelle l'engine, diffuse l'état et fait tourner un tick de 50 ms.
- Le **frontend** se connecte, envoie ← → et affiche sa propre position.
- Le backend et le frontend **compilent sans erreur** (`tsc`) et le **lint est propre**.

### Ce que l'analyse du code a révélé

| # | Constat | Où | Impact |
|---|---|---|---|
| 1 | Une seule partie globale : un 3ᵉ joueur qui arrive pendant une course reçoit `GAME_NOT_WAITING`, reste branché sur cette partie, et chacun de ses inputs lève ensuite `UNKNOWN_PLAYER`. | `server.ts`, `onConnection` | Bloque le multi-utilisateurs (obligatoire) |
| 2 | La partie démarre **dès 2 joueurs**, donc une course à 3 ou 4 est impossible en pratique. | `server.ts`, `onConnection` | Bloque le module *Multiplayer 3+*. Sera résolu par le lobby (lancement par les joueurs). |
| 3 ✅ | Quand une partie se termine **dans le tick** (délai `dnf` expiré), l'état final n'est **jamais diffusé** avant que la partie soit supprimée. | `server.ts`, `setInterval` | Les clients ne voient pas le résultat |
| 4 ✅ | `games.set(g.id, game)` enregistre la nouvelle partie sous l'**ancien** id. | `server.ts`, `setInterval` | Bug latent |
| 5 | Après une partie, les joueurs connectés ne sont pas replacés dans une nouvelle partie. Il faut recharger la page. | `server.ts` | UX |
| 6 | Le `playerId` est un UUID aléatoire **généré à chaque connexion**. Un joueur qui se reconnecte devient donc un inconnu. | `server.ts` | Bloque le module *Remote players* (reconnexion) |
| 7 | Aucun délai global de course : si les joueurs ne tapent plus, la partie ne se termine jamais. Même chose dans une course à 3 ou plus où personne n'a encore fini. | `engine.ts` | Parties zombies |
| 8 | En dev, `StrictMode` monte le composant deux fois, ce qui ouvre puis ferme un premier WebSocket. Cela peut produire un warning dans la console. | `App.tsx` | Le sujet exige **0 warning dans la console** |
| 9 | Le frontend utilise `ws://localhost:3000` en dur, le port 3000 est aussi en dur côté serveur, et `logState` affichait des logs à chaque input (✅ corrigé). | `App.tsx`, `server.ts` | Gênant pour Docker et HTTPS |
| 10 ✅ | Des artefacts de build sont versionnés : `backend/tsconfig.tsbuildinfo` et `shared/types.js`. | git | Propreté |
| 11 | Il n'y a **aucun test** de l'engine. | — | Risque de régression |

---

## 2. Phase 0 — Remise à plat (jour 1, **à deux**)

Objectif : partir d'une `dev` propre avant de se répartir le travail.

- [x] Commiter le déplacement des docs vers `.docs/`, ainsi que le contrat v0.2 et les conventions de branches.
- [x] Retirer de git les artefacts de build (constat 10) et compléter `.gitignore`.
- [x] Corriger les constats **3 et 4** et alléger `logState`. Ce sont de petits fixes qui se font sur `feat/ws-engine-integration`.
- [ ] Ouvrir une **PR `feat/ws-engine-integration` → `dev`** et la faire relire par l'autre.
- [ ] Optionnel : protéger `main` et `dev` sur GitHub (PR obligatoire et une review).
- [x] **Décider ensemble** des paramètres de `game_rules.md` §9 (v1.1, 2026-12-04) :
  - ✅ Pas de matchmaking automatique : un **lobby**, et la course est **lancée par les joueurs** quand les amis sont connectés.
  - ✅ Course à deux : un abandon ou une déconnexion fait gagner l'autre joueur.
  - ✅ ~~Joueurs `dnf` classés selon la distance parcourue.~~ Révisé le 2026-12-07 : seuls les joueurs **arrivés** sont classés, `dnf` et abandons sont **non classés** (`game_rules.md` v1.2 §5.5).
  - ⏸ Paramètres de gameplay (distances, durée du blocage, délais) : en suspens jusqu'aux tests de jeu.
  - ✅ Lobby : on le rejoint depuis une **liste**, le **créateur** est le seul à lancer la course, et le lobby est **détruit** si le créateur le quitte.
  - ✅ Classement : les non-classés sont affichés dans l'**ordre d'arrivée dans le lobby**. Pas d'égalité entre arrivés : le rang est attribué au franchissement de la ligne.
  - ✅ Les courses en multijoueur local **ne sont pas enregistrées**.
  - ✅ Si le créateur quitte pendant une course, la course continue (il est compté comme abandon) et le lobby est détruit à la fin.
  - ✅ Une déconnexion pendant une course est un **abandon définitif** : pas de reprise de place à la reconnexion.
  - ✅ En solo, le **meilleur temps** est enregistré et il y a un **classement solo**.
- [x] **Protocole v2 validé : `backend_contract.md` v0.3** (§6 Lobby, §7 Protocole, §8 Scénarios). Les types sont reportés dans `shared/types.ts`.
- [x] ~~Définir ensemble le protocole v2~~ dans `shared/types.ts` (par exemple `listLobbies`, `createLobby`, `joinLobby`, `leaveLobby`, `startRace`, `lobbyList`, `lobbyState`, `lobbyClosed`...) et le documenter dans `backend_contract.md` v0.3. C'est l'**interface entre les deux pistes** : une fois figée, chacun peut avancer de son côté sans se bloquer.

---

## 3. Phase 1 — Deux pistes en parallèle (jours 2 à 7)

La répartition suit ce que chacun a déjà construit : `echatela` a fait l'engine et le premier frontend, `C4r4cole` a fait le serveur WebSocket et le setup du backend.

### 🅰 Piste A — `echatela` : le jeu (engine + écran de jeu)

Modules concernés : **Jeu complet**, **Multiplayer 3+**, et une partie de **Design system**.

| Branche | Tâche | Terminé quand… |
|---|---|---|
| `test/game-engine` | Mettre en place un runner de tests (à choisir : `node:test` ou `vitest`) et tester l'engine : alternance, trébuchement, blocage, fin à 2, fin à 3 ou 4 avec délai, `dnf`, abandon pendant le compte à rebours, `leaveGame` en `waiting`, course solo (arrivée, abandon, délai), limites de joueurs invalides. | Tous les cas de `backend_contract.md` §3 et §4 sont couverts. |
| ✅ `feat/race-timeout` | Ajouter un délai global de course (constat 7) : engine, constante et mise à jour du contrat. Sa durée exacte est un paramètre de gameplay, donc on met une valeur provisoire. | Une partie ne peut plus rester bloquée indéfiniment. |
| ✅ `feat/ranking` | Attribuer le **rang** au joueur **au moment où il franchit la ligne**. Les `dnf` et les abandons ne sont pas classés, et sont affichés dans l'ordre du lobby (`game_rules.md` §5.5). C'est une règle de jeu, donc elle va dans l'engine (avec une mise à jour du contrat) et elle doit être testée. | Le classement est calculé par l'engine, et le front ne fait que l'afficher. |
| `feat/game-ui` | Écran de course : piste, un couloir par joueur, mise en évidence de « moi », compte à rebours 3-2-1-GO, retour visuel du trébuchement, écran de résultats (classement, temps, abandons, dnf). | On peut jouer une course de 2 à 4 joueurs uniquement avec le visuel, sans regarder les logs. |
| `feat/local-multiplayer` | Mode 2 joueurs sur un clavier (←→ et touches physiques `KeyA` / `KeyD`, `game_rules.md` §3). **Conçu le 2026-12-15 :** la partie tourne **sur le serveur**, comme le solo (un seul chemin d'exécution). L'engine n'a rien à changer : `createGame(LOCAL_LIMITS)`. Le serveur associe **plusieurs joueurs à une connexion**, et le message `input` porte un **numéro de joueur** (slot) que le serveur cherche dans la liste de cette connexion, jamais un `playerId` fourni par le client. **Bloqué par `feat/lobby`** (refactor connexion ≠ joueur dans `server.ts`). Le protocole est à définir avec B. | Deux joueurs sur une même machine s'affrontent. |
| 🟡 `feat/solo-mode` | Course solo. Ce n'est plus optionnel, car le solo alimente le meilleur temps et le **classement solo** (module stats). **Partie engine faite (PR, contrat v0.6) :** chaque partie a ses limites de joueurs (`createGame(playerLimits)`, `SOLO_LIMITS` / `LOCAL_LIMITS` / `ONLINE_LIMITS`), et la règle du dernier coureur restant ne s'applique qu'aux courses à plusieurs. L'engine ne connaît pas le mode de jeu, qui reste une notion du serveur. **Reste :** créer une partie solo depuis le client (serveur et protocole, après `feat/lobby`), et afficher le temps final. | Un joueur seul peut finir une course, et son temps est disponible pour être enregistré. |

**Questions à se poser sur cette piste :**
- Faut-il que l'engine reste **pur** pour le timeout (avec `now` passé en paramètre), ou le serveur doit-il s'en charger ? Relire §5 du contrat.
- Pour l'UI : le serveur envoie l'état toutes les 50 ms. Comment rendre l'animation fluide entre deux états ?
- Quel framework CSS choisir (Tailwind ?) ? C'est obligatoire dans le sujet, et c'est la base du design system.

### 🅱 Piste B — `C4r4cole` : le réseau et l'infra

Modules concernés : **WebSocket temps réel**, **Remote players**, **Multiplayer 3+** (côté serveur) et **framework**. Cette piste couvre aussi l'exigence obligatoire de **HTTPS et Docker**.

| Branche | Tâche | Terminé quand… |
|---|---|---|
| `feat/lobby` | Remplacer la partie globale par un **gestionnaire de lobbys** (plusieurs lobbys et courses en parallèle). Un joueur crée un lobby, d'autres le rejoignent (2 à 4 joueurs), puis les joueurs lancent la course. Après la course, on revient au lobby pour rejouer. Corrige les constats 1, 2 et 5. | 2 groupes d'onglets jouent deux courses simultanées, une course à 3 ou 4 est possible, et on peut rejouer sans recharger. |
| `feat/reconnection` | Identifier un joueur **au-delà de sa connexion**. Avant l'arrivée de l'auth, cela peut passer par un token de session stocké côté client. Une déconnexion en course vaut abandon définitif, mais à la reconnexion, le joueur est **reconnu** : il retrouve son lobby, voit la course se terminer (en spectateur) et voit les résultats. Le client se reconnecte aussi automatiquement après une coupure réseau. Corrige le constat 6. | Après un F5 ou une coupure en pleine course, le joueur est marqué comme ayant abandonné, puis il revient dans son lobby et voit les résultats. ⚠ Voir la remarque sur le module *Remote players* ci-dessous. |
| `feat/docker` | `docker-compose.yml` avec backend et frontend (build), lancé par **une seule commande**, plus `.env` / `.env.example` (port, etc.). | `docker compose up --build` lance tout. |
| `feat/nginx` | NGINX en reverse proxy, **HTTPS et WSS** avec un certificat auto-signé, routage de `/ws` et des fichiers du front. Le front n'a plus d'URL en dur (constat 9). | Le jeu fonctionne sur `https://localhost` et la console est propre. |

⚠ **Risque sur le module *Remote players* (2 pts).** Le sujet exige de « handle network latency and disconnections gracefully » et d'« implement reconnection logic ». L'abandon définitif reste compatible avec ça, **à condition** que la reconnexion fasse vraiment quelque chose de visible : le joueur est reconnu, retrouve son lobby, voit l'état de la course et les résultats. Un simple « tu as été déconnecté, recharge la page » risque d'être refusé en évaluation. Avec 1 seul point de marge, ce point est à soigner.

**Questions à se poser sur cette piste :**
- Où ranger le gestionnaire de lobbys ? Dans `backend/src/websocket/` ou dans un nouveau dossier ? Rappel : il ne doit contenir **aucune règle de jeu**.
- Plusieurs connexions peuvent arriver en même temps : comment éviter qu'un même joueur se retrouve dans deux lobbys, ou que deux joueurs prennent la 4ᵉ place en même temps ? (exigence obligatoire : « no race conditions »)
- Pourquoi `wss://` est-il obligatoire ici, et pourquoi le trafic NGINX → backend peut-il rester en clair ? Relire le sujet §III.3.

### Points de synchro A ↔ B
- **Contrat et `shared/types.ts`** : toute modification se valide à deux (`backend_contract.md` §7).
- **Quand B a fini le lobby**, A branche l'UI dessus : écran du lobby (joueurs présents, bouton de lancement), puis transition vers la course et retour au lobby.
- **Point rapide chaque jour** (10 minutes) : ce qui est fait, ce qui bloque, et les changements du contrat.
- **Chaque PR vers `dev` est relue par l'autre.** Cela compte aussi pour l'évaluation, qui demande « How each member contributed ».

---

## 4. Phase 2 — Arrivée des 2 nouveaux (à partir d'environ J7)

Les modules et exigences ci-dessous sont **volontairement laissés de côté** pour donner aux nouveaux des sujets à eux, avec des commits visibles. Ils dépendent tous de Docker, donc la piste B doit avoir avancé.

| Bloc | Contenu | Type |
|---|---|---|
| **BDD + Prisma** | Service PostgreSQL dans Docker, schéma Prisma (User, Match, MatchPlayer...). C'est le module ORM. | Module mineur + obligatoire |
| **Auth** | Inscription et connexion par email et mot de passe (hash + sel), validation front et back. Elle remplacera le token de session de `feat/reconnection`. | **Obligatoire** |
| **Stats et historique** | Enregistrer les résultats de course, avoir une page d'historique et des statistiques. Attention : `performance.now()` n'est pas une date réelle, il faut une vraie date pour la BDD. | Module mineur |
| **Monitoring** | Prometheus et Grafana : métriques du backend (parties en cours, joueurs connectés...), dashboards, alertes, accès sécurisé. | Module majeur |
| **Design system** | Au moins 10 composants réutilisables, avec palette, typographie et icônes, en partant de ce que A aura fait pour l'UI. | Module mineur |
| **Pages légales** | Privacy Policy et Terms of Service avec un vrai contenu, accessibles depuis le footer. | **Obligatoire (sinon rejet)** |

Pour l'accueil des nouveaux : leur faire lire `.docs/`, lancer le projet, faire une première petite PR (par exemple les pages légales), puis attribuer les **rôles PO, PM et Tech Lead**.

---

## 5. Suivi des modules (15 points visés)

| Module | Pts | Piste | État au 2026-12-16 |
|---|---:|---|---|
| Framework front + back | 2 | A + B | ✅ en place (React + Fastify) |
| WebSocket temps réel | 2 | B | 🟡 base OK, gestion des déconnexions et de plusieurs parties à faire |
| Jeu complet | 2 | A | 🟡 engine OK (délai, classement, limites de joueurs et solo), UI et résultats à faire, solo et local à brancher côté serveur |
| Remote players | 2 | B | 🔴 reconnexion à faire (abandon définitif, mais le joueur doit être reconnu et retrouver son lobby) |
| Multiplayer 3+ | 2 | A + B | 🔴 engine OK, à débloquer avec le lobby |
| Prometheus + Grafana | 2 | nouveaux | 🔴 |
| ORM (Prisma) | 1 | nouveaux | 🔴 |
| Design system | 1 | A puis nouveaux | 🔴 |
| Stats et historique | 1 | nouveaux | 🔴 nécessite BDD et auth. Comprend l'historique en ligne, le meilleur temps et le classement solo. |
| **Total** | **15** | | |

Rappel : un module incomplet vaut **0**. Avec 15 points, il ne reste qu'un point de marge.
