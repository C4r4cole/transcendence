# ft_transcendence — Cahier des charges fonctionnel

**Version :** 1.1  
**Type :** Jeu de course à pied multijoueur en 2D  
**Statut :** Règles principales définies — paramètres d'équilibrage à préciser après les premiers tests de jeu

## 1. Présentation du projet

Le projet consiste à développer un jeu de course à pied en 2D, jouable seul, à deux en local ou à plusieurs en ligne.

Les joueurs contrôlent leur personnage en alternant le plus rapidement possible deux touches de leur clavier.

L'objectif est de franchir la ligne d'arrivée avant ses adversaires, tout en évitant les erreurs de manipulation susceptibles de provoquer un trébuchement.

Le jeu repose sur deux compétences principales :

- **La rapidité :** alterner les touches le plus rapidement possible.
- **La précision :** éviter les erreurs d'alternance qui ralentissent le personnage.

## 2. Modes de jeu

Trois modes de jeu sont prévus.

| Mode | Joueurs | Configuration |
|---|---|---|
| Solo | 1 | Une machine |
| Multijoueur local | 2 | Une machine, un clavier |
| Multijoueur en ligne | 2 à 4 | Plusieurs machines |

### 2.1. Mode solo

Un joueur effectue une course seul, avec pour objectif de franchir la ligne d'arrivée le plus rapidement possible.

### 2.2. Mode multijoueur local

Deux joueurs s'affrontent simultanément sur un même ordinateur et utilisent le même clavier.

Les commandes sont réparties entre les joueurs afin qu'ils puissent jouer simultanément.

### 2.3. Mode multijoueur en ligne

Deux à quatre joueurs participent à une même course depuis plusieurs ordinateurs.

Les déplacements et l'état de la course sont synchronisés entre tous les participants.

**Il n'y a pas de matchmaking automatique.** Les parties en ligne passent par un **système de lobby** :

- Un joueur crée un lobby et en devient le **créateur**.
- Les autres joueurs le rejoignent depuis la **liste des lobbys ouverts**. Un système d'amis viendra plus tard.
- **Seul le créateur lance la course**, quand tout le monde est là.
- **Si le créateur quitte le lobby, celui-ci est détruit.** S'il part **pendant une course**, la course **continue** : il est compté comme ayant abandonné, et le lobby est détruit à la fin de la course.

Une course en ligne compte entre 2 et 4 joueurs. L'**ordre d'arrivée dans le lobby** est conservé, car il sert à départager les égalités (§5.5).

## 3. Commandes

### Joueur 1

- Flèche gauche (←)
- Flèche droite (→)

### Joueur 2 en local

- A
- D

Pour avancer, chaque joueur doit appuyer alternativement sur ses deux touches.

Une alternance correcte permet au personnage de progresser.

Une répétition incorrecte entraîne un trébuchement.

## 4. Déroulement d'une course

### 4.1. Préparation

Les joueurs accèdent au mode de jeu souhaité.

En multijoueur en ligne, les participants se regroupent dans un lobby. La course est lancée depuis le lobby, à l'initiative des joueurs, quand tous sont présents.

### 4.2. Départ

Un compte à rebours apparaît avant chaque course :

**3 — 2 — 1 — GO !**

Aucun personnage ne peut commencer à avancer avant le signal de départ.

### 4.3. Déplacement

Chaque appui valide, respectant l'alternance des touches, fait avancer le personnage.

Plus le joueur alterne rapidement, plus son personnage progresse vite.

La distance exacte parcourue à chaque appui sera définie pendant le développement.

### 4.4. Trébuchement

Si un joueur appuie deux fois consécutivement sur la même touche, son personnage trébuche.

**Conséquence : blocage temporaire du personnage.**

Pendant cette période, le personnage ne peut pas progresser, même si le joueur continue à appuyer sur les touches.

Une fois le blocage terminé, le joueur peut reprendre sa course.

La durée exacte du blocage reste à déterminer.

### 4.5. Distance de course

La distance de course n'est pas encore définie.

Elle sera choisie ultérieurement, notamment en fonction des premiers tests de gameplay et de la durée souhaitée des parties.

## 5. Conditions de victoire et fin de partie

### 5.1. Mode solo

La course se termine lorsque le joueur franchit la ligne d'arrivée.

Son temps de course est enregistré :

- Chaque joueur a un **meilleur temps personnel**.
- Un **classement solo** compare les meilleurs temps de tous les joueurs.

### 5.2. Course à deux joueurs

Applicable au multijoueur local et en ligne.

- Le premier joueur à franchir la ligne d'arrivée est déclaré vainqueur.
- La partie se termine immédiatement.
- Le second joueur n'a pas besoin de terminer son parcours.
- Si un joueur abandonne ou se déconnecte, **l'autre joueur gagne** et la partie se termine.
- Si le temps limite (§5.4) expire avant que quelqu'un arrive, la partie se termine **sans vainqueur** et les deux joueurs sont `dnf`.

### 5.3. Course à trois ou quatre joueurs

Applicable au multijoueur en ligne.

