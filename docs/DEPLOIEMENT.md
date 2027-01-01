# Mettre l'app en ligne

Cette page explique comment installer VEAF-Academy sur un serveur, la mettre à jour et revenir en arrière.
Les noms de domaine et de dossiers sont des exemples : remplacez-les par les vôtres.

L'app est une image Docker qui sert des fichiers.
Elle n'a ni base de données ni secret : il n'y a rien à sauvegarder.

Les comptes facultatifs sont une seconde image, avec une base de données.
L'app marche sans elle : installez d'abord l'app, puis [les comptes](#les-comptes-facultatifs) si vous en voulez.

La voix à la demande est une troisième image, facultative elle aussi : voir [son installation](#la-voix-à-la-demande).

## Ce qu'il faut

- Un serveur Linux avec Git, Docker et son module Compose.
- Un reverse proxy commun, comme [nginx-proxy](https://github.com/nginx-proxy/nginx-proxy) avec [acme-companion](https://github.com/nginx-proxy/acme-companion), sur un réseau Docker externe nommé `webproxy`. C'est la méthode du [site de la VEAF](https://github.com/VEAF/website-2026/tree/main/deploy).
- Un nom de domaine qui pointe vers le serveur.

## Les images publiées

À chaque changement de la branche `main`, la CI contrôle l'app, puis publie trois images : `ghcr.io/veaf/veaf-academy` pour l'app, `ghcr.io/veaf/veaf-academy-accounts` pour les comptes, et `ghcr.io/veaf/veaf-academy-voice` pour la voix.
Si un contrôle échoue, rien n'est publié.
Une pull request ne publie jamais d'image.
Si plusieurs changements arrivent coup sur coup, les versions du milieu peuvent ne pas avoir d'image.

| Tag | Contenu |
|---|---|
| `latest` | La dernière version de `main` |
| `sha-` suivi des 7 premiers caractères du commit, par exemple `sha-1a2b3c4` | La version de ce commit |

**Une seule fois, après la première publication** : GitHub peut créer les images en privé.
Dans l'organisation VEAF, ouvrez **Packages**, puis `veaf-academy`, puis **Package settings**, et passez l'image en public.
Faites de même pour `veaf-academy-accounts` et `veaf-academy-voice`.
Sinon, le serveur doit se connecter à `ghcr.io` pour les télécharger.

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
| `./update.sh` | Sauvegarde les comptes s'il y en a, met à jour les fichiers du dossier, puis les images. Si la sauvegarde échoue, rien n'est mis à jour |
| `./backup.sh` | Sauvegarde les comptes |
| `./restore.sh` | Remet une sauvegarde des comptes |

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

Avec les comptes, une ancienne version peut refuser une base déjà passée à une version plus récente.
Dans ce cas, remettez aussi [la sauvegarde](#remettre-une-sauvegarde) faite avant la mise à jour.

## Ce que les navigateurs gardent

| Fichiers | Durée |
|---|---|
| La page `index.html` | Le navigateur demande chaque fois s'il y a une nouvelle version |
| `/assets` : le code et les polices | Un an. Leur nom change avec leur contenu |
| `/audio` : les sons | 30 jours |
| `/voice` : les phrases dites à la demande | 30 jours. Leur adresse change avec la version de la voix |

Le nom d'un son dépend de sa phrase.
Si on refait un son mal dit avec un autre numéro d'essai, son adresse change (`?take=3`) : les pilotes entendent tout de suite le nouveau.
Si on change la voix de tous les sons, les adresses restent les mêmes : un pilote peut entendre l'ancienne voix pendant 30 jours au plus.

## La voix à la demande

Ce service dit chaque phrase au moment où l'app en a besoin.
S'il est arrêté, en panne ou trop lent, l'app joue les sons qu'elle a déjà. Une phrase sans son s'affiche, et le vol continue.

Il lui faut deux cœurs au plus, 768 Mo de mémoire au plus, et 2 Go de disque : l'image, et 1 Go au plus de phrases gardées.
Ces limites sont dans `docker-compose.yml`. Il n'a ni secret, ni donnée à sauvegarder.

### Installer la voix

1. Vérifiez que l'image `veaf-academy-voice` est publique : voir [les images publiées](#les-images-publiées).
2. Dans `.env`, ajoutez `voice` à cette ligne, ou créez-la :

   ```sh
   COMPOSE_PROFILES=accounts,voice
   ```

   Sans les comptes, écrivez seulement `COMPOSE_PROFILES=voice`.

3. Mettez à jour, ce qui lance aussi le service :

   ```sh
   ./update.sh
   ```

4. Attendez une demi-minute, puis vérifiez que `academy-voice` est `healthy` :

   ```sh
   docker compose ps
   ```

5. Vérifiez que l'app l'atteint, avec votre nom de domaine :

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' https://academy.example.org/voice/health
   ```

   `200` : la voix répond. `204` : l'app marche, mais ne trouve pas le service.

6. Dans l'app, écoutez une phrase.

Pour voir ce que le service consomme :

```sh
docker stats --no-stream
```

### Retirer la voix

1. Dans `.env`, retirez `voice` de `COMPOSE_PROFILES`.
2. Arrêtez le service :

   ```sh
   docker compose --profile voice rm --stop --force academy-voice
   ```

L'app reprend tout de suite ses propres sons.

### Ce que le service accepte

L'app lui envoie des noms de phrases, jamais des mots. Il ne dit que ce qui est dans sa liste.
Il n'est joint que par le conteneur de l'app, et n'a pas accès à Internet.
L'app limite aussi ce qu'un même visiteur peut demander.

## Les comptes facultatifs

Un compte garde les réglages d'un pilote et sa progression dans les leçons, d'un appareil à l'autre.
Si ce service est arrêté ou en panne, l'app marche comme avant : le bouton « Compte » disparaît.

### Installer les comptes

Toutes les commandes se lancent dans le dossier `deploy`.

1. Copiez le fichier de configuration, et protégez-le, car il contient des secrets :

   ```sh
   cp accounts.env.dist accounts.env
   chmod 600 accounts.env
   ```

2. Dans `accounts.env`, écrivez le pseudo et le mot de passe de l'administrateur. Laissez le mot de passe entre apostrophes. **Prenez-le long, au moins 20 caractères tirés au hasard** : un gestionnaire de mots de passe le fait pour vous. L'app limite les essais par adresse IP, mais quelqu'un peut en avoir beaucoup.
3. Remplissez les valeurs de Discord, ou laissez-les vides : voir plus bas.
4. Dans `.env`, ajoutez cette ligne :

   ```sh
   COMPOSE_PROFILES=accounts
   ```

5. Lancez le service :

   ```sh
   ./start.sh
   ```

6. Ouvrez l'app, puis **Compte**, et connectez-vous.
7. Retirez le pseudo et le mot de passe de l'administrateur de `accounts.env`. Ils ne servent qu'à créer le premier compte.
8. Dans **Compte**, puis **Administration**, choisissez le nombre de places publiques. Il vaut 0 au départ : personne ne peut s'inscrire sans lien.
9. Vérifiez que l'app voit la vraie adresse des visiteurs, en IPv4 puis en IPv6. Depuis un autre ordinateur que le serveur, avec votre nom de domaine :

   ```sh
   curl -4 -s -o /dev/null -w '%{http_code}\n' https://academy.example.org/api/session
   curl -6 -s -o /dev/null -w '%{http_code}\n' https://academy.example.org/api/session
   ```

   Si `curl -6` ne se connecte pas, refaites l'essai depuis une connexion qui a l'IPv6. Si votre nom de domaine n'a pas d'adresse IPv6 (enregistrement `AAAA`), il n'y a rien à vérifier en IPv6.

10. Sur le serveur, cherchez vos deux adresses publiques au début des dernières lignes :

    ```sh
    docker compose logs --tail 20 academy-web
    ```

Si l'étape 10 montre une adresse privée (`10.…`, `172.16.…` à `172.31.…`, `192.168.…`, `fd…`), n'ouvrez pas encore les inscriptions.
Tous ces visiteurs auraient la même adresse, et cinq mots de passe faux bloqueraient un pseudo pour eux tous.
Il faut d'abord que le reverse proxy reçoive l'adresse des visiteurs.
Si le problème n'existe qu'en IPv6, il vient en général du réseau Docker du reverse proxy, qui n'a pas l'IPv6.
Activez l'IPv6 sur ce réseau, ou retirez l'enregistrement `AAAA` du nom de domaine.

Si le service ne démarre pas, son journal dit quelle valeur manque :

```sh
docker compose logs academy-accounts
```

### Le chemin d'une requête

Il n'y a qu'un nom de domaine.
Le reverse proxy envoie tout au conteneur de l'app, et celui-ci passe les adresses en `/api` au service des comptes.
Le service n'est pas sur le réseau `webproxy` : aucun autre conteneur du serveur ne peut lui parler.

L'app ne lit l'adresse du visiteur que dans l'en-tête `X-Forwarded-For` d'un proxy qui vient d'un réseau privé.
Elle prend la dernière adresse, celle que le proxy a ajoutée. Une adresse inventée par le visiteur dans cet en-tête ne compte pas.
Il ne faut donc qu'un seul proxy devant l'app.

### Les trois façons de créer un compte

| Façon | Place |
|---|---|
| Inscription publique, avec un pseudo et un mot de passe | Une place publique |
| Discord, avec un des rôles choisis | Toujours une place |
| Discord, sans ces rôles | Une place publique |
| Lien d'inscription fait par l'administrateur | Une place par utilisation du lien |

Un pilote qui reçoit le rôle plus tard rend sa place publique à sa prochaine connexion avec Discord.
Un pilote qui perd le rôle garde son compte.

### Nommer un instructeur

Dans **Compte**, puis **Administration**, choisissez « Nommer instructeur » à côté d'un compte.
L'instructeur publie alors des exercices et des examens pour tous les pilotes, depuis l'éditeur de scénarios.
Il voit aussi les résultats d'examen de tous les pilotes, avec leur pseudo.
« Retirer le droit d'instructeur » vaut tout de suite. Ses exercices restent : vous pouvez les retirer dans « Mes scénarios ».

### Préparer Discord

Il faut une application Discord.
Vous avez le choix entre une application pour l'app seule et celle d'un site que vous avez déjà.

| | Nouvelle application (conseillée) | Application du site |
|---|---|---|
| Nom que le pilote voit chez Discord | Celui que vous choisissez | Celui du site |
| Clé secrète | Propre à l'app | Partagée : changer la clé oblige à la changer aux deux endroits |
| Travail | Créer l'application | Ajouter une adresse de retour |

1. Ouvrez le [portail des développeurs de Discord](https://discord.com/developers/applications). Créez une application, ou ouvrez celle du site.
2. Dans **OAuth2**, ajoutez cette adresse de retour, avec votre nom de domaine. Pour l'application du site, gardez les adresses déjà présentes : une application en accepte plusieurs.

   ```text
   https://academy.example.org/api/discord/callback
   ```

3. Copiez **Client ID** dans `ACADEMY_DISCORD_CLIENT_ID`.
4. Mettez la clé secrète dans `ACADEMY_DISCORD_CLIENT_SECRET`. Pour l'application du site, reprenez la clé que le site emploie déjà. **N'en créez pas une nouvelle** : l'ancienne ne marcherait plus, et la connexion au site non plus.
5. Dans Discord, activez le mode développeur : **Paramètres**, puis **Avancés**.
6. Faites un clic droit sur votre serveur, puis **Copier l'identifiant du serveur** : c'est `ACADEMY_DISCORD_GUILD_ID`.
7. Dans les paramètres du serveur, copiez l'identifiant de chaque rôle qui donne une place : c'est `ACADEMY_DISCORD_ROLE_IDS`, avec des virgules entre eux.
8. Lancez `./start.sh` pour appliquer ces valeurs.

L'app n'a pas besoin de bot.

### Recevoir les remarques des pilotes

Le bouton « Suggérer / signaler » envoie les remarques dans un salon Discord.
Tout le monde peut s'en servir, avec ou sans compte.
Il faut que [le service des comptes](#installer-les-comptes) tourne, même avec 0 place publique.
Sans lui, ou sans l'adresse ci-dessous, l'app propose de copier la remarque, et de télécharger le vol pour le joindre.

**L'adresse du webhook est un secret** : toute personne qui l'a peut écrire dans le salon.

1. Dans Discord, créez un salon textuel ou un forum pour les remarques. Dans un forum, chaque remarque ouvre un fil. Un salon privé, réservé à ceux qui les lisent, convient bien.
2. Ouvrez les paramètres de ce salon, puis **Intégrations**, puis **Webhooks**.
3. Créez un webhook. Donnez-lui un nom, par exemple « VEAF-Academy ».
4. Choisissez **Copier l'URL du webhook**.
5. Dans `accounts.env`, collez cette adresse entre les apostrophes de `ACADEMY_FEEDBACK_WEBHOOK`. Elle commence par `https://discord.com/api/webhooks/`. Une autre adresse empêche le service de démarrer.
6. Appliquez le changement :

   ```sh
   ./start.sh
   ```

7. Rechargez l'app, envoyez une remarque d'essai, et vérifiez qu'elle arrive dans le salon.

Un pilote peut joindre le déroulement de son vol : il arrive en fichier JSON, sous le message.
Pour le lire en clair, téléchargez-le, puis lancez cette commande dans le dépôt, sur un PC où Node.js est installé :

```powershell
npm run flight -- "chemin\du\fichier.json"
```

Prenez de préférence la version de l'app écrite dans le message : une autre version peut refaire un autre vol, et la commande le dit.

Le service limite le nombre de remarques par adresse IP et au total, et n'en garde aucune.
Si une remarque ne part pas, son journal dit pourquoi, sans montrer l'adresse du webhook ni la remarque.
La ligne commence par `Feedback not sent`, et donne le code de Discord :

| Code | Ce qui se passe | Que faire |
|---|---|---|
| 220001 | Le salon est un forum | Rien : le service recommence aussitôt en ouvrant un fil |
| 40067 | Le forum exige une étiquette sur chaque fil | Dans les paramètres du forum, retirez cette obligation |
| 10015 | Le webhook n'existe plus | Créez-en un autre, et changez l'adresse |
| 50027 | L'adresse du webhook est fausse | Copiez-la de nouveau, en entier |
| 50035 | Discord refuse le message | Signalez-le, avec la liste `fields` de la même ligne |

Si l'adresse est connue de quelqu'un d'autre, supprimez le webhook dans Discord, puis créez-en un nouveau.

#### Essayer l'envoi sur votre PC

Créez de préférence un webhook à part, dans un salon d'essai.
Dans le dépôt, lancez cette commande :

```powershell
uv run --project server python tools/try_accounts.py --feedback
```

1. Collez l'adresse du webhook quand l'outil la demande, puis appuyez sur Entrée. Rien ne s'affiche : c'est normal.
2. Attendez la fin de la construction de l'app, puis ouvrez <http://localhost:5226>.
3. Envoyez une remarque : elle arrive vraiment dans le salon.

Si elle n'arrive pas, le terminal affiche la ligne `Feedback not sent`, avec le code expliqué plus haut.
L'outil garde l'adresse en mémoire seulement. Il la redemande à chaque lancement.
Sans `--feedback`, il n'envoie rien à Discord.

### Sauvegarder les comptes

```sh
./backup.sh
```

La copie va dans le dossier `backups`, sans arrêter le service.
`./update.sh` en fait une avant chaque mise à jour, et s'arrête si elle échoue.
Si le service ne peut plus démarrer et qu'il faut la mise à jour pour le réparer, lancez `./update.sh --without-backup`.
Les copies de plus de 30 jours sont effacées, car elles contiennent les comptes que des pilotes ont supprimés depuis.

Pour une sauvegarde chaque nuit, ajoutez cette ligne avec `crontab -e`, avec le vrai chemin du dossier :

```text
0 4 * * * /chemin/vers/veaf-academy-deploy/deploy/backup.sh > /dev/null
```

### Remettre une sauvegarde

**Attention : tout redevient comme au jour de la copie.**

- Les anciens mots de passe marchent de nouveau, même ceux que des pilotes ont changés depuis.
- Les appareils déconnectés depuis peuvent être de nouveau connectés.
- Les comptes supprimés depuis reviennent. Supprimez-les de nouveau dans **Administration**.
- Les liens déjà utilisés ou annulés depuis peuvent marcher de nouveau. Annulez-les dans **Administration**.

```sh
./restore.sh backups/accounts-20270115-040000.db
```

Le script contrôle d'abord la copie. Si elle est abîmée, il s'arrête et rien ne change.
L'ancienne base reste à côté de la nouvelle, sous le nom `accounts-replaced-` suivi de la date.
`./backup.sh` l'efface au bout de 30 jours.

### Un mot de passe oublié

Dans **Administration**, faites un **Lien de mot de passe** pour ce pilote, et donnez-le-lui.
Il marche une seule fois, pendant 48 heures.

Si vous avez perdu le mot de passe de l'administrateur, faites le lien depuis le serveur, avec votre pseudo :

```sh
docker compose exec academy-accounts python -m accounts.password_link "votre pseudo"
```
