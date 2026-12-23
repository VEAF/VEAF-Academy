# Conception de VEAF-Academy

**Conception faite pour la partie procédures** (interview de David, 2026-12-22). David a donné son accord pour l'essai jouable (« Première livraison ») le même jour ; la suite attend son avis.
La reconnaissance vocale viendra plus tard.

## L'idée

L'app a deux objectifs (précisé par David le 2026-12-22) : entraîner les pilotes de la VEAF aux **communications radio** et aux **procédures**.

**Les communications radio.**
Le pilote parle, l'app comprend, vérifie son message et lui répond.
Un contrôleur simulé joue l'ATC, l'AWACS ou le JTAC.

**Les procédures.**
Un schéma animé montre la situation et avance étape par étape.
À chaque étape, le pilote décide de ce qu'il doit faire, puis il passe le message radio qui va avec.
Exemples donnés par David :

- l'intégration dans une CTR ;
- le tour de piste ;
- le schéma d'attaque au sol ;
- le grinder CAP ;
- le Wild Weasel et la SEAD.

## Ce que David veut

- **Langue** : le français d'abord, avec les termes aéronautiques et militaires tels qu'on les dit, souvent en anglais (« vent arrière », mais « Splash 3 »). L'anglais est secondaire.
- **ATC** : approche, atterrissage en patrouille, break, tour de piste, IFR, VFR.
- **AWACS** : contrôle de vol, interception, engagement air-sol.
- **JTAC** : 9-line, contrôle d'engagement, contrôle de tir.
- **Intégration** : une image Docker et un raccord au site (voir « L'app »).
- **Radio** : réutiliser les briques de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).
- **Contenu** : les documents de la vraie vie et ceux de la VEAF.

## Les procédures en schémas animés : ce qui est décidé

Les réponses viennent de David, sauf la section « Choix par défaut ».

### L'app

- **Autonome** : un dépôt public dans l'organisation VEAF, sous licence MIT, avec une image Docker. Elle ne vit pas dans le site : elle y serait trop liée à notre infrastructure pour servir hors VEAF.
- **Hors VEAF** : elle marche sans compte, et la progression reste dans le navigateur. L'examen officiel demande un site raccordé.
- **Raccord facultatif à un site**, veaf.org en premier. Il apporte :
  - la connexion, sans second compte (ticket à usage unique, comme pour la passerelle SRS) ;
  - les modules du pilote ;
  - le renvoi des résultats d'examen vers sa fiche.

### Les usages

Réviser seul avant un vol, travailler en cours avec un instructeur qui projette le schéma, et valider un niveau.

| Mode | Déroulement | En cas d'erreur |
|---|---|---|
| Entraînement | Schéma figé à chaque décision, ou sans arrêt. L'avion continue de voler pendant les messages radio | Montrer la conséquence et reprendre l'étape, ou vivre avec l'erreur, au choix |
| Examen blanc | Sans arrêt | Bilan à la fin |
| Examen | Sans arrêt | Réussi, il inscrit « théorie acquise » ; l'instructeur valide ensuite en vol |

### L'exercice

- **Première procédure** : le tour de piste seul. Le break, le trafic et les imprévus, puis la patrouille viennent ensuite.
- **À chaque étape** : le pilote choisit l'action, puis passe le message radio.
- **Message radio**, du plus facile au plus difficile : le dire à voix haute et s'évaluer ; choisir une phrase ; assembler les éléments du message, avec des intrus.
- **Écran** : le circuit vu de dessus, et des instruments à aiguilles (badin, altimètre, compas) avec le train et les volets. Demande de la VEAF du 2026-12-23 : ils remplacent le profil d'altitude et le bandeau de chiffres. Chaque valeur existe aussi en texte pour les lecteurs d'écran.
- **Barre de temps** (demande de David, 2026-12-22), comme sur la SITAC : le pilote revoit un moment passé, ou reprend l'exercice à partir de là. Il peut aussi sauter des étapes : l'app vole cette partie sans erreur, et le bilan les indique. Ses erreurs y sont marquées en rouge et restent dans le bilan. Entraînement seulement : l'examen n'en a pas. En temps réel, elle n'a pas les étapes : voir plus bas.
- **Animation** : un petit modèle de vol (position, cap, vitesse, altitude) qui exécute des ordres. Une erreur produit donc sa vraie conséquence, sans trajectoire dessinée d'avance.
- **Avion** : un avion léger pour apprendre, ou le module du pilote. Une fiche de valeurs par avion.
- **Terrain** : Kutaisi, piste 07, pour commencer. Batumi viendra ensuite : on y décolle vers la mer en 31 et on y atterrit en 13, ce qui complique le tour de piste (remarque de David en essayant l'app, 2026-12-22). Vent fixe au niveau facile ; vent tiré au hasard au niveau difficile, donc piste à choisir. Une fiche par terrain.
- **Validation du contenu** : David seul. Chaque message porte sa source. Les documents VEAF n'ont pas d'annonce pour le tour de piste : elles viennent du manuel de phraséologie de la DGAC.

### Le son

La bonne phrase est jouée avec l'effet radio de SRS (demande de David).

L'app est sous MIT, alors que l'effet de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway) est sous GPL-3.0 et repris du client SRS, avec ses deux fichiers de clics.
Donc :

