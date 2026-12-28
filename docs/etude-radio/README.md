# Étude : la voix du pilote, l'AWACS, le JTAC et SRS

Ce dossier garde un travail préparatoire du 2026-12-22, fait dans [boarding-pass](https://github.com/davidp57/boarding-pass) avant VEAF-Academy.
Il servira le jour où l'app écoutera le pilote.
L'app, ses images Docker et la CI ne s'en servent pas.

| Fichier | Contenu |
|---|---|
| [RESULTATS.md](RESULTATS.md) | Les mesures de reconnaissance vocale en français, et comment reprendre |
| [essai/](essai/README.md) | Les scripts : phrases, glossaire, enregistreur, notation, mesures |
| [MODES.md](MODES.md) | Les modes radio prévus : ATC, AWACS, JTAC |
| [CONTROLEUR-SRS.md](CONTROLEUR-SRS.md) | La piste d'un contrôleur simulé qui parle sur SRS |

## Les seuils

| Mesure | Seuil |
|---|---|
| Nombre faux accepté, sur un jeu de messages volontairement erronés | 0 |
| Élément mal transcrit, voix réelles, phrases mixtes français et anglais | 10 % au plus |
| Attente après la fin de la phrase | 3 s au plus |
| Message juste refusé, pilotes de la VEAF en vrai | 20 % au plus |

Ils sont à ajuster après les premiers essais.
Quand la transcription est ambiguë, l'app doit faire répéter : elle n'annonce pas une faute dont elle n'est pas sûre.

## Ce qui n'est pas copié

- **`synth.py`**, le script des voix de synthèse : il appelle Piper, sous GPL-3.0, que seul le dossier `voice/` peut utiliser ici.
  Il n'est utile que pour refaire les mesures de l'étape 1.
- **Le reste du projet de départ** (tirage des messages, audio assemblé, exercice de collationnement) : VEAF-Academy l'a remplacé par ses propres solutions.

Les fichiers viennent de deux commits de boarding-pass, sous licence MIT, du même auteur :

- `essai/` et `RESULTATS.md` : [`831545e7`](https://github.com/davidp57/boarding-pass/tree/831545e7a93cb325e82b504e1f8e48e16a11cc98/spikes/comms-asr) ;
- `MODES.md`, `CONTROLEUR-SRS.md` et les seuils : [`74c6c9aa`](https://github.com/davidp57/boarding-pass/tree/74c6c9aa9b6bcac7f16122fbf8ec721d86edcee0/.backlog/COMMS).

## Les enregistrements

Les voix des pilotes ne se publient pas.
Les scripts les rangent dans `data/`, que git ignore.
