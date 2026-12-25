# Mettre l'app en ligne

Cette page explique comment installer VEAF-Academy sur un serveur, la mettre à jour et revenir en arrière.
Les noms de domaine et de dossiers sont des exemples : remplacez-les par les vôtres.

L'app est une image Docker qui sert des fichiers.
Elle n'a ni base de données ni secret : il n'y a rien à sauvegarder.

Les comptes facultatifs sont une seconde image, avec une base de données.
L'app marche sans elle : installez d'abord l'app, puis [les comptes](#les-comptes-facultatifs) si vous en voulez.

## Ce qu'il faut

- Un serveur Linux avec Docker et son module Compose.
- Un reverse proxy dans un conteneur Docker. L'exemple est écrit pour [Caddy](https://caddyserver.com).
- Un nom de domaine qui pointe vers le serveur.

## Les images publiées

À chaque changement de la branche `main`, la CI contrôle l'app, puis publie deux images : `ghcr.io/veaf/veaf-academy` pour l'app, et `ghcr.io/veaf/veaf-academy-accounts` pour les comptes.
Si un contrôle échoue, rien n'est publié.
Une pull request ne publie jamais d'image.
Si plusieurs changements arrivent coup sur coup, les versions du milieu peuvent ne pas avoir d'image.

| Tag | Contenu |
|---|---|
| `latest` | La dernière version de `main` |
| `sha-` suivi des 7 premiers caractères du commit, par exemple `sha-1a2b3c4` | La version de ce commit |

**Une seule fois, après la première publication** : GitHub peut créer les images en privé.
Dans l'organisation VEAF, ouvrez **Packages**, puis `veaf-academy`, puis **Package settings**, et passez l'image en public.
Faites de même pour `veaf-academy-accounts`.
Sinon, le serveur doit se connecter à `ghcr.io` pour les télécharger.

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

6. Ajoutez le bloc de [`deploy/Caddyfile.example`](../deploy/Caddyfile.example) au `Caddyfile`, avec votre nom de domaine. Sans les comptes, retirez la partie `/api`.
7. Rechargez Caddy, puis ouvrez l'adresse dans un navigateur.

Le conteneur n'ouvre aucun port sur le serveur : on ne l'atteint que par le reverse proxy.

## Mise à jour

