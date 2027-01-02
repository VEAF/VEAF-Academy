# Feuille de route de VEAF-Academy

Ce que l'app sait faire, ce qui vient ensuite, et ce qu'on a écarté.
Les décisions et leurs raisons sont dans [CONCEPTION.md](CONCEPTION.md).

## Où on en est

L'app est en ligne : <https://academy.veaf.org>.

| Version | En ligne depuis | Ce qu'elle apporte |
|---|---|---|
| v1.0 | 27 décembre 2026 | Les procédures et la radio autour d'un terrain, seul ou en patrouille, avec ou sans contrôleur. Leçons, pas à pas, temps réel et examen blanc, avec six avions |
| Version du 28 décembre | 28 décembre 2026 | La voix à la demande, et les nouveautés ci-dessous |
| Version du 1er janvier | 1er janvier 2027 | Les quatre terrains avec ou sans contrôleur, les approches aux instruments, le trafic, les examens et les nouveautés ci-dessous |
| Version du 2 janvier | 2 janvier 2027 | Le retour de zone de combat, une voix pour les ailiers, la radio à régler, et le changement de fréquence en patrouille |

La version du 28 décembre ajoute :

- **Voix à la demande** : l'app dit n'importe quelle phrase, sans son fabriqué d'avance.
- **Rôle « ailier »** : le pilote prend la place du dernier avion d'une patrouille.
- **Terrain vivant** : plusieurs avions volent et parlent. La tour gère la file, et demande ce qui manque dans un message.
- **Progression** : le menu dit où le pilote en est dans chaque leçon.
- **Accueil et scénarios** : le pilote compose son vol, ou le tire au hasard. Un éditeur prépare des scénarios.
- **Mode relecture**, pour les instructeurs.
- **Batumi et Krasnodar-Pashkovsky**, avec la tour.
- **Approche ILS** à Kutaisi, avec le cadran ILS / DME.
- **Scratchpad**, et temps accéléré en examen blanc.

La version du 1er janvier ajoute :

- **Avec ou sans contrôleur sur les quatre terrains** : le départ, le tour de piste et l'arrivée.
- **Batumi dans les deux sens**, en 31 et en 13, et **Krasnodar-Pashkovsky sur ses quatre pistes**.
- **Approche ILS** à Batumi et à Kobuleti.
- **Approche TACAN** à Kutaisi, Batumi et Kobuleti, avec son cadran et le DME.
- **Trafic** : des avions seuls et des patrouilles arrivent, partent ou font des tours de piste, au hasard.
- **Écoute seule** : le pilote écoute la fréquence, puis dit ce qui s'y passe.
- **Exercices et examens des instructeurs** : un instructeur les publie, et les pilotes les trouvent à l'accueil. Les résultats des examens restent dans l'app.
- **Bilan plus clair** : un résumé en tête, les erreurs rattrapées à part, et une copie pour Discord.
- **Quatre leçons courtes** : le 360 de retardement, le circuit blanc, la remise de gaz et les erreurs des autres avions.
- **Lexique** : les mots et les sigles, pour les débutants.
- **Points en alphabet radio** : « November », « Sierra », « Echo » et « Whiskey » à Batumi, Krasnodar et Kobuleti.
- **Confort** : l'affichage sur téléphone, les réponses au clavier en pas à pas, et le réglage du volume.
- **Sources et crédits** : les crédits et les documents d'abord, et la liste « À valider » à part.

La version du 2 janvier ajoute :

- **Retour de zone de combat**, sur les quatre terrains, avec ou sans contrôleur. Le pilote quitte Magic, change de fréquence, puis appelle le terrain. Deux leçons l'expliquent.
- **Une voix pour les ailiers** : le 2 et le 3 ont chacun la leur.
- **Radio à régler**, au choix, en temps réel. Le pilote affiche la fréquence avant de parler. Sur une mauvaise fréquence, personne ne lui répond.
- **Changement de fréquence en patrouille**, au choix, en temps réel. Au départ, le leader emmène sa patrouille de la fréquence du terrain à celle de Magic, avec deux radios.

