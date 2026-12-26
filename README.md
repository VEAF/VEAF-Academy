# VEAF-Academy

S'entraîner aux procédures de vol et aux communications radio sur DCS World, avec des schémas animés.

Il y a trois façons de s'entraîner :

- **Leçon** : le pilote regarde. L'app vole et parle à sa place, et s'arrête aux moments importants pour expliquer. À la fin, il peut refaire le même vol en exercice.
- **Pas à pas** : le schéma se fige à chaque décision. Le pilote choisit ce que fait l'avion, puis passe le message radio qui va avec.
- **Temps réel** : l'avion vole seul et ne s'arrête jamais. Le pilote ne s'occupe que de la radio, et doit savoir quand parler et quoi dire. Il choisit une phrase (niveau 1) ou la compose avec des étiquettes (niveau 2).

À l'accueil, le pilote choisit son avion et son indicatif. Dans les **réglages**, il choisit ses touches et l'affichage de la carte VAC.
Ils restent dans son navigateur.
S'il le souhaite, un compte facultatif les garde d'un appareil à l'autre.

Le temps réel se fait en exercice, où chaque erreur est expliquée tout de suite, ou en examen blanc, sans aide et avec un bilan à la fin.

**État : essai jouable.** Les exercices se volent en A-10C, F-16C, F/A-18C, F-14, F-15E ou M-2000C, au choix du pilote. Les leçons se volent aussi avec l'avion choisi.
Le pilote choisit aussi sa position initiale, au sol ou en arrivée, et le terrain :

- **Kobuleti, sans contrôleur** : circuit et arrivée en auto-information. Personne n'autorise le pilote : il annonce ce qu'il fait, et l'avion le fait. Il part du parking ou arrive de l'extérieur, de la direction de son choix. Il vole seul, ou il mène une patrouille de deux ou de quatre. Depuis le parking, la patrouille décolle, se rassemble et sort de la zone. Il trouve la piste en service, puis choisit comment rejoindre le circuit : vent arrière, base, finale ou verticale terrain, et break pour une patrouille. Un autre avion est parfois là : on le voit, on l'entend, et il faut attendre son tour. En temps réel, un autre avion se trompe de temps en temps à la radio : le pilote doit l'entendre et lui répondre. Il peut supprimer ces erreurs à l'accueil. Un hélicoptère vient parfois se poser au parking. Le journal radio garde tous les messages du vol.
- **Kutaisi, avec la tour** : tour de piste, départ et arrivée, seul ou à la tête d'une patrouille de deux ou de quatre. La tour répond au pilote, lui donne la météo et l'autorise. Le pilote sort de la zone ou y entre par un point de report. Une patrouille se pose après un break autorisé par la tour ; à deux, elle peut aussi se poser sans break.
- **Kobuleti, avec un contrôleur** : pour les arrivées seulement. Le pilote commence en auto-information, puis passe aux échanges contrôlés dès que la tour lui répond.

![Une erreur en vent traversier : l'avion a viré du mauvais côté, et l'app explique ce qui ne va pas](docs/images/essai-grand-ecran.jpg)

Cet entraînement sert à la simulation seulement.
Ne vous en servez pas pour un vol réel.

## Lancer l'app en local

