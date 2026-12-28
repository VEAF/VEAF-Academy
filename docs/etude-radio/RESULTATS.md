# Reconnaître le français radio, termes anglais compris

Étape 1 faite le 2026-12-22, sur des voix de synthèse.
L'étape 2, sur de vraies voix, n'est pas faite.

## Ce qu'on cherche

Mesurer si une reconnaissance vocale locale comprend un pilote de la VEAF, et à quel prix.
Aucun écran, aucun changement de l'app.

**Corpus.** Une cinquantaine de phrases : ATC, AWACS, JTAC, nombres dits des deux façons, termes anglais au milieu du français (« Ninja unité unité, vent arrière piste treize », « Splash trois »).
Deux séries : lues par des voix de synthèse, pour mettre au point, puis enregistrées par deux ou trois pilotes, pour décider.
Les enregistrements restent hors de git, et sont supprimés après la mesure si la personne le demande.

**Candidats.** Whisper multilingue `base`, `small` et `medium` en int8, et des modèles français dont la licence permet l'usage.
Pour chacun : français imposé ; avec et sans vocabulaire d'aide (`hotwords` de faster-whisper).
Le vocabulaire d'aide ne contient que les termes du glossaire, jamais les valeurs attendues : sinon le modèle « entendrait » la bonne réponse.

## Ce qu'il faut avoir pour décider

- [ ] Pour chaque candidat : taux d'éléments justes par type (nombre, terme français, terme anglais, indicatif), sur voix de synthèse et sur voix réelles.
- [ ] Pour chaque candidat : durée de transcription et mémoire, mesurées avec 2 threads, et sur le VPS sans gêner la production.
- [ ] Vérifié que le vocabulaire d'aide ne fait pas apparaître des mots qui n'ont pas été dits (vérifié sur voix de synthèse, à refaire sur de vraies voix).
- [x] Un script permet à un pilote d'enregistrer les phrases une par une, avec un texte affiché.
- [ ] Une recommandation : quel modèle, sur quelle machine, ou l'arrêt du projet.

## Résultats de l'étape 1 (2026-12-22)

L'étape 1 porte sur des voix de synthèse.
**Elle ne suffit pas pour décider** : une voix de synthèse prononce mal les termes anglais et les indicatifs, et elle n'a ni l'accent, ni l'hésitation, ni le micro d'un pilote.
La décision attend l'étape 2, sur de vraies voix.
Aucun enregistrement n'est demandé pour l'instant.

Le code et la façon de refaire les mesures sont dans [`essai/`](essai/README.md).

### Ce qui a été mesuré

- **Corpus** : 58 phrases radio (22 ATC, 21 AWACS, 15 JTAC) et 6 phrases témoins sans jargon, soit 253 éléments attendus.
- **Voix** : deux voix Piper, une femme (`siwis`) et un homme (`pierre`). Chaque taux porte donc sur 506 éléments.
- **Son propre et son radio** : le second passe par un filtre radio écrit pour l'essai.
  C'est un test de résistance : l'app reçoit le son du micro, sans effet radio.
  Un premier réglage du filtre rendait tout illisible, même pour les bons modèles ; il a été adouci avant ces mesures.
- **Réglages** : français imposé (sauf Parakeet, qui devine la langue), int8, et les réglages de l'app d'origine, Boarding Pass, pour Whisper.
- **Hotwords** (« +hot ») : les termes du glossaire, jamais les indicatifs ni les valeurs attendues.
  faster-whisper n'accepte que 223 jetons : 76 à 80 termes sur 96 y tiennent, dont tous les termes anglais.
- **Notation** : un élément est juste s'il est transcrit exactement, un nombre se comparant en chiffres.
  « À l'oreille » accepte aussi un mot qui se prononce pareil (« splache »), jamais un nombre différent.
  Deux règles ont été ajoutées après lecture des premières sorties, pour tous les modèles : « décimales » et « unity ».

### Tableau des candidats

Éléments justes, son propre :