## Ensuite

### 1. Voler avec ou sans contrôleur sur les quatre terrains

C'est la priorité (décision de la VEAF du 28 décembre 2026).
C'est fait : les quatre terrains offrent les deux.
Il y a eu une livraison par terrain, dans cet ordre :

| Terrain | Ce qui manque | État |
|---|---|---|
| Kobuleti | Rien : le départ, le tour de piste et l'arrivée se volent avec ou sans contrôleur | Fait |
| Kutaisi | Rien : le départ, le tour de piste et l'arrivée se volent avec ou sans contrôleur. Sans contrôleur, le pilote choisit ses points de report | Fait |
| Krasnodar | Rien : le départ, le tour de piste et l'arrivée se volent avec ou sans contrôleur, sur les quatre pistes. Pour plus tard, sans contrôleur : une leçon propre à Krasnodar, et la place de dernier ailier | Fait |
| Batumi | Rien : le départ, le tour de piste et l'arrivée se volent avec ou sans contrôleur, en 31 et en 13. De jour en VFR, le vent choisit la piste. En IFR ou de nuit, on arrivera en 13. Sans contrôleur, on passe toujours par un point, à cause du relief | Fait |

Sans contrôleur, le pilote choisit librement son point de report, sur les quatre terrains.
Il parle sur la fréquence de la tour, comme à Kobuleti (décisions de la VEAF du 29 décembre 2026, sans document publié).

### 2. Les approches aux instruments (IFR)

À l'ILS ou au TACAN, sur tous les terrains équipés dans DCS (demande de la VEAF du 29 décembre 2026). Dans cet ordre :

1. **Fait** : l'ILS à Batumi, en 13, et à Kobuleti, en 07. Kutaisi l'avait déjà, en 07. À vérifier dans DCS : la réception, l'axe et la pente.
2. **Fait** : le TACAN à Kutaisi et à Kobuleti, en 07, et à Batumi, en 13. Il sert surtout au F-14 et au F/A-18C, qui n'ont pas d'ILS de terrain. L'app a un arc DME de 14 NM par le nord, puis les altitudes de l'AIP (décision de la VEAF du 29 décembre 2026). À Batumi et à Kobuleti, le contrôleur demande « rappelez longue finale », sans « quittant » (décision du 29 décembre 2026). À valider : l'arc, les valeurs de Kobuleti et la barre du cadran. À vérifier dans DCS : la réception, l'arc et l'axe.

Krasnodar-Pashkovsky n'a ni ILS ni TACAN dans DCS, seulement un VOR et des radiobalises (`Beacons.lua`).

### 3. Le trafic réel

**Fait** (demande de la VEAF du 1er janvier 2027) : des avions seuls et des patrouilles arrivent, partent ou font des tours de piste, au hasard, avec ou sans contrôleur, sur les quatre terrains. Le pilote a toujours la place de passer. À valider : le nombre d'avions, les parts, les 4 minutes de piste au plus, et « numéro 3 derrière ». Les nouvelles phrases sont dites par la voix à la demande.

### 4. L'écoute seule

**Fait** : le pilote écoute la fréquence, puis dit quelle piste est en service, combien d'avions volent, et où ils sont. Sur les quatre terrains, avec ou sans contrôleur. À valider : la durée de l'écoute, le nombre d'avions, et la règle « une patrouille compte pour un ».

### 5. Un bilan plus clair

**Fait** : un résumé en tête, les erreurs rattrapées comptées à part, et une copie prête pour Discord. À valider : ce qui compte comme « rattrapé ».

### 6. Le petit lexique

**Fait** : une page explique les mots et les sigles aux débutants, avec leur source. Elle s'ouvre aussi en vol, sauf en examen blanc. À valider : les mots sans source, comme « échelon », « longue finale » ou « arc DME ».

### 7. Le confort

**Fait** : l'affichage sur téléphone, debout et couché, les réponses au clavier en pas à pas, et le réglage du volume. À essayer sur un vrai téléphone.

### 8. Les leçons courtes

