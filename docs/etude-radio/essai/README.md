# Essai : reconnaître le français radio de la VEAF

Un modèle de reconnaissance vocale local comprend-il un pilote qui parle français avec des termes anglais ?
Les chiffres, la recommandation et la marche à suivre pour reprendre sont dans [RESULTATS.md](../RESULTATS.md).
L'essai est en attente après son étape 1, faite sur des voix de synthèse.

Ce dossier est un essai : l'app, son image Docker et la CI ne s'en servent pas.

## Enregistrer ses phrases

Le script affiche une phrase, tu la dis, tu gardes ou tu recommences.
Il ne joue aucun son et n'envoie rien : chaque phrase devient un fichier WAV sur ton PC.
Compte environ un quart d'heure pour les 64 phrases.

Il faut Python 3.13 et ce dossier.
Le premier bloc ne sert qu'une fois.

```powershell
python -m pip install sounddevice numpy
```

```powershell
python record.py --micros
```

```powershell
python record.py --pilote ninja
```

- `ninja` est un pseudonyme : choisis le tien, sans ton nom.
- L'étoile de la liste des micros marque celui de Windows ; `--micro 3` en prend un autre.
- `q` arrête. La même commande reprend à la première phrase manquante.
- `--refaire atc-05 jtac-02` refait ces deux phrases.
- Les six phrases `temoin-…` n'ont rien de radio : elles montrent si le modèle invente du jargon.

Les fichiers vont dans `data/comms-asr/voix/<pseudonyme>/`, dossier du dépôt principal ignoré par git.
Sans git, ils vont dans `data/voix/<pseudonyme>/`, à côté du script.
Pour tout effacer, supprime ce dossier.

## Refaire les mesures

```powershell
python -m venv venv
```

```powershell
venv\Scripts\pip install faster-whisper==1.2.1 sherpa-onnx==2.0.4 psutil sounddevice pytest
```

```powershell
venv\Scripts\python fetch.py whisper-small
```

```powershell
venv\Scripts\python run.py whisper-small --hot --series ninja
```

```powershell
venv\Scripts\python report.py --series ninja
```

`report.py --series ninja tango` note de vraies voix, `report.py --details whisper-small+hot` liste chaque erreur.
`bench.py` mesure la durée et la mémoire, sur les huit phrases d'une série.
La série est `synth-siwis` : avant de le lancer, mets dans `SERIES` le nom d'une série enregistrée.
`server/bundle.py` prépare l'archive qui fait la même mesure sur un serveur.
Les tests : `venv\Scripts\python -m pytest`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `corpus.json` | Les phrases et leurs éléments attendus |
| `glossary.json` | Les termes et leurs autres graphies admises ; source des hotwords |
| `models.json` | Modèles et voix : dépôt, révision, licence |
| `record.py` | Enregistre un pilote |
| `audio.py` | Lit et écrit le son, et fait la version radio |
| `engines.py`, `run.py` | Transcrit |
| `scoring.py`, `report.py` | Note par éléments |
| `bench.py`, `server/` | Durée et mémoire, ici et sur un serveur |

Dans `corpus.json`, `source` dit d'où vient la phrase :

- `relevé` : adaptée d'un échange relevé dans les documents de la VEAF ;
- `ticket` : citée dans la demande ;
- `construite` : écrite pour l'essai, à faire relire par un pilote ;
- `témoin` : du français ordinaire.