| Modèle | Nombres | Termes français | Termes anglais | Indicatifs | Total | À l'oreille | Termes jamais dits |
|---|---|---|---|---|---|---|---|
| Whisper `medium` +hot | 92 % | 97 % | 90 % | 62 % | **84 %** | 86 % | 3 |
| Whisper `turbo` +hot | 94 % | 90 % | 84 % | 63 % | **82 %** | 86 % | 1 |
| Whisper `small` +hot | 88 % | 86 % | 84 % | 65 % | **80 %** | 83 % | 2 |
| Whisper `turbo` | 93 % | 89 % | 66 % | 60 % | 76 % | 81 % | 2 |
| Whisper `medium` | 91 % | 90 % | 55 % | 58 % | 73 % | 77 % | 2 |
| Parakeet v3 +hot | 89 % | 87 % | 57 % | 60 % | 72 % | 80 % | 4 |
| Whisper `base` +hot | 80 % | 79 % | 85 % | 36 % | 69 % | 76 % | 2 |
| Parakeet v3 | 86 % | 85 % | 52 % | 54 % | 68 % | 76 % | 2 |
| Whisper `small` affiné en français +hot | 85 % | 89 % | 61 % | 43 % | 68 % | 75 % | 1 |
| Whisper `small` | 86 % | 71 % | 47 % | 63 % | 67 % | 72 % | 0 |
| Whisper large-v3 distillé en français | 80 % | 84 % | 47 % | 45 % | 63 % | 69 % | 2 |
| Whisper `small` affiné en français | 85 % | 77 % | 43 % | 45 % | 61 % | 67 % | 3 |
| Canary 180m | 81 % | 81 % | 37 % | 46 % | 60 % | 67 % | 6 |
| Whisper `base` | 77 % | 61 % | 37 % | 32 % | 51 % | 62 % | 5 |

Éléments justes, son radio :

| Modèle | Nombres | Termes français | Termes anglais | Indicatifs | Total | À l'oreille | Termes jamais dits |
|---|---|---|---|---|---|---|---|
| Whisper `medium` +hot | 82 % | 94 % | 79 % | 51 % | **75 %** | 76 % | 10 |
| Whisper `turbo` +hot | 84 % | 84 % | 69 % | 53 % | **72 %** | 73 % | 6 |
| Whisper `turbo` | 83 % | 72 % | 46 % | 50 % | 62 % | 65 % | 4 |
| Whisper `small` +hot | 74 % | 74 % | 71 % | 28 % | **61 %** | 66 % | 7 |
| Whisper `medium` | 80 % | 84 % | 42 % | 43 % | 61 % | 64 % | 8 |
| Parakeet v3 +hot | 75 % | 82 % | 38 % | 48 % | 59 % | 65 % | 7 |
| Parakeet v3 | 75 % | 77 % | 36 % | 46 % | 57 % | 63 % | 5 |
| Whisper `small` affiné en français +hot | 69 % | 72 % | 53 % | 18 % | 52 % | 56 % | 5 |
| Whisper `small` | 73 % | 57 % | 35 % | 41 % | 51 % | 55 % | 4 |
| Whisper large-v3 distillé en français | 63 % | 68 % | 30 % | 31 % | 47 % | 51 % | 3 |
| Canary 180m | 73 % | 61 % | 24 % | 29 % | 46 % | 50 % | 1 |
| Whisper `small` affiné en français | 63 % | 64 % | 26 % | 29 % | 44 % | 49 % | 2 |
| Whisper `base` +hot | 34 % | 56 % | 50 % | 4 % | 34 % | 38 % | 29 |
| Whisper `base` | 30 % | 23 % | 13 % | 4 % | 17 % | 19 % | 5 |

« Termes jamais dits » compte les termes du glossaire apparus dans la transcription sans avoir été prononcés, sur 128 phrases.
Sur du silence et du souffle, aucun modèle n'invente rien.

Origine, révision et licence de chaque modèle et de chaque voix : [`essai/models.json`](essai/models.json).

### Ce qu'on en retient

