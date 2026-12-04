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
| 2 | La partie démarre **dès 2 joueurs**, donc une course à 3 ou 4 est impossible en pratique. | `server.ts`, `onConnection` | Bloque le module *Multiplayer 3+* |
| 3 | Quand une partie se termine **dans le tick** (délai `dnf` expiré), l'état final n'est **jamais diffusé** avant que la partie soit supprimée. | `server.ts`, `setInterval` | Les clients ne voient pas le résultat |
| 4 | `games.set(g.id, game)` enregistre la nouvelle partie sous l'**ancien** id. | `server.ts`, `setInterval` | Bug latent |
| 5 | Après une partie, les joueurs connectés ne sont pas replacés dans une nouvelle partie. Il faut recharger la page. | `server.ts` | UX |
| 6 | Le `playerId` est un UUID aléatoire **généré à chaque connexion**. Un joueur qui se reconnecte devient donc un inconnu. | `server.ts` | Bloque le module *Remote players* (reconnexion) |
| 7 | Aucun délai global de course : si les joueurs ne tapent plus, la partie ne se termine jamais. Même chose dans une course à 3 ou plus où personne n'a encore fini. | `engine.ts` | Parties zombies |
| 8 | En dev, `StrictMode` monte le composant deux fois, ce qui ouvre puis ferme un premier WebSocket. Cela peut produire un warning dans la console. | `App.tsx` | Le sujet exige **0 warning dans la console** |
| 9 | Le frontend utilise `ws://localhost:3000` en dur, le port 3000 est aussi en dur côté serveur, et `logState` affiche des logs à chaque input. | `App.tsx`, `server.ts` | Gênant pour Docker et HTTPS |
| 10 | Des artefacts de build sont versionnés : `backend/tsconfig.tsbuildinfo` et `shared/types.js`. | git | Propreté |
| 11 | Il n'y a **aucun test** de l'engine. | — | Risque de régression |

---

## 2. Phase 0 — Remise à plat (jour 1, **à deux**)

Objectif : partir d'une `dev` propre avant de se répartir le travail.

- [ ] Commiter le déplacement des docs vers `.docs/`, ainsi que le contrat v0.2 et les conventions de branches.
- [ ] Retirer de git les artefacts de build (constat 10) et compléter `.gitignore`.
- [ ] Corriger les constats **3 et 4** et alléger `logState`. Ce sont de petits fixes qui se font sur `feat/ws-engine-integration`.
- [ ] Ouvrir une **PR `feat/ws-engine-integration` → `dev`** et la faire relire par l'autre.
- [ ] Optionnel : protéger `main` et `dev` sur GitHub (PR obligatoire et une review).
- [ ] **Décider ensemble** des paramètres encore ouverts dans `game_rules.md` §9, parce que les deux pistes en dépendent :
  - Règle de lancement du matchmaking. Par exemple : lancer à 4 joueurs, ou à 2 joueurs ou plus après X secondes d'attente.
  - Durée maximale d'une course (constat 7).
  - Comportement quand un joueur se reconnecte pendant une course : il reprend sa place ou il est compté comme abandon.
- [ ] **Définir ensemble le protocole v2** dans `shared/types.ts` (par exemple `joinQueue`, `leaveQueue`, `queued`, `gameFound`...) et le documenter dans `backend_contract.md` v0.3. C'est l'**interface entre les deux pistes** : une fois figée, chacun peut avancer de son côté sans se bloquer.

---

## 3. Phase 1 — Deux pistes en parallèle (jours 2 à 7)

La répartition suit ce que chacun a déjà construit : `echatela` a fait l'engine et le premier frontend, `C4r4cole` a fait le serveur WebSocket et le setup du backend.

### 🅰 Piste A — `echatela` : le jeu (engine + écran de jeu)

Modules concernés : **Jeu complet**, **Multiplayer 3+**, et une partie de **Design system**.

| Branche | Tâche | Terminé quand… |
|---|---|---|
| `test/game-engine` | Mettre en place un runner de tests (à choisir : `node:test` ou `vitest`) et tester l'engine : alternance, trébuchement, blocage, fin à 2, fin à 3 ou 4 avec délai, `dnf`, abandon pendant le compte à rebours, `leaveGame` en `waiting`. | Tous les cas de `backend_contract.md` §3 et §4 sont couverts. |
| `feat/race-timeout` | Ajouter un délai global de course (constat 7) : engine, constante et mise à jour du contrat. | Une partie ne peut plus rester bloquée indéfiniment. |
| `feat/game-ui` | Écran de course : piste, un couloir par joueur, mise en évidence de « moi », compte à rebours 3-2-1-GO, retour visuel du trébuchement, écran de résultats (classement, temps, abandons, dnf). | On peut jouer une course de 2 à 4 joueurs uniquement avec le visuel, sans regarder les logs. |
| `feat/local-multiplayer` | Mode 2 joueurs sur un clavier (←→ et A/D). C'est **à concevoir d'abord** : l'engine doit-il gérer 2 joueurs sur une seule connexion, ou est-ce le serveur ? Cela modifie le contrat, donc à valider avec B. | Deux joueurs sur une même machine s'affrontent. |
| `feat/solo-mode` (si le temps le permet) | Course solo : `MIN_PLAYERS` dépend alors du mode, et le temps final est affiché. | Un joueur seul peut finir une course. |