- Le premier joueur qui franchit la ligne d'arrivée est déclaré vainqueur.
- Les autres joueurs continuent leur course.
- Le classement est établi dans l'ordre de franchissement de la ligne d'arrivée, puis selon les règles du §5.5 pour les joueurs qui n'ont pas terminé.
- La partie se termine lorsque tous les joueurs ont terminé ou lorsqu'un temps limite est atteint.

### 5.4. Temps limite

Pour éviter qu'une partie ne reste bloquée (joueurs inactifs, ou course à 3 ou 4 où certains ne finissent jamais), chaque course a un **temps limite global**.

- Il démarre à la **fin du compte à rebours**, au départ de la course.
- Il est le même pour toutes les courses, quel que soit le nombre de joueurs.
- La première arrivée ne le modifie pas : après elle, les autres joueurs ont le temps restant pour finir.
- À son expiration, la partie se termine automatiquement et les joueurs encore en course sont `dnf`.

La durée est un paramètre de gameplay, provisoirement fixée à 60 s (`RACE_TIMEOUT_MS`), à ajuster après les tests de jeu.

### 5.5. Classement des joueurs n'ayant pas terminé

Le classement final suit cet ordre :

1. **Les joueurs arrivés**, dans l'ordre de franchissement de la ligne.
2. **Les joueurs `dnf`** (pas arrivés à l'expiration du délai), **selon la distance parcourue** : le plus avancé est le mieux classé.
3. **Les joueurs ayant abandonné** (ou s'étant déconnectés) : **toujours derniers**.

**Égalités :** à distance égale entre `dnf`, ou entre plusieurs abandons, on départage selon l'**ordre d'arrivée dans le lobby**.

## 6. Gestion des déconnexions

En multijoueur en ligne, lorsqu'un joueur se déconnecte pendant une course, il est considéré comme ayant abandonné.

**L'abandon est définitif.** Un joueur qui se reconnecte ne reprend pas sa place dans la course en cours : une course est trop courte pour qu'il puisse rattraper son retard. Ce choix pourra être revu plus tard.

- Le joueur déconnecté ne participe plus à la course.
- Son abandon est pris en compte dans les résultats.
- Les autres participants peuvent poursuivre la course, sauf si une règle de fin de partie s'applique.

Dans une course à deux joueurs, l'abandon ou la déconnexion d'un participant donne la victoire à l'autre, et la partie se termine (voir §5.2).

## 7. Résultats et historique

À la fin de chaque course, un écran récapitulatif présente :

- Le vainqueur, lorsqu'il y a plusieurs participants.
- Le classement des joueurs.
- Les temps de course disponibles.
- Les éventuels abandons.
- Les joueurs n'ayant pas terminé dans le temps imparti.

Les résultats des parties seront exploités par le module *Game statistics and match history* prévu dans ft_transcendence.

**Les courses en ligne et les courses solo sont enregistrées.** Les courses solo alimentent le meilleur temps personnel et le classement solo (§5.1). Les courses en multijoueur local ne sont pas enregistrées (voir §9.1).

## 8. Principes de conception

Le développement devra privilégier :

1. La simplicité des commandes et des règles.
2. La réactivité des déplacements.
3. Une expérience multijoueur fluide.
4. L'équité entre les participants.
5. La cohérence des résultats et du classement.
6. Une architecture permettant l'évolution du jeu.

## 9. Décisions et paramètres restant à définir

### 9.1. Décisions prises (2026-12-04)

- **Abandon ou déconnexion dans une course à deux :** l'autre joueur gagne (§5.2, §6).
- **Classement des joueurs n'ayant pas terminé :** selon la distance parcourue (§5.5).
- **Lancement des parties en ligne :** pas de matchmaking automatique, mais un lobby (§2.3).
- **Lobby :** on le rejoint depuis une liste (les amis viendront plus tard). Le créateur est le seul à pouvoir lancer la course, et le lobby est détruit s'il le quitte (§2.3).
- **Classement :** les abandons sont toujours derniers. Les égalités se départagent par l'ordre d'arrivée dans le lobby (§5.5).
- **Créateur qui quitte pendant une course :** la course continue, il est compté comme ayant abandonné, et le lobby est détruit à la fin (§2.3).
- **Déconnexion pendant une course :** l'abandon est définitif, il n'y a pas de reprise de place à la reconnexion. À revoir si besoin (§6).
- **Mode solo :** le meilleur temps est enregistré, et il y a un classement solo (§5.1).
- **Multijoueur local :** les courses ne sont pas enregistrées. Le 2ᵉ joueur n'a pas de compte, donc la course ne peut pas être attribuée à deux joueurs. Et l'enregistrer pour le seul joueur connecté permettrait de gonfler ses statistiques en jouant contre soi-même (§7).

### 9.2. Paramètres de gameplay (en suspens)

Ils seront fixés d'après le ressenti lors des tests de jeu :

- La distance de course.
- La distance parcourue par appui valide.
- La durée du blocage après un trébuchement.
- La durée limite après l'arrivée du vainqueur.

### 9.3. Questions encore ouvertes

Aucune question ouverte en dehors des paramètres de gameplay (§9.2).

---

**Fin du cahier des charges fonctionnel — Version 1.1**