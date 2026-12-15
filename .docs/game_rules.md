# ft_transcendence — Cahier des charges fonctionnel

**Version :** 1.6  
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

- Touche physique `KeyA` (A sur un clavier QWERTY, Q sur un clavier AZERTY)
- Touche physique `KeyD` (D sur les deux claviers)

Les commandes désignent des **positions sur le clavier**, pas des caractères : la même place sous la main, quelle que soit la disposition du clavier (QWERTY, AZERTY…) ou l'état de Maj et de Verr. Maj.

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

La course se termine lorsque le joueur franchit la ligne d'arrivée. Elle se termine aussi s'il abandonne, ou à l'expiration du temps limite (§5.4) : il n'a alors pas de temps de course.

La règle du dernier coureur restant (§5.2, §5.3) ne s'applique pas : seul en piste, le joueur court jusqu'à l'arrivée.

Son temps de course est enregistré :

- Chaque joueur a un **meilleur temps personnel**.
- Un **classement solo** compare les meilleurs temps de tous les joueurs.

### 5.2. Course à deux joueurs

Applicable au multijoueur local et en ligne.

- Le premier joueur à franchir la ligne d'arrivée est déclaré vainqueur.
- La partie se termine immédiatement.
- Le second joueur n'a pas besoin de terminer son parcours : il est non classé (`dnf`).
- Si un joueur abandonne ou se déconnecte, **l'autre joueur gagne par forfait** (§5.5) et la partie se termine. Cela vaut aussi pendant le compte à rebours : la victoire est alors prononcée au départ de la course.
- Si le temps limite (§5.4) expire avant que quelqu'un arrive, la partie se termine **sans vainqueur** et les deux joueurs sont `dnf`.

### 5.3. Course à trois ou quatre joueurs

Applicable au multijoueur en ligne.

- Le premier joueur qui franchit la ligne d'arrivée est déclaré vainqueur.
- Les autres joueurs continuent leur course.
- Seuls les joueurs qui franchissent la ligne sont classés, dans l'ordre de franchissement (§5.5).
- **Dès qu'il ne reste plus qu'un seul coureur** (les autres ont terminé ou abandonné), la partie se termine. Ce dernier coureur est non classé (`dnf`) : courir seul pour une dernière place n'a pas d'intérêt.
- Si tous les autres ont abandonné **avant que quelqu'un ait franchi la ligne**, le dernier coureur gagne **par forfait** (§5.5), comme à deux.
- La partie se termine aussi lorsque le temps limite est atteint (§5.4).

Exemple : à trois, A franchit la ligne (1ᵉʳ, vainqueur), puis B (2ᵉ). C est le dernier en course : la partie s'arrête et C est `dnf`.

### 5.4. Temps limite

Pour éviter qu'une partie ne reste bloquée (joueurs inactifs, ou course à 3 ou 4 où certains ne finissent jamais), chaque course a un **temps limite global**.

- Il démarre à la **fin du compte à rebours**, au départ de la course.
- Il est le même pour toutes les courses, quel que soit le nombre de joueurs.
- La première arrivée ne le modifie pas : après elle, les autres joueurs ont le temps restant pour finir.
- À son expiration, la partie se termine automatiquement et les joueurs encore en course sont `dnf`.

La durée est un paramètre de gameplay, provisoirement fixée à 60 s (`RACE_TIMEOUT_MS`), à ajuster après les tests de jeu.

### 5.5. Classement

Comme dans une vraie course, **seuls les joueurs qui franchissent la ligne d'arrivée sont classés**.

- **Joueurs arrivés :** ils reçoivent leur rang (1ᵉʳ, 2ᵉ...) **au moment où ils franchissent la ligne**, dans l'ordre où le serveur traite leur dernier appui.
- **Joueurs non classés :** ils n'ont pas de rang. Deux cas, affichés différemment :
  - **DNF** (*Did Not Finish*) : le joueur était encore en course quand la partie s'est terminée, soit à l'expiration du temps limite (§5.4), soit parce qu'il était le dernier coureur restant (§5.2, §5.3).
  - **Abandon** : le joueur a quitté la course ou s'est déconnecté (§6).
- **Affichage des résultats :** d'abord les joueurs classés par rang, puis les non classés dans l'**ordre d'arrivée dans le lobby**.

**Pas d'égalité possible entre joueurs arrivés :** le serveur traite les messages un par un. Le premier appui traité qui fait franchir la ligne prend le rang, même si deux joueurs ont appuyé « en même temps ». Le rang ne se déduit donc pas en comparant les temps d'arrivée : il est attribué au franchissement.