- les phrases sont préparées d'avance : la voix de synthèse, puis l'effet de la passerelle, qui sert d'outil. Son code n'entre pas dans l'app ;
- les deux clics de début et de fin (`RADIO_TRANS_START.wav` et `RADIO_TRANS_END.wav`) appartiennent à SRS : on fabrique les nôtres, ou on demande l'accord des auteurs de SRS ;
- chaque phrase existe aussi sans effet, pour qui la comprend mal.

### Première livraison : un essai jouable

À montrer à quelques pilotes avant d'aller plus loin :

- le tour de piste seul, sans autre trafic, en avion léger, à Kutaisi, avec un vent fixe ;
- l'entraînement sur schéma figé : on montre la conséquence d'une erreur, puis on reprend l'étape ;
- les messages à dire ou à choisir, et la bonne phrase avec l'effet radio ;
- la barre de temps, ajoutée après le premier essai de David.

### Ensuite

1. Le reste de l'entraînement et l'examen blanc : sans arrêt, vivre avec l'erreur, assemblage du message, modules, vent au hasard. L'auto-information vient ensuite, puis le départ et l'arrivée, puis les ailiers (voir plus bas).
2. Le raccord au site et l'examen.
3. Le break, puis les autres procédures. La passe air-sol est la mieux documentée côté VEAF.
4. Le poste de pilotage (demande de David, 2026-12-22) :
   - **Instruments à aiguilles** : faits, voir « L'exercice ».
   - **Radio à régler** : le pilote affiche lui-même la fréquence avant de parler. Le modèle est une radio classique, comme l'UHF de l'A-10. Un message passé sur une mauvaise fréquence reste sans réponse.
   - **Deux radios à gérer** : par exemple la tour en VHF et l'AWACS en UHF. Le pilote choisit sur laquelle il parle, et écoute les deux.

Plus tard, si possible : tracer sa trajectoire sur le schéma, et une vue 3D.

### Le temps réel : ce qui est décidé

Décisions de David du 2026-12-22, pour la livraison qui suit l'essai.

- **L'avion vole seul**, à sa vraie vitesse, et ne s'arrête jamais. Le pilote ne gère que la radio. Les choix de pilotage restent dans le mode pas à pas.
- **Un seul bouton, « Parler à la radio »**, toujours affiché. L'app ne dit pas quand appeler : un message trop tôt ou trop tard est une erreur.
- **Deux niveaux** : choisir une phrase, ou la composer avec des étiquettes à poser dans l'ordre, parmi des pièges.
- **Vitesse du temps** : réglable en exercice (×1, ×0,5, ×0,25), pas en examen.
- **Accélérer** : en exercice, le temps passe à ×5 tant que le pilote maintient un bouton ou la touche A. Un message, du pilote ou de la tour, arrête l'accélération : il faut appuyer de nouveau.
- **Préparer, puis envoyer** : « Parler à la radio » ouvre le choix ou la composition, à tout moment. La phrase prête reste affichée, et ne part que sur « Envoyer ». Seul cet instant compte pour « trop tôt » et « trop tard ». Au clavier : `R` ouvre, `Entrée` envoie.
- **Pendant le choix ou la composition**, le temps passe à ×0,5, en exercice comme en examen : cliquer prend plus de temps que parler. Dès que la phrase est prête, il reprend sa vitesse, et le pilote peut accélérer.
- **Barre de temps** : elle montre seulement le vol déjà fait, et s'allonge avec lui. Elle n'a pas les étapes : elles diraient ce qui vient. Chaque erreur y a son trait rouge. Le pilote clique dessus pour revoir ce moment, et peut reprendre de là.
- **Message oublié** : sans autorisation d'atterrir, l'exercice s'arrête en courte finale et explique pourquoi. La remise de gaz viendra après.
- **Voix de toutes les phrases, justes ou fausses**, préparée d'avance comme aujourd'hui. Les phrases fausses à choisir ont chacune leur son. Pour une phrase composée, chaque étiquette a le sien, et l'app les enchaîne. David a écouté un essai et l'a retenu. Une synthèse à la demande, comme sur la SITAC, demanderait un serveur et une autre voix.