1. **Aucun modèle n'atteint le [seuil](README.md#les-seuils) sur ces voix** (10 % d'éléments mal transcrits au plus). Le meilleur, `medium` avec hotwords, en rate 16 %.
2. **Une partie de ces erreurs vient peut-être des voix.** Les quatre meilleurs (`small`, `medium`, `turbo` et Parakeet, avec hotwords) ratent ensemble 45 éléments sur 506, dont 32 indicatifs. Sans ces 45 éléments, `medium` en rate 8 %, `turbo` 10 % et `small` 12 %. C'est une borne optimiste, pas un résultat.
3. **Les hotwords sont indispensables pour les termes anglais** : `small` passe de 47 % à 84 %, `medium` de 55 % à 90 %.
4. **Leur risque dépend du modèle et du son.** En son propre, ils n'ajoutent presque rien (`small` : de 0 à 2 termes jamais dits). En son radio, `base` passe de 5 à 29. L'app ne doit donc pas compter juste un terme seulement parce qu'il figure dans la liste.
5. **Les indicatifs sont le point faible** : 65 % au mieux. Ils ne sont pas dans les hotwords. Piste à essayer : y mettre la liste complète des patrouilles VEAF, ce qui ne souffle pas la bonne réponse.
6. **Un nombre peut être faux et crédible** : « QNH mille treize » est transcrit 1113 par `small`, avec les deux voix. L'app accuserait alors le pilote à tort. Elle doit faire répéter avant d'annoncer une faute de nombre.
7. **Les modèles spécialisés en français n'apportent rien ici** : sur les termes anglais, ils ne font pas mieux que `small` (43 et 47 %, contre 47 %), et moins bien que lui avec hotwords.

### Ce qui n'a pas été mesuré

- **Les vraies voix.** C'est la mesure qui décide.
- **La durée et la mémoire à 2 threads**, sur le PC comme sur le serveur. La mesure est écrite (`bench.py`), pas lancée : une autre session occupait la machine.
  Seul indice, le temps total pour le corpus, avec 8 threads et une machine partagée : 40 s pour Parakeet +hot, 118 s pour `base` +hot, 212 s pour `small` +hot, 572 s pour `medium` +hot, 613 s pour `turbo` +hot. Cet ordre de grandeur sert à comparer, pas à prévoir l'attente d'un pilote.
- **Le script pour le serveur** (`server/bench-serveur.sh`) n'a jamais tourné avec un vrai Docker. Sa logique a été vérifiée avec un faux. Ses limites de mémoire sont des estimations.
- **Whisper large-v3 distillé en français : non mesuré avec hotwords.** La mesure a été arrêtée avant la fin pour libérer la machine. Sans hotwords, ce modèle est déjà loin des meilleurs.
- **La prononciation des voix de synthèse** n'a été vérifiée par personne à l'oreille.
- **L'enregistreur** n'a été essayé qu'avec un faux micro.

### Première recommandation

**Continuer, avec Whisper `small` +hot comme premier choix et `medium` +hot comme second.**
Rien dans ces mesures ne justifie d'arrêter, et rien ne prouve encore que le seuil sera tenu.

- `small` +hot est à 4 points de `medium` en son propre, pour un temps de calcul nettement plus court.
- `medium` +hot est le plus juste et résiste le mieux au son dégradé. Il est à prendre si `small` rate le seuil et si la machine le supporte.
- Parakeet v3 +hot est de loin le plus rapide, mais il perd les termes anglais (57 %). C'est le recours si le serveur est trop lent pour Whisper.
- `base`, Canary et les deux modèles français sont écartés.

La machine n'est pas choisie : il faut d'abord la durée et la mémoire.

### Pour reprendre

1. **Relire le corpus** ([`essai/corpus.json`](essai/corpus.json)).
   32 phrases sont construites pour l'essai.
   Ces termes n'apparaissent dans aucun document VEAF relevé : splash, tally, bingo, RTB, visual, tanker, cleared hot, nine line.
   Un pilote doit dire s'ils s'emploient.
2. **Enregistrer deux ou trois pilotes.**
   Compter environ un quart d'heure par personne (estimation).
   Le [README de l'essai](essai/README.md) dit comment faire.
3. **Transcrire puis noter**, avec au moins `whisper-small`, `whisper-medium` et `parakeet-v3`, chacun avec et sans `--hot`.
4. **Mesurer la durée et la mémoire** des modèles qui restent en course, avec `bench.py`, machine au calme.
5. **Mesurer sur le serveur.**
   Essayer d'abord le script avec un vrai Docker hors production, et ajuster ses limites de mémoire aux pics de l'étape 4.
   Refaire ensuite l'archive avec `server/bundle.py`.
6. **Décider** avec le [seuil](README.md#les-seuils) : quel modèle, sur quelle machine, ou l'arrêt.