La distance parcourue par les joueurs non classés n'intervient pas dans le classement.

**Vainqueur et classement sont deux notions distinctes.** Le classement mesure une performance (l'ordre de franchissement, avec un temps). Le vainqueur est le résultat du match :

- En temps normal, le vainqueur est le joueur classé 1ᵉʳ.
- **Victoire par forfait :** si tous les adversaires ont abandonné avant que quelqu'un franchisse la ligne, le dernier coureur restant est vainqueur, **sans être classé** (ni rang, ni temps). C'est comme au tennis : un match gagné par forfait n'a pas de score.
- S'il n'y a ni joueur arrivé ni forfait (temps limite expiré), il n'y a **pas de vainqueur**.

## 6. Gestion des déconnexions

En multijoueur en ligne, lorsqu'un joueur se déconnecte pendant une course, il est considéré comme ayant abandonné.

**L'abandon est définitif.** Un joueur qui se reconnecte ne reprend pas sa place dans la course en cours : une course est trop courte pour qu'il puisse rattraper son retard. Ce choix pourra être revu plus tard.

- Le joueur déconnecté ne participe plus à la course.
- Son abandon est pris en compte dans les résultats.
- Les autres participants peuvent poursuivre la course, sauf si une règle de fin de partie s'applique.

Dans une course à deux joueurs, l'abandon ou la déconnexion d'un participant donne la victoire à l'autre, et la partie se termine (voir §5.2). À trois ou quatre, la partie se termine dès qu'il ne reste qu'un coureur (voir §5.3).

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
- **Classement (révisé le 2026-12-07) :** seuls les joueurs arrivés sont classés, avec un rang attribué au franchissement de la ligne. Les joueurs `dnf` et ceux qui ont abandonné ne sont pas classés, et sont affichés séparément, dans l'ordre du lobby (§5.5).
- **Lancement des parties en ligne :** pas de matchmaking automatique, mais un lobby (§2.3).
- **Lobby :** on le rejoint depuis une liste (les amis viendront plus tard). Le créateur est le seul à pouvoir lancer la course, et le lobby est détruit s'il le quitte (§2.3).
- **Vainqueur et forfait (2026-12-11) :** le vainqueur est le 1ᵉʳ classé, ou, si tous les adversaires ont abandonné avant toute arrivée, le dernier coureur restant (victoire par forfait, sans rang ni temps). Un abandon pendant le compte à rebours compte comme un abandon normal (§5.2, §5.5).
- **Dernier coureur restant (2026-12-11) :** à 3 ou 4 joueurs, la partie se termine dès qu'il ne reste qu'un coureur, qui est `dnf` (§5.3).
- **Temps limite (2026-12-07) :** un temps limite global démarre à la fin du compte à rebours, pour toutes les courses (§5.4).
- **Créateur qui quitte pendant une course :** la course continue, il est compté comme ayant abandonné, et le lobby est détruit à la fin (§2.3).
- **Déconnexion pendant une course :** l'abandon est définitif, il n'y a pas de reprise de place à la reconnexion. À revoir si besoin (§6).
- **Mode solo :** le meilleur temps est enregistré, et il y a un classement solo (§5.1).
- **Fin d'une course solo (2026-12-16) :** arrivée, abandon ou temps limite. La règle du dernier coureur restant ne s'applique pas (§5.1).
- **Multijoueur local :** les courses ne sont pas enregistrées. Le 2ᵉ joueur n'a pas de compte, donc la course ne peut pas être attribuée à deux joueurs. Et l'enregistrer pour le seul joueur connecté permettrait de gonfler ses statistiques en jouant contre soi-même (§7).
- **Commandes du joueur 2 en local (2026-12-14) :** touches physiques `KeyA` / `KeyD`, indépendantes de la disposition du clavier (§3).

### 9.2. Paramètres de gameplay (en suspens)

Ils seront fixés d'après le ressenti lors des tests de jeu :

- La distance de course.
- La distance parcourue par appui valide.
- La durée du blocage après un trébuchement.
- La durée du temps limite global de course.

### 9.3. Questions encore ouvertes

- **Statistiques :** comment compter un DNF ou un abandon dans les statistiques du joueur (défaite, catégorie à part...) ? À décider avant de concevoir le schéma de la BDD pour le module *Game statistics and match history*.

---

**Fin du cahier des charges fonctionnel — Version 1.3**
