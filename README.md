# VEAF-Academy

S'entraîner aux procédures de vol et aux communications radio sur DCS World, dans un navigateur, avec des schémas animés.

L'app est en ligne : <https://academy.veaf.org>.

![Une erreur en vent traversier : l'avion a viré du mauvais côté, et l'app explique ce qui ne va pas](docs/images/essai-grand-ecran.jpg)

Cet entraînement sert à la simulation seulement.
Ne vous en servez pas pour un vol réel.

## Ce que fait l'app

Un **tutoriel** montre comment s'en servir, en quelques minutes.
Une page d'**aide** répond aux questions courantes.

Il y a quatre façons de s'entraîner :

- **Leçon** : l'app vole et parle à la place du pilote. Elle s'arrête aux moments importants pour expliquer.
- **Pas à pas** : le schéma se fige à chaque décision. Le pilote choisit ce que fait l'avion, puis son message radio. Le vol s'arrête aussi quand un autre avion a parlé : le pilote lui répond, ou continue.
- **Temps réel** : l'avion vole seul et ne s'arrête jamais. Le pilote ne s'occupe que de la radio. En exercice, chaque erreur est expliquée tout de suite. Si le message est seulement incomplet, la tour ou un autre avion demande ce qui manque. En examen blanc, il n'y a aucune aide, et le bilan arrive à la fin.
- **Écoute seule** : le pilote ne vole pas et ne parle pas. Il écoute quelques minutes de radio, puis il dit quelle piste est en service, combien d'avions volent, et où ils sont.
- **Tracer son arrivée** : le pilote dessine son trajet sur la carte, du point d'entrée à la piste. L'app le corrige et montre le sien.

Le pilote choisit son vol, ou laisse l'app le tirer au hasard.
Chaque vol tiré a un numéro, pour le refaire. Un vol se partage aussi dans un petit fichier, sans compte.

Le pilote vole en A-10C, F-16C, F/A-18C, F-14, F-15E ou M-2000C.
Il vole seul, ou il mène une patrouille de deux ou de quatre.
Dans une patrouille, il peut aussi prendre la place du dernier ailier : l'app joue alors le leader.
Il s'entraîne sur quatre terrains de la carte Caucase :

- **Kobuleti, sans contrôleur** : circuit, départ en patrouille et arrivée en auto-information, avec parfois d'autres avions.
- **Kobuleti, avec un contrôleur** : tour de piste, départ et arrivée, seul ou en leader. C'est lui qui donne la piste et le point de sortie ou d'entrée.
- **Kutaisi, sans contrôleur** : les mêmes vols qu'à Kobuleti, avec les points de report de l'AIP.
- **Kutaisi, avec la tour** : tour de piste, départ et arrivée. La tour donne la météo et les autorisations.
- **Batumi, sans contrôleur** : les mêmes vols qu'à Kobuleti, entre la mer et le relief. On passe toujours par un point de la carte.
- **Batumi, avec la tour** : tour de piste, départ et arrivée, en 31 ou en 13 selon le vent. Après un départ, on peut revenir se poser.
- **Krasnodar-Pashkovsky, sans contrôleur** : les mêmes vols qu'à Kobuleti, sur deux pistes parallèles. Le vent donne le numéro, 05 ou 23, et le point d'entrée que vous choisissez donne le côté.
- **Krasnodar-Pashkovsky, avec la tour** : deux pistes parallèles, 05 gauche et 05 droite, ou 23 gauche et 23 droite selon le vent. Il faut dire de laquelle on parle. Ses phrases n'ont une voix que si le service de `voice/` tourne, comme sur l'app en ligne. Sinon, l'app affiche leur texte.
- **Kutaisi, approche ILS** : le plafond est bas, et un contrôleur guide le pilote jusqu'à l'axe de la piste 07. L'exercice porte sur la procédure et la radio, pas sur le pilotage.
- **Batumi et Kobuleti, approche ILS** : la même approche au-dessus de la mer, en 13 à Batumi et en 07 à Kobuleti. L'avion vole plus bas, et tout va plus vite près du terrain.
- **Kutaisi, Batumi et Kobuleti, approche TACAN** : le pilote suit seul un arc à 14 NM de la balise, puis l'axe de la piste. Il descend selon la distance, sans glide.
- **Retour de mission**, sur les quatre terrains : le pilote quitte Magic, l'AWACS, change de fréquence, puis appelle le terrain. Avec un contrôleur, Magic lui donne la fréquence. Sans contrôleur, les deux fréquences sont en auto-information.