Il faut [Node.js](https://nodejs.org) 24 ou plus récent, et Git.
Dans PowerShell ou dans l'invite de commandes, une ligne après l'autre :

```powershell
git clone https://github.com/VEAF/VEAF-Academy.git
cd VEAF-Academy
npm ci
npm run dev -- --open
```

La page s'ouvre dans le navigateur.
Pour arrêter l'app, appuyez sur `Ctrl+C` dans le terminal.

Avec Docker :

```powershell
docker build -t veaf-academy .
docker run --rm -p 8080:80 veaf-academy
```

L'app répond alors sur <http://localhost:8080>.

Pour la mettre en ligne sur un serveur : [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

Les comptes facultatifs sont un service à part, dans [`server`](server).
Sans lui, l'app marche, et ne parle pas de compte.
Pour les essayer en local, il faut aussi [uv](https://docs.astral.sh/uv/) :

```powershell
uv run --project server python tools/try_accounts.py
```

La commande construit l'app, puis la sert avec les comptes sur `http://localhost:5226`.
Elle affiche le pseudo de l'administrateur et le fichier où lire son mot de passe.
Ce fichier et les comptes sont dans un dossier temporaire, hors du dépôt : supprimez-le pour repartir de zéro.
Avec `--without-accounts`, l'app est servie seule, comme quand le service est arrêté.
Chaque vol est écrit dans le dossier `trial-flights`, ignoré par Git. `npm run flight` raconte le dernier, et `npm run flight -- --list` donne la liste.
Discord n'est pas configuré : son bouton n'apparaît pas, et « Suggérer / signaler » propose de copier la remarque.

Pour modifier le code, lancez plutôt le service dans un premier terminal, avec un pseudo et un mot de passe de votre choix :

```powershell
cd server
$env:ACADEMY_PUBLIC_URL = "http://localhost:5173"
$env:ACADEMY_DATABASE = "accounts.db"
$env:ACADEMY_ADMIN_NAME = "votre pseudo"
$env:ACADEMY_ADMIN_PASSWORD = "votre mot de passe"
uv run alembic upgrade head
uv run uvicorn accounts.main:app
```

Lancez l'app dans un second terminal :

```powershell
$env:ACADEMY_ACCOUNTS = "http://127.0.0.1:8000"
npm run dev -- --open
```

Les tests du service se lancent dans le dossier `server`, avec `uv run pytest`.

## Corriger ou compléter le contenu

Les textes, les avions, les terrains et les exercices sont des fichiers JSON, dans [`src/data`](src/data).
Il n'y a pas de code à toucher pour ajouter un avion ou un terrain.
Une leçon est un fichier de [`src/data/lessons`](src/data/lessons) : le vol, ce que l'app annonce, et les explications.
Pour qu'un pilote puisse choisir un avion, ajoutez son nom à la liste `aircraft` de l'exercice.
La liste des indicatifs est dans [`src/data/callsigns.json`](src/data/callsigns.json) : un nouveau nom demande de refaire les sons.

Chaque message et chaque valeur porte sa source.
Un élément sans source publiée est marqué « à valider ».
Cette commande affiche la liste complète :

```powershell
npm run to-validate
```

Après une modification, lancez les contrôles :

```powershell
npm run check
```

## Refaire la carte

Les routes, les villes, les lignes électriques et les sommets viennent d'OpenStreetMap :

```sh
uv run tools/map/make_map.py kobuleti
```

## Refaire les sons

Un son dépend de sa phrase.
Si vous changez un message radio, un test échoue tant que les sons ne sont pas refaits.

Il faut [uv](https://docs.astral.sh/uv/), ffmpeg et Node.js.
Il faut aussi une carte graphique NVIDIA, pour les voix.
La première fois, la commande télécharge les voix (plusieurs Go) et [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).

```powershell
uv run tools/audio/make_audio.py
```

Une phrase est mal dite ? Donnez-lui un autre numéro d'essai dans `src/audio/takes.json`, puis refaites les sons.
L'adresse du son change aussi : aucun navigateur ne garde l'ancien.

## Conception et licences

La conception est dans [docs/CONCEPTION.md](docs/CONCEPTION.md).

L'app est faite par la [VEAF](https://www.veaf.org), et toute autre escadrille peut s'en servir.
Elle est publiée sous [licence MIT](LICENSE), sauf ces éléments :

| Élément | Licence |
|---|---|
| Côtes, rivières, routes, lignes électriques, villes et sommets de [`src/data/maps`](src/data/maps) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), © les contributeurs d'[OpenStreetMap](https://www.openstreetmap.org/copyright) |
| [`tools/audio/gateway_bridge.py`](tools/audio/gateway_bridge.py), outil qui ne fait pas partie de l'app | [GPL-3.0 ou ultérieure](https://www.gnu.org/licenses/gpl-3.0.html) |
| Police B612 | [OFL 1.1](https://openfontlicense.org) |

Les voix sont inventées par un modèle de synthèse : [leur origine](public/audio/LICENSE.md) est décrite à côté des sons.