**Fait** : quatre leçons de trois ou quatre fiches, sur le 360 de retardement, le circuit blanc, la remise de gaz et les erreurs des autres avions. Le pilote joue ensuite le même cas avec « À vous ». À valider : les textes, et la manœuvre de la remise de gaz. Pour plus tard : la remise de gaz ordonnée par la tour, et un avion qui n'écoute pas dans les vols tirés au hasard.

### 9. Une voix pour chaque ailier

**Fait** : le 2 et le 3 ont chacun leur voix, dans toutes les patrouilles. Le 4 garde la voix des autres pilotes : il en manque une troisième qui soit naturelle.

### 10. Tracer son arrivée

**Fait** : le pilote dessine son arrivée sur la carte, puis l'app la compare à la sienne et explique les écarts. Sur les quatre terrains, avec ou sans contrôleur. À valider : les tolérances et les textes. Pour plus tard : l'entrée directe en base ou en finale, et le break.

### Puis, sans ordre pour l'instant

- **Examens officiels** : **fait**, en deux livraisons. Les choix de la conception restent à valider.
  - La bibliothèque. Un instructeur publie un exercice depuis l'éditeur, et tous les pilotes le trouvent à l'accueil ou avec un lien. L'administrateur nomme les instructeurs.
  - Les examens. L'instructeur choisit un seuil de réussite et la façon de parler. Les résultats restent dans l'app, et il faut un compte (décision de la VEAF du 1er janvier 2027).
- **Arrivées depuis une zone de combat** : **fait**, sur les quatre terrains, avec ou sans contrôleur. Le pilote quitte Magic, change de fréquence, puis appelle le terrain. À valider : les phrases avec « RTB », les délais, les directions possibles et les textes des deux leçons.
- **Radio à régler** : **fait**, pour tous les vols en temps réel, seul ou en leader. C'est un choix de l'accueil. Le pilote affiche la fréquence avec quatre molettes ; sur une mauvaise fréquence, personne ne répond. À valider : 225,000 MHz au début du vol. Pour plus tard : la place de dernier ailier.
- **Changement de fréquence en patrouille**, avec deux radios. La patrouille passe du terrain à Magic avec la méthode de la VEAF, « la musique ».
  - Le leader, au départ : **fait**, sur les quatre terrains, avec ou sans contrôleur, à deux ou à quatre avions. C'est un choix de l'accueil. À valider : Victor 1 et Uniform 13, la réponse de Magic et les délais.
  - Ensuite, dans cet ordre : le leader au retour, la place d'ailier, puis le pilote seul, avec une leçon et le pas à pas.
- **Sources et crédits** : **fait**. Les crédits et les documents d'abord, et la liste « À valider » à part.

### À plus long terme

- L'aéronavale, dont le Case 1 et le Case 3 en F/A-18C.
- Les attaques au sol et le combat air-air.
- La reconnaissance vocale pour la radio : voir [le risque principal](CONCEPTION.md#le-risque-principal--la-reconnaissance-vocale).
- Une version pour les élèves d'un aéroclub civil.
- Des voix de vrais pilotes pour les autres avions : des volontaires, avec leur accord écrit, et un modèle de voix gardé privé.

### Demandé, sans place pour l'instant

- Le raccord à un site, qui reçoit les résultats d'examen.
- Une vue 3D, si possible.

## En attente d'une réponse

- **Les phrases et les valeurs sans source publiée** : `npm run to-validate` en donne la liste.

## Écarté

- **Le fan break** : posé un par un, il diffère trop peu du break classique.
- **Les autres idées de la relecture extérieure du 26 décembre 2026**, comme le thème sombre, le défi du jour ou le vol à plusieurs : l'app a d'autres priorités. Une idée revient si un pilote la demande.

## Tenir ce fichier à jour

- Une PR qui finit, commence ou écarte un travail de cette liste change aussi ce fichier.
- Un travail est « en ligne » quand il est sur <https://academy.veaf.org>, pas quand sa PR est mergée.
- L'ordre des priorités est une décision de la VEAF.
- Le dépôt est public : aucun nom de personne, aucun document interne, rien sur les serveurs de la VEAF.
