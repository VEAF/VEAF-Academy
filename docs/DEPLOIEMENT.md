# Mettre l'app en ligne

Cette page explique comment installer VEAF-Academy sur un serveur, la mettre à jour et revenir en arrière.
Les noms de domaine et de dossiers sont des exemples : remplacez-les par les vôtres.

L'app est une image Docker qui sert des fichiers.
Elle n'a ni base de données ni secret : il n'y a rien à sauvegarder.

## Ce qu'il faut

- Un serveur Linux avec Docker et son module Compose.
- Un reverse proxy dans un conteneur Docker. L'exemple est écrit pour [Caddy](https://caddyserver.com).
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

1. Créez le réseau Docker que l'app partage avec le reverse proxy. S'il existe déjà, passez à l'étape suivante.

   ```sh
   docker network create proxy
   ```

2. Vérifiez que le conteneur du reverse proxy est sur ce réseau.
3. Créez un dossier sur le serveur, et copiez-y [`deploy/compose.yml`](../deploy/compose.yml).
4. Dans ce dossier, lancez l'app :

   ```sh
   docker compose up -d
   ```

5. Vérifiez que l'état du conteneur devient `healthy` :

   ```sh
   docker compose ps
   ```

6. Ajoutez le bloc de [`deploy/Caddyfile.example`](../deploy/Caddyfile.example) au `Caddyfile`, avec votre nom de domaine.
7. Rechargez Caddy, puis ouvrez l'adresse dans un navigateur.

Le conteneur n'ouvre aucun port sur le serveur : on ne l'atteint que par le reverse proxy.

## Mise à jour

Dans le dossier de l'app :

```sh
docker compose pull
docker compose up -d
```

L'app s'interrompt quelques secondes.
Un pilote qui a déjà la page ouverte garde l'ancienne version jusqu'à ce qu'il la recharge.

Pour savoir quel commit tourne :

```sh
docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$(docker compose ps -q app)"
```

## Retour en arrière

1. Trouvez le tag de la version à remettre, dans la liste des versions de l'image sur GitHub.
2. À côté de `compose.yml`, créez un fichier `.env` avec ce tag :

   ```sh
   ACADEMY_TAG=sha-1a2b3c4
   ```

3. Lancez cette version :

   ```sh
   docker compose up -d
   ```

Tant que cette ligne est là, `docker compose pull` ne change plus de version.
Pour revenir à la dernière, supprimez la ligne, puis faites une mise à jour.

## Ce que les navigateurs gardent

| Fichiers | Durée |
|---|---|
| La page `index.html` | Le navigateur demande chaque fois s'il y a une nouvelle version |
| `/assets` : le code et les polices | Un an. Leur nom change avec leur contenu |
| `/audio` : les sons | 30 jours |

Le nom d'un son dépend de sa phrase, pas de sa voix.
Si on refait un son avec une autre voix, un pilote peut entendre l'ancienne pendant 30 jours au plus.
