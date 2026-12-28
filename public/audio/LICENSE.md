# Licence des sons

Ces fichiers servent de secours : la [voix à la demande](../../voice/README.md) a sa propre notice.

Tous ces fichiers sont produits par `uv run tools/audio/make_audio.py`.
Ce sont des voix de synthèse : personne n'a enregistré ces phrases.

La commande `npm run audio:lines` donne la phrase et la voix de chaque fichier.
Un fichier `-clean.mp3` contient la voix seule, un fichier `-radio.mp3` la même voix avec l'effet radio.
Les phrases fausses des exercices ont aussi leur son, comme les étiquettes qui servent à composer une phrase.
Les indicatifs sont à part : l'app enchaîne la patrouille, le numéro et le reste de la phrase.
Les fichiers `ptt-press-radio.mp3` et `ptt-release-radio.mp3` sont les deux clics du micro, pour les phrases composées.

## Les voix

Les voix viennent du modèle [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base), publié sous licence Apache 2.0.
Le modèle a inventé la voix du pilote et celle de la tour à partir d'une description écrite : elles n'imitent personne.
La voix des autres avions est celle du pilote, rendue plus aiguë, puis reprise par le même modèle.
Les descriptions sont dans `tools/audio/qwen_voice.py`, et les extraits qui servent de référence dans `tools/audio/voice-*.wav`.
Nos sons sont sous la licence MIT du dépôt.

## Modifications

- Les silences du début et de la fin sont coupés.
- Les fichiers `-radio.mp3` passent par l'effet radio de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway), lancé comme un outil à part.
- Les deux clics du micro sont fabriqués par calcul dans `make_audio.py`. Ce ne sont pas ceux de SRS.

## Ajouter une voix

Vérifiez d'abord la licence de son corpus, puis celle du modèle dont elle est dérivée.
Une voix réservée à un usage non commercial, ou sans licence claire, n'entre pas dans ce dépôt.
