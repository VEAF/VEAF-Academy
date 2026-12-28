# Développer VEAF-Academy

Ce document complète le [README](../README.md) : les comptes facultatifs et la voix en local, les relectures, la carte et les sons.
La conception est dans [CONCEPTION.md](CONCEPTION.md), et la mise en ligne dans [DEPLOIEMENT.md](DEPLOIEMENT.md).

## Essayer les comptes en local

Les comptes facultatifs sont un service à part, dans [`server`](../server).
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

## Appliquer une relecture

Un instructeur vous envoie le fichier de sa [relecture](RELECTURE.md).
Pour voir ses changements en place, ouvrez-le dans l'app, avec « Ouvrir un fichier reçu ».

Regardez d'abord ce que le fichier changerait, sans rien écrire :

```powershell
npm run review:apply -- relecture.json --check
```

Puis appliquez-le :

```powershell
npm run review:apply -- relecture.json
```

L'outil affiche ce qui est appliqué, refusé, déjà dans les données ou seulement commenté.
Il refuse un changement quand le texte a changé depuis la relecture : reprenez celui-là à la main.
Il finit avec le code 1 si un changement est refusé ou illisible.

Relisez ensuite le résultat avec `git diff`.
Une source (`ref`) ne change pas toute seule : vérifiez qu'elle convient encore au nouveau texte.
Si un message radio a changé, [refaites la liste des phrases](#changer-une-phrase-radio).

## Refaire la carte

Les routes, les villes, les lignes électriques et les sommets viennent d'OpenStreetMap :

```sh
uv run tools/map/make_map.py kobuleti
```

## Changer une phrase radio

Un test échoue tant que la liste des phrases n'est pas à jour :

```sh
npm run audio:lines
```

La commande dure quelques minutes.
Elle écrit [`src/audio/sentences.json`](../src/audio/sentences.json), la liste fermée de tout ce que l'app peut dire.
Relisez ce qui change dans ce fichier, puis ajoutez-le au commit.
Deux branches ont changé ce fichier ? Relancez la commande après le merge.

La commande donne aussi les mots qui ne sont pas dans [`src/audio/words.json`](../src/audio/words.json).
Un autre test échoue tant qu'il en reste.
**N'ajoutez pas un mot que personne n'a écouté** : la voix peut mal le dire.

1. Faites dire le mot par la voix, dans une phrase.
2. Écoutez-le. S'il est mal dit, écrivez-le autrement pour la voix, dans le champ `spoken` de l'exercice ou dans `src/audio/lines.ts`.
3. Ajoutez-le à `words.json`, dans l'ordre du fichier.

## Essayer la voix en local

La voix à la demande est un service à part, dans [`voice`](../voice) : son [README](../voice/README.md) dit comment le lancer.
Sans lui, l'app joue les sons de `public/audio`.
Une phrase qui n'y est pas est muette : l'app affiche « Cette phrase n'a pas encore de voix. », et le vol continue.

## Refaire les sons

**Ce n'est plus utile quand une phrase change** : le service dit la nouvelle phrase.
Les sons de `public/audio` ne servent que de secours, quand il ne répond pas.

Il faut [uv](https://docs.astral.sh/uv/), ffmpeg et Node.js.
Il faut aussi une carte graphique NVIDIA, pour les voix.
La première fois, la commande télécharge les voix (plusieurs Go) et [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).

```powershell
uv run tools/audio/make_audio.py
```

Une phrase est mal dite ? Donnez-lui un autre numéro d'essai dans `src/audio/takes.json`, puis refaites les sons.
L'adresse du son change aussi : aucun navigateur ne garde l'ancien.
