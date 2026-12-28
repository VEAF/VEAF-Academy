# Modes d'entraînement radio

Les modes que l'app dédiée et le contrôleur simulé devront couvrir.
Liste écrite le 2026-12-22, avant l'app : VEAF-Academy couvre depuis une partie des modes de l'ATC.

| Rôle joué par l'app | Mode | Ce que le pilote y travaille |
|---|---|---|
| ATC | Approche | Premier contact, descente, caps, passage sur la tour |
| ATC | Atterrissage en patrouille | Annonces du leader pour la patrouille |
| ATC | Break | Arrivée au break, annonces des étapes |
| ATC | Tour de piste | Intégration, vent arrière, finale, remise de gaz |
| ATC | IFR | Clairance, niveaux, procédure d'arrivée et d'approche |
| ATC | VFR | Demande d'entrée, points de report, sortie de zone |
| AWACS | Contrôle de vol | Check-in, orientation vers une zone, ravitailleur |
| AWACS | Contrôle d'interception | Picture, engagement, annonces de tir, sortie |
| AWACS | Gestion d'un engagement air-sol | Tâche, menaces, coordination des patrouilles, bilan |
| JTAC | 9-line | Check-in, prise en note, collationnement des lignes obligatoires et des restrictions |
| JTAC | Contrôle d'engagement | Corrélation de la cible, annonces en passe, autorisation ou refus de tir |
| JTAC | Contrôle de tir | Guidage de l'arme, code laser, corrections, bilan de frappe |

## Ce que ces modes demandent au moteur

1. **Des échanges dans les deux sens.** Le pilote ne fait pas que collationner : il ouvre la communication, fait un check-in, annonce une position, demande quelque chose.
   Un échange peut donc commencer par lui, avec ses propres éléments obligatoires.
2. **Des messages en plusieurs parties.** Un 9-line se transmet par groupes de lignes, et tout n'est pas à collationner.
3. **Des éléments de types variés.** Nombres, caps et fréquences, mais aussi coordonnées, code laser, type de cible, marquage, position par rapport à un point.
4. **Une procédure à suivre.** Les modes sont des suites d'étapes, avec des écarts possibles : remise de gaz, attente, tir refusé.

## Langue

Français, avec les termes aéronautiques et militaires tels que les pilotes les disent, souvent anglais.
Exemples : « vent arrière », pas « downwind » ; « Splash 3 » pour un avion ennemi détruit.
Le glossaire des termes, avec leur langue, vient des documents VEAF ; un terme absent du glossaire est soumis à la VEAF, pas deviné.

## Sources

Par ordre de priorité :

1. **Documents VEAF.** Ils servent à écrire le contenu ; ils ne se publient pas, et l'app ne les cite que comme « document VEAF ».
2. **ATC en français** : manuel de phraséologie de la DGAC, et SERA dans sa version française.
3. **Tactique** : ATP 1-02.1 pour les termes de brevity, JP 3-09.3 (*Close Air Support*) pour le JTAC, dans des éditions publiques, à trouver et à vérifier.

La pratique VEAF prime quand elle s'écarte volontairement de la vraie vie.
Le contenu signale chaque écart, pour que le pilote sache ce qui est propre à la VEAF.

D'après l'inventaire du 2026-12-22, les documents VEAF couvrent bien l'interception, en partie le break, le check-in AWACS et la passe air-sol, et presque pas l'approche, l'IFR, le VFR ni le 9-line.
Pour ces derniers, les documents publics prennent le relais.