En temps réel, le pilote peut aussi demander une **radio à régler** : il affiche la fréquence avant de parler. Sur une mauvaise fréquence, personne ne lui répond.

Après un départ, un leader peut demander un **changement de fréquence** : il emmène sa patrouille de la fréquence du terrain à celle de Magic, avec deux radios, UHF et VHF.

Sous chaque leçon, le menu dit où vous en êtes.
Les réglages et cette progression restent dans le navigateur.
Un compte facultatif les garde d'un appareil à l'autre.

## Lancer l'app en local

Il faut [Node.js](https://nodejs.org) 24 ou plus récent, et Git.
Dans PowerShell, une ligne après l'autre :

```powershell
git clone https://github.com/VEAF/VEAF-Academy.git
cd VEAF-Academy
npm ci
npm run dev -- --open
```

La page s'ouvre dans le navigateur.
Pour arrêter l'app, appuyez sur `Ctrl+C` dans le terminal.

Avec Docker, l'app répond sur <http://localhost:8080> :

```powershell
docker build -t veaf-academy .
docker run --rm -p 8080:80 veaf-academy
```

## Corriger ou compléter le contenu

Les textes, les avions, les terrains, les exercices, les leçons et le tutoriel sont des fichiers JSON, dans [`src/data`](src/data).
Il n'y a pas de code à toucher pour ajouter un avion ou un terrain.

- Une leçon est un fichier de [`src/data/lessons`](src/data/lessons) : le vol, ce que l'app annonce, et les explications.
- Pour qu'un pilote puisse choisir un avion, ajoutez son nom à la liste `aircraft` de l'exercice.
- Un nouvel indicatif, dans [`src/data/callsigns.json`](src/data/callsigns.json), demande de refaire la liste des phrases (`npm run audio:lines`).

Un instructeur peut aussi corriger les textes des leçons dans l'app, sans toucher aux fichiers : voir [docs/RELECTURE.md](docs/RELECTURE.md).

Chaque message et chaque valeur porte sa source.
Un élément sans source publiée est marqué « à valider ».
Cette commande affiche la liste complète :

```powershell
npm run to-validate
```

Après une modification, lancez les contrôles : style, types, tests et construction.

```powershell
npm run check
```

## Pour aller plus loin

- [docs/CONCEPTION.md](docs/CONCEPTION.md) : les décisions, et comment l'app est faite.
- [docs/FEUILLE-DE-ROUTE.md](docs/FEUILLE-DE-ROUTE.md) : ce qui est fait, ce qui vient ensuite, et ce qui est écarté.
- [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md) : les comptes et la voix en local, les relectures, la carte et les sons.
- [docs/RELECTURE.md](docs/RELECTURE.md) : relire les leçons, pour les instructeurs.
- [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) : la mise en ligne sur un serveur.

## Licences

L'app est faite par la [VEAF](https://www.veaf.org), et toute autre escadrille peut s'en servir.
Elle est publiée sous [licence MIT](LICENSE), sauf ces éléments :

| Élément | Licence |
|---|---|
| Côtes, rivières, routes, lignes électriques, villes et sommets de [`src/data/maps`](src/data/maps) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright) |
| [`tools/audio/gateway_bridge.py`](tools/audio/gateway_bridge.py), outil qui ne fait pas partie de l'app | [GPL-3.0 ou ultérieure](https://www.gnu.org/licenses/gpl-3.0.html) |
| [`voice`](voice), service de voix à part, que l'app appelle par HTTP | [GPL-3.0](voice/LICENSE) |
| Police B612 | [OFL 1.1](https://openfontlicense.org) |

Les voix sont inventées par un modèle de synthèse : leur origine est décrite [à côté des sons](public/audio/LICENSE.md) et [à côté du service](voice/README.md#le-modèle).