**Questions à se poser sur cette piste :**
- Faut-il que l'engine reste **pur** pour le timeout (avec `now` passé en paramètre), ou le serveur doit-il s'en charger ? Relire §5 du contrat.
- Pour l'UI : le serveur envoie l'état toutes les 50 ms. Comment rendre l'animation fluide entre deux états ?
- Quel framework CSS choisir (Tailwind ?) ? C'est obligatoire dans le sujet, et c'est la base du design system.

### 🅱 Piste B — `C4r4cole` : le réseau et l'infra

Modules concernés : **WebSocket temps réel**, **Remote players**, **Multiplayer 3+** (côté serveur) et **framework**. Cette piste couvre aussi l'exigence obligatoire de **HTTPS et Docker**.

| Branche | Tâche | Terminé quand… |
|---|---|---|
| `feat/matchmaking` | Remplacer la partie globale par un **gestionnaire de parties** (plusieurs parties en parallèle) et une **file d'attente** qui applique la règle décidée en phase 0. Corrige les constats 1, 2 et 5. | 6 onglets ouverts donnent plusieurs parties simultanées, avec des courses à 3 ou 4 possibles, et on peut rejouer sans recharger. |
| `feat/reconnection` | Identifier un joueur **au-delà de sa connexion**. Avant l'arrivée de l'auth, cela peut passer par un token de session stocké côté client. Le joueur peut alors se reconnecter dans sa partie, et la déconnexion est gérée selon la règle décidée. Corrige le constat 6. | Un F5 en pleine course ramène le joueur à sa place (ou applique la règle choisie). |
| `feat/docker` | `docker-compose.yml` avec backend et frontend (build), lancé par **une seule commande**, plus `.env` / `.env.example` (port, etc.). | `docker compose up --build` lance tout. |
| `feat/nginx` | NGINX en reverse proxy, **HTTPS et WSS** avec un certificat auto-signé, routage de `/ws` et des fichiers du front. Le front n'a plus d'URL en dur (constat 9). | Le jeu fonctionne sur `https://localhost` et la console est propre. |

**Questions à se poser sur cette piste :**
- Où ranger le gestionnaire de parties ? Dans `backend/src/websocket/` ou dans un nouveau dossier ? Rappel : il ne doit contenir **aucune règle de jeu**.
- Plusieurs connexions peuvent arriver en même temps : comment éviter qu'un même joueur se retrouve dans deux parties ? (exigence obligatoire : « no race conditions »)
- Pourquoi `wss://` est-il obligatoire ici, et pourquoi le trafic NGINX → backend peut-il rester en clair ? Relire le sujet §III.3.

### Points de synchro A ↔ B
- **Contrat et `shared/types.ts`** : toute modification se valide à deux (`backend_contract.md` §7).
- **Quand B a fini le matchmaking**, A branche l'UI dessus pour afficher la file d'attente et les joueurs trouvés.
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

| Module | Pts | Piste | État au 2026-12-04 |
|---|---:|---|---|
| Framework front + back | 2 | A + B | ✅ en place (React + Fastify) |
| WebSocket temps réel | 2 | B | 🟡 base OK, gestion des déconnexions et de plusieurs parties à faire |
| Jeu complet | 2 | A | 🟡 engine OK, UI et résultats à faire |
| Remote players | 2 | B | 🔴 reconnexion à faire |
| Multiplayer 3+ | 2 | A + B | 🔴 engine OK mais bloqué par le démarrage à 2 joueurs |
| Prometheus + Grafana | 2 | nouveaux | 🔴 |
| ORM (Prisma) | 1 | nouveaux | 🔴 |
| Design system | 1 | A puis nouveaux | 🔴 |
| Stats et historique | 1 | nouveaux | 🔴 nécessite BDD et auth |
| **Total** | **15** | | |

Rappel : un module incomplet vaut **0**. Avec 15 points, il ne reste qu'un point de marge.