Si vous avez les comptes, [sauvegardez-les](#sauvegarder-les-comptes) d'abord.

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
2. Ajoutez ce tag au fichier `.env`, à côté de `compose.yml`. Si ce fichier n'existe pas, créez-le :

   ```sh
   ACADEMY_TAG=sha-1a2b3c4
   ```

3. Lancez cette version :

   ```sh
   docker compose up -d
   ```

Tant que cette ligne est là, `docker compose pull` ne change plus de version.
Pour revenir à la dernière, supprimez la ligne, puis faites une mise à jour.

Avec les comptes, une ancienne version peut refuser une base déjà passée à une version plus récente.
Dans ce cas, remettez aussi [la sauvegarde](#remettre-une-sauvegarde) faite avant la mise à jour.

## Ce que les navigateurs gardent

| Fichiers | Durée |
|---|---|
| La page `index.html` | Le navigateur demande chaque fois s'il y a une nouvelle version |
| `/assets` : le code et les polices | Un an. Leur nom change avec leur contenu |
| `/audio` : les sons | 30 jours |

Le nom d'un son dépend de sa phrase, pas de sa voix.
Si on refait un son avec une autre voix, un pilote peut entendre l'ancienne pendant 30 jours au plus.

## Les comptes facultatifs

Un compte garde les réglages d'un pilote d'un appareil à l'autre.
Si ce service est arrêté ou en panne, l'app marche comme avant : le bouton « Compte » disparaît.

### Installer les comptes

1. Copiez [`deploy/accounts.env.example`](../deploy/accounts.env.example) à côté de `compose.yml`, sous le nom `accounts.env`.
2. Remplissez l'adresse de l'app, puis le pseudo et le mot de passe de l'administrateur. Laissez le mot de passe entre apostrophes.
3. Remplissez les valeurs de Discord, ou laissez-les vides : voir plus bas.
4. Protégez ce fichier, qui contient des secrets :

   ```sh
   chmod 600 accounts.env
   ```

5. Ajoutez cette ligne au fichier `.env`, à côté de `compose.yml` :

   ```sh
   COMPOSE_PROFILES=accounts
   ```

6. Vérifiez que le bloc `/api` est dans le `Caddyfile`, puis rechargez Caddy.
7. Lancez le service :

   ```sh
   docker compose up -d
   ```

8. Ouvrez l'app, puis **Compte**, et connectez-vous.
9. Retirez le mot de passe et le pseudo de l'administrateur de `accounts.env`. Ils ne servent qu'à créer le premier compte.
10. Dans **Compte**, puis **Administration**, choisissez le nombre de places publiques. Il vaut 0 au départ : personne ne peut s'inscrire sans lien.

Si le service ne démarre pas, son journal dit quelle valeur manque :

```sh
docker compose logs accounts
```

Seul le reverse proxy doit pouvoir joindre ce conteneur.
Le service croit l'adresse IP que le proxy lui donne, et s'en sert pour limiter les essais de mot de passe.
Le proxy doit donc remplacer l'en-tête `X-Forwarded-For` envoyé par le visiteur, et non le compléter.
Caddy le fait de lui-même.
Avec nginx, écrivez `proxy_set_header X-Forwarded-For $remote_addr;`.

### Les trois façons de créer un compte

| Façon | Place |
|---|---|
| Inscription publique, avec un pseudo et un mot de passe | Une place publique |
| Discord, avec un des rôles choisis | Toujours une place |
| Discord, sans ces rôles | Une place publique |
| Lien d'inscription fait par l'administrateur | Une place par utilisation du lien |

Un pilote qui reçoit le rôle plus tard rend sa place publique à sa prochaine connexion avec Discord.
Un pilote qui perd le rôle garde son compte.

### Préparer Discord

1. Ouvrez le [portail des développeurs de Discord](https://discord.com/developers/applications) et créez une application.
2. Dans **OAuth2**, ajoutez cette adresse de retour, avec votre nom de domaine :

   ```text
   https://academy.example.org/api/discord/callback
   ```

3. Copiez **Client ID** dans `ACADEMY_DISCORD_CLIENT_ID`, et **Client Secret** dans `ACADEMY_DISCORD_CLIENT_SECRET`.
4. Dans Discord, activez le mode développeur : **Paramètres**, puis **Avancés**.
5. Faites un clic droit sur votre serveur, puis **Copier l'identifiant du serveur** : c'est `ACADEMY_DISCORD_GUILD_ID`.
6. Dans les paramètres du serveur, copiez l'identifiant de chaque rôle qui donne une place : c'est `ACADEMY_DISCORD_ROLE_IDS`, avec des virgules entre eux.
7. Relancez le service avec `docker compose up -d`.

L'application n'a pas besoin de bot, et n'a pas à rejoindre le serveur.

### Sauvegarder les comptes

Cette commande copie la base pendant que le service tourne :

```sh
docker compose exec accounts python -c "import sqlite3; sqlite3.connect('/data/accounts.db').backup(sqlite3.connect('/data/copie.db'))"
docker compose cp accounts:/data/copie.db ./comptes.db
```

Gardez les copies quelques semaines au plus : elles contiennent les comptes que des pilotes ont supprimés depuis.

### Remettre une sauvegarde

```sh
docker compose stop accounts
docker compose run --rm --no-deps -T accounts sh -c "rm -f /data/accounts.db-wal /data/accounts.db-shm && cat > /data/accounts.db" < comptes.db
docker compose up -d
```

### Un mot de passe oublié

Dans **Administration**, faites un **Lien de mot de passe** pour ce pilote, et donnez-le-lui.
Il marche une seule fois, pendant 48 heures.

Si vous avez perdu le mot de passe de l'administrateur, faites le lien depuis le serveur, avec votre pseudo :

```sh
docker compose exec accounts python -m accounts.password_link "votre pseudo"
```
