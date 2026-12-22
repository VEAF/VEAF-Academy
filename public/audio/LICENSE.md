# Licence des sons

Tous ces fichiers sont produits par `uv run tools/audio/make_audio.py`.
Ce sont des voix de synthèse : personne n'a enregistré ces phrases.

La commande `npm run audio:lines` donne la phrase et la voix de chaque fichier.
Un fichier `-clean.mp3` contient la voix seule, un fichier `-radio.mp3` la même voix avec l'effet radio.

| Rôle | Modèle [Piper](https://huggingface.co/rhasspy/piper-voices) | Voix d'origine | Licence de nos sons |
|---|---|---|---|
| Pilote | `fr_FR-siwis-medium` | [Corpus SIWIS](https://datashare.ed.ac.uk/handle/10283/2353), université d'Édimbourg | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr) |
| Tour | `fr_FR-upmc-medium`, voix « pierre » | Corpus MaryTTS de l'UPMC | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.fr) |

Les deux modèles sont affinés à partir d'un modèle entraîné sur le corpus [Hi-Fi TTS](https://www.openslr.org/109/) (CC BY 4.0).
Le dépôt des modèles Piper est publié sous licence MIT.
Les licences ci-dessus sont celles des corpus, plus strictes : nous les appliquons aux sons.

## Modifications

- Les silences du début et de la fin sont coupés.
- La voix de la tour est ralentie.
- Les fichiers `-radio.mp3` passent par l'effet radio de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway), lancé comme un outil à part.
- Les deux clics du micro sont fabriqués par calcul dans `make_audio.py`. Ce ne sont pas ceux de SRS.

## Ajouter une voix

Vérifiez d'abord la licence de son corpus, puis celle du modèle dont elle est dérivée.
Une voix réservée à un usage non commercial, ou sans licence claire, n'entre pas dans ce dépôt.
