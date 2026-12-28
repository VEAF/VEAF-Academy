# Piste : un contrôleur simulé sur SRS

Idée du 2026-12-22, sans date ni lot.
Le pilote parle dans SRS, depuis son cockpit, sur la fréquence de la tour ; un contrôleur simulé l'entend, vérifie son collationnement et lui répond sur la même fréquence.

```text
pilote (SRS) → passerelle : réception → Whisper → moteur : tirage et correction → passerelle : voix et émission → pilote
```

**Le composant contrôleur** joue l'ATC ou l'AWACS.
Un troisième rôle, le JTAC, complète les deux premiers ; les modes de chacun sont dans [MODES.md](MODES.md).
Pour chaque pilote, il suit une procédure étape par étape (approche, tour, roulage ; contrôle, interception, ravitailleur), et décide quoi dire ensuite : l'instruction suivante, « negative, I say again… » si le collationnement est faux, « say again » s'il n'a pas compris, une relance si le pilote ne répond pas.

- Des règles écrites décident des instructions, pas un modèle de langage : une piste ou une altitude inventée serait pire que pas de contrôleur.
  Un modèle de langage pourrait seulement aider à comprendre une demande libre du pilote ; à étudier le moment venu.
- Il fonctionne d'abord sur un scénario fermé, où le trafic et la météo sont inventés.
  Suivre une vraie mission demande en plus les positions des avions, le vent et la piste en service, fournis par le serveur DCS : c'est indispensable à l'AWACS, dont les annonces doivent correspondre aux vrais contacts.
- Il parle à plusieurs pilotes sur une même fréquence, donc il gère les indicatifs et l'ordre des réponses.

## Ce qui existe et ce qui manque

La passerelle sait déjà recevoir toutes les fréquences, parler sur une fréquence et relayer un navigateur.
Il manque deux choses : sortir l'audio reçu vers un autre service, ce que son API ne propose pas encore, et la transcription, qui reste à faire.
Le moteur l'appelle comme un service à part, par son API : il reste ainsi sous sa propre licence, sans copie de code.
Les joueurs d'un serveur écouté doivent être prévenus, comme pour l'enregistrement.
Ordre proposé : le prototype, l'app dédiée, puis le contrôleur SRS sur un serveur d'entraînement, l'ATC avant l'AWACS.

## À régler avant

- l'accord des mainteneurs de l'hébergement ;
- la charge de la reconnaissance vocale sur la machine de la VEAF, avec plusieurs pilotes en même temps ;
- la licence : ce qui reprend du code de la passerelle passe sous GPL-3.0.