Le tour à Kutaisi, volé sans erreur, dure 367 secondes de vol.
Celui de Kobuleti, du parking au parking, en dure environ 690 pour un seul tour.

### Le temps réel : comment c'est fait

Ces choix complètent les décisions de David.
Ils restent à valider.

**Les fenêtres.**
Chaque message a une fenêtre, décrite par `calls` dans le fichier de l'exercice.
Elle est comptée en secondes de vol : ralentir le temps laisse donc plus de temps pour parler.

| Message | Début | Fin |
|---|---|---|
| Prêt au départ | dès le début | 30 s plus tard |
| Vent arrière | sortie du virage, à 30° près | travers du seuil |
| Base | sortie du virage, à 30° près | dernier virage |
| Finale | sortie du dernier virage, à 30° près, à moins de trois quarts d'un rayon de virage de l'axe | 200 ft du sol |
| Piste dégagée | bord de la piste passé | 20 s plus tard |
| Réponse à la tour | la tour a fini de parler | 12 s plus tard |

**Un peu en avance.**
Un pilote annonce en arrivant, pas à l'instant exact.
`ahead`, dans les données, donne le moment à partir duquel l'appel est accepté, pendant l'étape d'avant.
La manœuvre attend toujours son propre événement, et le délai se compte depuis l'arrivée.

**La phrase préparée.**

- Elle garde le message pour lequel elle a été préparée, même si le vol passe à l'étape suivante. Envoyée trop tard, elle est comptée trop tard.
- Quand le pilote regarde un moment passé, elle attend. S'il reprend le vol de là, elle est effacée.

**Les erreurs.**

- Un message faux ou trop tôt ne reçoit pas de réponse. La tour ne le corrige pas : aucune phrase n'a été inventée pour elle. Dans la réalité, le contrôleur corrige un collationnement faux (SERA.8015 e) 3)).
- Un message juste mais trop tard reçoit sa réponse, et l'erreur est comptée.
- L'arrivée à l'échange suivant ne raccourcit pas une fenêtre encore ouverte : le pilote garde ses 12 secondes pour répondre.
- Un message est oublié quand l'avion arrive à l'échange suivant. Si la tour n'a pas été appelée, elle ne demande rien : la réponse qui manque n'est pas une erreur.
- En exercice, « Recommencer ce message » ramène l'avion un peu avant. L'erreur reste dans le bilan.

**Les autorisations.**
L'avion ne décolle pas sans autorisation : il reste au point d'attente, puis l'exercice s'arrête.
Il décolle après le collationnement, ou à la fin du délai si le pilote l'oublie.
Sans autorisation d'atterrir, l'exercice s'arrête à 200 ft du sol.

**L'examen blanc.**
Le nom de l'étape, le circuit et le texte des messages sont cachés.
Le texte s'affiche seulement si le son est coupé ou en panne.

**Les étiquettes.**
Le son d'une étiquette n'a pas de clic de micro.
Avec l'effet radio, il commence et finit par 0,2 s de bruit de fond.
L'app fond la fin d'une étiquette dans le début de la suivante : les voix sont à 0,12 s l'une de l'autre, et le bruit ne s'arrête pas.
Les deux clics sont deux sons à part.

### L'auto-information en A-10 : ce qui est décidé

Décisions de la VEAF du 2026-12-23.
C'est l'exercice par défaut.
Le tour de piste avec une tour, à Kutaisi, reste le deuxième exercice.

