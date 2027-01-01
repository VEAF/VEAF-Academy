# La voix à la demande

Ce service dit une phrase de VEAF-Academy au moment où l'app en a besoin.
C'est un programme à part : l'app lui parle par HTTP, et marche sans lui.

## Licence

Ce dossier est sous [GPL-3.0](LICENSE), car il utilise [Piper](https://github.com/OHF-Voice/piper1-gpl) et reprend l'effet radio de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).
Le reste du dépôt est sous licence MIT.
**N'importez rien de ce dossier ailleurs dans le dépôt** : la GPL s'appliquerait aussi à l'app.

## Ce qu'il dit

- L'app envoie les noms des morceaux de la phrase, jamais des mots.
- Le service les cherche dans la liste fermée, [`src/audio/sentences.json`](../src/audio/sentences.json). Il refuse tout le reste.
- Il dit la phrase en entier, d'une seule traite, puis ajoute l'effet radio et nos deux clics de micro.
- Il garde les phrases déjà dites sur le disque, 1 Go au plus. Les plus anciennes partent les premières.
- Il fait deux phrases à la fois, avec un cœur chacune. Les suivantes attendent. Il refuse quand la file est pleine, ou quand un même visiteur en demande trop.

| Adresse | Réponse |
|---|---|
| `/voice/radio/<noms>.mp3` | La phrase avec l'effet radio |
| `/voice/clean/<noms>.mp3` | La voix seule |
| `/voice/health` | `ok` |

Entre deux noms, `-` est une virgule, `_` une espace et `~` un point.
Pour un autre pilote, `?as=2`, `?as=3` ou `?as=4` donne la voix de cet ailier.

## Le modèle

Le modèle est trop gros pour Git.
Il est dans la version [`voice-1`](https://github.com/VEAF/VEAF-Academy/releases/tag/voice-1) du dépôt, et l'image Docker le télécharge pendant sa construction.
Ses trois voix (pilote, tour, autre avion) sont inventées : elles n'imitent personne.
Les voix des ailiers sont des mélanges de ces trois voix, rendus plus aigus ou plus graves : voir `WINGMEN` dans `academy_voice/speech.py`.

| Origine | Licence | Rôle |
|---|---|---|
| [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) | [Apache 2.0](https://github.com/QwenLM/Qwen3-TTS/blob/main/LICENSE) | A inventé les voix, et a dit les phrases d'entraînement |
| [Points de départ de Piper](https://huggingface.co/datasets/rhasspy/piper-checkpoints) | MIT | Le modèle français dont l'entraînement est parti |
| [SIWIS](https://datashare.ed.ac.uk/handle/10283/2353), université d'Édimbourg | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Enregistrements qui ont servi à entraîner ce modèle français |
| [Hi-Fi TTS](https://www.openslr.org/109/), NVIDIA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Enregistrements qui ont servi à entraîner le modèle précédent |

Le modèle et ses réglages sont sous la licence MIT du dépôt, comme nos sons.
Si vous les réutilisez, citez aussi ces quatre origines.

## Travailler dessus

Il faut [uv](https://docs.astral.sh/uv/).
Téléchargez les deux fichiers de la version `voice-1` dans `voice/model`, puis, dans le dossier `voice` :

```sh
uv sync
uv run pytest
uv run uvicorn academy_voice.main:create --factory --port 8001
```

Dans un autre terminal, à la racine du dépôt, lancez l'app avec l'adresse du service :

```sh
ACADEMY_VOICE=http://127.0.0.1:8001 npm run dev
```

Pour construire l'image, à la racine du dépôt :

```sh
docker build --build-context audio=src/audio -t veaf-academy-voice voice
```

- **Une phrase change** : refaites la liste avec `npm run audio:lines`. Il n'y a pas de son à fabriquer.
- **La façon de dire change** (effet radio, prononciation, voix d'un ailier) : augmentez `RECIPE` dans `academy_voice/studio.py`, pour vider le cache du service, et `VERSION` dans `src/audio/voice.ts`, pour celui des navigateurs.
- **Le modèle change** : publiez une nouvelle version (`voice-2`), changez les deux adresses et leurs empreintes dans le `Dockerfile`, puis augmentez `VERSION`.

La CI fait dire toute la liste au service (`tests/say_all.py`).
Elle trouve une phrase muette ou de durée anormale, mais pas une phrase mal dite : il faut l'écouter.
