# Mettre l'app en ligne

Cette page explique comment installer VEAF-Academy sur un serveur, la mettre à jour et revenir en arrière.
Les noms de domaine et de dossiers sont des exemples : remplacez-les par les vôtres.

L'app est une image Docker qui sert des fichiers.
Elle n'a ni base de données ni secret : il n'y a rien à sauvegarder.

## Ce qu'il faut

- Un serveur Linux avec Git, Docker et son module Compose.
- Un reverse proxy commun, comme [nginx-proxy](https://github.com/nginx-proxy/nginx-proxy) avec [acme-companion](https://github.com/nginx-proxy/acme-companion), sur un réseau Docker externe nommé `webproxy`. C'est la méthode du [site de la VEAF](https://github.com/VEAF/website-2026/tree/main/deploy).
- Un nom de domaine qui pointe vers le serveur.

## Les images publiées

À chaque changement de la branche `main`, la CI contrôle l'app, puis publie l'image `ghcr.io/veaf/veaf-academy`.
Si un contrôle échoue, rien n'est publié.
Une pull request ne publie jamais d'image.
Si plusieurs changements arrivent coup sur coup, les versions du milieu peuvent ne pas avoir d'image.

| Tag | Contenu |
|---|---|
| `latest` | La dernière version de `main` |
| `sha-` suivi des 7 premiers caractères du commit, par exemple `sha-1a2b3c4` | La version de ce commit |

**Une seule fois, après la première publication** : GitHub peut créer l'image en privé.
Dans l'organisation VEAF, ouvrez **Packages**, puis `veaf-academy`, puis **Package settings**, et passez l'image en public.
Sinon, le serveur doit se connecter à `ghcr.io` pour la télécharger.

## Première installation

1. Récupérez seulement le dossier `deploy` du dépôt :

   ```sh
   git clone --no-checkout --depth 1 https://github.com/VEAF/VEAF-Academy.git veaf-academy-deploy
   cd veaf-academy-deploy
   git sparse-checkout set deploy
   git checkout
   cd deploy
   ```

2. Copiez le fichier de configuration :

   ```sh
   cp .env.dist .env
   ```

3. Dans `.env`, écrivez le nom de domaine dans `VIRTUAL_HOST`, sans `https://`.
4. Lancez l'app :

   ```sh
   ./start.sh
   ```

5. Vérifiez que l'état du conteneur devient `healthy` :

   ```sh
   docker compose ps
   ```

6. Ouvrez l'adresse dans un navigateur. Le certificat HTTPS peut demander une minute ou deux.

Le reverse proxy trouve le conteneur grâce à `VIRTUAL_HOST` : il n'y a rien à changer de son côté.
Le conteneur n'ouvre aucun port sur le serveur.

| Script | Effet |
|---|---|
| `./start.sh` | Lance l'app, ou applique un changement de `.env` |
| `./stop.sh` | Arrête l'app |
| `./update.sh` | Met à jour les fichiers du dossier, puis l'image |

## Mise à jour

```sh
./update.sh
```

L'app s'interrompt quelques secondes.
Un pilote qui a déjà la page ouverte garde l'ancienne version jusqu'à ce qu'il la recharge.

Pour savoir quel commit tourne :

```sh
docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$(docker compose ps -q academy-web)"
```

## Retour en arrière

1. Trouvez le tag de la version à remettre, dans la liste des versions de l'image sur GitHub.
2. Écrivez ce tag dans `.env` :

   ```sh
   TAG=sha-1a2b3c4
   ```

3. Lancez cette version :

   ```sh
   ./start.sh
   ```

Tant que cette ligne est là, `./update.sh` ne change plus la version de l'app.
Pour revenir à la dernière, supprimez la ligne, puis lancez `./update.sh`.

## Ce que les navigateurs gardent

| Fichiers | Durée |
|---|---|
| La page `index.html` | Le navigateur demande chaque fois s'il y a une nouvelle version |
| `/assets` : le code et les polices | Un an. Leur nom change avec leur contenu |
| `/audio` : les sons | 30 jours |

Le nom d'un son dépend de sa phrase, pas de sa voix.
Si on refait un son avec une autre voix, un pilote peut entendre l'ancienne pendant 30 jours au plus.