- **Terrain et avion** : Kobuleti, en A-10C, seul, du parking au parking.
- **Vitesses** : 200 kt en début de vent arrière, 180 kt une fois le train et les volets sortis, 180 kt en base, 140 kt en finale.
- **Volets** : deux crans, Manœuvre (7°) et Plein (20°). Manœuvre en vent arrière, Plein en finale. En base, ils restent en Manœuvre : à valider.
- **Indicatif** : « Archer 1 » à l'écran, « Archer unité » à l'oral. « Archer leader » servira dans le lot avec des ailiers.
- **Forme du circuit** : un rectangle, avec une vraie ligne droite en vent traversier et en base.
- **Hauteur du circuit** : toujours 1 000 ft au-dessus du sol, soit 1 060 ft d'altitude à Kobuleti. La carte de DCS écrit 1500.
- **Inclinaison** : 30° au maximum. Un demi-tour à 200 kt prend donc environ 2 NM.
- **Vent** : il change à chaque exercice, et il décide de la piste. Les deux sens se jouent.
- **Météo** : le pilote la lit, avec la présentation de VEAF Mission Creation Tools. Le message donne la piste en service. Le pilote la reprend juste dans ses annonces.
- **L'annonce du pilote choisit la suite** : « pour un toucher » ou « pour un complet ». Les deux sont justes, et l'avion fait ce qui est annoncé.
- **Nombre de tours** : libre.
- **Changement d'avis** : permis entre la vent arrière et la finale.
- **« Pour un complet »** : jamais « atterrissage complet ».
- **« Je remets les gaz »** : réservé à une approche interrompue. Après un toucher, le pilote dit « airborne ».
- **« Piste dégagée »** : seulement une fois l'avion sorti de la piste.

**Les annonces.**
Les moments viennent de l'arrêté du 12 juillet 2019, § 8.2, cité par l'info sécurité DGAC 2022/02.
La prise de contact et « airborne » n'y sont pas : ce sont des usages de la VEAF.
« Airborne » est obligatoire après chaque envol, toucher compris. « Je reste dans le circuit » est facultatif : après « airborne » seul, l'avion reste dans le circuit, et le message suivant dit la suite.

| Moment | Annonce, après le terrain et l'indicatif | Phrase |
|---|---|---|
| Parking | « un A-10 au parking, bonjour » | VEAF |
| Avant de rouler | « je roule pour la 07 » | VEAF |
| Point d'attente | « point d'attente 07, je m'aligne » | à valider |
| Aligné | « aligné 07, je décolle » | à valider |
| Après le décollage ou un toucher | « airborne », ou « airborne, je reste dans le circuit » | VEAF |
| Vent arrière | « vent arrière 07, pour un toucher » ou « pour un complet » | à valider |
| Base | « base 07 » | à valider |
| Finale | « finale 07, pour un toucher » ou « pour un complet » | VEAF |
| Hors de la piste | « piste dégagée » | VEAF |
| Avant de rouler | « je roule pour le parking » | VEAF |

### L'auto-information en A-10 : comment c'est fait

Ces choix complètent les décisions de la VEAF.
Ils restent à valider.

- **Tirage de la météo** : il se fait dans l'interface, pas dans le moteur. La même météo redonne le même vol. Le vent souffle de 5 à 15 kt, à 40° au plus de l'axe : la piste en service est toujours claire.
- **Schéma** : il ne montre pas le vent, que le pilote lit dans la météo. Au parking et au roulage, il montre le terrain, pas le circuit.
- **Circuit sur la carte** : un rectangle, demandé par la VEAF. Ses coins viennent de la piste, du côté du circuit, de l'écartement et de l'endroit où l'avion vole le vent traversier et la base. C'est un schéma : l'avion ne le suit pas, et son vrai trajet se dessine par-dessus.
- **Descente** : seulement en finale, sur une pente de 3°. À 3 NM de la piste, l'avion garde 1 060 ft en vent arrière et en base : s'il descendait avant, la finale serait trop plate.
- **Suite des étapes** : dans le fichier de l'exercice, `next` donne l'étape suivante selon l'intention annoncée. Un message porte plusieurs intentions possibles dans `choices`.
- **Intention facultative** : `optional`, dans les données, dit qu'un message est juste aussi sans son intention.
- **« Je rappelle en sortie de zone »** : il suffira d'ajouter une intention et ses étapes. L'app ne propose pas ce choix tant qu'il ne mène nulle part.
- **Finale oubliée** : l'avion fait ce qui était annoncé en vent arrière. Si rien n'était annoncé, il fait un complet.
- **Message faux ou trop tôt** : il n'annonce rien. L'avion garde l'intention d'avant.
- **Barre de temps du pas à pas** : elle suit les étapes volées, puis la suite prévue. Quand les étapes sont trop étroites, elle montre les tours.
- **Reprise** : si le pilote revient en arrière et annonce autre chose, les tours suivants disparaissent. Leurs erreurs restent dans le bilan.
- **Roulage** : taxiway parallèle et parking au milieu. C'est un tracé simplifié, pas le plan de Kobuleti.
- **Écartement** : le plus grand des deux entre celui du terrain et un demi-tour de l'avion, avec 10 % de marge. À Kobuleti, le vent arrière passe à 3 NM : valeur proposée, à confirmer. À 200 kt, un demi-tour demande au moins 2,2 NM.
- **Fenêtres des messages** : au sol, elles durent de 20 à 90 s. En vol, elles suivent la branche. Les appels s'ouvrent un peu en avance :

| Message | Accepté à partir de |
|---|---|
| Point d'attente | dernier virage du taxiway |
| Aligné | entrée sur la piste |
| Après le décollage, après un toucher | les roues quittent le sol |
| Vent arrière | sortie du virage, à 30° près |
| Base | 5 secondes avant le virage |
| Finale | sortie du dernier virage, à 30° près |
| Piste dégagée | bord de la piste passé, jamais avant |
| Retour au parking | bord de la piste passé |


### Lot suivant : le départ et l'arrivée

Décrit par la VEAF le 2026-12-23, pas encore codé.

Après « airborne » seul, le pilote pourra annoncer son départ tant que le virage en vent traversier n'a pas commencé.

**Le départ.**

- « Je rappelle en sortie de zone » devient un vrai choix après le décollage ou le toucher.
- Il mène à un départ, puis à une arrivée depuis à peu près la même direction.
- Le pilote peut aussi choisir d'où il arrive.

**L'arrivée.**

- Le pilote déduit la piste des messages des autres. S'il n'y a personne, il la déduit de la météo.
- S'il ne connaît ni la piste ni le vent, il passe à la verticale du terrain, au-dessus du circuit.
- Il choisit son approche : circuit, break ou fan break.

**Les autres avions.**

- Le trafic est simulé. Il est parfois là, parfois non.
- Circuit vide : une entrée directe en base ou en finale est acceptée à la VEAF. L'app précise que les textes sont plus stricts.
- S'il y a du monde : le pilote entre en début de vent arrière, et laisse passer ceux qui y sont.

### Le lot d'après : les ailiers

Décrit par la VEAF le 2026-12-23, pas encore codé.

- Le pilote choisit s'il a des ailiers. Ce n'est jamais tiré au hasard.
- Les points d'entrée et de sortie de la carte d'approche sont une option, plus difficile.

### Choix par défaut, à changer si besoin

- L'app est en français, avec les textes rangés à part pour permettre une traduction.
- Le nom, choisi par David le 2026-12-22 : VEAF-Academy.

## Ce qui est déjà préparé pour la partie vocale

Dans [davidp57/boarding-pass](https://github.com/davidp57/boarding-pass) :

- [`.backlog/COMMS/PRD.md`](https://github.com/davidp57/boarding-pass/blob/develop/.backlog/COMMS/PRD.md) : le prototype, la correction par éléments, les seuils de réussite, l'intégration à la VEAF, le contrôleur simulé sur SRS et les licences ;
- [`.backlog/COMMS/MODES.md`](https://github.com/davidp57/boarding-pass/blob/develop/.backlog/COMMS/MODES.md) : les modes, et l'ordre de priorité des sources ;
- cinq tickets, de la reconnaissance vocale à l'exercice de collationnement ;
- [davidp57/boarding-pass#33](https://github.com/davidp57/boarding-pass/pull/33) : l'essai de reconnaissance vocale en français, étape 1, avec le script d'enregistrement.

Les documents de travail restent chez David et ne se publient pas.

Ce travail ne couvre que les communications radio.
Les procédures et leurs schémas animés sont décrits plus haut.

## Le risque principal : la reconnaissance vocale

Avec la voix, l'app devra accepter plusieurs constructions d'un même message.
« Kobuleti, Archer 1, bonjour » vaut « Kobuleti, bonjour de Archer 1 ».
Elle vérifiera les informations présentes, pas l'ordre des mots.
Au niveau 2, l'ordre des étiquettes reste imposé pour l'instant.

Premières mesures de la session qui a préparé le prototype, avec le glossaire donné en aide.
Le seuil visé est de 90 % d'éléments justes.

| Modèle Whisper | Son propre | Son radio |
|---|---|---|
| `medium` | 84 % | 75 % |
| `small` | 80 % | 61 % |

Aucun des deux n'atteint le seuil.
Ces mesures portent sur des **voix de synthèse seulement**.
La durée, la mémoire et les vraies voix ne sont pas mesurées.

## Pour reprendre la partie vocale

1. Faire enregistrer les phrases par David et un ou deux pilotes.
2. Refaire les mesures sur ces voix.
3. Décider si on continue.
4. L'ajouter à l'app décrite plus haut, comme quatrième façon de passer un message.

Idée d'origine : [VEAF/website-2026#358](https://github.com/VEAF/website-2026/issues/358).
