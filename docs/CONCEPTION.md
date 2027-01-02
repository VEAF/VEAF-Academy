# Conception de VEAF-Academy

**Conception faite pour la partie procédures** (entretien avec la VEAF, 2026-12-22). La VEAF a donné son accord pour l'essai jouable (« Première livraison ») le même jour ; la suite attend son avis.
La reconnaissance vocale viendra plus tard.

## L'idée

L'app a deux objectifs (précisé par la VEAF le 2026-12-22) : entraîner les pilotes de la VEAF aux **communications radio** et aux **procédures**.

**Les communications radio.**
Le pilote parle, l'app comprend, vérifie son message et lui répond.
Un contrôleur simulé joue l'ATC, l'AWACS ou le JTAC.

**Les procédures.**
Un schéma animé montre la situation et avance étape par étape.
À chaque étape, le pilote décide de ce qu'il doit faire, puis il passe le message radio qui va avec.
Exemples donnés par la VEAF :

- l'intégration dans une CTR ;
- le tour de piste ;
- le schéma d'attaque au sol ;
- le grinder CAP ;
- le Wild Weasel et la SEAD.

## Ce que la VEAF veut

- **Fil conducteur** (décision de la VEAF, 2026-12-29) : des règles réalistes, sans aller jusqu'au moindre détail, et cohérentes. Les mêmes règles valent sur tous les terrains, sauf exception rare.
- **Langue** : le français d'abord, avec les termes aéronautiques et militaires tels qu'on les dit, souvent en anglais (« vent arrière », mais « Splash 3 »). L'anglais est secondaire.
- **ATC** : approche, atterrissage en patrouille, break, tour de piste, IFR, VFR.
- **AWACS** : contrôle de vol, interception, engagement air-sol.
- **JTAC** : 9-line, contrôle d'engagement, contrôle de tir.
- **Intégration** : une image Docker et un raccord au site (voir « L'app »).
- **Radio** : réutiliser les briques de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).
- **Contenu** : les documents de la vraie vie et ceux de la VEAF.

## Les procédures en schémas animés : ce qui est décidé

Les réponses viennent de la VEAF, sauf la section « Choix par défaut ».

### L'app

- **Autonome** : un dépôt public dans l'organisation VEAF, sous licence MIT, avec une image Docker. Elle ne vit pas dans le site : elle y serait trop liée à notre infrastructure pour servir hors VEAF.
- **Hors VEAF** : elle marche sans compte, et la progression reste dans le navigateur. L'examen officiel demande un compte.
- **Raccord facultatif à un site**, veaf.org en premier. Il apporte :
  - la connexion, sans second compte (ticket à usage unique, comme pour la passerelle SRS) ;
  - les modules du pilote ;
  - le renvoi des résultats d'examen vers sa fiche.
- **Les résultats des examens officiels restent dans l'app** (décision de la VEAF du 1er janvier 2027), avec un compte obligatoire pour les passer. Le raccord à un site n'est donc plus nécessaire pour un examen.

### Les usages

Réviser seul avant un vol, travailler en cours avec un instructeur qui projette le schéma, et valider un niveau.

| Mode | Déroulement | En cas d'erreur |
|---|---|---|
| Leçon | L'app vole et parle à la place du pilote. Elle s'arrête aux moments importants pour expliquer | Le pilote ne joue pas |
| Entraînement | Schéma figé à chaque décision et pendant le choix d'une phrase, ou sans arrêt. L'avion vole pendant les messages radio qu'on entend | Montrer la conséquence et reprendre l'étape, ou vivre avec l'erreur, au choix |
| Examen blanc | Sans arrêt | Bilan à la fin |
| Examen | Sans arrêt | Réussi, il inscrit « théorie acquise » ; l'instructeur valide ensuite en vol |

### L'exercice

- **Première procédure** : le tour de piste seul. Le break, le trafic et les imprévus, puis la patrouille viennent ensuite.
- **À chaque étape** : le pilote choisit l'action, puis passe le message radio.
- **Message radio**, du plus facile au plus difficile : le dire à voix haute et s'évaluer ; choisir une phrase ; assembler les éléments du message, avec des intrus.
- **Écran** : le circuit vu de dessus, et des instruments à aiguilles (badin, altimètre, compas) avec le train, les volets et les aérofreins. Demande de la VEAF du 2026-12-23 : ils remplacent le profil d'altitude et le bandeau de chiffres. Chaque valeur existe aussi en texte pour les lecteurs d'écran.
- **Barre de temps** (demande de la VEAF, 2026-12-22), comme sur la SITAC : le pilote revoit un moment passé, ou reprend l'exercice à partir de là. Il peut aussi sauter des étapes : l'app vole cette partie sans erreur, et le bilan les indique. Ses erreurs y sont marquées en rouge et restent dans le bilan. Entraînement seulement : l'examen n'en a pas. En temps réel, elle n'a pas les étapes : voir plus bas.
- **Animation** : un petit modèle de vol (position, cap, vitesse, altitude) qui exécute des ordres. Une erreur produit donc sa vraie conséquence, sans trajectoire dessinée d'avance.
- **Avion** : le module du pilote, en commençant par l'A-10C. Une fiche de valeurs par avion : voir « Les autres appareils ». Le premier essai avait aussi un avion léger, un Cessna : il est retiré (demande de la VEAF du 2026-12-24).
- **Terrain** : Kutaisi pour commencer, d'abord en piste 07, puis dans les deux sens depuis le 2026-12-25. À Batumi aussi, le vent choisit la piste, 31 ou 13, de jour en VFR (décision de la VEAF du 2026-12-29) : voir « Batumi : la mer et le relief ». Vent fixe au niveau facile ; vent tiré au hasard au niveau difficile, donc piste à choisir. Une fiche par terrain.
- **Validation du contenu** : par la VEAF. Chaque message porte sa source. Les documents VEAF n'ont pas d'annonce pour le tour de piste : elles viennent du manuel de phraséologie de la DGAC.

### Le son

La bonne phrase est jouée avec l'effet radio de SRS (demande de la VEAF).
SRS coupe net les pointes de la voix, ce qui la déforme. Le service de voix ne le fait pas.

L'app est sous MIT, alors que l'effet de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway) est sous GPL-3.0 et repris du client SRS, avec ses deux fichiers de clics.
Donc :

- la voix et l'effet radio sont dans un service à part, dans `voice/`, sous GPL-3.0. L'app lui parle par HTTP, et son code n'entre pas dans l'app ;
- les mots que la voix lit mal sont réécrits pour elle, jamais à l'écran : « QNH » devient « cuhènache » dans tous les exercices, et la force du vent s'écrit en lettres. Un mot propre à un exercice va dans son `spoken`, avec une écriture pour toutes les voix, ou une pour la tour et une pour les pilotes : « ILS », par exemple ;
- les deux clics de début et de fin (`RADIO_TRANS_START.wav` et `RADIO_TRANS_END.wav`) appartiennent à SRS : on fabrique les nôtres, ou on demande l'accord des auteurs de SRS ;
- chaque phrase existe aussi sans effet, pour qui la comprend mal.

**La voix à la demande** (décision de la VEAF du 2026-12-28) : un service dit chaque phrase quand l'app en a besoin, avec un modèle Piper entraîné sur nos propres voix.

- **La phrase est dite en entier**, d'une seule traite, même avec un indicatif choisi par le pilote. L'app n'assemble plus de morceaux, sauf en secours.
- **L'app envoie des noms**, jamais des mots. Le service ne dit que ce qui est dans la liste fermée.
- **L'app attend 2 secondes au plus.** Ensuite, elle joue le son fait d'avance s'il existe, sinon elle affiche le texte. Elle laisse alors le service tranquille pendant 30 secondes, pour ne pas ralentir chaque phrase.
- **Les limites** : deux phrases à la fois, un cœur chacune, 1 Go de mémoire et 1 Go de cache. Mesuré avec le premier modèle seul, dans un conteneur limité à 768 Mo, avec deux phrases en même temps : 484 Mo et 0,7 s au plus pour les phrases ordinaires, 692 Mo et 1 s pour les plus longues que le service accepte (220 lettres).
- **Une voix par ailier** (demande de la VEAF) : dans toutes les patrouilles, le 2 a la voix « pierre » et le 3 la voix « jessica », de Piper. Le 4, un leader et un avion seul gardent la voix des autres pilotes.
  - Ces deux voix sont apprises sur de vraies personnes, et l'app les prend telles quelles, sous CC BY-SA 4.0. Un essai avec nos trois voix, mélangées puis rendues plus hautes ou plus basses, n'était pas naturel : la VEAF l'a refusé. La voix « tom » aussi.
  - L'app envoie le numéro de l'ailier à côté des noms. La liste fermée ne change pas.
  - Les sons de secours n'ont pas ces voix : sans le service, tous les ailiers ont celle des autres pilotes.
  - Ce deuxième modèle dit une seule phrase à la fois, de 130 lettres au plus. La plus longue d'un ailier en a 104. Mesuré, avec les phrases les plus longues des deux modèles en même temps : 763 Mo. La limite du service passe donc de 768 Mo à 1 Go.
- **« run up »** n'a qu'un accent, sur « up » : avec deux, la voix allonge « run ».
- **Les sons déjà faits** (`public/audio`) ne changent plus. Ils servent de secours.

**Une phrase peut être sans voix** : quand le service ne répond pas, et qu'elle n'a pas de son fait d'avance.
L'app écrit « Cette phrase n'a pas encore de voix. », sans parler d'erreur.
Le texte s'affiche comme pour un son en panne, et le vol continue après le temps de le lire.
Sans le service, une phrase composée est muette en entier s'il lui manque un seul morceau.

Deux contrôles remplacent « un son par phrase » :

- **La liste fermée** (`src/audio/sentences.json`) : tout ce qui se dit en vol doit y être. La voix à la demande ne dit rien d'autre. La CI lui fait dire toute la liste, et refuse une phrase de durée anormale.
- **Les mots** (`src/audio/words.json`) : un mot absent de ce fichier fait échouer un test, tant que personne ne l'a écouté. Au départ, ce sont les mots des sons déjà dans l'app. Ce contrôle ne voit pas une liaison fausse, ni un mot mal dit dans une seule phrase.

### Première livraison : un essai jouable

À montrer à quelques pilotes avant d'aller plus loin :

- le tour de piste seul, sans autre trafic, en avion léger, à Kutaisi, avec un vent fixe ;
- l'entraînement sur schéma figé : on montre la conséquence d'une erreur, puis on reprend l'étape ;
- les messages à dire ou à choisir, et la bonne phrase avec l'effet radio ;
- la barre de temps, ajoutée après le premier essai de la VEAF.

### Ensuite

Les priorités, ce qui est fait et ce qui est écarté sont dans la [feuille de route](FEUILLE-DE-ROUTE.md).

### Le temps réel : ce qui est décidé

Décisions de la VEAF du 2026-12-22, pour la livraison qui suit l'essai.

- **L'avion vole seul**, à sa vraie vitesse, et ne s'arrête jamais. Le pilote ne gère que la radio. Les choix de pilotage restent dans le mode pas à pas.
- **Un seul bouton, « Parler à la radio »**, toujours affiché. L'app ne dit pas quand appeler : un message trop tôt ou trop tard est une erreur.
- **Deux niveaux** : choisir une phrase, ou la composer avec des étiquettes à poser dans l'ordre, parmi des pièges.
- **Pause** (demande de la VEAF) : en exercice, un bouton arrête tout, et le même bouton fait repartir le temps. Au clavier, au départ : `P`. Il n'y a rien en examen blanc. La pause remplace les vitesses ×1, ×0,5 et ×0,25 : le temps normal est ×1.
  - Les avions, les délais du pilote et le message en cours s'arrêtent. À la reprise, ce message recommence à son début.
  - Le pilote peut lire la carte et le journal, réécouter un message et préparer sa phrase. Envoyer la phrase fait repartir le temps. Les boutons de vitesse sont inactifs.
- **Scratchpad** (demande de la VEAF du 2026-12-27) : un bloc de notes libres, avec le nom et les touches du mod de DCS, `Ctrl+Maj+X`. Le but est de prendre l'habitude de s'en servir.
  - Il est dans un coin de la carte, en temps réel et en pas à pas. Sur un téléphone, il est sous la carte. Un bouton l'ouvre aussi, sur la carte et à côté de « Pause » : personne ne devine ces touches, et un navigateur peut les garder pour lui.
  - **Il n'arrête jamais le temps** (décision de la VEAF du 2026-12-28), en exercice comme en examen. Le but est de noter et de relire en volant. Pour une pause, il y a « Pause ».
  - Le raccourci donne la main aux notes, puis la rend au vol. Pendant qu'on écrit, les touches du vol sont inactives.
  - Les notes restent affichées et défilent. « Masquer » ne laisse que le bouton. La vue de près évite ce coin.
  - Les notes restent d'un vol à l'autre, dans le navigateur seulement : ni compte, ni déroulement du vol, ni retour vers Discord.
  - Il n'est ni dans les leçons, ni dans le tutoriel, où l'app décide du temps.
- **Accélérer** : en exercice, trois boutons passent le temps à ×5, à ×10 et à ×20, tant que le pilote les maintient. Au clavier, au départ : `A` pour ×5, `Z` pour ×10, `E` pour ×20. Les boutons disent « Maintenir ». Un nouveau message du pilote ou de la tour arrête l'accélération, comme l'ouverture du choix de la phrase et comme une erreur : il faut appuyer de nouveau.
  - **×10 en continu** (demande de la VEAF du 2026-12-27) : un clic l'enclenche, un autre l'arrête. Au clavier, au départ : `F`. Le bouton enclenché est en magenta et dit « Arrêter ».
    - Il s'arrête comme les boutons maintenus : un message du pilote ou de la tour, une erreur montrée, la pause, l'ouverture du choix de la phrase, un retour en arrière. Il ne reprend pas tout seul ensuite : c'est au pilote de parler ou de lire.
    - Après un message d'un autre avion, il continue tout seul.
    - Sans les voix, un message de la tour l'arrête quand même, car il attend souvent une réponse. Les boutons maintenus, eux, continuent.
    - Un oubli que seul le bilan montre ne l'arrête pas : l'arrêt le dirait. De même, quand un message devient possible, rien ne s'arrête.
    - Maintenir ×5 ou ×20 pendant ce temps passe à cette vitesse, puis ×10 reprend au relâchement.
  - **En examen blanc aussi** (demande de la VEAF du 2026-12-28) : sans cela, le pilote s'ennuie pendant les longues phases sans message.
    - Chaque message remet le temps normal, quel que soit celui qui parle et sur les deux fréquences. On l'entend en entier : le journal ne garde que le dernier, donc un bip ferait perdre l'information. Les boutons sont inactifs pendant un message.
    - Une erreur du pilote, ou celle d'un autre avion, n'arrête rien : cet arrêt le dirait.
    - Il n'y a toujours pas de pause, et le délai pour parler ne change pas : accélérer trop longtemps fait rater un appel.
  - À ×20, le simulateur avance toujours par pas de 0,1 s : aucun message, délai ni événement n'est sauté. Un test compare les événements à ceux d'un vol à ×1.
  - Le pilote peut accélérer pendant un message, quel que soit celui qui parle (demande de la VEAF). Le son s'arrête, et le message compte comme passé en entier. Il reste dans le journal radio, où « Écouter » joue toute la phrase. Il ne reprend pas au retour à ×1.
  - Un message d'un autre avion ne l'arrête pas (demande de la VEAF). Un bip court remplace sa voix, et son texte va dans le journal radio, où le pilote peut l'écouter. La case « Bip » le coupe. Le navigateur fabrique ce bip : ce n'est pas un clic de SRS.
  - **Sans les voix** (demande de la VEAF du 2026-12-24), aucun message n'arrête l'accélération, et aucun n'est coupé. Il va dans le journal radio. Il garde sa durée en temps de vol, donc la fréquence reste occupée aussi longtemps dans la simulation. L'ouverture du choix de la phrase, une erreur du pilote et l'erreur d'un autre avion qui attend une réponse arrêtent toujours l'accélération.
  - **En pas à pas, le vol attend le pilote** (demande de la VEAF) : tant qu'il cherche sa phrase, rien ne bouge, ni son avion, ni les ailiers, ni les autres. Le vol avance à ×1 pendant qu'on entend sa phrase et la réponse, puis il attend de nouveau s'il faut répondre.
  - **En pas à pas, on entend tout le monde** (demande de la VEAF) : le temps passe à ×1 pendant la phrase d'un autre avion ou d'un ailier, puis revient à ×7. Une question ou un message du pilote prévu au même instant attend la fin de la phrase. Quand l'écoute des autres avions est active, le vol s'arrête ensuite : voir « Le pas à pas à l'écoute ». Mesuré sur 48 vols à Kobuleti avec du monde : 30 à 45 secondes de plus en général, 67 secondes pour un break à quatre.
  - **Le journal est la seule source du son** (`heard.ts`) : ce qui est écrit est ce qu'on entend, dans le même ordre et avec la même voix. Les messages s'enchaînent, sur les deux fréquences : aucun ne couvre ni ne coupe un autre. C'est vrai aussi dans les leçons, où une fiche attend la fin de l'échange.
  - En pas à pas, sans les voix, l'exercice reprend dès la fin de l'échange.
- **Préparer, puis envoyer** : « Parler à la radio » ouvre le choix ou la composition, à tout moment. La phrase prête reste affichée, et ne part que sur « Envoyer ». Seul cet instant compte pour « trop tôt » et « trop tard ». Au clavier, au départ : `R` ouvre, `Entrée` envoie. Ces touches se changent dans les réglages.
  - **Tout est ensemble** (demande de la VEAF du 2026-12-27) : « Envoyer », « Garder prête », « Tout effacer » et « Fermer » sont dans un seul bloc, juste sous les étiquettes, et le journal radio est en dessous. Avant, « Envoyer » était tout en bas du panneau et le journal était caché : le pilote cherchait le bouton, et ne pouvait plus relire ce qu'il venait d'entendre.
  - Ce bloc reste en vue quand les étiquettes défilent. Sur téléphone, seuls « Envoyer » et « Garder prête » restent collés en bas. Au niveau « choisir une phrase », « Fermer » est sous les phrases, et à côté de la question sur téléphone.
  - La barre du bas ne garde alors que la ligne « Qui parle ».
  - **Une phrase gardée prête s'envoie dans son cadre** (demande de la VEAF du 2026-12-27) : « Envoyer », « Modifier » et « Effacer » sont juste sous la phrase. C'est vrai aussi au niveau « choisir une phrase » et pour une réponse à un autre avion.
    - Sur ordinateur, « Parler à la radio » est en haut du panneau, à la place exacte que prend ensuite « Envoyer » (demande de la VEAF du 2026-12-27). « Répondre à un autre avion » est à côté. La barre du bas ne garde que les vitesses.
    - Une ligne au-dessus de la phrase dit la fréquence, et « Fréquence occupée : attendez. ». Sa place est réservée : les boutons ne bougent pas quand quelqu'un commence à parler.
    - Un double-clic n'envoie rien : pendant 0,4 s après un changement dans le panneau, le second clic ne compte pas. Les touches ne sont pas concernées.
    - Au sol, l'explication d'une erreur et la distance de l'avion à chercher replient la météo, pour avoir leur place.
    - Sur téléphone, le seul « Envoyer » reste le gros bouton collé en bas, sous le pouce.
  - Tant que la radio est ouverte, la météo tient sur une ligne, et les cases à cocher sont cachées. Sur un écran de 1280 × 800, toutes les phrases sont visibles sans défiler, même les neuf d'une patrouille qui arrive par les points : le panneau est plus large à partir de 1280 px, et une longue liste est plus serrée. Le journal montre au moins ses deux derniers messages courts. Cette ligne ne dit rien de plus que le message météo : sans météo, elle le dit aussi.
  - En examen, le journal montre seulement le dernier message émis et le dernier message reçu (demande de la VEAF du 2026-12-28). Il ne dit jamais si un message est juste. Un bouton « Écouter », au-dessus des réponses, rejoue le dernier message. En pas à pas, le message auquel il faut répondre est répété à cet endroit.
  - Deux phrases justes presque identiques n'en font qu'une dans la liste (`shownSentences`), même si les mots n'y sont pas dans le même ordre. Les deux restent acceptées en composition.
- **Qui parle** : une ligne au-dessus du bouton « Parler à la radio » dit « … parle » ou « Vous parlez », en examen aussi. Une phrase gardée prête dit « Fréquence occupée : attendez. ». C'est utile sans les voix.
- **« Juste »** s'affiche en vert deux secondes après un bon message, sauf en examen.
- **Le titre ne dit pas quand appeler.** Pour le vent arrière, la base et la finale, il dit « Prochain message : base » dès le début de l'étape, puis « Base » une fois le message passé ou oublié (`next`, dans les textes).
  - Il ne change donc jamais au moment où l'appel devient possible. Un test le vérifie.
  - Le pas à pas garde le nom de l'étape : le schéma s'arrête de toute façon au bon moment. La barre de temps aussi.
- **Quitter un vol** : « Retour » du navigateur ramène à l'accueil de l'app. Une flèche « Menu », à gauche du titre, y ramène aussi, depuis un vol, une leçon, les réglages ou la page du compte (demande de la VEAF). Pendant un vol, les deux demandent d'abord une confirmation. Un lien d'inscription ouvert pendant un vol ne l'arrête pas : la page du compte s'affiche quand le pilote quitte le vol.
  - Le temps s'arrête pendant la question, sauf en examen : la fenêtre le dit.
  - Un vol fini et une leçon ne demandent rien : il n'y a rien à perdre.
- **Pendant le choix ou la composition**, le temps passe à ×0,5, en exercice comme en examen : cliquer prend plus de temps que parler. Dès que la phrase est prête, il reprend à ×1, et le pilote peut accélérer.
- **Barre de temps** : elle montre seulement le vol déjà fait, et s'allonge avec lui. Elle n'a pas les étapes : elles diraient ce qui vient. Chaque erreur y a son trait rouge. Le pilote clique dessus pour revoir ce moment, et peut reprendre de là.
- **La phrase attendue** (demande de la VEAF) : en exercice, chaque erreur montre tout de suite la bonne phrase, pour une annonce comme pour une réponse à un autre avion. S'il fallait un 360, c'est la phrase du 360. S'il fallait attendre, l'app le dit avant la phrase. Le pas à pas fait de même. En examen blanc, la phrase attend le bilan. Un message seulement incomplet amène une question, pas cet écran : voir « L'interlocuteur demande ce qui manque ».
- **Message oublié** : sans autorisation d'atterrir, l'exercice s'arrête en courte finale et explique pourquoi. Elle ne fait pas remettre les gaz. Sans contrôleur, une [remise de gaz](#les-leçons-courtes) est une étape du vol.
- **Voix de toutes les phrases, justes ou fausses**, préparée d'avance comme aujourd'hui. Les phrases fausses à choisir ont chacune leur son. Pour une phrase composée, chaque étiquette a le sien, et l'app les enchaîne. La VEAF a écouté un essai et l'a retenu. Une synthèse à la demande, comme sur la SITAC, demanderait un serveur et une autre voix. Depuis le 2026-12-28, une phrase nouvelle peut attendre sa voix : voir « Le son ».

Le tour à Kutaisi, volé sans erreur en A-10C, du parking au parking, dure environ 780 secondes de vol.
Celui de Kobuleti, du parking au parking, en dure environ 690 pour un seul tour.

### Le temps réel : comment c'est fait

Ces choix complètent les décisions de la VEAF.
Ils restent à valider.

**Les fenêtres.**
Chaque message a une fenêtre, décrite par `calls` dans le fichier de l'exercice.
Elle est comptée en secondes de vol : ralentir le temps laisse donc plus de temps pour parler.

| Message | Début | Fin |
|---|---|---|
| Prêt au départ | dès le début | 30 s plus tard |
| Vent arrière | sortie du virage, à 10° près | travers du seuil, et 18 s au moins après le début |
| Base | sortie du virage, à 10° près | dernier virage |
| Finale | sortie du dernier virage, à 10° près | 200 ft du sol |
| Piste dégagée | bord de la piste passé | 20 s plus tard |
| Réponse à la tour | la tour a fini de parler | 12 s plus tard |

**Un peu en avance.**
Un pilote annonce un point en arrivant, pas à l'instant exact.
Une branche, au contraire, s'annonce une fois établi : voir « Fenêtres des messages ».
`ahead`, dans les données, donne le moment à partir duquel l'appel est accepté, pendant l'étape d'avant.
La manœuvre attend toujours son propre événement, et le délai se compte depuis l'arrivée.

**La phrase préparée.**

- Elle garde le message pour lequel elle a été préparée, même si le vol passe à l'étape suivante. Envoyée trop tard, elle est comptée trop tard.
- Quand le pilote regarde un moment passé, elle attend. S'il reprend le vol de là, elle est effacée.

**Les erreurs.**

- Un message faux ou trop tôt ne reçoit pas de réponse. La tour ne le corrige pas : aucune phrase n'a été inventée pour elle. Dans la réalité, le contrôleur corrige un collationnement faux (SERA.8015 e) 3)).
- Un message juste mais trop tard reçoit sa réponse, et l'erreur est comptée.
- L'arrivée à l'échange suivant ne raccourcit pas une fenêtre encore ouverte : le pilote garde ses 12 secondes pour répondre.
- Le délai pour répondre à la tour ne court pas pendant que quelqu'un d'autre parle.
- **Une fenêtre ne se ferme pas tant que la fréquence est occupée**, avec ou sans tour (demande de la VEAF). Quand elle se libère, il reste au moins 5 secondes au pilote pour commencer à parler. Ces 5 secondes sont un choix de l'app, à valider.
  Le vol, lui, continue : sans autorisation d'atterrir, l'avion s'arrête toujours à 200 ft.
- Un message est oublié quand l'avion arrive à l'échange suivant. Si la tour n'a pas été appelée, elle ne demande rien : la réponse qui manque n'est pas une erreur.
- En exercice, « Recommencer ce message » ramène l'avion au moment où le pilote a commencé à composer ce message (demande de la VEAF du 2026-12-25). L'erreur reste dans le bilan.
  - La fenêtre de composition est ouverte, avec les étiquettes déjà posées, dans le même ordre. Les étiquettes proposées gardent leur numéro. L'onglet est celui du message : « Mon annonce » ou « Répondre à un autre avion ».
  - C'est vrai aussi pour un message envoyé depuis « Garder prête », et pour un message pas encore envoyé quand son temps finit.
  - Un message que le pilote n'a jamais composé n'a rien à reprendre : l'avion revient un peu avant le moment prévu, sans faire redire le message précédent.
  - Si le pilote a refait le vol autrement et que le message n'existe plus, il n'y a rien à reprendre non plus.
  - En pas à pas, rien n'est à garder : le pilote choisit une phrase entière, et ses essais restent barrés dans la liste.

**Les autorisations.**
L'avion ne décolle pas sans autorisation : il reste au point d'attente, puis l'exercice s'arrête.
Il décolle après le collationnement, ou à la fin du délai si le pilote l'oublie.
Sans autorisation d'atterrir, l'exercice s'arrête à 200 ft du sol.

**L'examen blanc.**
Le nom de l'étape et le circuit sont cachés.
Le journal radio montre seulement le dernier message émis et le dernier message reçu.
À la fin, l'écran dit « Examen terminé » et propose « Refaire un examen ».

**Le bilan.**
Un résumé est en tête (demande de la VEAF du 2027-01-01) : les messages sans erreur, puis ceux à revoir, rattrapés, pas passés et sautés. Une ligne à zéro ne s'affiche pas.
Un message est « rattrapé » si le pilote s'est trompé, puis l'a passé juste lui-même, même en retard ou après « Recommencer ce message ». Il est « à revoir » si le bon message n'est jamais venu, ou si l'app l'a dit à sa place. Un message inutile à un autre avion est toujours à revoir.
Un message rattrapé reste une erreur pour la progression : une leçon est « réussie » sans aucune erreur.
En pas à pas, l'app fait recommencer jusqu'à la bonne réponse : le résumé compte seulement les étapes sans erreur.
« Copier pour Discord » copie le vol, les comptes et la liste des erreurs, avec ce que le pilote a dit (`src/report.ts`). Le texte tient dans un message de Discord : s'il est trop long, il perd d'abord les phrases, puis les dernières erreurs. Il ne contient ni pseudo ni compte.
Chaque message attendu a une seule carte.
Elle contient tous les essais, numérotés, puis la bonne phrase une seule fois.
Ce qui ne concerne qu'une patrouille (`whenFlight`) s'affiche seulement avec des ailiers.

**Les étiquettes.**
Le son d'une étiquette n'a pas de clic de micro.
Avec l'effet radio, il commence et finit par 0,2 s de bruit de fond.
L'app fond la fin d'une étiquette dans le début de la suivante : les voix sont à 0,12 s l'une de l'autre, et le bruit ne s'arrête pas.
Les deux clics sont deux sons à part.

### L'auto-information en A-10 : ce qui est décidé

Décisions de la VEAF du 2026-12-23.
C'est l'exercice par défaut.

- **Terrain et avion** : Kobuleti, en A-10C, du parking au parking. Un autre avion est parfois dans le circuit.
- **Vitesses** : 200 kt en montée, 220 kt en vent arrière, 180 kt en base, 140 kt en finale.
- **Le vent arrière à 220 kt** est une décision de la VEAF. Le manuel de l'A-10C de DCS donne 200 à 250 kt.
- **Le ralentissement** se fait le plus tard possible, pour ne pas gêner ceux qui suivent. L'app calcule où il commence, vent compris : l'avion est à 180 kt, train et volets sortis, environ 3 secondes avant la base. Il lui faut environ 27 secondes. Il commence donc 15 à 27 secondes après le travers du seuil, à Kobuleti comme à Kutaisi, avec 0 à 15 kt de vent. La distance suffit partout.
- **Les aérofreins** : 40 % en finale, fermés à la remise de gaz et au toucher qui repart, ouverts en grand pour freiner au sol. Les 40 % viennent du manuel de l'A-10C de DCS, chapitre « Landing ». L'ouverture en grand au sol est à valider. Ils ne changent ni la trajectoire ni la vitesse du modèle de vol.
- **Volets** : deux crans, Manœuvre (7°) et Plein (20°). Manœuvre en vent arrière, Plein en finale. En base, ils restent en Manœuvre : à valider.
- **Indicatif** : le pilote le choisit à l'accueil, à côté de l'avion. Par défaut, « Archer », avec la prononciation américaine. Un avion seul n'a pas de numéro. Avec des ailiers, « Archer » est la patrouille, « Archer leader » l'avion de tête, et les ailiers sont « Archer 2 » à « Archer 4 » : voir « Les ailiers et le break ».
- **Piste 25** : elle se dit « vingt-cinq » dans tous les messages, à Kobuleti comme à Kutaisi, tour comprise (décision de la VEAF). La 07 reste « zéro sept ». À Batumi, la 13 se dit « treize » et la 31 « trente et un » (demande de la VEAF du 2026-12-28). La voix lit « trente-et-un », avec des traits d'union : sans eux, elle fait une pause avant « et ». À Krasnodar, la 23 se dit « vingt-trois », et la 05 « zéro cinq ». Le texte affiché garde les chiffres.
- **Forme du circuit** : quatre branches droites, avec une vraie ligne droite en vent traversier et en base. L'avion les relie par ses virages.
- **Hauteur du circuit** : 1 000 ft au-dessus du terrain. La carte de DCS écrit 1500.
  Les textes donnent d'abord la hauteur AGL, à retenir, puis l'altitude à lire : « 1 000 ft AGL (1 150 ft MSL ici) » (demande de la VEAF). La forme complète apparaît une fois par écran, puis la hauteur AGL seule suffit.
- **Altitudes rondes** (demande de la VEAF) : sous 100 ft, l'altitude du terrain ne compte pas. Au-dessus, le résultat s'arrondit à 50 ft. Kobuleti donne 1 000 ft en circuit, 1 500 ft à l'initial et 3 000 ft à la verticale. Kutaisi donne 1 150 ft en circuit. L'avion vole ces altitudes-là, et l'altimètre les montre.
- **Inclinaison** : 45° dans les virages rapides, vers le vent traversier et vers le vent arrière, à l'arrivée aussi. La VEAF les veut plus serrés ; les 45° sont à valider. À 220 kt, le rayon passe de 1,2 à 0,7 NM. Pour la base, la finale et le dernier virage après un break, 30° au maximum (VEAF).
- **La fin du vent traversier** (demande de la VEAF) : l'avion attend, puis vire en un seul arc, à 45° d'inclinaison ou presque.
  - Il commence à un rayon de virage du vent arrière, avec 5 % de marge, plus la part du vent (`arcM`, dans `flight.ts`).
  - Avant, il virait à 1,6 rayon, puis ouvrait son virage : il mettait 45 à 63 secondes à s'établir. Il en met maintenant 20 à 26.
  - Il dépasse la branche de 20 m au plus, avec 15 kt de vent.
  - Les autres avions font pareil. Ce virage-là seulement : le virage après un break, le virage de base en finale et le dernier virage ne changent pas.
- **Les autres virages gardent 30°** : le virage large, au-dessus du circuit, et les 360 de retardement. À 45°, un 360 durerait environ 40 % de moins, et l'avion de devant serait souvent encore là.
- **Le vent traversier commence toujours au même endroit** : là où un décollage sans vent arrive à 300 ft sous la hauteur du circuit. Après un toucher, l'avion y est plus tôt, et il attend ce point. Sinon, il virerait 600 m avant. C'est un choix de l'app, à valider.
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
« Airborne » est obligatoire après chaque envol, toucher compris. « Je reste dans le circuit » est facultatif : après « airborne » seul, l'avion reste dans le circuit, et le message suivant dit la suite. Si le pilote a annoncé une sortie au roulage, l'avion sort.

| Moment | Annonce, après le terrain et l'indicatif | Phrase |
|---|---|---|
| Parking | « un A-10 au parking, bonjour » | VEAF |
| Avant de rouler | « je roule pour la 07 », et s'il le veut « pour un tour de piste » ou « pour une sortie par l'est, 2 000 pieds » | VEAF, l'intention est à valider |
| Point d'attente | « point d'attente 07, je m'aligne », ou « je m'aligne et j'attends » derrière un avion | à valider |
| Aligné | « aligné 07, je décolle » | à valider |
| Après le décollage ou un toucher | « airborne », « airborne, je reste dans le circuit » ou « airborne, je rappelle en sortie de zone » | VEAF |
| Sortie de la zone de contrôle, par le haut ou par le côté | « je quitte la zone par le nord-est, je quitte la fréquence, au revoir » | VEAF |
| Arrivée | « un A-10 au nord, à 2 minutes de vos installations, je rappelle en début de vent arrière 07 », ou une autre façon d'entrer | à valider |
| Virage large, avant de descendre | rien, ou « 360 de retardement en vent arrière 07 » si la place est prise | à valider |
| Début de vent arrière, en arrivée | « début de vent arrière main droite piste 07, pour un toucher » ou « pour un complet », et la place s'il y a un avion devant | à valider |
| Fin du vent traversier, ou fin du vent arrière | rien, ou « 360 de retardement en vent arrière 07 » si la branche suivante est prise | à valider |
| Vent arrière | « vent arrière main droite piste 07, pour un toucher » ou « pour un complet », et la place s'il y a un avion devant | à valider |
| Base | « base main droite piste 07 », et « numéro 2 » s'il y a un avion devant | à valider |
| Finale | « finale 07, pour un toucher » ou « pour un complet » | VEAF |
| Hors de la piste | « piste dégagée » | VEAF |
| Avant de rouler | « je roule pour le parking » | VEAF |
| Arrêté au parking | « au parking, je coupe, je quitte la fréquence, au revoir » | VEAF, sans document publié |

**Le côté du circuit, en vent arrière et en base** (demande d'un pilote, acceptée par la VEAF).

- Le pilote et les autres avions disent « main droite piste 07 ». C'est la phrase modèle. L'ordre des mots vient du manuel de la DGAC (p. 151), qui le donne avec une tour. Aucun document trouvé ne le demande en auto-information : c'est à valider.
- Sans le côté, le message reste juste. « Base 07 » est dans la liste des phrases (`also`). En vent arrière, l'app ne propose pas la forme courte : la liste n'a que neuf places.
- Un mauvais côté est une erreur expliquée, dans la liste des phrases et dans les étiquettes.
- Pour lui faire de la place, l'étiquette de l'autre piste (« vent arrière 25 », « base 25 ») est sortie. L'erreur de piste reste dans la liste des phrases.
- La phrase sans l'intention est sortie de la liste en vent arrière. L'oubli reste expliqué quand on compose le message avec les étiquettes.
- La liste reste la même avant et après le virage : elle ne dit donc pas quel message est attendu. Un test le vérifie.

### L'auto-information en A-10 : comment c'est fait

Ces choix complètent les décisions de la VEAF.
Ils restent à valider.

- **Tirage de la météo** : il se fait dans l'interface, pas dans le moteur. La même météo redonne le même vol. Le vent souffle de 5 à 15 kt, à 40° au plus de l'axe : la piste en service est toujours claire.
- **Schéma** : il ne montre pas le vent, que le pilote lit dans la météo. Seule exception : la manche à air, vue verticale terrain.
  - Tant que le pilote cherche la piste, au parking et au roulage aussi, la carte montre un circuit neutre (demande de la VEAF).
    À Kobuleti, le circuit est du même côté pour les deux pistes : seuls les noms des branches et la longueur du tracé donneraient la piste.
    Le circuit neutre est donc aussi long des deux côtés de la piste, et sans nom de branche.
    Le cadrage de la carte suit ce circuit neutre.
    Le vrai circuit s'affiche dès que le pilote a dit la bonne piste à la radio, par exemple « on roule pour la piste 25 ».
    Il a alors le nom de ses branches et son propre cadrage, au parking et au roulage compris.
    Un message refusé ne compte pas, ni une réponse à un autre avion.
    Après « Recommencer ce message » ou un retour sur la barre de temps, la carte suit ce qui a été dit à ce moment-là (`circuitGivesRunway`).
  - Avec une tour, le circuit reste masqué jusqu'à ce qu'elle donne la piste : le côté dépend de la piste ou du point d'entrée.
    Il s'affiche dès ce message, au parking comme en arrivée.
- **La coche « Circuit affiché »** fait toujours ce qu'elle dit (demande de la VEAF du 2026-12-24, `useCircuit.ts`).
  - Avec le circuit neutre, elle reste au choix du pilote, en examen blanc aussi. Une phrase dit quand les noms des branches apparaîtront.
  - Quand le circuit est masqué, elle se décoche seule, et une phrase dit pourquoi.
    Le pilote peut la recocher : le circuit s'affiche alors.
    Elle se recoche quand la piste est connue, sauf si le pilote l'avait décochée.
  - En examen blanc, elle est décochée au début. Elle est grisée tant que le circuit est masqué.
    Ensuite, le pilote peut la cocher ; elle est décochée au départ.
  - En leçon, l'app ne la change jamais.
- **Circuit sur la carte** : un rectangle aux coins légèrement arrondis, comme sur une carte VAC (demande de la VEAF).
  - Il vient d'un tour volé d'avance par le modèle, seul et sans vent. L'app prend les parties droites de ce tour et les prolonge jusqu'à leur croisement.
  - Les coins ont un rayon de 500 m, une valeur à valider.
  - L'avion ne suit pas ce tracé : son vrai trajet se dessine par-dessus.
  - Sur les branches, l'écart est de 185 m au plus sans vent, et de 250 m au plus avec 15 kt.
  - Dans les coins, l'avion coupe. Ces chiffres valent pour les cinq avions, les deux pistes, Kobuleti et Kutaisi.
    - À la fin du vent traversier : 530 m au plus sans vent, et 675 m avec 15 kt. Un A-10C reste à 375 m sans vent.
    - Au virage de base en finale : 730 m au plus, avec ou sans vent.
- **Descente** : seulement en finale, sur une pente de 3°. À 3 NM de la piste, l'avion garde 1 000 ft en vent arrière et en base : s'il descendait avant, la finale serait trop plate.
- **Suite des étapes** : dans le fichier de l'exercice, `next` donne l'étape suivante selon l'intention annoncée. Un message porte plusieurs intentions possibles dans `choices`.
- **Intention facultative** : `optional`, dans les données, dit qu'un message est juste aussi sans son intention.
- **Finale oubliée** : l'avion fait ce qui était annoncé en vent arrière. Si rien n'était annoncé, il fait un complet.
- **Message faux ou trop tôt** : il n'annonce rien. L'avion garde l'intention d'avant.
- **Barre de temps du pas à pas** : elle suit les étapes volées, puis la suite prévue. Les noms des étapes s'affichent en entier, ou alors ce sont leurs numéros : jamais un nom coupé. Quand les étapes sont trop étroites, elle montre les tours.
- **Reprise** : si le pilote revient en arrière et annonce autre chose, les tours suivants disparaissent. Leurs erreurs restent dans le bilan.
- **Roulage** : taxiway parallèle et parking au milieu. C'est un tracé simplifié, pas le plan de Kobuleti.
- **Écartement** : le plus grand des deux entre celui du terrain et un demi-tour de l'avion, avec 10 % de marge. À Kobuleti, le vent arrière passe à 3 NM : valeur proposée, à confirmer. À 220 kt et 30° d'inclinaison, un demi-tour demande au moins 2,7 NM, marge comprise.
- **Fenêtres des messages** : au sol, elles durent de 20 à 90 s. En vol, elles suivent la branche. Les appels s'ouvrent un peu en avance :

| Message | Accepté à partir de |
|---|---|
| Point d'attente | dernier virage du taxiway |
| Aligné | entrée sur la piste |
| Après le décollage, après un toucher | les roues quittent le sol |
| Sortie de zone | 5 secondes avant le plafond ou la limite, au premier des deux |
| Vent arrière, base, finale, début de vent arrière en arrivée | sortie du virage, presque ailes à plat |
| Base ou finale directe, en arrivée | 15 secondes avant d'y être |
| Point de report, en entrée | 1,5 NM avant, soit une vingtaine de secondes |
| Point de report, en sortie | 5 secondes avant |
| Initial | 15 secondes avant, jamais avant le virage vers l'axe |
| Break, dernier virage | 5 secondes avant |
| Piste dégagée | bord de la piste passé, jamais avant |
| Retour au parking | bord de la piste passé |
| Circuit blanc | le break n'est plus possible, et pendant 45 secondes |
| Au parking | toute la patrouille est arrêtée, et pendant 45 secondes |

- **On annonce une branche une fois établi, pas en virage** (règle de la VEAF). La fenêtre s'ouvre quand il reste 10° à tourner : cette tolérance est à valider. Avant, l'app répond : « Vous virez encore. Annoncez-vous une fois en base. » Les autres avions et les ailiers font pareil.
- **La branche est prise dès le virage**, même si l'annonce vient après. La piste aussi, dès le virage en base.
- **Le temps pour parler**, avec 5 à 15 kt de vent : 24 à 29 secondes en vent arrière, 17 à 24 en base (jusqu'à 44 pour un avion plus rapide), une minute en finale. Avec la tour, l'autorisation d'atterrir arrive à plus de 2 NM du seuil, même si le pilote attend 8 secondes avant chaque appel.
- **Le temps pour parler ne dépend pas de l'avion.** À 250 kt, le travers du seuil arrive 17 à 23 secondes après la sortie du virage. La fenêtre du vent arrière dure 18 secondes au moins (`leastS`, dans les données). Avec un fort vent, elle finit donc parfois juste après le travers. Ces 18 secondes sont à valider.
- **Les autres fenêtres** durent 12 secondes au moins avec chaque avion, sans correction. `tests/aircraft/windows.test.ts` compare les cinq avions. Il vérifie aussi qu'un message de vent arrière dit au dernier moment laisse le temps du suivant.
- **La marge de 15 secondes** vaut pour les autres annonces liées à un endroit. Elle est à valider. Pour l'initial, l'app vole le virage d'avance pour connaître sa fin, vent compris.
- **Un fait accompli** garde sa limite : « airborne », « sorti », « piste dégagée ».
- Une annonce en avance ne change pas la place de l'avion : les autres regardent où il est, pas ce qu'il a dit.

**Le nom du terrain** (demande de la VEAF) est obligatoire au premier appel, facultatif ensuite.

- Le premier appel est la prise de contact au parking ou en arrivée. Un pilote qui revient après avoir quitté la fréquence le dit de nouveau.
- Avec ou sans, le message est juste, sans remarque. L'étiquette reste proposée. Après une erreur, l'app montre « (Kobuleti,) Archer, base main droite piste 07. »
- Dans les données, `spare` marque cette étiquette. Les autres avions et les ailiers disent toujours le terrain.
- Avec la tour, la station appelée reste obligatoire.


### Le départ, l'arrivée et le trafic : ce qui est décidé

Décrit par la VEAF le 2026-12-23.

**Le départ.**

- Après le décollage ou après un toucher, le pilote peut annoncer « airborne, je rappelle en sortie de zone ». L'avion quitte alors le circuit.
- Après « airborne » seul, il peut encore l'annoncer, tant que le virage en vent traversier n'a pas commencé.
- Il annonce par où il quitte la zone, et qu'il quitte la fréquence.
  - Toutes ces formes sont justes, sans remarque (demande de la VEAF) : « on quitte la zone par l'est, on quitte la fréquence », « on quitte la zone par l'est et la fréquence », « on quitte la zone et la fréquence par l'est », « on quitte la zone et la fréquence », « sortie de zone, on quitte la fréquence ».
  - La phrase modèle finit par « au revoir » (demande de la VEAF). L'oublier n'est pas une faute, et les autres formes sont justes avec ou sans.
  - « On quitte la zone », seul, reste incomplet : il manque la fréquence.
- L'exercice s'arrête là, avec le bilan. « Terminer » ramène à l'accueil. « Revenir au terrain » continue le même vol, depuis l'endroit où est l'avion.
- Le retour commence par une étape sans message : l'avion s'éloigne jusqu'à 12 NM en remontant à l'altitude de départ d'une arrivée, puis revient, avec une nouvelle prise de contact. La limite de la zone est trop près du terrain pour préparer une arrivée. Le bilan final et la barre de temps couvrent tout le vol. Cette étape et ses textes sont à valider.

**L'arrivée.**

- On peut aussi commencer par elle, et choisir d'où l'on vient.
- Le pilote trouve la piste par la météo, ou par les messages des autres si la météo manque.
- S'il ne connaît ni la piste ni le vent, il passe verticale terrain, à 3 000 ft MSL. Une fois qu'il a vu la manche à air, il connaît la piste jusqu'à la fin du vol, aussi après « Revenir au terrain ».
- **Le terrain reste à gauche** : l'avion passe 500 m à droite du milieu de la piste, d'où qu'il vienne. Le pilote est assis à gauche dans un biplace côte à côte : il voit mieux de ce côté (demande de la VEAF). Un seul passage suffit. Les 500 m sont à valider. La trajectoire est la même pour les deux pistes : elle ne donne donc pas la piste en service.
- Après le passage verticale terrain, il fait un virage large du côté du circuit, et s'intègre en début de vent arrière dès ce premier virage. Il descend de lui-même en fin de virage. C'est la méthode enseignée en aéroclub, donnée par la VEAF.
- Du haut, il voit tout le circuit. S'il y a la place, il descend sans rien annoncer, puis annonce « début de vent arrière » une fois arrivé. Sinon, il annonce un 360 de retardement avant de descendre, et reste au-dessus.
- Descendre alors que la place est prise est une erreur, et l'app l'explique. Une fois la descente commencée, le 360 vient trop tard.
- Il choisit son approche par ce qu'il annonce.

**Les autres avions.**

- Le trafic est simulé. Il est parfois là, parfois non.
- **Le terrain est vivant dès la première seconde** (demande de la VEAF, quel que soit l'exercice). D'autres avions viennent ensuite : voir « Le trafic réel ».
  - Chacun est à un endroit plausible : au parking, dans le circuit ou en route vers le terrain. Le modèle de vol le fait voler, on le voit sur la carte et on l'entend.
  - À la fin, il ne disparaît pas : il se pose et roule jusqu'au parking, ou il quitte la zone.
  - Un test vole chaque genre d'exercice, en temps réel et pas à pas. Le nombre d'avions ne change pas, sauf si l'un d'eux quitte la zone à plus de 12 NM. Aucun avion ne saute d'une seconde à l'autre.
  - Une exception reste à traiter : l'avion de passage en longue finale apparaît à 4,5 NM (voir « L'erreur d'un autre avion »). Son arrivée dépend du moment où le pilote est sur la piste.
- Circuit vide : une entrée directe en base ou en finale est acceptée à la VEAF. L'app précise que les textes sont plus stricts.
- S'il y a du monde : le pilote entre en début de vent arrière, à la hauteur du circuit, et laisse passer ceux qui y sont.
- Le pilote attend son tour, et ne parle pas en même temps qu'un autre.
- Le temps pour passer un message peut finir pendant qu'un autre parle.
  L'app retient cette fin, car l'avion a parfois quitté l'endroit avant le silence (`watchWindow`, dans `live.ts`).
  Elle montre l'erreur quand l'autre a fini.

### Le départ, l'arrivée et le trafic : comment c'est fait

Ces choix complètent les décisions de la VEAF.
Ils restent à valider.

**Ce que le pilote peut annoncer en arrivée.**
Un choix qui ne convient pas ce jour-là devient une phrase fausse, avec son explication.

| Annonce | Juste quand |
|---|---|
| « je rappelle en début de vent arrière 07 » | le pilote peut connaître la piste, et la patrouille compte deux avions au plus |
| « je rappelle en finale 07 » | il peut la connaître, et le circuit est vide |
| « je rappelle en base 07 » | pareil, et il arrive du côté du circuit : sinon, il couperait l'axe |
| « je rappelle à l'initial 07 pour un break main droite » | il peut connaître la piste et le côté est le bon |
| « je rappelle verticale terrain » | toujours |

Verticale terrain, il voit la manche à air, puis annonce comment il entre.

- **Sources** : le début de vent arrière et la priorité viennent de l'arrêté du 12 juillet 2019, § 7.1, cité par l'info sécurité DGAC 2022/02. « Je rappelle en finale » et « je rappelle en début de vent arrière » viennent d'une présentation de la DSAC de 2024. Les autres phrases sont à valider.
- **Le break**, en patrouille seulement : 250 kt à l'initial, à 3 NM du seuil et 1 500 ft MSL (par les points de report, à l'initial de la carte), puis un virage au-dessus du seuil. La partie « Les ailiers et le break » le décrit.
- **Le côté du break** se dit : « main droite » en 07, « main gauche » en 25. Il vient du sens du circuit du terrain. Se tromper de côté est une erreur expliquée.
- **Le fan break est hors du lot.** La VEAF le juge expérimental : l'app ne fait que le break classique.
- **Verticale terrain**, l'avion continue tout droit, à 220 kt, tant que le pilote n'a pas annoncé la piste. S'il virait avant, le sens du virage donnerait la réponse. L'appel s'ouvre 2 500 m avant le milieu du terrain, et dure 40 secondes.
- **Le virage large** commence à l'annonce, à 30° d'inclinaison au plus. L'avion vire d'abord du côté le plus court, à gauche ou à droite, puis va tout droit. Il finit par un grand demi-tour du côté du circuit, jusqu'au début de vent arrière. L'avion reste à moins de 6 NM du terrain.
- **Pas de tour complet que personne n'a demandé** (demande de la VEAF). L'app vole d'avance plusieurs chemins, à gauche et à droite, avec un début de vent arrière plus ou moins loin. Elle garde le meilleur compromis entre le temps et les degrés tournés : un degré de moins vaut une seconde. Seul le 360 de retardement reste un vrai tour.
- **Le temps de juger** : 25 secondes au moins entre le début du virage et la descente. Quand le chemin est trop court, le vent arrière commence plus loin, sans virage de plus. C'est le cas d'une arrivée dans le sens de la piste, comme par l'est en 25. Une arrivée directe regarde le circuit pendant sa première descente : par l'est en 07, elle entre presque tout droit, et dispose de 35 secondes.
- **La descente se fait le plus tard possible** (demande de la VEAF). L'avion reste à 3 000 ft, puis descend à 2 000 ft/min. Il arrive à la hauteur du circuit 5 secondes environ avant d'entrer en vent arrière, ailes à plat. Ces 5 secondes sont à valider.
- **Le début de la descente** est calculé à l'envers, vent compris : l'app vole d'avance le même virage et la même descente. Depuis 3 000 ft, elle commence environ 69 secondes avant le vent arrière. Depuis 2 000 ft, environ 39 secondes.
- **Durée du virage** : elle dépend de l'angle à tourner, et du moment où le pilote parle.

| Arrivée | Degrés tournés, à gauche et à droite | Du terrain au début de vent arrière |
|---|---|---|
| Dans le sens de la piste (est en 25, ouest en 07) | 160 à 190° | 1 min 35 à 1 min 50 |
| Par le sud, du côté du circuit | 220 à 255° | 1 min 40 à 2 min 55 |
| Face à la piste (ouest en 25, est en 07) | 315 à 345° | 2 min 45 à 3 min 50 |
| Par le nord, à l'opposé du circuit | 240 à 340° | 2 min à 3 min 15 |

- **Face à la piste**, l'avion vole déjà dans le sens du vent arrière, et le début de la branche est derrière lui. Deux demi-tours sont inévitables : l'un pour repartir, l'autre pour entrer dans la branche. C'est aussi le cas par North-East et East en 07, par Black Sea et South en 25.
- **Par Black Sea en 07**, l'avion vire un peu à gauche, va tout droit, puis fait le grand virage à droite : 260° en tout, au lieu de 470°, et 2 minutes au lieu de 3 min 40.
- **Le 360 de retardement au-dessus du circuit** : un tour complet en palier, du côté du circuit, en un peu plus de 2 minutes. Le pilote juge à nouveau ensuite, autant de fois qu'il veut. Il peut aussi l'annoncer sans trafic.
- **Descendre quand la place est prise** : l'erreur est comptée au début de la descente. « Réessayer » ramène dans le virage, là où l'appel du 360 s'ouvre.
- **Ne rien souffler** : dans le virage et pendant la descente, l'app propose les mêmes phrases. Annoncer « début de vent arrière » dans le virage est trop tôt, annoncer un 360 en descente est trop tard.
- **L'arrivée directe en début de vent arrière** suit la même logique, à partir de 8 NM du terrain.
- **L'arrivée directe en base ou en finale** aussi : 2 000 ft au plus à l'entrée de la zone, puis la hauteur du circuit environ 5 secondes avant la branche. Une finale prise droit dans l'axe rejoint sa branche plus haut, entre 1 500 et 1 650 ft, puis finit de descendre en restant au-dessus du plan de 3°.

| Altitude avant d'entrer en vent arrière, à Kobuleti, 15 kt de vent | 30 s | 15 s | 0 s |
|---|---|---|---|
| Arrivée directe | 1 838 à 1 865 ft | 1 332 à 1 365 ft | 1 018 à 1 022 ft |
| Après la verticale terrain | 1 835 à 1 865 ft | 1 335 à 1 365 ft | 1 019 à 1 022 ft |

Les chiffres couvrent les deux pistes, les quatre directions, et un vent de face ou de travers.
- **La zone de contrôle** vient de la carte DCS de Kobuleti (VAD 01) : un rectangle de 10,5 NM sur 6,5 NM, dans l'axe de la piste. La carte ne donne pas ses coins : ils sont relevés sur le dessin, à environ 200 m près.
- **Le plafond de la zone** : 2 500 ft MSL, d'après la carte VAC de Kobuleti (DCS). L'avion est sorti dès qu'il passe le plafond ou le trait de la carte, au premier des deux. La VEAF a confirmé que c'est une altitude MSL : la légende des cartes DCS écrit « AGL » quand la limite est une hauteur.
- **Au départ**, l'avion monte à 2 000 ft au plus, la limite « ARR / DEP max. 2000 » de la même carte. Il sort donc de la zone par le côté, en passant le trait : de 93 à 100 secondes après « airborne, je rappelle en sortie de zone ». S'il revient, il s'éloigne d'abord jusqu'à 12 NM, en montant à 4 500 ft MSL.
- **La limite d'altitude des arrivées et des départs** change avec le terrain.
  À Kobuleti, elle vient de la carte VAC : 2 000 ft MSL.
  À Kutaisi, elle vient de l'AIP, et la tour la donne au départ : 1 500 ft MSL.
  Un texte qui donne cette limite nomme le terrain.
- **Au départ, sans carte ou sans précision**, on monte à 2 000 ft au-dessus du circuit : règle de la VEAF, aucun texte trouvé pour le départ.
  Le circuit standard est à 1 000 ft au-dessus du sol.
  Cela donne 3 000 ft MSL sur un terrain au niveau de la mer, et plus sur un terrain haut.
  Une fiche par leçon de départ rappelle cette règle.
  Deux règles voisines concernent la verticale à l'arrivée.
  En France, elle se fait « au-dessus du plus haut des circuits », avec 500 ft au moins en pratique ([aeroVFR](https://aerovfr.com/2019/09/circulation-aerienne-autour-des-aerodromes), sur l'arrêté du 12 juillet 2019).
  Au Royaume-Uni, elle se fait à 2 000 ft au-dessus du terrain (CAA, CAP 413).
- **À l'arrivée**, le passage verticale terrain reste à 3 000 ft MSL, décision de la VEAF. Il passe donc au-dessus de la zone, et ne suit pas la limite de 2 000 ft.
  Les données l'écrivent déjà par rapport au circuit : `overheadFt`, 2 000 ft au-dessus. Un terrain haut aura donc une verticale plus haute, sans changer le code.
  Par les points de report, elle se calcule depuis le plafond de la zone : 500 ft au-dessus.
- **Un break après la verticale terrain** : l'avion garde son altitude pendant le détour, puis descend vers l'initial (demande de la VEAF). L'altitude à l'initial est l'objectif : 1 500 ft MSL. La descente se fait à 2 500 ft/min, une valeur à valider. Partir de l'entrée de la zone demanderait environ 4 100 ft/min. Elle commence donc 49 secondes avant l'initial, soit 1,5 NM avant la zone en 07. Le simulateur mesure 1 500 à 1 506 ft à l'initial.
- **Un break en arrivée directe** (demande de la VEAF) : 3 000 ft MSL jusqu'aux abords de la zone, 2 000 ft à l'entrée, puis 1 500 ft à l'initial. L'avion descend à 2 000 ft/min, une valeur à valider. L'app calcule le début de la descente pour chaque direction et chaque piste. Le simulateur mesure un départ entre 6,7 et 7,6 NM du terrain, 1 862 à 1 965 ft à l'entrée, et 1 500 à 1 506 ft à l'initial. De l'est vers la 07, et de l'ouest vers la 25, l'avion survole d'abord un coin de la zone, au-dessus de son plafond.
- **Les autres arrivées directes**, en finale, en base et en début de vent arrière, entrent dans la zone à 2 000 ft au plus, à 20 ft près.
- **Les points de report** : Black Sea, North-East, East et South, avec leurs coordonnées et leurs noms sur la carte VAC de Kobuleti (DCS). « Initial 07 » et « Initial 25 » n'ont pas de coordonnées écrites : leur position est relevée sur le dessin, à environ 200 m près. L'option « Par les points de report » s'en sert : voir plus bas.
- **La carte VAC dans l'app** : l'image de DCS porte un copyright, et le dépôt est public. L'app ne contient donc ni l'image, ni un décalque. Elle redessine l'information dans son style, à partir de deux sortes de données.
  - De la carte VAD 01 : la zone, les points, les caps des trajets d'arrivée (trait plein) et de départ (tirets), la piste servie par chaque point d'entrée, les limites d'altitude. Le tracé des trajets est calculé à partir de ces caps, sans le cap de finale : la carte écrit 064°, et l'axe des seuils donne 070°.
  - D'OpenStreetMap : routes principales, lignes électriques, villes et sommets, avec `tools/map/make_map.py`. Le fichier de Kobuleti passe de 26 à 49 ko.
- **Quand elle s'affiche** : pendant un départ ou une arrivée, pas dans le circuit. La case « Carte VAC » la montre ou la cache, et les réglages gardent ce choix : pendant un départ ou une arrivée, toujours, ou jamais. Elle reste disponible en examen blanc, car le pilote l'a dans l'avion. Elle ne dit pas quel message passer.
- **Seul le pilote bouge la carte** (demande de la VEAF, comme dans la SITAC) : il glisse à la souris et zoome avec la roulette, ou avec un ou deux doigts. Ni l'avion, ni une étape, ni la barre de temps ne changent la vue.
  - La première vue montre ce qui sert au vol : le circuit au départ du parking, la zone et les points avec l'avion en arrivée.
  - L'échelle est en NM, de 0,1 à 10. Seul le roulage a une échelle en mètres.
  - Trois boutons : +, − et « Vue d'ensemble ». Le dernier recadre sur ce qui sert maintenant.
  - Le zoom et le déplacement ont des limites : le terrain reste toujours à portée.
- **La carte reste fluide**, même zoomée. Elle a trois couches :
  - le fond (`ChartBackground.vue`), redessiné seulement quand la vue ou les options changent ;
  - le trajet et les noms. Le trajet est en morceaux de 40 points : seul le dernier change en vol ;
  - une petite image par avion, que l'app déplace sans rien redessiner.
  - Les tracés sont coupés au bord de l'écran (`clip.ts`). Avant, zoomés, ils débordaient de dizaines de milliers de pixels.
  - Entre deux pas du simulateur, l'affichage fait glisser les avions (`useSmooth.ts`), à chaque image. Il les place selon le temps exact du vol, un pas en arrière (0,1 s) : l'allure reste régulière en accéléré, où plusieurs pas tombent dans une image.
  - Les cadrans changent dix fois par seconde au plus, même en ×20.
  - Un cadran dont la valeur change a un contour jaune et une flèche ▲ ou ▼ (demande de la VEAF du 2026-12-24).
    L'app vole trois secondes d'avance pour le savoir (`trend.ts`) : le signe reste donc juste quand le vol est figé.
    Les seuils sont des choix de l'app : 300 ft/min, un demi-nœud par seconde et un degré par seconde.
    Le train et les volets s'allument quatre secondes quand ils bougent.
  - Le vol ne dépend pas de l'affichage. Si le système demande moins de mouvement, ils avancent pas à pas.
- **Les noms** ne se couvrent jamais : les plus importants d'abord, les autres selon le zoom.
- **L'altitude de départ** : 2 000 ft au-dessus du plafond de la zone, soit 4 500 ft MSL à Kobuleti et 3 500 ft MSL à Kutaisi. La VEAF a demandé une arrivée nettement au-dessus de la zone ; la valeur est un choix de l'app, à valider (`aboveZoneFt`).
  - L'avion est en palier pendant le premier message, puis descend à 2 500 ft/min au plus. Il entre dans la zone à l'altitude permise : 2 000 ft à Kobuleti, 1 500 ft à Kutaisi (`descendToZone`).
  - Pour une verticale terrain ou un break direct à Kobuleti, il descend d'abord à 3 000 ft MSL. La suite n'a pas changé.
  - En temps réel, une ligne le dit pendant la descente, sauf en examen blanc.
- **Distances** : une arrivée commence à 12 NM, et le premier message se passe avant 8 NM. La VEAF avait choisi 10 NM. Depuis 4 500 ft, il faut environ 75 secondes pour descendre : à 10 NM, l'avion entrait parfois trop haut dans la zone. Cette distance reste à valider. La descente vers un break commence plus tard, vers 7 NM. Un retour après un départ fait demi-tour à 12 NM.
- **La direction de l'avion**, à la sortie et à l'arrivée : une des huit directions, selon l'endroit où est l'avion quand le message part (`direction.ts`).
  - C'est le relèvement magnétique de l'avion, vu du milieu de la piste.
  - Chaque direction couvre 45°. Près d'une limite, à 10° ou moins, les deux directions sont justes : « nord-est » et « est » en sortant dans l'axe de la 07, « ouest » et « sud-ouest » en 25. Ces 10° sont un choix de l'app, à valider.
  - La liste propose toujours la direction opposée. Elle ne dit donc pas de quel côté est l'avion.
  - Le vol d'une arrivée commence au nord, à l'est, au sud ou à l'ouest.
  - Le côté de la base dépend aussi de l'endroit où est l'avion. Dans l'axe de la piste, les deux côtés conviennent.
- **Les minutes avant les installations** (demande de la VEAF) se disent au premier appel de toutes les arrivées, par les points de report aussi (demande de la VEAF du 2026-12-25). Au point d'entrée, le nom du point suffit. L'app divise la distance au terrain par la vitesse sol au moment du message, et arrondit. Une minute d'écart est acceptée. Oublier les minutes n'est pas une faute, se tromper en est une.
- **Ce qui est vrai et en trop n'est pas une faute** (demande de la VEAF du 2026-12-26), avec et sans tour.
  - Le pilote peut dire une intention plus tôt : « initial 07, pour un break main droite, pour un complet ». « Et un complet » est juste aussi.
  - Il peut répéter une situation vraie : l'altitude du circuit en vent arrière, ou « piste dégagée » au roulage. « Airborne » à la sortie de la zone, « aligné 07 » avant « run up », « sorti » avant « piste dégagée » et « point d'attente 07 » avant « je maintiens » sont justes aussi.
  - Il faut redire l'intention là où elle est obligatoire, par exemple au dernier virage. Changer d'avis entre-temps n'est pas une faute.
  - Restent faux : un fait faux, une position où l'avion n'est pas encore, et une demande qui change l'échange, comme « je quitte la fréquence » avant l'accord de la tour.
  - Dans les données, c'est `extra` avec `block`. `one` dit pourquoi deux de ces étiquettes ne vont pas ensemble : toucher et complet.
- **Dire au roulage ce qu'on fera** (proposition d'un contrôleur, sans document publié), sans tour : « je roule pour la 07, pour une sortie par l'est, 2 000 pieds », ou « pour un tour de piste ».
  - L'intention et l'altitude sont facultatives. La phrase courte reste juste, sans remarque. L'app dit la phrase longue.
  - Le pilote peut changer d'avis en vol : ce qu'il dit avec « airborne », ou avant le premier virage, remplace ce qu'il a dit au roulage. S'il n'ajoute rien, l'avion fait ce qui était annoncé.
  - La direction vient de l'axe de la piste : l'est en 07, l'ouest en 25. Par les points de report, c'est celle du premier point de sortie de cette piste. La direction opposée est dans la liste, et c'est une erreur expliquée.
  - L'altitude est le maximum de la carte VAC. Le plafond de la zone est dans la liste, et c'est une erreur expliquée.
  - Une patrouille qui part du parking quitte toujours la zone : on ne lui propose pas le tour de piste.
  - Le premier message, au parking, reste court. Les autres avions gardent la phrase courte au roulage.
  - On ne dit ni la mission, ni la lettre du point d'attente : aucune carte de référence ne la donne pour DCS.
  - Dans les données, `early` marque une intention dite tôt, et `then` ce qui suit un choix et peut être omis. Les directions sont dans `compass.ts`.
- **Une formule de politesse se place où on veut** (décision de la VEAF du 2026-12-25), et on peut ne pas la dire.
  - « Kobuleti, bonjour, Archer… », « Kobuleti, Archer, bonjour, quatre A-10 au parking », ou à la fin : tout est juste. Elle ne vient seulement pas en premier : on dit d'abord qui on appelle.
  - Dans les données, `anywhere` marque l'étiquette. C'est vrai pour une partie du message (`elements`) comme pour une étiquette que l'app ne dit pas d'elle-même (`extra`), par exemple au premier appel d'une arrivée.
  - Le journal et la voix gardent l'ordre du pilote.
- **Un appel a quatre blocs, toujours dans le même ordre** (décision de la VEAF) : qui j'appelle, qui je suis, ma situation, mes intentions.
  - La règle vaut pour tous les messages du pilote : seul ou en patrouille, avec ou sans tour, à un autre avion, et sur la fréquence de la patrouille. Un bloc absent ne change pas l'ordre des autres.
  - « Négatif », dit à un autre avion, n'a pas de bloc : il est juste partout, et c'est mieux en premier.
  - Dans un bloc, tout ordre est juste : « un A-10 au nord-est, 1 500 pieds, à 3 minutes de vos installations », ou « à 3 minutes de vos installations, 1 500 pieds, un A-10 au nord-est ». De même, « je quitte la zone, je quitte la fréquence », ou l'inverse.
  - Dans les données, chaque élément d'un appel porte son bloc (`block`). Un élément dont les mots n'ont pas de sens séparés reste une seule étiquette : « un A-10 au nord-est ».
  - La place derrière un autre avion (« numéro 2 ») se dit avec la situation, ou à la fin.
  - Une erreur d'ordre nomme les deux blocs : « Dites d'abord votre situation, puis vos intentions. »
  - Une fois que la tour a répondu, son nom n'est plus obligatoire. Le dire en premier reste juste : l'étiquette est proposée, avec une lettre s'il ne reste pas de chiffre.
  - L'app dit toujours l'ordre habituel. Le journal et la voix gardent celui du pilote.
- **Ce qui était juste quand le pilote a commencé à préparer son message le reste** : la direction et les minutes sont jugées à ce moment-là, et au moment de l'envoi.
- **« Il fallait dire » ne montre qu'une phrase** : celle avec le choix du pilote, sinon la plus proche de ce qu'il a dit.
- **Une réponse à la tour a une autre construction** (décision de la VEAF) : ce que je répète, puis qui je suis. On n'y nomme pas la tour.
  - L'indicatif au début, ou le nom de la tour au début ou à la fin, donne une remarque, pas une faute. En examen blanc, l'app ne dit rien.
  - Une fiche de la première leçon montre les deux constructions côte à côte (`builds`).
- **Un collationnement est juste dans tout ordre** (décision de la VEAF), l'indicatif à la fin. « Piste 25, on atterrit, Archer. » et « On atterrit piste 25, Archer. » sont justes toutes les deux, sans remarque.
  - « Break main gauche, on rappelle initial piste 07, Archer. » est donc juste aussi : le pilote répète des instructions, il ne raconte pas un trajet.
  - L'indicatif au milieu est refusé : « Tout y est, mais ça ne se dit pas dans cet ordre. »
  - `orders`, dans les données, ne sert plus qu'aux phrases qui s'écrivent sans virgule dans un autre ordre, comme « On atterrit piste 25 ».
- **Neuf choix au plus** dans une liste, phrases ou étiquettes : les touches vont de 1 à 9. Seul le premier appel d'une arrivée a dix étiquettes, avec la touche 0 : les minutes en ajoutent une. « Bonjour » ou le nom du terrain s'y ajoutent, en dernier. La onzième étiquette a donc une lettre : B, ou la première que le pilote n'utilise pas parmi N, V, C, X, W, Q, S et D. Quand la place manque, un seul piège reste, sur la direction ou sur les minutes. Un test le vérifie pour toutes les pistes, tous les départs, avec ou sans trafic.
- **Toutes les façons d'arriver** restent dans la liste, à chaque fois (demande de la VEAF) : c'est au pilote de choisir la bonne. Verticale terrain, ce sont les quatre façons encore possibles.
  - Une façon qui ne convient pas ce jour-là est le piège. Si le pilote la choisit, l'app explique pourquoi : du trafic, la piste inconnue, ou le circuit de l'autre côté.
  - Elles nomment la bonne piste. Sans la météo, le pilote doit trouver la piste : une façon fausse sur deux nomme donc l'autre.
  - S'il n'y a plus de place, c'est l'étiquette avec la mauvaise piste qui part.
- **La météo manque** dans environ une arrivée sur trois. Au parking, elle est toujours là.
- **Schéma** : tant que le pilote n'a pas trouvé la piste, le circuit est neutre et sans nom de branche. La manche à air apparaît verticale terrain, et montre d'où vient le vent.
  - Elle est dessinée à côté du milieu de la piste, rouge et blanche, avec son nom.
    Elle a la même taille à l'écran à tous les zooms, et ne passe jamais sur la piste.
    La grande ouverture est face au vent, la pointe va du côté où va le vent.
  - Sa place est en face du parking principal (`windsock` du terrain).
    C'est un choix à valider : la vraie place dans DCS n'est pas relevée.
    Elle ne dépend pas de la piste en service.
  - Quand elle apparaît, un cercle attire l'œil pendant 6 secondes, sauf en examen blanc.
    Si le système demande moins de mouvement, le cercle ne bouge pas.
- **Un seul autre avion**. Son indicatif est tiré parmi ceux dont le type est connu, sans numéro (voir « Les autres appareils »). Deux appareils présents ne portent jamais le même nom. Il fait des touchers sans fin. Un avion de passage peut venir pour une erreur (voir plus bas). Avec un deuxième dans le circuit, il ne resterait pas assez de place pour se poser entre les deux.
- **Le même modèle de vol** : l'autre avion vole les mêmes étapes que le pilote. Sa place dépend de l'heure et des détours gardés dans l'état du vol, donc la barre de temps le montre juste aussi dans le passé. Sa phrase dépend du pilote : sa place dans le circuit.
- **La place dans le circuit** (demande de la VEAF) : celui qui annonce sa vent arrière finit par « numéro 2 derrière Bengal » si un avion est devant lui, en vent arrière ou en base. En base, il dit « numéro 2 » si un avion est devant lui, en base ou en finale ; la phrase longue est juste aussi. En finale, il ne dit rien. La règle est la même pour le pilote et pour l'autre avion, dans une seule fonction (`turn.ts`). Sans avion devant, la phrase reste sans numéro.
  - On compte seulement l'avion qui est sur la même branche ou sur la suivante (règle de la VEAF). En vent arrière, un avion en finale ne compte pas : il aura fini bien avant.
  - En vent arrière avec un avion en finale, la phrase avec le numéro est acceptée aussi. L'app montre celle sans numéro. Cette tolérance est à valider.
  - Un avion est devant s'il lui reste moins de chemin à faire dans le circuit jusqu'au seuil. Il doit être en vent arrière, en base ou en finale. Un avion qui a touché, qui remonte, qui sort de la zone ou qui arrive de loin ne compte pas.
  - La règle vaut pour plusieurs avions : le numéro les compte tous, et « derrière » nomme le plus proche. Seul le numéro 2 est enregistré, car il n'y a qu'un autre avion.
  - La place se calcule quand le message part, pas quand le pilote le prépare.
  - Pour le pilote, les deux réponses sont justes quand l'ordre vient de changer ou va changer : de 10 secondes avant que l'autre change de branche, ou touche la piste, à 20 secondes après. Ces durées sont un choix de l'app, à valider. Un mauvais indicatif reste faux.
  - La liste des phrases ne dépend pas de l'endroit où est l'autre avion. S'il n'y a personne, elle propose l'indicatif d'un avion absent.
  - Les messages du break n'ont pas de numéro, même avec un autre avion dans le circuit. C'est à valider.
  - La phrase de l'autre avion est gardée dans le journal du vol. Le même passé redonne donc la même phrase.
- **S'aligner** (demande de la VEAF du 2026-12-26) : la piste est à l'autre avion de son virage en base jusqu'à ce qu'il soit passé devant le pilote.
  - Il est passé quand il est à 70 m après le seuil, 50 m au-delà du point d'attente (`hasPassed`). Inutile d'attendre son « airborne ».
  - Si un autre avion est en base ou en finale derrière lui, le pilote attend encore.
  - La piste n'a pas besoin d'être libre pour s'aligner. Les textes du point d'attente le disent : on regarde la base et la finale.
  - « Point d'attente 07, je m'aligne et j'attends » est juste aussi (proposition d'un contrôleur, sans document publié). La règle est la même que pour « je m'aligne ».
  - Ces mots servent quand un avion est encore sur la piste, ou va la toucher (`runwayTaken`). Si la piste est libre, le pilote a une remarque, pas une faute.
  - Avec « je maintiens point d'attente », c'est une erreur expliquée : on attend au point d'attente, ou sur la piste.
- **Décoller** attend que la piste soit libre : l'avion devant a quitté le sol, ou il a dégagé (`keepsOnGround`). « Aligné 25, je décolle » dit trop tôt est une erreur, avec la raison.
  - Il n'y a pas d'autre écart à garder. Ce choix est à valider.
  - Mesure avec les 25 couples d'avions, seul et à quatre, sur les deux pistes : une fois en l'air, le pilote reste à 3,4 km au moins de l'avion qui redécolle.
  - Le temps de s'aligner suffit : il passe environ 25 secondes entre les deux messages.
- Avec la tour, rien ne change : c'est elle qui décide.
- **Dire qu'on attend** (demande de la VEAF du 2026-12-26), en temps réel et sans contrôleur : « Kobuleti, Archer, on a visuel sur un appareil en base, on maintient point d'attente 25. »
  - Ce message est facultatif : l'oublier n'est jamais une faute. Il ne remplace pas « point d'attente 25, on s'aligne ».
  - La branche est celle où se trouve l'autre avion. Une autre branche est une erreur, avec l'explication. Si l'avion a changé de branche pendant que le pilote préparait sa phrase, la phrase reste juste.
  - Dit après avoir quitté le point d'attente, il est faux. Il ne compte jamais comme l'alignement, même si celui-ci est en retard.
  - Dit alors que la place est libre, ou deux fois pour le même avion, il donne une remarque, pas une faute.
  - Le bilan le note comme un plus.
  - Il est toujours dans la liste dès qu'un autre avion vole, place prise ou libre : sa présence ne dit donc rien au pilote.
  - « Sur la piste » n'est pas proposé : un avion qui a touché est déjà passé devant le point d'attente.
  - Pas à pas, il n'existe pas : l'app attend à la place du pilote. Voir `waiting.ts`.
- **Un seul avion par branche** (règle de la VEAF) : un seul avion en vent traversier, en vent arrière, en base et en finale. La règle est la même pour le pilote et pour l'autre avion, dans un seul fichier (`spacing.ts`).
  - Celui de devant garde sa route. Celui de derrière s'adapte : si la branche suivante est prise au moment d'y entrer, il annonce un 360 de retardement et le fait. Il juge à nouveau après le tour.
  - Un hélicoptère et un avion qui attend au sol ne comptent pas.
  - **Avant le vent arrière**, on attend si un avion y est encore. S'il en sort dans les 10 secondes, on y va.
  - **Avant la base**, on regarde aussi la finale : elle doit être libre au moment d'y arriver. Un pilote qui a bien attendu avant le vent arrière n'a presque jamais à attendre là. Ce 360 sert surtout à rattraper un premier oubli.
  - **En arrivée**, le premier au début de vent arrière passe. S'ils y arrivent ensemble, l'avion du circuit passe et le pilote fait le 360. Un avion qui vient d'annoncer « airborne » en est à 80 secondes : il attend derrière un pilote qui commence sa descente.
  - L'autre avion regarde une seconde avant de virer. Face à une arrivée, il regarde 32 secondes avant, pour ne pas s'approcher d'elle. Il fait de même tant qu'elle est en vent arrière et n'a pas passé l'endroit où il vire.
  - Un avion de passage qui quitte la zone par les points de report annonce le premier point de sortie de la carte qui sert sa piste, et y va.
  - En arrivée, l'autre avion parle dans les 10 premières secondes : le pilote entend la piste avant de devoir annoncer.
  - Le 360 se fait vers l'extérieur du circuit, à la hauteur du circuit, en un peu moins de 2 minutes. Ce côté et ces durées sont des choix de l'app, à valider.
  - Personne n'attend sans fin : celui qui est sur une branche n'attend jamais celui qui le suit. Les tests volent des tours entiers, avec l'autre avion partout dans son tour. Les deux avions restent à plus de 1 NM l'un de l'autre, et jamais ensemble en finale.
  - Par vent fort, les deux avions peuvent attendre chacun leur tour pendant deux ou trois tours, avant que l'écart soit bon.
  - Le 360 de l'autre avion est un détour gardé dans l'état du vol. La barre de temps le montre donc juste, et « Réessayer » redonne le même passé.
  - Un pilote muet qui vire quand la place est prise fait la même erreur, même s'il a déjà oublié d'annoncer sa vent arrière. L'app ne fait pas le 360 à sa place : les deux avions peuvent alors se trouver ensemble en finale.
  - Virer trop tôt est une erreur. L'app dit où est l'autre avion, et pourquoi c'est au pilote d'attendre.
- **Message envoyé quand la place est prise** : il ne passe pas, et l'app explique qui a la priorité.
- **Message envoyé pendant qu'un autre parle** : il ne passe pas. La phrase reste prête, et le pilote la renvoie.
- **Une phrase incomplète** ne fige jamais un vol : s'il manque une donnée, l'app affiche « … » à sa place et le signale dans la console. Dans les tests, tout message d'erreur de la console est un échec (`tests/setup.ts`).
- **Un message en retard à cause d'un autre avion** n'est pas compté : le délai part quand la place est libre.
- **Le deuxième message après « airborne » seul** n'existe qu'en temps réel. S'il n'est pas dit, personne ne le reproche.
- **Pas à pas** : le temps ralentit à ×1 pendant qu'un autre avion parle. Ses messages restent dans le journal radio, avec un bouton pour les réentendre. Au point d'attente, l'app attend à la place du pilote. Au-dessus du circuit, en fin de vent traversier et en fin de vent arrière, elle lui demande d'annoncer un 360 quand la place est prise.
- **La voix des autres** : la voix de synthèse du pilote, rendue plus aiguë, puis reprise par le même modèle. Il n'y a pas de nouvelle licence.

### La vue de près

Demande de la VEAF du 2026-12-27 : voir le terrain de près dès que c'est utile. Sur la carte, au sol, les ailiers se cachent les uns les autres.

- **Quand** (`closeView.ts`) : tant que l'avion est au sol, et en courte finale à partir de 0,5 NM du seuil, soit une quinzaine de secondes. Au décollage, elle disparaît au bout de la piste. Le 0,5 NM est choisi pour l'exercice : de plus loin, elle ne montrerait pas mieux que la carte.
- **À l'entrée au break**, elle apparaît à 0,5 NM du seuil et disparaît quand l'avion a tourné de 45° dans son break, ou au bout de la piste. Elle est là pendant 15 secondes environ à 250 kt. Avant, elle disparaissait au début du break, au seuil : l'avion n'avait pas encore tourné (retour de la VEAF, 28 décembre 2026). Au seuil seulement, elle ne ferait qu'un éclair : l'avion commence son break 0,1 seconde après. Cette distance reste à valider (`BREAK_M`).
- **Ce qu'elle montre** : la piste et ses numéros, les taxiways, le parking, les lignes des points d'attente, les ailiers avec leur numéro, écrit du côté où il ne couvre pas un autre avion, et les autres avions proches avec leur indicatif. Le nord est en haut, comme sur la carte.
- **L'échelle** suit ce qu'il faut voir : l'avion, ses ailiers proches, et le seuil en finale. Rien n'entre ni ne sort d'un coup : l'échelle change donc peu à peu. Avant un break, elle suit seulement l'avion du pilote.
- **Au plus près**, le petit côté montre 400 m au sol et 800 m en vol (demande de la VEAF du 2026-12-27 : la première version, à 170 m, zoomait trop). Entre le sol et 200 ft, l'échelle passe peu à peu de l'une à l'autre. Au point d'attente, deux avions sont à 26 m l'un de l'autre : si l'encart est petit, la vue se rapproche juste assez pour les séparer. Ces valeurs se règlent en haut de `closeView.ts` (`GROUND_VIEW_M`, `AIR_VIEW_M`).
- **Si la carte est déjà proche** de cette échelle et montre l'avion, la vue ne s'affiche pas : elle n'apporterait rien.
- **Elle ne dévoile rien.** Au sol, les deux bouts de la piste sont dessinés de la même façon, et la vue suit seulement l'avion. En l'air, elle ne s'affiche pas tant que le pilote doit trouver la piste.
- **Sa place** : en bas à droite. Elle change de coin si elle couvre l'avion ou la manche à air. Si tous les coins couvrent quelque chose, l'avion reste visible en premier. Les boutons de zoom, l'échelle et la source de la carte restent dégagés.
- **Le pilote peut la masquer et la rouvrir**, et son choix est gardé dans le navigateur.
- **En examen blanc aussi** : le pilote regarderait par la verrière.

### L'accueil : ce qui est décidé

Décision de la VEAF du 2026-12-28 : le pilote compose son vol choix par choix, au lieu de prendre un exercice dans une liste.
Avant, les demandes des 2026-12-24 et 2026-12-26 avaient remplacé la liste des exercices par la position initiale et le terrain.

**Trois façons de commencer.**

- **Leçon** : la liste des leçons, sans autre choix que l'avion et l'indicatif.
- **Vol au choix** : le vol, le terrain, le contrôleur, la patrouille, la place dans la patrouille, les autres avions, et le reste.
- **Entraînement libre** : tout est tiré au hasard, sauf l'avion et l'indicatif. Le pilote dit aussi quelle place il veut dans une patrouille.

**Seuls les vols qui existent sont proposés.** Chaque choix ne montre que ce qui existe avec les choix qui le précèdent, dans cet ordre : avion, vol, terrain, contrôleur, patrouille, place.
S'il ne reste qu'une valeur, elle est affichée seule, avec la raison.
Le choix du pilote est gardé : il revient quand il existe de nouveau.

| Terrain | Départ | Tour de piste | Arrivée | « Autres avions » |
|---|---|---|---|---|
| **Kobuleti, sans contrôleur** (`auto-information`) | Oui, à toutes les places | Oui, seul | Oui, à toutes les places | Un avion dans le circuit, et ses erreurs à la radio |
| **Kobuleti, avec un contrôleur** (`tour-kobuleti`) | Oui, seul ou leader | Oui, seul | Oui, seul ou leader | La tour fait attendre, ou envoie faire un circuit blanc |
| **Kutaisi, sans contrôleur** (`auto-information-kutaisi`) | Oui, seul ou leader | Oui, seul | Oui, seul ou leader | Un avion dans le circuit, et ses erreurs à la radio |
| **Kutaisi, avec la tour** (`tour-de-piste`) | Oui, à toutes les places | Oui, seul | Oui, à toutes les places | La tour fait attendre, ou envoie faire un circuit blanc |
| **Batumi, sans contrôleur** (`auto-information-batumi`) | Oui, seul ou leader, toujours par un point | Oui, seul | Oui, seul ou leader, toujours par un point | Un avion dans le circuit, et ses erreurs à la radio |
| **Batumi, avec la tour** (`tour-batumi-deux-sens`) | Oui, seul ou leader | Oui, seul | Oui, seul ou leader | La tour fait attendre, ou envoie faire un circuit blanc |
| **Krasnodar, sans contrôleur** (`auto-information-krasnodar`) | Oui, seul ou leader, en 05 droite ou 23 gauche | Oui, seul, en 05 droite ou 23 gauche | Oui, seul ou leader, sur les quatre pistes | Un avion sur sa piste, qui n'est pas toujours celle du pilote, et ses erreurs à la radio |
| **Krasnodar, avec la tour** (`tour-krasnodar`) | Oui, seul ou leader, en 05 droite ou 23 gauche | Oui, seul, en 05 droite ou 23 gauche | Oui, seul ou leader, sur les quatre pistes | La tour fait attendre, ou envoie faire un circuit blanc |
| **Kutaisi, approche ILS** (`approche-ils`) | Non | Non | Approche ILS en 07, seul | Pas d'autre avion |
| **Batumi, approche ILS** (`approche-ils-batumi`) | Non | Non | Approche ILS en 13, seul | Pas d'autre avion |
| **Kobuleti, approche ILS** (`approche-ils-kobuleti`) | Non | Non | Approche ILS en 07, seul | Pas d'autre avion |
| **Kutaisi, approche TACAN** (`approche-tacan`) | Non | Non | Approche TACAN en 07, seul | Pas d'autre avion |
| **Batumi, approche TACAN** (`approche-tacan-batumi`) | Non | Non | Approche TACAN en 13, seul | Pas d'autre avion |
| **Kobuleti, approche TACAN** (`approche-tacan-kobuleti`) | Non | Non | Approche TACAN en 07, seul | Pas d'autre avion |

- **Ce tableau n'est pas écrit dans le code** : `everyKind`, dans `src/scenario/draw.ts`, le déduit des exercices. Un nouvel exercice apparaît donc tout seul.
- **Départ et tour de piste seul** sont le même exercice. Le pilote dit à la radio ce qu'il veut faire : l'accueil le lui rappelle, et l'app accepte les deux.
- **« Au hasard »** est possible pour chaque choix. Si les autres choix ne laissent qu'une valeur, l'accueil dit laquelle.
- **Avant un vol tiré au hasard**, une page dit au pilote ce qu'il va voler : vol, terrain, contrôleur, patrouille, place. Elle ne dit ni la météo ni les autres avions, qu'il découvre en vol. « Tirer un autre vol » en donne un autre.
- **L'aide est à part** : « Découverte », « Entraînement », « Confirmé » et « Examen blanc ». Elle ne change rien à la situation. Voir [Les scénarios](#les-scénarios).
- **Les choix enregistrés avant** se retrouvent : `useChoices` lit une fois les anciens noms (`start`, `field`, `manned`). Un départ de Kobuleti y reste sans contrôleur : l'accueil d'alors n'en avait pas. Un test compare l'exercice d'avant et celui d'après, pour chaque combinaison.
- « Autres avions » avec un contrôleur :
  - « Au hasard » garde les tirages d'avant : 30 % d'attente, et 25 % de circuits blancs pour une patrouille.
  - « Il y a quelqu'un » : la tour fait attendre à chaque vol. À quatre, elle envoie une fois sur deux faire un circuit blanc à la place.
  - « Personne » : la tour ne fait jamais attendre.
  - En arrivée, l'avion dont parle la tour vole et parle vraiment : voir « Un avion est dans le circuit avant une arrivée ».
  - Au départ de Kutaisi ou de Kobuleti, l'autre avion vole et parle : voir « Un avion se pose avant le départ ». « Au hasard » : 3 vols sur 10.
- Un choix qui ne s'applique pas à ce vol reste affiché, avec la raison en une ligne (demande de la VEAF) : « Erreurs des autres avions » et « Par les points de report » avec un contrôleur, par exemple. Le choix du décollage à deux n'apparaît qu'au départ, avec un seul ailier.
- **Une erreur de l'application en vol** : le vol s'arrête, l'erreur va dans la console, et le pilote peut recommencer (`useGuard`).
- **La largeur** : une colonne sur téléphone, deux à partir de 768 px, trois à partir de 1 280 px. L'ordre de lecture et de tabulation reste le même : la façon de commencer, l'avion et l'aide, puis le vol, puis sa présentation. Pour une leçon, la liste des leçons remplace le vol et l'aide. « Commencer » reste collé au bas de la fenêtre, sur téléphone aussi : il se voit sans défiler, quels que soient les choix affichés.

### Le tour de piste avec la tour, en A-10C : ce qui est décidé

- **Même vol qu'à Kobuleti** : mêmes vitesses, mêmes volets, mêmes choix à chaque étape. L'étape « Après le décollage » s'ajoute, pour rentrer le train et les volets. La descente commence en finale, sur une pente de 3°.
- **Écartement** : 3 NM, comme à Kobuleti. C'est une valeur à valider. Avec les 0,8 NM d'un avion léger, l'A-10C finit son dernier virage trop près de la piste et trop haut.
- **Hauteur du circuit** : 1 000 ft au-dessus du terrain. Elle vient du terrain, pas de la fiche de l'avion.
- **Phraséologie** : celle du manuel de la DGAC, inchangée. Seul l'indicatif change : « Archer, piste 07, autorisé atterrissage ».
  Pour décoller et pour atterrir, le pilote ne dit jamais « autorisé » : ce mot est réservé au contrôleur (manuel de la DGAC, règle confirmée par la VEAF). Il le dit pour collationner une approche ILS : le manuel l'écrit ainsi. Chaque fiche où la tour le dit le rappelle, avec les mots à dire à la place.
- La tour peut finir l'autorisation d'atterrir alors que l'avion a déjà passé le seuil : elle compte, si le pilote a appelé à temps.
- **Du parking au parking** (demande de la VEAF) : l'exercice commence par un premier contact, et finit quand l'avion est revenu à sa place.
- **Roulage** : le même tracé simplifié qu'à Kobuleti. Ce ne sont pas les vrais taxiways de Kutaisi.

| Moment | Qui | Phrase | Source : manuel de la DGAC |
|---|---|---|---|
| Parking | pilote | « Kutaisi, Archer, bonjour. » | p. 45 |
| | tour | « Archer, Kutaisi, bonjour. » | p. 45 |
| | pilote | « (Kutaisi,) Archer, un A-10 au parking, pour un tour de piste, demande roulage. » | p. 44 et 45, adapté |
| | tour | « Archer, piste en service 07, vent 070 degrés 8 nœuds, QNH 1013, roulez point d'attente piste 07, rappelez prêt. » | p. 44, 45 et 148, adapté |
| | pilote | « Je roule point d'attente piste 07, QNH 1013, je rappelle prêt, Archer. » | p. 34, 44 et 45, adapté |
| Piste dégagée | pilote | « Kutaisi, Archer, piste dégagée. » | p. 160 et 169, dans l'ordre des blocs |
| | tour | « Archer, roulez parking. » | p. 44 et 160 |
| | pilote | « Je roule parking, Archer. » | p. 160, adapté |
| Au parking | pilote | « Kutaisi, Archer, au parking, pour couper et quitter. » | VEAF |
| | tour | « Archer, vous pouvez couper et quitter la fréquence, au revoir. » | VEAF |
| | pilote | « Je quitte la fréquence, Archer, au revoir. » | VEAF |

**Le numéro pour l'atterrissage** (demande d'un pilote, acceptée par la VEAF).

- La tour le donne toujours, même à un avion seul, dans sa réponse au vent arrière : « Archer, numéro 1, rappelez base main gauche piste 07. »
- Le pilote le répète : « Numéro 1, je rappelle base main gauche piste 07, Archer. » L'oublier ou se tromper est une erreur expliquée.
- Le numéro compte les avions vraiment présents. Si l'autre avion ne s'est pas encore posé, la tour dit « numéro 2, suivez un F-16 ». Elle le dit une seule fois : la réponse en base n'a pas de numéro, comme dans le manuel de la DGAC.
- L'ordre des mots vient de ce manuel (p. 151 : « numéro 3, suivez un Cessna 172, en base, rappelez base main droite piste 33 droite »). « Numéro 1 » pour un avion seul n'y est pas : c'est à valider.
- **Au break**, « numéro 1 » vaut pour toute la patrouille, à l'initial. Ses ailiers n'ont pas de numéro. Après le break, chaque avion compte : derrière deux avions en vent arrière, le suivant est « numéro 3 ». L'exercice n'a pas encore ce cas : seules les fiches le disent. Cette pratique peut changer selon l'armée : c'est à valider.
- À l'initial, l'autre avion s'est toujours déjà posé. C'est mesuré sur 576 arrivées, avec les six avions, à Kutaisi et à Kobuleti.
- Dans les données, `turn` marque les deux phrases de la tour. Le moteur garde la bonne (`wrongTurn`, dans `tower.ts`).

**« Train sorti, verrouillé »** est accepté en base, en finale et au dernier virage après un break.

- L'app ne le dit jamais d'elle-même et ne le demande pas. Une fiche l'explique.
- C'est la phrase des militaires français : l'instruction n° 1950 de la DIRCAM (4 juin 2021, p. 88) écrit « dernier virage (ou base ou finale) piste (nombre) train sorti verrouillé ». Elle ne donne pas la longue finale : là, c'est adapté. Le manuel de la DGAC (p. 253) a seulement « vérifiez train sorti et verrouillé », pour une panne.

- **Un ou deux messages** : le pilote peut demander à rouler dès son premier appel. La tour répond alors aux deux à la fois. Le manuel ne montre que la version en deux messages : à valider.
- **Collationnement** : la piste et le QNH sont obligatoires (p. 34). Les oublier, ou se tromper de piste ou de QNH, est une faute expliquée. « Je rappelle prêt » est facultatif.
- **Le vent** n'est pas dans la liste de la page 34. Le répéter n'est pas une faute, mais c'est inutile : l'étiquette passe, et l'app le dit. La même règle vaut pour l'autorisation d'atterrir.
- **La météo vient de la tour** : l'app ne l'affiche pas avant, ni dans la présentation, ni sur la carte. Une fois la phrase de la tour finie, la piste, le vent et le QNH restent affichés.
- **En examen**, la météo de la tour ne s'affiche jamais : à valider.
- **Sans autorisation**, l'avion ne quitte pas sa place : au bout d'un moment, l'exercice s'arrête, au parking comme à la sortie de la piste.
- **« Airborne »** se dit aussi avec la tour, après chaque envol, comme à Kobuleti.

### Le départ et l'arrivée avec la tour : ce qui est décidé

Demande de la VEAF, qui a validé les phrases le 2026-12-25.

**Trois règles de la VEAF pour les terrains contrôlés**
- **On appelle « Kutaisi », jamais « Kutaisi Tour ».** De même pour Kobuleti et son contrôleur. « La tour » reste le mot des explications.
- **Le vol finit au parking** : le pilote demande à couper et à quitter, attend la réponse, puis la répète. « Au revoir » est facultatif. En patrouille, le leader le dit une fois, quand tout le monde est arrêté. L'événement est `flightParked`. Le roulage jusque-là passe dix fois plus vite, tout seul.
- **La tour dit « roulez parking » et « roulez point d'attente »**, sans petit mot : c'est la phrase du manuel de la DGAC (p. 44 et 160). Le pilote peut répondre « je roule au parking » ou « je roule au point d'attente », sans remarque. Ces phrases sont dans la liste des phrases (`also`). Les étiquettes gardent la forme officielle.

Le pilote est seul. Pour une patrouille, voir « La patrouille avec la tour ».

| Moment | Qui | Phrase | Source : manuel de la DGAC |
|---|---|---|---|
| Parking | pilote | « Archer, un A-10 au parking, pour une sortie par OQIZO, demande roulage. » | p. 45, adapté |
| Point d'attente | tour | « Archer, après décollage, sortie par OQIZO, 1 500 pieds maximum. » | à valider |
| | pilote | « Sortie par OQIZO, 1 500 pieds maximum, Archer. » | p. 34 |
| Envol | pilote | « Archer, airborne. » | usage de la VEAF |
| | tour | « Archer, rappelez OQIZO. » | p. 149 et 179, adapté |
| Sortie | pilote | « Kutaisi, Archer, OQIZO. » | VEAF |
| | tour | « Archer, vous pouvez quitter la fréquence, au revoir. » | p. 225, adapté |
| | pilote | « Je quitte la fréquence, Archer, au revoir. » | p. 228, adapté |
| Avant la zone | pilote | « Kutaisi, Archer, bonjour. » | p. 149 |
| | tour | « Archer, bonjour, j'écoute. » | p. 149 |
| | pilote | « Archer, un A-10 au nord-est, à 4 minutes de vos installations, 1 500 pieds, pour un atterrissage. » | p. 149, adapté |
| | tour | « Archer, piste en service 07, vent 070 degrés 8 nœuds, QNH 1013, rappelez OQIZO. » | p. 148 et 149, adapté |
| Au point | pilote | « Kutaisi, Archer, OQIZO. » | p. 149 |
| | tour | « Archer, entrez vent arrière main gauche piste 07, rappelez vent arrière. » | p. 149 |
| Parfois | tour | « Archer, attendez à vue verticale OQIZO, je vous rappelle. » | p. 148 et 226 |

- **Une arrivée dit une seule fois d'où elle vient** (demande de la VEAF) : la position donne déjà la direction, donc la demande finit par « pour un atterrissage » ou « pour un break ».
  - Ajouter le point ou la direction, « par OQIZO » ou « par le nord », reste juste : une précision vraie n'est jamais une faute.
  - Le point où rappeler ne dépend pas du point ou de la direction que dit le pilote : la tour donne celui du vol. Il dépend de l'intention, atterrissage ou break.
  - Au départ, « pour une sortie par OQIZO » dit où l'on veut aller. C'est facultatif (règle de la VEAF ; le manuel de la DGAC, p. 45, donne la destination dans la même demande).
  - Sans sortie dans la demande, la tour comprend un départ. Elle donne le point du vol au point d'attente, comme aux autres.
  - Pour un tour de piste, l'intention reste nécessaire. L'app ne peut pas deviner qu'elle manque : le message lance alors un départ. La consigne et la fiche le disent.
  - Dans les données, c'est `without` : ce qu'annonce un message sans ses choix.
- **Tout se confirme** : chaque instruction attend la réponse du pilote, avec son indicatif. « Je rappelle OQIZO, Archer » et « Archer, je rappelle OQIZO » passent toutes les deux.
- **Sans réponse**, la tour répète une fois, et l'oubli compte comme une faute. Pendant la répétition, aucun écran d'erreur ne s'ouvre, et le pilote retrouve ensuite ses 12 secondes. Après un second silence, l'app explique la faute, qui ne compte pas une deuxième fois. La règle vaut pour tout l'exercice, tour de piste compris.
- **Quitter la fréquence est une demande** : le pilote attend l'accord de la tour.
- **Le premier appel** se fait à 16 NM du terrain. La durée dépend de la direction : les textes ne la donnent pas. L'AIP demande 5 minutes au moins : la VEAF préfère un vol plus court. À 13 NM, le premier échange et l'appel au point ne tenaient pas tous les deux.
- **L'appel au point se fait environ une minute avant** (demande de la VEAF). Tout l'échange tient alors avant la limite de la zone, même si la tour répète une fois. Le message est accepté un peu plus tôt, dès que l'avion ralentit. Les fiches et l'explication de « trop tard » disent la même chose.
- **Sans autorisation**, l'avion n'entre pas dans la zone. Il tourne dehors, puis l'exercice s'arrête.
- **Le 360 devant la zone** a toujours une raison, que l'écran donne en une ligne, sauf en examen : le pilote n'est pas encore autorisé à entrer, ou la tour le fait attendre.
  - Sans appel, il commence environ 10 secondes avant le point, 46 à 48 secondes après le moment prévu pour l'appel : c'est le dernier moment pour tourner sans entrer dans la zone.
  - Si le pilote est en train de dire l'appel qui lui donne l'autorisation, l'avion continue tout droit : la tour répond avant la limite.
  - Dès que la tour l'autorise, l'avion quitte son tour et part vers le vent arrière.
- **Quand la tour fait attendre**, un autre avion est dans le circuit, et il parle à la tour. Voir « Un avion est dans le circuit avant une arrivée ».
- **Le point ou la direction** : le pilote peut demander « par OQIZO » ou « par le nord ». La tour répond toujours avec le nom du point, et le pilote le répète (règle donnée par la VEAF, sans document publié). Une direction est vague ; un point est précis, et il est sur la carte.
  - **Un point qui a le nom d'un point cardinal** se dit avec l'alphabet radio (décision de la VEAF du 2027-01-01) : « November » pour North, « Sierra » pour South, « Echo » pour East, « Whiskey » pour West, « November Echo » pour North-East. La règle est la même à Batumi, à Krasnodar et à Kobuleti. Elle remplace « au point Nord », qui ressemblait trop à une direction.
  - **Une direction reste une direction** : « par le nord », « à 10 NM au nord ». Dans les données, `radio` donne le nom dit, et `name` celui de la carte. Un test vérifie la règle sur tous les terrains.
  - Répéter « par le nord » est une erreur expliquée, pas une faute grave. Ensuite, tout le monde emploie le nom du point, jusqu'à l'appel au point.
  - « On sort par OQIZO » est juste aussi.
- **Les points** : OQIZO, UMZEL et ZINDE. GOLTI et KRESA demandent des points intermédiaires : ils ne sont pas dans l'exercice.
- **Un contrôleur en service à Kobuleti** : le pilote l'appelle comme à Kutaisi, « Kobuleti, Archer, bonjour. » (demande de la VEAF). Le contrôleur répond, et le pilote donne ensuite ses avions, sa position, son altitude et son intention.
  - Dire tout de suite ses avions, sa position, la distance ou l'altitude n'est pas une faute, si c'est vrai.
  - « Je rappelle au point d'entrée Sierra » est refusé : c'est le contrôleur qui donne le point où rappeler.
  - Dans les données, une étiquette de `extra` avec `block` peut contenir {from} et {minutes} : elle est jugée comme les autres, et la liste propose aussi une direction fausse.
  - **Les minutes proposées sont toujours justes** (demande de la VEAF du 2026-12-28), dans tous les exercices. Les estimer de tête est difficile, et ce n'est pas le sujet : une fausse durée était un piège.
  - Sans contrôleur, rien ne change : un seul message, avec la position et le point d'entrée.

### Le départ et l'arrivée avec la tour : comment c'est fait

Ces choix restent à valider.

- **Un seul exercice** : `tour-de-piste` contient le tour de piste, le départ et l'arrivée. Le pilote choisit entre le tour de piste et la sortie dans sa demande de roulage.
- **Le point du vol** (`gate`) : tiré au hasard au départ. En arrivée pour un break, il dépend de la direction : OQIZO au nord et à l'est, UMZEL à l'ouest, ZINDE au sud. L'avion part du côté de son point, à 40° au plus de la direction choisie.
- **Le point pour un atterrissage** (`downwindGate`) : la tour donne le point du même côté de la piste qui est le plus proche du début du vent arrière. C'est un choix de la VEAF : l'avion contourne la zone par l'extérieur, au lieu de longer tout le circuit puis de faire demi-tour.
  - À Kutaisi : UMZEL en 25 et OQIZO en 07, pour qui vient du nord, de l'est ou de l'ouest. ZINDE sert aux deux pistes.
  - À Kobuleti en 25 : Sierra pour qui vient de l'est, Black Sea pour qui vient du nord. En 07 : Echo pour qui vient du sud, November Echo pour qui vient de l'ouest.
  - Sur la carte VAC, ces points sont des sorties quand cette piste est en service. La tour n'y envoie donc personne quand un avion sort par là. Aucun avion de l'exercice ne le fait.
  - Sur la carte, le nom d'un point s'écrit dessous, sinon au-dessus ou à côté : l'échelle cachait celui du point Sierra.
  - L'attente éventuelle est à ce point. Aucune donnée ne le nomme : l'app le trouve d'après la carte et la piste.
  - L'avion arrive au point par l'extérieur, sur les derniers 1 500 m. Sans cette marge, son virage coupait le coin de la zone.
- **Le côté du circuit** : la tour donne le circuit du côté du point, pour que l'avion ne coupe pas l'axe. En 07, c'est « main gauche » par OQIZO et UMZEL, « main droite » par ZINDE. En 25, c'est l'inverse. Au départ, le tour de piste est toujours main gauche.
- **Le vent** (décision de la VEAF du 2026-12-25) : tiré au hasard à chaque vol, comme à Kobuleti. Une piste sur deux, puis un vent à 40° au plus de l'axe, de 5 à 15 kt.
  - La tour le donne par dizaines de degrés. Chaque direction et chaque force a son propre son, et l'app les met bout à bout.
  - **Le QNH** (demande de la VEAF) : tiré au hasard à chaque vol, de 1005 à 1025, à Kutaisi comme à Kobuleti. Les leçons gardent 1013.
    - Parmi les réponses, il y a toujours un QNH faux d'un seul chiffre, à 10 hPa du vrai. L'app explique l'erreur. Oublier le QNH reste une erreur expliquée aussi.
    - Le QNH est noté dans le vol (`qnhHpa`). Un vol sans cette note a 1013.
    - Chaque valeur est un petit son, par voix.
  - À Kobuleti avec un contrôleur, c'est le point d'entrée ou de sortie qui donne la piste, et le vent reste fixe : 070° ou 250°, 8 kt.
  - Avant le message de la tour, rien ne donne la piste : ni le vent, ni le circuit, ni le cadrage de la carte. Au sol, la carte laisse la même place des deux côtés de la piste.
- **L'entrée** : l'avion rejoint le début du vent arrière à 1 500 ft, au coin du vent traversier, puis il descend. Il prend le chemin le plus court dans la zone, toujours à l'extérieur du circuit.
  - L'app vole d'avance plusieurs chemins, vent compris (`toDownwind`). Elle garde le plus court qui finit le virage à 300 m au plus du bon endroit.
  - À Kobuleti, le vent arrière passe à 300 m du bord de la zone : le chemin par l'extérieur du circuit sort donc de la zone.
- **L'attente** : environ 3 arrivées sur 10. L'avion fait un tour complet à 45° d'inclinaison, juste avant le point, pour rester hors de la zone. La tour rappelle dès que l'autre avion ne gêne plus (voir « Un avion est dans le circuit avant une arrivée »). Avec du vent arrière, le tour commence plus tôt, car il prend plus de place au sol.
- **Kobuleti** : `tour-kobuleti` a pour `base` l'exercice de Kutaisi, et ne donne que ce qui change. Pour un break, chaque point mène à la piste de la carte VAC.
  - **Au départ**, le point de sortie donne la piste, comme sur la carte : November Echo et Echo en 07, Black Sea et Sierra en 25. C'est l'inverse des entrées. `way` sépare les deux dans les données, comme à Krasnodar.
  - Un pilote qui ne demande aucun point, ou qui fait un tour de piste, a la piste du point tiré pour son vol.
  - L'avion qui décolle juste avant une arrivée part de la piste où le pilote se pose, et sort par un autre point que le sien. Avant, il décollait toujours de la 07, donc face à un pilote en 25.
  - `tests/kobuleti-tower.test.ts` vole les quatre sorties et le tour de piste avec les six avions, seul, à deux et à quatre, dans les deux modes.
- **Mesuré** sur 546 vols simulés en 07 et à Kobuleti, avec un message oublié à chaque endroit possible : tous finissent. À Kutaisi, 160 vols tirés au hasard dans les deux sens finissent aussi, avec un pilote lent ou qui se tait.

| Vol sans faute | Durée |
|---|---|
| Départ de Kutaisi | 5 min 50 s à 6 min 40 s |
| Arrivée à Kutaisi, sans attente | 8 min 45 s à 11 min |
| Arrivée à Kutaisi, avec attente | 10 min 5 s à 12 min 15 s |
| Arrivée à Kobuleti, contrôleur en service | 10 min 5 s à 12 min 30 s |

| Message | Temps laissé |
|---|---|
| « Airborne » | 26 s |
| Au point de sortie | 40 s, dès 5 secondes avant le point |
| Premier appel, puis demande d'arrivée | 45 s chacun |
| Au point d'entrée | 60 s, une minute avant le point |
| Vent arrière, après l'entrée | 24 à 39 s |
| Réponse à la piste, au vent et au QNH | 20 s |
| Autres réponses à la tour | 12 s, puis 12 s de plus après la répétition |

**La tour a dit « rappelez X » : dire X au bon moment suffit** (règle de la VEAF). L'indicatif reste obligatoire.

- Au point de sortie : « Kutaisi, Archer, OQIZO. » « Pour quitter la fréquence » est un raccourci, juste aussi. « Je quitte la fréquence » reste une faute, car la tour n'a pas encore donné son accord.
- « Rappelez prêt » : « Kutaisi, Archer, prêt au départ. » suffit. Le point d'attente est facultatif, mais l'app le dit toujours.
- « Rappelez vent arrière », « base », « finale » ou « initial » : la position suffit, sans le côté ni la piste, que l'app dit toujours. Dire un mauvais côté ou une mauvaise piste reste une erreur.
- Le dernier virage et le point d'entrée ne demandaient déjà rien de plus.
- L'appel au parking ne répond pas à un « rappelez » : « pour couper et quitter » y reste obligatoire.

**L'appel n'a pas le même moment en entrée et en sortie** (règle de la VEAF).

- **En entrée**, on appelle une minute avant le point : il faut l'accord de la tour avant d'entrer dans la zone.
- **En sortie**, on appelle sur le point. On sort de toute façon : il n'y a pas de réponse à attendre avant de passer.
- La même règle vaut sans contrôleur, au point de sortie comme à la limite de la zone.
- L'app accepte l'appel de 5 secondes avant le point à 35 secondes après. Ces deux délais sont à valider. Plus tôt, c'est « trop tôt », et l'explication donne la raison. Pas à pas et en leçon, le vol s'arrête 5 secondes avant le point, ou à la limite de la zone.

Si quelqu'un parle à la fin du délai, le pilote garde ses 5 secondes pour commencer. Le vol continue ensuite jusqu'à la limite de la zone, même si tout est déjà dit.

### Un avion se pose avant le départ

À Kutaisi et à Kobuleti, un autre avion se pose parfois pendant que le pilote est au point d'attente.
La VEAF a choisi les phrases, d'après le manuel de phraséologie de la DGAC, p. 54, 57 et 58.

1. L'autre avion : « Kutaisi, Bengal, finale piste 25. » La tour l'autorise à atterrir, et il répète.
2. La tour : « Archer, maintenez avant point d'attente, F-15E en finale, rappelez en vue. »
3. Le pilote : « Je maintiens, pas visuel sur le F-15E, Archer. », puis, quand il le voit : « Kutaisi, Archer, F-15E en vue. » S'il le voit déjà : « Je maintiens, F-15E en vue, Archer. »
4. La tour : « Archer, derrière F-15E en finale, alignez-vous et attendez piste 25 derrière. »
5. Le pilote : « Je m'aligne et j'attends piste 25, derrière F-15E en finale, Archer. »
6. Une fois la piste dégagée, la tour autorise le décollage.

- **La condition est obligatoire** dans le collationnement. L'ordre est libre, et la phrase du manuel, avec « derrière » deux fois, est juste aussi.
- **Répondre sans voir l'avion** (demande de la VEAF du 2026-12-27) : la réponse à la tour est juste avec « je maintiens » et l'indicatif.
  - Le pilote peut ajouter « F-15E en vue », « pas visuel sur le F-15E » (manuel de la DGAC, p. 212 et 213) ou « je rappelle en vue ». Deux de ces phrases ensemble sont une faute.
  - Le pilote qui n'a pas dit « en vue » appelle la tour dès qu'il voit l'avion : « Kutaisi, Archer, F-15E en vue. » La tour donne alors l'alignement derrière lui. L'appel est possible tant que l'avion n'est pas passé.
  - Sans cet appel, la tour attend que la piste soit dégagée, puis le départ est celui d'un pilote sans autre avion. C'est un oubli au bilan, sans écran d'erreur.
- **Le pilote sait quand l'avion est visible** : une ligne donne sa distance et dit s'il peut le voir. La limite est de 2 NM (décision de la VEAF du 2026-12-27) : la tour en parle quand il est entre 1 et 3 NM du pilote. En examen, rien n'est affiché. La phrase donnée par l'app suit la même règle : « pas visuel » au-delà de cette distance, « en vue » en deçà. Au pas à pas et en leçon, l'app demande l'appel « en vue » quand l'avion est visible.
- **L'autre avion est encore en base** quand le pilote est prêt (phrase validée par la VEAF le 2026-12-27, manuel de la DGAC, p. 54, adaptée). La tour dit : « Archer, maintenez avant point d'attente, F-15E en base. »
  - Le pilote répond comme pour la finale : « Je maintiens, Archer. » suffit. « Pas visuel sur le F-15E », « F-15E en vue » et « je rappelle en vue » sont justes aussi.
  - Quand l'avion est en finale, la tour reprend : « F-15E en finale, rappelez en vue. » Si le pilote l'a déjà en vue, elle ne le redemande pas et donne directement l'alignement.
  - La tour ne parle pas de la base si le dernier virage commence dans moins de 20 secondes : elle attend la finale. Ces 20 secondes sont un choix de l'app, à valider. Dans ce cas, le pilote attend de 15 à 27 secondes.
  - Quand le pilote a fini de répondre à la tour, l'autre avion a quitté sa vent arrière depuis 49 secondes au moins. Le cas d'un avion encore en vent arrière ne se présente donc pas.
  - Au pas à pas, la finale arrive 10 secondes après l'appel du pilote : la tour ne parle que d'elle. En leçon aussi, pour que les messages soient toujours les mêmes.
- **S'aligner avant le passage de l'avion** est la faute la plus grave de l'étape, au pas à pas. En temps réel, l'avion du pilote attend tout seul.
- **En patrouille**, la condition vaut pour tous : les ailiers s'alignent après le leader. Le « run up » et « prêt au départ » ne changent pas. La tour attend que la piste soit dégagée pour autoriser le décollage.
- **L'autre avion vole vraiment**, dès la première seconde : il est dans le circuit quand l'exercice commence, juste après son décollage ou en vent arrière. Il se pose, dégage la piste et roule au parking. Son type est celui de sa patrouille.
- **On l'entend à chaque branche** : parfois « airborne », puis vent arrière pendant que le pilote est au parking ou commence à rouler, base pendant le roulage, finale au point d'attente. La tour lui répond, et il collationne. Ce sont les phrases du tour de piste.
- **Il ne coupe personne** : ni un échange avec la tour, ni l'appel des ailiers. Il laisse 3 secondes de silence après un message. En temps réel, un pilote qui hésite plus de 8 secondes avant d'appeler lui laisse la fréquence.
- **Il vit sa vie** (décision de la VEAF) : c'est le pilote qui s'adapte, et la tour.
  - Tout son vol est connu à la première seconde : le circuit normal, l'atterrissage, puis le parking. Il ne ralentit pas, n'allonge pas et n'attend pas le pilote.
  - Sa place au début est calculée pour que la rencontre soit probable. L'app compte le roulage, et 45 secondes de radio en temps réel. Un pilote ordinaire est alors au point d'attente 10 secondes avant la finale de l'autre avion.
  - Au pas à pas, le temps ne passe pas pendant que le pilote réfléchit : la rencontre a toujours lieu.
  - Quand le pilote le plus rapide est prêt, l'autre avion est déjà près de sa base, et il sera en finale avant que le pilote ait décollé. La tour ne laisse donc jamais partir le pilote devant lui. Elle attend sa finale, moins d'une minute.
- **Un pilote beaucoup trop lent** trouve l'avion déjà posé. La tour attend alors que la piste soit dégagée, puis le départ est celui d'un pilote sans autre avion.
- Ces durées sont des choix de l'exercice, à valider.
- **Les données** : `landsFirst` dans l'exercice donne la part des vols, les types et les étapes qui en remplacent d'autres. Une ligne de la tour avec `comes` attend qu'il soit en finale et qu'il l'ait dit. Avec `whileComes`, elle est dite tant qu'il n'est pas passé ; après, `ifPassed` donne l'étape qui suit. `unlessSaid` retire un message que le pilote a déjà dit. `seenNm` est la distance où le pilote voit l'avion. `calls` nomme les étapes qui ont ses phrases dans le circuit. Le code est dans `src/exercise/lander.ts`. `onceClear` fait attendre la tour jusqu'à ce que la piste soit dégagée. Les événements `firstPassed` et `firstClear` parlent de lui.
- **Vérifié** avec six types d'avion, sur les deux pistes, seul ou en patrouille, avec un pilote rapide ou lent : tous les vols finissent, et chaque position annoncée est celle de la carte (`tests/behind.test.ts`).
- **La leçon** « S'aligner derrière un avion » explique la condition, et pourquoi la tour dit « derrière » deux fois. Les autres leçons gardent leur vol sans autre avion.

### La patrouille avec la tour

À Kutaisi, le pilote peut mener deux ou quatre avions à l'arrivée, pour un break.
À deux, il peut aussi demander « un atterrissage » : les deux avions restent ensemble, avec les messages d'un avion seul, en « on ». À quatre, il faut un break.
Il peut aussi mener deux ou quatre avions au départ, du parking à la sortie de la zone.
Les décisions viennent de la VEAF.
Ce qui n'a pas de source publiée est marqué `toValidate` dans les données.

**Au départ : qui parle, et sur quelle fréquence.**

| Quand | Fréquence | Ce qui se dit |
|---|---|---|
| Au parking, d'abord | patrouille, puis tour | « Flight, on s'annonce. », puis « Archer 2. », « Archer 3. », « Archer 4. » |
| Au parking | tour | « Archer, quatre A-10 au parking, pour une sortie par OQIZO, demande roulage. » |
| Au point d'attente | tour | « Kutaisi, Archer, point d'attente piste 07. » La tour donne la sortie et l'altitude maximale |
| Ensuite | tour | « Archer, alignez-vous et attendez piste 07. » |
| Sur la piste | patrouille | le dernier : « 4, aligné. », puis le run-up des jets |
| Tout le monde est prêt | tour | « Kutaisi, Archer, prêt au départ. » |
| Décollage | tour | « Archer, piste 07, autorisé décollage, vent… » / « Piste 07, on décolle, Archer. » |
| Le dernier a décollé | patrouille, puis tour | « 4, airborne. », puis « Kutaisi, Archer, airborne. » |
| Au point de sortie | tour | comme un avion seul, en « on » |

- **L'alignement vient avant l'autorisation de décoller** : une patrouille de quatre reste 85 à 89 secondes sur la piste, entre les deux.
- **Sans autorisation**, l'exercice s'arrête et personne ne bouge.
- **Une patrouille ne fait pas de tour de piste** avec la tour : au départ, elle demande toujours une sortie.
- **La leçon** « Le départ en patrouille avec la tour » a une fiche pour chaque message nouveau.

**À l'arrivée : qui parle, et sur quelle fréquence.**

| Quand | Fréquence | Ce qui se dit |
|---|---|---|
| Premier appel | tour | « Archer, quatre A-10 au nord-est, 1 500 pieds, pour un break. » |
| Au point | tour | la tour : « Archer, rappelez initial piste 07, break main gauche. » |
| À l'initial | tour | la tour : « Archer, numéro 1, autorisé break main gauche, rappelez dernier virage. » |
| Au break | tour | chacun : « Archer leader, break. », « Archer 2, break. » La tour ne répond pas |
| Dernier virage du leader | tour | le leader, pour son avion seul : « Kutaisi, Archer leader, dernier virage. » La tour, pour toute la patrouille : « Archer, piste 07, autorisé atterrissage, vent… » |
| Dernier virage des ailiers | tour | chacun : « Archer 2, dernier virage. » La tour ne répond pas |
| Sortie de piste | patrouille | « Leader, sorti. », puis « 2, sorti. », « 3, sorti. » et « 4, sorti. » |
| Tout le monde est sorti | tour | le leader : « Kutaisi, Archer, piste dégagée. » |
| Tout le monde est au parking | tour | le leader : « Kutaisi, Archer, au parking, pour couper et quitter. » |

- **Après le break, chacun parle pour lui**, le leader aussi (règle de la VEAF) : « Archer leader ». « Archer » seul y est une erreur. Ce qui vaut pour toute la patrouille garde « Archer » : l'autorisation d'atterrir, son collationnement et « piste dégagée ». Un « Archer leader » dans ce collationnement n'est qu'une remarque.
- La même règle vaut pour une réponse à un autre avion : « Négatif Bengal, Archer leader sur la piste. »
- **Le côté du break** est celui du circuit que la tour donne.
- **L'initial est à 4 NM du seuil** (`initialNm`), pas à 3 : à 350 kt, l'échange avec la tour ne tient pas dans 3 NM.
- **« Initial 07 » et « Initial 25 » sont sur la carte**, avec le même symbole et le même nom aux deux terrains, mais pas la même source.
  - À Kobuleti, ils viennent de la carte VAC, et tous les vols les voient, comme sur la carte.
  - À Kutaisi, aucun document ne les publie : c'est une décision de la VEAF. L'app calcule leur place avec `initialNm`, et le dit sous la carte. Seules les patrouilles à l'arrivée les voient, car elles seules peuvent faire un break.
  - Les deux s'affichent toujours ensemble, donc ils ne donnent pas la piste en service. Quand un nom ne tient pas sous son point, il se place plus loin de la piste, à côté ou au-dessus.
- **L'altitude de l'initial** ne dépasse pas celle des arrivées du terrain (`transitMaxFt`) : 1 500 ft MSL à Kutaisi.
- **La vitesse** reste celle de l'arrivée jusqu'au break. L'appel au point s'ouvre un peu plus tôt pour un avion rapide, qui a ainsi autant de temps pour parler.
- **Un virage de plus de 90° vers l'axe** se fait en deux fois, avec une branche qui coupe l'axe : OQIZO vers la 07, par exemple.
- **Sans autorisation au seuil**, la tour envoie la patrouille faire un circuit blanc, puis l'initial recommence (`needsClearance.instead`). La deuxième fois, l'exercice s'arrête.
- **Sans autorisation d'atterrir**, l'exercice s'arrête à 200 ft, comme pour un avion seul.
- **La tour fait attendre la patrouille au point** environ 3 fois sur 10, comme un avion seul. Elle tourne hors de la zone, à la vitesse de l'arrivée : l'inclinaison va jusqu'à 68° pour le F/A-18C.
- **La place est prise à l'initial** environ 1 fois sur 4, quand la tour ne l'a pas déjà fait attendre (`taken`). Elle dit « Archer, circuit blanc, rappelez initial piste 07. », une seule fois par vol.
- **Un ailier qui remet les gaz** l'annonce lui-même, puis il est seul avec la tour : il dit les messages d'un avion seul, et la tour lui répond, jusqu'à sa propre autorisation d'atterrir. Le leader ne dit rien pour lui.
- **Un ailier ne coupe pas l'échange du leader avec la tour.** Il attend la fin du collationnement, ou la fin de son délai. Il attend aussi quand le leader n'a pas encore appelé, mais peut encore le faire.
- **Un ailier qui a déjà fini son virage** quand la fréquence se libère dit « Archer 2, finale. » (`lateTurn`).
- **À Kobuleti avec un contrôleur**, l'arrivée est la même, à deux et à quatre. Deux choses changent :
  - L'initial est celui de la carte VAC, plus près du seuil qu'à Kutaisi. Il reste 24 à 36 secondes jusqu'au break, selon l'avion.
  - L'appel à l'initial est donc accepté 15 secondes plus tôt, comme à Kutaisi. Si l'échange n'est pas fini au break, la tour envoie la patrouille faire un circuit blanc.
- **Mesuré** avec les cinq avions, à deux et à quatre, à Kutaisi et à Kobuleti : tous les vols finissent, sans faute et sans dépasser une limite de l'avion.
  - Après le break, deux avions à moins de 400 ft d'écart restent à plus de 1 400 m l'un de l'autre.
  - Un avion qui arrête sa montée dépasse l'altitude demandée de 50 ft, et un ailier qui se rassemble de 100 ft. C'était déjà le cas en auto-information.
- **Les étapes** du leader ont leurs propres textes, en « on ». `flights.instead` les met à la place de celles d'un avion seul. `reachable` sépare les deux : seules les phrases qu'on peut entendre ont un son.

### Un avion est dans le circuit avant une arrivée

Quand la tour fait attendre (`waits`) ou envoie faire un circuit blanc (`taken`), un autre avion en est la raison.
C'est le même mécanisme que l'avion qui se pose avant un départ (`lander.ts`), et la tour le voit par `tower.ts`.
Les durées sont des choix de l'app, à valider.

- **Attente au point** : l'avion décolle au moins 110 secondes avant « attendez », dans le vol simulé. Il est donc en l'air quand la tour parle de lui, même si le pilote appelle un peu plus tôt. Souvent, il a déjà décollé quand l'exercice commence.
- **Il ne s'adapte pas au pilote**, comme au départ : il vole le circuit normal, sans allonger son vent arrière.
- Quand il décolle, il part d'où il faut. Selon le temps qu'il reste, il commence au parking, au roulage ou en montée.
- Il annonce « prêt au départ », « airborne », puis chaque branche. La tour lui répond, et il collationne. Tout est dans le journal radio, dans les trois modes.
- **La tour ne fait attendre le pilote que si l'autre avion le gêne vraiment** (demande de la VEAF).
  - Elle compare deux heures : celle où l'autre avion aura dégagé la piste, et celle où elle devra autoriser le pilote à atterrir s'il entre maintenant. Les deux viennent de vols simulés (`isInTheWay`).
  - Il faut 50 secondes entre les deux. Pour une patrouille qui vient faire un break, la piste doit être libre au plus tard 50 secondes après l'autorisation du break : l'autre avion est alors en courte finale, sous la patrouille.
  - Quand la tour le fait attendre (`waits`), l'app place l'autre avion pour que le conflit soit réel : le pilote qui entrerait aussitôt trouverait la piste prise, ou libre depuis moins de 50 secondes. Il y a alors toujours de la place après une minute.
  - La tour laisse entrer le pilote dès que l'autre avion ne gêne plus (`onceRoom`), mais jamais au milieu d'un échange avec lui. L'autre avion est alors souvent encore en vent arrière.
  - Si l'autre avion ne gêne plus quand le pilote appelle, la tour dit le message habituel (`whileThere`). C'est le cas d'un pilote en retard. C'est aussi le cas d'une patrouille qui annonce un atterrissage, et qui arrive plus tard au point.
  - Pour entrer, il n'y a pas de numéro : « entrez vent arrière » suffit, car la place est libre. Le numéro vient avec la réponse au vent arrière : voir « Le numéro pour l'atterrissage ».
  - Mesuré sur 864 arrivées en temps réel, avec les six avions, seul, à deux et à quatre, avec 0, 15 ou 45 secondes de retard : l'attente dure de 29 à 137 secondes, et 89 en médiane. Aucun vol n'a de faute.
- Avant un circuit blanc, l'avion vire en base 30 secondes avant le message de la tour. Il est donc en base ou en finale quand elle donne sa raison.
- La tour n'autorise jamais le pilote à atterrir tant que l'autre avion est sur la piste (`onceClear`).
- Après l'atterrissage, l'avion roule jusqu'au parking et y reste, loin de la place du pilote.

### Le terrain vivant : ce qui est décidé

Demande de la VEAF : le terrain vit, et le pilote n'en est qu'un des avions.

- Un autre avion vit sa vie et n'attend jamais le pilote. C'est le pilote et la tour qui s'adaptent.
- En auto-information, la priorité va à la finale, puis à la base. Il y a un seul avion par phase du circuit.
- Aucun avion n'apparaît en route : tous ceux qui serviront sont là dès la première seconde, au parking, dans le circuit ou en arrivée. Depuis le trafic réel, d'autres entrent plus tard, à plus de 12 NM du terrain.
- Tout ce qui est tiré au sort est dans `Flight` : avec la même entrée, le vol est le même.
- Au pas à pas, l'app s'arrête à chaque échange entendu, juste ou faux. Le pilote choisit « répondre » ou « continuer ».
- Les autres se trompent dans tous les modes, avec et sans tour.

### Le terrain vivant : le participant

**Avant**, cinq mécanismes disaient qui est là, chacun avec son champ dans `Scenario` : l'avion qui tourne (`others`), celui qui se pose avant le pilote (`first`), l'avion de passage (`slips.visitor`), son type (`visitors`) et l'hélicoptère (`helicopter`).
Chaque lecteur devait donc connaître les cinq.

**Maintenant**, il y a une seule sorte de participant, et une seule liste : `Scenario.others` (`src/exercise/participants.ts`).

| Champ | Ce qu'il dit |
|---|---|
| `callsign` | l'indicatif |
| `aircraft`, `flies` | le type tiré, et le même vol dans cet appareil quand ce n'est pas celui des autres |
| `plan` | ce qu'il vient faire, avec sa place de début |

| Plan (`plan.does`) | Ce qu'il fait | Sa place de début | Ses annonces |
|---|---|---|---|
| `laps` | des touchers dans le circuit | `before` : tant de secondes avant une de ses annonces | à tous, sur chaque branche |
| `lands` | se pose avant le pilote, puis va au parking | calculée pour que la rencontre soit probable (`lander.ts`) | à la tour, qui lui répond et corrige ses erreurs (`slips`, voir `corrections.ts`) |
| `visits` | vient une fois, pour une erreur (`when`) | au parking (`holding`) ; loin dans l'axe pour les deux autres (`far`, voir `visitor.ts`) | son arrivée, puis celles de son erreur |
| `toParking` | l'hélicoptère, droit vers le parking | `t`, `offDeg` | à tous, deux phrases |

- **Une seule porte** pour chaque question : `othersAt` dit où ils sont, `nextCall` et `landerCall` ce qu'ils disent, `othersStart` d'où ils partent.
- **La place d'un participant** dépend de son plan, de l'heure, et de ses détours. Un détour est ce qu'il fait hors de son plan, parce que quelque chose est arrivé.
- **Ce que la tour fait du pilote** à cause d'un participant est à part : `sequence` vaut `waits` (attendre au point) ou `around` (circuit blanc). Ce champ remplace `waits` et `taken`, qui ne pouvaient jamais être vrais ensemble.
- **`Flight` garde sa forme** : un vol enregistré dans un journal se rejoue. Un champ nouveau est facultatif, et son absence redonne le vol d'avant (`stops`, `firstSlips`, `visitor.far`). `participantsOf` lit ses champs, et `drawnOthers` les réécrit.
- Les données d'exercice (`traffic`, `landsFirst`, `helicopter`) ne changent pas non plus : ce sont des parts de tirage et des phrases, pas des avions.

**Pourquoi pas `follow.ts` ?** Il fait déjà voler le leader comme un vol complet, avec sa propre session de temps réel.

- C'est la bonne base pour un avion **de la patrouille du pilote** : le leader attend les mots du pilote, et ses étapes sont celles du pilote.
- Ce n'est pas la bonne base pour les autres. Une session avance pas à pas depuis le début, et chacune referait la météo, la tour et les autres. La barre de temps, le break et l'espacement demandent au contraire « où sera-t-il dans 40 secondes ? », plusieurs fois par pas.
- On garde donc un vol calculé une fois, puis lu à n'importe quelle heure. On prend de `follow.ts` son idée : les phrases d'un autre avion sont celles des étapes de l'exercice, dites par lui.

**Les lots voisins.**

- Batumi : un vol qui part et revient a deux scénarios, un pour le départ et un pour le retour, et `scenarioAt` rend celui du moment. Dans les anciens journaux, ils n'ont pas la même piste. Tout ce qui mesure une position le prend, les participants aussi.
  Un autre avion a donc son propre scénario, avec sa piste : voir « Chaque avion a sa piste ».
- ILS : une arrivée ILS sera un plan de plus. La liste ne change pas.

**Les vols de référence.** `tests/others-unchanged.test.ts` garde les autres avions, `tests/flights-unchanged.test.ts` garde le trajet du pilote et chaque phrase : Kobuleti, Kutaisi, Batumi aller-retour (l'ancien exercice, en 31 puis en 13) et l'ILS.
Un écart se cherche avant de réécrire une référence.

### Le terrain vivant : la file de la tour

`queue.ts` calcule l'ordre des avions sur la piste, et le numéro à l'atterrissage en vient.
`tower.ts` réunit ce que la tour en déduit : ce qu'elle attend pour parler, ce qu'elle ne dit plus, et le numéro qu'elle donne.
La file est celle d'une piste : un avion sur la piste d'à côté n'y entre pas.

- **Une entrée** est un participant ou le pilote, avec ce qu'il attend : rouler, s'aligner, décoller, entrer dans le circuit ou se poser. Une patrouille compte pour une entrée.
- **L'ordre** est celui de l'arrivée sur la piste : finale, base, vent arrière, puis entrée dans la zone. Un départ passe quand personne n'est en finale ni en base, et que la piste est libre. L'avion qui décolle juste avant le pilote est l'exception voulue : il part quand le pilote est en base.
- **Une piste, un avion** : la tour n'autorise que la tête de la file. Un avion quitte la file quand il a dépassé le point d'attente en roulant après l'atterrissage, ou qu'il a décollé pour partir. Le suivant peut alors s'aligner derrière lui, mais il ne décolle qu'une fois la piste dégagée.
- **La file est calculée**, pas enregistrée : c'est une fonction de l'heure, des participants, de leurs détours et du dernier message du pilote. Revoir un moment redonne donc la même file.
- **Ce que la tour dit en vient** : le numéro à l'atterrissage est la place dans la file. « Maintenez », « derrière », « attendez » et « circuit blanc » sont les réponses à une place qui n'est pas la première.
- **Au roulage**, le même calcul vaudra pour le taxiway : un seul avion entre au point d'attente, et les autres suivent. Ce n'est pas codé : les heures de départ suffisent à séparer les avions.

**Plusieurs avions devant le pilote.** À Kutaisi et à Kobuleti, un pilote seul trouve parfois plus d'avions devant lui (`queue` dans les données, `Flight.queue` pour le vol tiré).

- **Un avion décolle juste avant** (`departs`), environ 3 vols sur 10 parmi ceux où personne ne se pose avant le pilote.
  - Au départ, il est au point d'attente avant le pilote. La tour dit « maintenez avant point d'attente, numéro 2 au départ ».
  - À l'arrivée, il s'aligne quand le pilote est en base. La tour dit « continuez approche, F-16 au départ », puis elle autorise l'atterrissage quand il a quitté le sol, 35 à 42 secondes avant que le pilote se pose.
- **Deux avions se posent avant** (`leads`), 4 fois sur 10 quand la tour fait attendre une arrivée. Le pilote est « numéro 3 ». Cet avion se pose sur la même piste que le pilote, mais il arrive par un autre point.
- **L'avion de devant est encore sur la piste** (`close`), 4 fois sur 10 dans le même cas. La tour dit « continuez approche, F-16 dégageant la piste » s'il y est encore quand le pilote annonce sa finale. Au pas à pas, il a souvent déjà dégagé : la tour autorise alors l'atterrissage tout de suite.
- **Ces avions n'attendent jamais le pilote** : leurs heures sont calculées avant le vol. Un pilote en retard ne trouve donc plus personne, et la tour ne dit que ce qui est vrai à ce moment. Seul le décollage pendant une arrivée dépend du pilote : la tour l'autorise quand celui-ci arrive en base.
- **Ils ne font pas d'erreur.**
- **Pas encore** : une patrouille, Batumi et Krasnodar.

Les parts, les durées et les phrases sans modèle complet sont à valider.

### Le terrain vivant : chaque avion a sa piste

Un autre avion peut faire un vol entier, comme un pilote qui ne se trompe pas : de l'extérieur de la zone au parking, ou du parking à la sortie de la zone.
`flown.ts` calcule ce vol une fois, dans le scénario propre à cet avion (`Participant.flies`), donc sur sa propre piste. Sa place et ses phrases ne dépendent que de l'heure.
Ses phrases sont celles du pilote, dites par une autre voix. Aucune n'est nouvelle.

- **À Batumi**, tout est maintenant comme à Kutaisi, dans les deux sens. La suite ne vaut que pour l'ancien exercice `tour-batumi`, gardé pour rejouer les anciens journaux : l'avion qui se pose avant le pilote y vient de l'extérieur, en 13.
  - Au départ en 31, il arrive face au pilote. La tour ne dit jamais « derrière » : elle garde le pilote au point d'attente jusqu'à ce que la piste soit dégagée. C'est un choix de l'app, à valider par un contrôleur.
  - En temps réel, le pilote peut attendre longtemps : l'arrêt après 1 min 30 sans autorisation ne compte pas tant que la tour attend cet avion.
  - À l'arrivée en 13, tout est comme à Kutaisi : attente au-dessus du point, puis « numéro 2 » si l'autre avion est encore devant.
  - La tour n'y envoie pas une patrouille faire un circuit blanc.
- **À Krasnodar**, environ 3 vols sur 10 ont un avion sur l'autre piste (`beside` dans les données). Il se pose en 05 gauche ou en 05 droite, ou il décolle de la 05 droite et sort par l'est.
  - Il ne change rien pour le pilote : ni son numéro, ni ses autorisations. Le pilote doit seulement reconnaître que ces messages ne sont pas pour lui.
  - Il peut être là en même temps qu'un avion qui se pose avant le pilote. Celui-ci parle alors en premier : le pilote a besoin de l'entendre.
  - Quand la fréquence reste occupée plus de 30 secondes, il renonce à son message.
  - Il ne fait pas d'erreur.
- **Personne n'apparaît en route** : ces avions volent dès la première seconde, et leur premier appel est déjà passé.

### Le terrain vivant : l'interlocuteur demande ce qui manque

Rien n'est faux dans le message du pilote, mais il manque un élément : on le lui demande, et le vol continue.
`questions.ts` choisit la question, pour le temps réel et pour le pas à pas. Les phrases sont dans les données (`questions`), avec leur source.

| Il manque | La tour | Un autre avion, en auto-information |
|---|---|---|
| un élément du collationnement, ou tout (« Reçu ») | « Archer, collationnez. » | |
| la position | « Archer, indiquez votre position. » | « Archer, Bengal, quelle est votre position ? » |
| l'altitude | « Archer, indiquez votre altitude. » | |
| ce que veut le pilote | « Archer, quelles sont vos intentions ? » | « Archer, Bengal, quelles sont vos intentions ? » |
| l'indicatif | « Station appelant Kutaisi, répétez votre indicatif. » | « Bengal, qui vient de parler ? » |

- **La réponse** : le pilote dit seulement ce qui manque, avec son indicatif, ou redit tout le message. Un collationnement se redit en entier.
- **Le temps** : 12 secondes en temps réel, après la fin de la question. Au pas à pas, le vol attend.
- **Le bilan** compte une erreur, « Incomplet », avec la question et la phrase complète.
- **La question ne dit jamais plus que ce qui manque.** En examen blanc, rien n'est expliqué avant le bilan.
- **En examen blanc, après un mauvais collationnement**, la tour dit « Négatif », puis redonne tout son message : « Négatif, Archer, tournez à droite cap 100… ». Le pilote collationne de nouveau (demande de la VEAF, 28 décembre 2026).
- **En examen blanc, après un appel faux**, la tour dit « Archer, répétez. ». Avant, elle se taisait : le pilote croyait à une panne du son, et l'examen s'arrêtait faute d'autorisation. Elle le dit à chaque message faux, sans expliquer. Le bilan compte chaque erreur. À valider.
- **En examen blanc, après un appel trop tôt**, la tour dit où rappeler : « Archer, rappelez longue finale. » (demande de la VEAF du 2026-12-28). Elle répète seulement l'endroit que le pilote vient d'annoncer (`callBack`, dans les textes).
  - Si ce message est faux, ou si c'est un collationnement sans ordre reçu, elle dit « Archer, répétez. ». Donner l'endroit soufflerait le prochain message.
- **Une seule question par message**. Une réponse fausse ou un silence donne l'écran d'erreur.
- **Personne ne demande rien**, et l'écran d'erreur reste, dans ces cas :
  - un élément est faux, ou dit trop tard dans l'appel ;
  - il manque deux éléments d'un appel ;
  - il manque le nom du terrain ;
  - personne d'autre n'est là, en auto-information ;
  - le message est pour la patrouille, ou le pilote est ailier.
- **Au parking**, une demande sans la sortie reste juste : la tour ne pose pas de question.
- **Dans les données**, `asks` dit ce qu'on demande quand le bloc de l'élément ne suffit pas. `nothing` : personne ne le demande.

### Le terrain vivant : les étapes

Chacune se livre seule.

1. **Un seul participant** (fait) : le modèle ci-dessus. Le pilote ne voit et n'entend rien de nouveau.
2. **Le pas à pas à l'écoute** (fait) : un arrêt après chaque échange entendu, avec « répondre » ou « continuer ». Aucun arrêt pour les ailiers. L'avion de passage est tiré aussi au pas à pas.
3. **Les erreurs des autres partout** (codé) : l'avion de passage n'apparaît plus en longue finale. Il arrive de loin, dès la première seconde. Avec une tour, c'est elle qui corrige.
4. **La file et le trafic complet** (codé) : plusieurs participants, au départ et à l'arrivée, et la file de la tour.
5. **L'interlocuteur qui demande l'information manquante** (codé) : la tour ou un avion pose une question, au lieu de l'écran d'erreur. Elle ne dépend pas de l'étape 4.

**La priorité en auto-information.**

- En auto-information, l'avion du circuit fait un 360 quand une branche est prise, par le pilote aussi. C'est la règle « un seul avion par phase », la même pour tous.

### Le trafic réel : ce qui est décidé

Demandé par la VEAF le 1er janvier 2027.

- **Les avions vont et viennent au hasard.** Il n'y a pas forcément un avion dans le circuit. L'un arrive de n'importe où, un autre décolle et s'en va, un autre décolle pour des tours de piste.
- **Des patrouilles** rentrent de mission, et d'autres partent.
- **Leur nombre aussi est tiré au hasard**, et il peut être nul.
- C'est vrai partout : avec ou sans contrôleur, sur les quatre terrains, en temps réel et pas à pas.

L'accueil garde ses trois choix pour « Autres avions ». « Il y a quelqu'un » garantit au moins un avion que le pilote entend.
Rien n'annonce le programme : le pilote le découvre à la radio et sur la carte.

### Le trafic réel : comment c'est fait

Un **mouvement** est un avion seul ou une patrouille, avec une heure, une origine et un but.
Le programme d'un vol est une liste de mouvements, tirée avant le départ (`Flight.movements`) et gardée dans le journal.
Un journal ou un scénario sans cette liste se rejoue comme avant : les autres y volent des tours sans fin.
Les valeurs de cette partie sont choisies pour l'exercice, et restent à valider.

**Chacun vole l'exercice entier.** Comme le dernier ailier ou l'avion de l'autre piste, chaque avion a son scénario, son avion et ses propres étapes.
Il dit donc les messages justes d'un pilote, du premier appel à « je quitte la fréquence ».

**Personne n'apparaît ni ne disparaît près du terrain.** Un avion attend son heure au parking, ou il entre à plus de 12 NM. À la fin, il reste au parking, ou il sort à plus de 12 NM.

**Sans contrôleur** : `programme.ts` tire le programme, `moving.ts` fait voler les avions, `spacing.ts` dit qui attend.

- **De 0 à 6 mouvements**, chaque nombre avec autant de chances. Un sur quatre est une patrouille, à deux ou à quatre. Un avion seul fait de 0 à 3 tours de piste, puis il se pose ou s'en va.
- **La règle est la même pour tous**, pilote compris : un seul avion par phase du circuit, et la finale passe d'abord, puis la base. Celui qui est derrière annonce un 360 de retardement.
- **Le pilote passe toujours.** Sans limite, deux avions rapides qui tournent sans fin l'empêchent de décoller : mesuré à Kobuleti, 0 vol sur 8. L'app vole donc tout le programme d'avance. Elle retarde ou enlève ce qui prendrait la piste plus de 4 minutes de suite, et garde 45 secondes libres entre deux passages. Une attente en vol peut ajouter quelques secondes.
- **Chacun son tour** : après deux 360 de suite du pilote, les autres passent derrière lui.
- **Une patrouille garde la priorité du break**, avec une exception : si le pilote est en base, en finale ou sur la piste, elle passe au-dessus du circuit et revient à l'initial. Il n'y a jamais deux patrouilles près du terrain, ni une autre patrouille quand le pilote a des ailiers.
- **Deux arrivées ne se croisent pas** : celle qui vient gêner l'autre fait un tour avant d'entrer.
- **« Numéro 3 derrière Bengal »** : le numéro compte les avions devant, sur la même branche ou sur la suivante. Une patrouille compte pour un.
- **Sans la météo**, l'un d'eux dit la piste en service assez tôt. Sinon le pilote passe verticale terrain.
- **Krasnodar** : chaque piste a sa propre suite.

**Avec un contrôleur** : `passing.ts` tire le programme, `flown.ts` fait voler les avions.

- L'ordre vient de la tour : celui qui se pose avant le pilote, ou qui décolle juste avant, reste comme avant.
- **Avant le pilote** : environ une fois sur trois, quand la tour n'a pas déjà une file pour lui, un avion de plus utilise la piste. Il l'a quittée une minute au moins avant que le pilote en ait besoin, même avec l'avion le plus rapide.
- **Après le pilote** : de 0 à 3 mouvements. Ils attendent que le pilote ait quitté la piste pour de bon, en sortie ou après son atterrissage, à la vitesse où il vole ce jour-là.
- Ils passent par un autre point que le pilote. À Batumi, personne d'autre ne décolle là où un départ et une arrivée se font face.

**Dans un scénario**, le programme est tiré en dernier, avec ses propres nombres : il dépend de la piste, donc de la météo que l'auteur demande.
Un même numéro garde son avion, sa météo et son départ d'avant. Seuls les autres avions changent.
Le tirage prend environ 0,3 s. Dans l'éditeur, la ligne « qui est là » de chaque exemple arrive donc après le reste.

**Les sons ne sont pas fabriqués.** Les nouvelles phrases sont dans la liste fermée : le service de voix les dit à la demande. Sans lui, l'app affiche leur texte.

**Essais.** `tests/movements.test.ts` vole des dizaines de programmes, sur chaque terrain et avec les six avions, pour un pilote rapide ou lent.
Il vérifie que tous les vols finissent sans faute, que personne n'apparaît ni ne saute, que deux avions ne sont jamais en finale ensemble, et que chaque phrase est dans la liste des sons.

### L'écoute seule : ce qui est décidé

Le pilote écoute la fréquence, puis il dit quelle piste est en service, combien d'avions volent, et où ils sont.
Il ne vole pas et ne parle pas : c'est le premier pas avant d'appeler sur un terrain occupé.

- **Une question ne porte que sur ce que la fréquence a dit.** La correction cite le message qui donne chaque réponse. On ne demande jamais d'estimer une position.
- **Une patrouille compte pour un**, comme dans « numéro 3 ». Un avion au sol, ou parti de la zone, ne vole pas pour cette question.
- **Les indicatifs arrivent après le nombre d'avions** : leur liste donnerait la réponse.
- **Rien n'aide pendant l'écoute** : ni schéma, ni texte. Sans la voix, le message s'affiche le temps de le lire. Le pilote peut prendre des notes et tout réécouter avant la question sur les places.
- **Les longs silences sont raccourcis**, à 8 secondes au plus. L'app le dit.
- **Le résultat n'est pas enregistré** : ni dans la progression, ni dans le journal des vols.
- **Aucune phrase nouvelle** : ce sont les messages du trafic réel.

### L'écoute seule : comment c'est fait

- `src/scenario/listening.ts` tire le terrain, la météo et de 4 à 6 mouvements. Un même numéro donne la même écoute.
- `src/exercise/listening.ts` fait vivre 15 minutes de fréquence sans le pilote : il reste au parking, et personne ne l'attend. Puis il y découpe un passage de 4 à 9 appels, avec 2 à 4 indicatifs, en 8 minutes au plus.
- **Un passage n'est gardé que s'il suffit** : un message donne la piste, chaque indicatif entendu a dit sa place, et chaque avion y est vraiment. Aucun avion inconnu ne vole à moins de 20 km.
- Un avion qui a dit « aligné » ou « break » change de place tout de suite : aucun passage ne se termine là.
- À Krasnodar, la réponse est le numéro, 05 ou 23 : les deux pistes parallèles ont le même.
- Le nombre d'avions en vol est tiré d'abord parmi les passages possibles. Sinon la réponse serait presque toujours « un ».
- Un tirage prend de 0,5 à 2 s. La page le fait par morceaux, et dit qu'elle prépare la fréquence.
- Ces valeurs sont choisies pour l'exercice, et restent à valider.

`tests/listening.test.ts` tire des écoutes sur chaque fréquence. Il compare les réponses aux mots entendus et à la place des avions, et vérifie que chaque phrase est dans la liste des sons.

### Tracer son arrivée : ce qui est décidé

Le pilote dessine son arrivée sur la carte, puis l'app la corrige. Il ne vole pas et ne parle pas : il apprend le chemin avant de le voler.

- **L'app donne la situation** : le terrain, la place de l'avion, la piste en service, le côté du circuit et le point d'entrée. Avec un contrôleur, ce sont ses messages qui le disent.
- **La carte ne donne pas la réponse** : elle montre les pistes, la zone et les points de report. Les trajets d'entrée et le circuit sont cachés.
- **Quatre points corrigés** : le point d'entrée, la vent arrière, la suite des branches et la finale. Chaque écart a son explication.
- **Les distances et la forme des virages ne comptent pas** : personne ne les dessine juste à la main.
- **Si la vent arrière est fausse, la suite des branches n'est pas vérifiée** : une seule erreur ne compte pas deux fois.
- **Le trajet de l'app n'est qu'un exemple**, et la correction le dit.
- **Rien ne dit avant « Vérifier » qu'un point est faux.** Le bouton attend que le trajet arrive à une piste, n'importe laquelle.
- **Une simplification** : l'arrivée passe toujours par la vent arrière. L'exercice ne propose ni entrée directe en base ou en finale, ni break, ni approche aux instruments.
- **Le résultat n'est pas enregistré** : ni dans la progression, ni dans le journal des vols.

### Tracer son arrivée : comment c'est fait

- `src/scenario/tracing.ts` tire le terrain, la piste et la direction, puis fait voler l'arrivée à l'app. Un même numéro donne la même arrivée. Le trajet commence 4 NM avant le point d'entrée.
- `src/exercise/tracing.ts` corrige un trajet. C'est une fonction pure : la scène et les points entrent, les quatre résultats sortent.
- Les tolérances sont choisies pour l'exercice, et restent à valider : 1,5 NM autour du point d'entrée, 0,5 NM autour de la piste, 45° pour le sens d'une branche, une vent arrière entre 0,5 et 6 NM de la piste, et 1 NM au plus de l'autre côté de l'axe avant la finale.
- L'app ne vérifie ni le relief, comme à Batumi, ni le circuit de la piste d'à côté, comme à Krasnodar.
- `TracingChart.vue` : un clic ou un doigt pose un point. En glissant, un doigt déplace la carte ou un point, et deux doigts agrandissent la carte. Au clavier, une croix fait la même chose, et un texte dit sa place aux lecteurs d'écran.

`tests/tracing.test.ts` tire des arrivées sur chaque terrain, avec et sans contrôleur. Il vérifie que le trajet volé par l'app est toujours jugé juste, et que chaque erreur donne son explication.

### Le retour de mission : ce qui est décidé

Le pilote rentre d'une mission. Il est encore sur la fréquence de Magic, l'AWACS de la VEAF. Il dit qu'il rentre, change de fréquence, puis appelle le terrain.

- **Un seul choix pour les deux fréquences** (décision de la VEAF du 1er janvier 2027). Avec contrôleur, il y en a un au terrain **et** dans l'AWACS. Sans contrôleur, les deux fréquences sont en auto-information. Il n'y a pas de cas mélangé.
- **Avec contrôleur**, Magic donne la fréquence du terrain, et le pilote la répète. Magic ne donne ni la piste, ni la météo.
- **Sans contrôleur**, le pilote annonce qu'il rentre et qu'il quitte la fréquence. Personne ne lui répond.
- **En patrouille**, le leader dit à ses ailiers de changer, et chacun répond.
- **Le pilote affiche lui-même la fréquence.** Sur la mauvaise, personne ne l'entend, et il n'entend pas le terrain.
- C'est un choix de l'accueil, « Retour de mission », qui n'est pas coché au départ. Il existe pour les arrivées des quatre terrains.
- **Les directions sont limitées** : Kutaisi de l'ouest, Kobuleti et Batumi du nord ou de l'ouest, Krasnodar de partout. Ailleurs, des montagnes dépassent l'altitude de l'arrivée. À vérifier dans DCS.

« RTB », les phrases sans contrôleur, celles de la patrouille, les délais et 282,2 MHz restent à valider : `npm run to-validate`.

### Le retour de mission : comment c'est fait

- **Le temps commence avant zéro.** Le retour débute 120 secondes avant une arrivée ordinaire, sur la même route. À zéro, l'avion est là où l'arrivée commençait déjà : tout le reste du vol est le même, et un ancien journal se rejoue comme avant. L'app affiche le temps depuis le début du vol.
- **Le bloc `mission`** d'un exercice donne l'étape du retour, la durée, la fréquence de Magic et les directions possibles. Un autre terrain n'a donc besoin que de données.
- **Régler la radio est un ordre**, `tune`, gardé dans l'état de l'avion et dans le journal. Une phrase avec `magic` se dit sur la fréquence de Magic.
- **Ce que le pilote n'entend pas se passe quand même.** Les autres parlent au terrain, et ces phrases sont marquées `unheard` : elles n'ont ni son, ni ligne dans le journal radio. Le pilote ne peut donc pas connaître la piste par elles.
- **Trois erreurs de radio** : quitter Magic sans rien dire, appeler le terrain sur la fréquence de Magic, et appeler sur la fréquence d'un autre terrain.
- **En temps réel**, la liste « Fréquence affichée » est là pendant tout le vol, et rien ne dit quand changer. Pas à pas, c'est une question.
- **Deux leçons** montrent ce qui change, avec et sans contrôleur : « Le retour de mission, sans contrôleur » et « Le retour de mission avec la tour ». Elles se volent à deux avions, et s'arrêtent au premier appel au terrain. Leurs fiches ne servent que pour les étapes du retour (`through` vide) : la suite garde la leçon de son arrivée.
- **Dans un scénario**, `mission` a son propre tirage. Un fichier sans ce choix n'a pas de retour de mission, et ses tirages ne changent pas.

`tests/mission.test.ts` vole ces retours sur les quatre terrains, avec chaque avion, seul et en patrouille, et avec chacune des trois erreurs.

### La radio à régler

Le pilote affiche lui-même la fréquence avant de parler. Sur une mauvaise fréquence, personne ne l'entend, et il n'entend personne.

- **C'est un choix de l'accueil**, « Radio à régler », à « Non » au départ (décision de la VEAF du 2 janvier 2027). Un débutant qui oublie sa radio n'a aucune réponse, et croit à un bug.
- **En temps réel seulement**, sur tous les vols, seul ou en leader. Pas à pas, la radio est déjà réglée. Le dernier ailier ne l'a pas encore.
- **L'entraînement libre ne la tire jamais au hasard.** Un instructeur peut la demander dans un exercice ou un examen.
- **Une seule radio, V/UHF, à quatre molettes**, sur le modèle de l'AN/ARC-182 du F-14 dans DCS : 108 à 156 MHz et 225 à 399,975 MHz, par pas de 25 kHz ([manuel de Heatblur](https://f14.manuals.heatblur.se/systems/nav_com/com/vuhf.html)). L'UHF de l'A-10 seule ne suffit pas : les terrains de l'app sont en VHF.
- **Au début du vol, elle est sur 225,000 MHz**, où il n'y a personne. C'est un choix de l'app, à valider. Au retour de mission, elle est sur la fréquence de Magic.
- **Les fréquences restent à portée**, sous la radio, toujours les mêmes : l'app ne teste pas la mémoire du pilote, et ne dit pas laquelle prendre.
- **En exercice**, un appel sur une mauvaise fréquence est expliqué tout de suite. **En examen blanc**, seulement dans le bilan.
- **Une fois que le terrain a entendu le pilote**, la radio ne bouge plus. En examen, les molettes restent à l'écran sans rien faire : les voir disparaître dirait que l'appel était bon.

Comment c'est fait :

- **`tuned`**, dans l'état de l'avion, sert déjà au retour de mission. Il contient aussi une fréquence où il n'y a personne, écrite en MHz.
- **Chaque clic compte** : quitter Magic d'un seul cran sans avoir fini, c'est quitter Magic.
- **Les molettes** sont dans `src/stations.ts`, sans rien savoir du vol. Le moteur ne connaît que la fréquence.
- **Dans un scénario**, `radio` est tiré en dernier : il ne change rien d'autre. Un ancien fichier n'en a pas.

`tests/radio.test.ts` vole chaque exercice avec la radio à régler.

### Le changement de fréquence en patrouille

Près d'un terrain, la patrouille a la VHF sur la fréquence du terrain, et l'UHF pour se parler. Avec l'AWACS, c'est l'inverse : l'UHF est sur Magic, et la patrouille se parle en VHF. Il faut donc changer les deux radios, tous ensemble. La VEAF a une méthode pour cela, qu'elle appelle « la musique », adaptée de celle de l'armée de l'air.

1. Le leader annonce à ses ailiers les deux prochaines fréquences, sur l'ancienne fréquence de la patrouille.
2. Le numéro 2 les répète, puis chaque ailier donne son numéro.
3. Chacun règle ses radios. Le numéro 2 attend 5 à 10 secondes, puis s'annonce sur la fréquence de Magic. Les autres suivent.
4. Le leader appelle Magic : combien ils sont, d'où ils partent, à quel niveau, et pour quoi faire.
5. Avec un contrôleur, Magic répond. Sans contrôleur, personne ne répond.

Ce qui est décidé :

- **La méthode et ses phrases viennent de la VEAF** (2 janvier 2027). Elles n'ont pas de document publié : `npm run to-validate` les liste. La réponse de Magic est une proposition.
- **D'abord le leader, au départ**, du terrain vers Magic, à deux ou à quatre avions, sur les quatre terrains. Le retour, la place d'ailier et le pilote seul viendront après.
- **C'est un choix de l'accueil**, « Changement de fréquence », à « Non » au départ, et en temps réel seulement. L'entraînement libre ne le tire jamais au hasard. Il prend la place de la radio à régler.
- **Le pilote règle un préréglage par radio**, de 1 à 20, comme dans une mission DCS. Uniform 1 et Victor 13 viennent de la méthode. Victor 1 pour le terrain et Uniform 13 pour la patrouille sont choisis pour l'exercice, et restent à valider.
- **Le pilote choisit la radio sur laquelle il parle.** L'app ne dit jamais laquelle, ni quand changer. Sa fiche donne les numéros, toujours les mêmes.
- **Les préréglages ne bougent qu'une fois la fréquence du terrain quittée.** En examen, ils restent à l'écran sans rien faire : les bloquer de façon visible dirait où en est le vol.
- **Un ailier manquant se voit** : appeler Magic avant que tous se soient annoncés est une erreur de moment.

Comment c'est fait :

- **Le bloc `handover`** d'un exercice donne les deux étapes, les préréglages, le niveau, la zone et les délais. Un autre terrain n'a besoin que de données. L'étape qui terminait le départ mène alors à `handover` : voir `stepAfter`.
- **`presets` et `handoverT`**, dans l'état de l'avion, disent où sont les radios, et quand le leader a parlé à ses ailiers. Les réponses et les appels des ailiers en découlent.
- **Un message dit sur quelle radio il part** (`on`). Le moteur cherche qui est sur ce préréglage à ce moment : le terrain, Magic, la patrouille, ou personne.
- **Ce que le pilote n'entend pas se passe quand même**, comme au retour de mission : ces phrases sont marquées `unheard`.
- **Dans un scénario**, `handover` a son propre tirage, et ne change rien d'autre. Un ancien fichier n'en a pas.

`tests/handover.test.ts` vole ces départs sur les quatre terrains, à deux et à quatre avions, et avec chaque erreur de radio.

### Batumi : la mer et le relief

Les exercices sont `tour-batumi-deux-sens`, avec la tour, et `auto-information-batumi`, sans contrôleur.
La piste 12/30 de l'AIP est la 13/31 de DCS. La carte VAD 07 l'écrit 12/30 dans sa révision de 2012, et 13/31 dans celle de 2013.

#### Le vent choisit la piste

- **De jour en VFR**, le vent choisit la piste, 31 ou 13, au départ comme à l'arrivée, avec ou sans contrôleur. C'est la règle des autres terrains (décision de la VEAF du 2026-12-29, sur l'avis d'un contrôleur).
- **En IFR ou de nuit**, on arrivera en 13. L'app n'a encore aucun de ces vols à Batumi.
- **L'écart avec l'AIP** est un choix de la VEAF. L'AIP fait décoller en 31 et atterrir en 13. Elle permet l'autre sens de jour en VFR, mais jusqu'à 5 700 kg (UGSB, AD 2.22, § 1), et pas pour l'instruction (AD 2.20, § 7). Les jets de l'app sont plus lourds. La leçon et l'introduction de l'exercice le disent.
- **Le circuit** est au sud-ouest de la piste dans les deux sens (`always`), à 1 000 ft au-dessus du sol. La VEAF l'a volé dans DCS, en 31 et en 13, et le relief ne gêne pas.

#### Les points de la carte

Les points, les initiaux et les trajets sont ceux de la carte DCS (VAD 07) : November, Echo et Sierra. La carte réserve l'entrée par le point Echo à la 31.

- **Avec la tour**, elle donne le point November ou le point Sierra. Pour un atterrissage, c'est toujours le point Sierra : le circuit est de ce côté. Elle ne donne jamais le point Echo : il est entouré de sommets, et en revenir obligerait à traverser la zone. C'est un choix de l'app.
- **Sans contrôleur**, le pilote choisit son point, et tous sont justes. Mais il passe toujours par un point (`always`), alors qu'ailleurs il peut s'en passer : hors des trajets de la carte, les sommets sont trop près. C'est une exception à la règle commune (décision de la VEAF du 2026-12-29).
- **L'entrée par le point Echo**, sans contrôleur, passe d'abord par le point Sierra (`by`), puis traverse le sud de la zone à 3 000 ft. La contourner de ce côté passerait dans le relief.
- **Une sortie en deux branches** (`first`) : de la 13 vers le point November, la carte donne le 060°, puis le 354°.
- **Une courbe** : `meetsNm` dit où elle rejoint l'axe. Vers la 13, c'est 2 NM avant l'initial, un choix de l'app. Vers la 31, c'est à 3,3 NM du seuil, à peu près comme sur le dessin.

#### Le relief

L'app ne connaît que les sommets dessinés sur la carte, pas le relief entier.

- **Les coins de zone** marqués `high` ne sont jamais contournés : des sommets de 4 300 à 5 000 ft sont juste à l'est et au sud, et les arrivées volent à 3 000 ft. L'avion passe par la mer.
- **La règle du test** (`tests/batumi-fly.ts`) : à moins de 800 m d'un sommet, l'avion le domine d'environ 500 ft au moins. C'est moins que les 1 000 ft à 1 NM de l'ancien exercice, parce que les trajets de la carte passent eux-mêmes entre les sommets.
- **Plus loin sur le côté**, un sommet peut être plus haut que l'avion. En base et en finale 31, celui de 2 848 ft est à 1,6 km, et celui de 2 493 ft à 1,7 km. C'est accepté : la VEAF a volé ces circuits dans DCS.
- **Pas d'essai de plus en jeu** pour la base et la finale 31, ni pour la remise de gaz en 13, où l'avion part vers le relief : la VEAF n'en demande pas (2026-12-29).

#### Revenir au terrain

Un pilote sorti de la zone peut revenir se poser, avec le bouton « Revenir au terrain ».

- **Deux scénarios** : `loadScenario` construit celui du départ, et lui attache celui du retour (`landing`). Même avion, même vent, même QNH, même indicatif. Une étape des données porte `runway: "landing"` : à partir d'elle, le vol est une arrivée. `scenarioAt(s, route, stepIndex)` rend le bon scénario.
- **La trajectoire** : l'ordre `turn` a un côté `clear`, loin des montagnes. L'avion vire vers la mer, s'éloigne, puis revient comme une arrivée.
- **Après une sortie par l'est**, sans contrôleur, l'avion monte dès la limite de la zone, et repasse au-dessus du terrain.

#### L'ancien exercice

`tour-batumi` faisait décoller en 31 et atterrir en 13, quel que soit le vent. Il porte `retired` : l'app ne le propose plus, mais les anciens journaux se rejouent avec lui, à l'identique.
Sa règle de piste est `runwayUse`, dans l'exercice et non plus dans le terrain.

### Krasnodar-Pashkovsky : deux pistes parallèles

Les exercices sont `tour-krasnodar`, avec la tour, et `auto-information-krasnodar`, sans contrôleur. **L'usage des deux pistes dans DCS n'est pas vérifié** : l'exercice les utilise toutes les deux quand même.
Le terrain remplace Tbilissi, où une seule piste est ouverte (AIP de Géorgie).

#### Ce que DCS contient

| | Piste ouest | Piste est |
| --- | --- | --- |
| Nom dans l'app | 05 gauche / 23 droite | 05 droite / 23 gauche |
| Nom sur les cartes de DCS | 04L / 22R | 04R / 22L |
| Taille sur la carte au sol | 2 265 m sur 60 m | 3 100 m sur 60 m |
| Relevé en jeu par VMCT | absente | 2 968 m sur 60 m, nommée « 23 » |
| Réseau de roulage de DCS (`Krasnodar_P.rn5`) | aucun point, aucun nom | `05R`, `23L` |
| Places de parking de DCS | aucune relevée | toutes celles qui sont relevées |

- **Pour le moteur de DCS, seule la piste est existe.** Sur les autres cartes, les terrains à deux pistes ont leurs deux paires de noms dans ce fichier : Bagram, Damas, Hatzerim. Au Caucase, aucun terrain n'en a deux.
- Un avion de l'IA et la tour de DCS n'utilisent donc sans doute jamais la piste ouest. C'est une déduction.
- Les cartes livrées avec DCS décrivent les deux pistes, avec un trajet et un circuit pour chacune. Elles datent de 2012.
- **Pas vérifié en jeu** : un joueur peut-il se poser à l'ouest, puis rouler jusqu'au parking ? Les fichiers ne le disent pas.
- Les noms 05 et 23 sont ceux du réseau de DCS et du vrai terrain (SkyVector). Les cartes de DCS disent 04 et 22.

#### Ce que le pilote apprend de plus

1. **Dire le nom entier de la piste** : « piste 05 gauche », dans chaque message où la piste est nommée.
2. **Ne pas confondre deux « gauche »** : « main gauche piste 05 gauche » donne le côté du circuit, puis la piste. Ici, les deux mots sont toujours les mêmes, car chaque circuit est à l'extérieur du terrain.
3. **Ne pas s'aligner sur la mauvaise piste.** Les deux axes sont à 2 020 m l'un de l'autre, et le seuil 05 gauche est 1 600 m avant le seuil 05 droite. En arrivant en 05, le premier seuil visible n'est donc pas toujours le bon.
4. **Ne pas couper l'axe de l'autre piste** : on vient du côté de son propre circuit.

Les erreurs proposées au pilote : oublier « gauche » ou « droite », et nommer l'autre piste.

#### Qui utilise quelle piste

Le point de report décide, comme sur les cartes de DCS (VAD 13, 1/2 et 2/2).

| Vent | Piste | Entrée | Sorties | Circuit |
| --- | --- | --- | --- | --- |
| Du nord-est | 05 gauche | Whiskey, cap 042 | November, cap 019 | main gauche, au nord-ouest |
| Du nord-est | 05 droite | Sierra, cap 004 | Echo, cap 090 | main droite, au sud-est |
| Du sud-ouest | 23 droite | November, cap 199 | Whiskey, cap 222 | main droite, au nord-ouest |
| Du sud-ouest | 23 gauche | Echo, cap 270 | Sierra, cap 184 | main gauche, au sud-est |

- **Au départ**, toujours la piste est : les parkings y sont. Les sorties sont donc Echo en 05 droite, et Sierra en 23 gauche.
- **À l'arrivée**, la tour donne la piste du point d'entrée. Le vent choisit entre 05 et 23.
- Aucun trajet ne traverse l'autre piste, et aucun roulage non plus depuis la piste est.
- **Sans contrôleur**, tous les points sont permis. Le côté du point donne le côté de la piste : Whiskey et November mènent à la piste ouest, Sierra et Echo à la piste est.
- Après un atterrissage à l'ouest, le pilote roule jusqu'au même parking, sur un tracé simplifié.

#### Les données et leurs sources

- **Tour** : 128,000 dans DCS (VMCT, et `Radio.lua` du terrain). La vraie tour est sur 118,200 (SkyVector). Indicatif dans DCS : « Pashkovsky ».
- **Altitude du terrain** : 112 ft. Déclinaison : 6° Est sur les cartes (2010).
- **Seuils de la piste ouest** : 45°01,991' N 039°08,464' E et 45°02,749' N 039°09,800' E (carte au sol). Ceux de la piste est viennent du relevé en jeu ; ils sont à moins de 80 m de la carte.
- **Points** : Whiskey 44°57,236' N 038°59,757' E ; November 45°09,435' N 039°16,950' E ; Echo 45°04,360' N 039°22,494' E ; Sierra 44°54,829' N 039°04,920' E.
- **Points « initial »** : à 2,8 NM du seuil en 05 gauche, 3,4 en 05 droite, et 3,0 en 23. La carte ne donne pas leurs coordonnées : ils sont relevés sur le dessin, et tombent à 0,2 ou 0,3 NM de l'axe. L'app les met sur l'axe.
- **Zone** : un rectangle, du sol à 2 600 ft. Ses coins sont relevés sur le dessin : 45,1615 / 39,2491 ; 45,0415 / 39,3849 ; 44,9028 / 39,1392 ; 45,0228 / 39,0034.
- **Altitudes** : 2 100 ft au plus sur les trajets, 1 600 ft dans le circuit. Ce sont environ 1 500 ft au-dessus du sol : plus haut que les 1 000 ft du circuit sur les autres terrains.
- **Consignes de la carte** : demander les instructions au plus tard 2 minutes avant le point d'entrée ; rester hors de la zone de Krasnodar-Center, à 10 NM à l'ouest-nord-ouest ; ne pas survoler la ville.
- **Relief** : la carte ne montre aucun sommet, seulement des antennes à 545 ft au plus. Le grand lac au sud-est sert de repère.
- **Pas trouvé** : l'AIP russe, donc l'usage réel de chaque piste et son circuit. Les deux seules sources sont DCS et SkyVector.

#### Les phrases

Les phrases sont celles de Kutaisi, avec le nom entier de la piste. Il n'y a pas d'autre modèle nouveau.

| Phrase | Source |
| --- | --- |
| « piste 05 gauche » dans une autorisation et dans sa répétition | manuel DGAC, p. 60 |
| « entrez vent arrière main droite piste 05 droite », puis base et finale | manuel DGAC, p. 149 et 151 |

- Le numéro de piste du manuel est remplacé par le nôtre.
- **Deux erreurs s'ajoutent à chaque message du pilote qui nomme la piste** : l'autre piste, et le numéro seul (« piste 05 »). Elles viennent du bloc `parallel` des textes, et non de chaque phrase.
- Un message que Kutaisi accepte sans la piste, comme « prêt au départ » ou « finale », l'est aussi ici.
- **Pas utilisées** : « maintenez avant point d'attente » (p. 46), « finale en cours piste parallèle » (p. 53) et la remise de gaz de la p. 159. L'avion de l'autre piste ne les amène pas : il ne gêne jamais le pilote.
- **Le manuel n'a pas de phrase pour un avion aligné sur la mauvaise piste.** L'app n'en invente pas.
- **Les sons ne sont pas fabriqués.** Les phrases sont dans la liste fermée (`sentences.json`) : le service de voix les dira à la demande. D'ici là, l'app affiche leur texte.

#### Comment c'est codé

- **Deux pistes** : `parallelRunway`, dans le terrain, donne les seuils de la seconde. Tout se mesure depuis le milieu de la première, comme sur les autres terrains.
- **Un scénario n'a qu'une piste en service.** L'autre est dans `parallel`, pour les dessins et pour les erreurs du pilote.
- **Le parking est le même pour les deux pistes**, entre elles. De la piste ouest, le roulage dessiné passe au-delà du bout nord-est et ne coupe aucune piste. Ce n'est pas le vrai taxiway.
- **Le point d'entrée impose la piste** (`gates`). `way` dit qu'un point ne sert qu'à entrer ou à sortir. Seuls comptent les points de la direction que donne le vent (`openGates`).
- **Circuit à 1 600 ft** : avec un virage en base à 45°, la finale de 3 NM serait trop raide. L'avion perd donc 500 ft en base. Élargir le circuit le ferait sortir de la zone, qui s'arrête à 3,1 NM de la piste ouest.
- **Break à 2 100 ft** (`initialHeightFt`) : 500 ft au-dessus du circuit, comme ailleurs, et le maximum de la carte.
- **Dessins** : la carte et la vue de près montrent les deux pistes, dans le même ordre quelle que soit celle en service. Les noms y sont écrits « 05L » et « 05R », comme sur la piste.
- **Erreurs des autres avec la tour** : l'autre avion confond la 05 gauche et la 05 droite, avec le côté du circuit. Par vent du sud-ouest, c'est la 23 gauche et la 23 droite. Il n'annonce jamais une piste de l'autre direction, que personne n'utilise ce jour-là.
- **Scénarios** : un vent ne peut être demandé que si l'exercice le tire lui-même. La piste ne peut pas être demandée ici, car le point d'entrée la donne.
- **Vent** : une fois sur deux du nord-est, une fois sur deux du sud-ouest (`windRunways`).
- **Prononciation** : `stationHint`, dans le terrain. L'app l'écrit à l'accueil, et sous la phrase à dire.
- **Tests** : `tests/krasnodar.test.ts` vole chaque arrivée et chaque départ, par les deux vents, seul, à deux et à quatre. Au sol, personne ne coupe l'autre piste.

#### Sans contrôleur

`auto-information-krasnodar` a pour `base` l'exercice de Kobuleti : mêmes étapes, mêmes phrases, avec le nom entier de la piste.

| Point d'entrée | Vent du nord-est | Vent du sud-ouest |
| --- | --- | --- |
| Whiskey | 05 gauche | 23 droite, avec une remarque |
| November | 05 gauche, avec une remarque | 23 droite |
| Sierra | 05 droite | 23 gauche, avec une remarque |
| Echo | 05 droite, avec une remarque | 23 gauche |

- **La remarque** dit que, sur la carte, ce point mène à une piste de l'autre direction. Ce n'est pas une faute, comme sur les autres terrains.
- **Départ** : toujours de la piste est, vers le point que le pilote choisit. Vers November ou Whiskey, l'avion coupe l'axe de la piste ouest seulement hors de la zone.
- **Altitudes** : circuit à 1 600 ft et break à 2 100 ft, comme avec la tour. L'avion perd 500 ft en base.
- **La fréquence** est celle de la tour, comme à Kobuleti (décision de la VEAF, sans document publié).
- **Pas d'hélicoptère** : le parking est entre les deux pistes. Il couperait un axe pour y arriver.
- **Après une sortie**, le retour se fait vers la piste du point annoncé. Sans les points, vers la piste du départ.

Décidé par la VEAF le 29 décembre 2026 :

1. **Sans les points de report**, le pilote prend la piste du côté d'où il vient : du nord ou de l'ouest, la piste ouest ; du sud ou de l'est, la piste est. La règle est la même après une verticale terrain.
2. **La météo** donne « 05 » ou « 23 », sans dire « gauche » ou « droite ».
3. **Un avion sur l'autre piste** ne compte pas dans les numéros, et ne fait attendre personne.
4. **La coupe de l'axe ouest hors de la zone**, au départ vers November ou Whiskey.

Comment c'est codé :

- **Le même vol, sur l'autre piste** : `across`, dans le scénario, est ce vol vu de l'autre piste. L'étape `to-point-across`, qui suit un point de l'autre côté, y fait passer le pilote. `scenarioAt` (`route.ts`) donne le scénario de la piste du moment. Dans les données, `like` copie une étape de la base.
- **Les autres avions restent où ils sont** : sur l'autre piste, `apart` garde le vol tel qu'il a été tiré, avec leur piste à eux.
- **Par l'extérieur** : le virage large, le détour vers la finale et le demi-tour après une sortie passent du côté du circuit, jamais au-dessus de l'autre piste à basse altitude.
- **Demi-tour au point** : un avion qui vient de l'autre côté du terrain peut rejoindre l'axe jusqu'à 20 km (environ 11 NM) du seuil, si aucune finale plus courte n'est stable.
- **Tests** : `tests/krasnodar-alone*.test.ts` volent chaque départ et chaque arrivée, avec les six avions, seul, à deux et à quatre, dans les deux modes et par les deux vents. Personne ne coupe l'axe de l'autre piste à basse altitude, et chaque message dit le nom entier de la piste.

#### Pas encore fait

- Sans contrôleur : la place de dernier ailier, et une leçon propre à ce vol.
- Les erreurs de l'avion qui vole sur l'autre piste.
- Le retour au terrain après une sortie : Kutaisi ne l'a pas non plus.

#### Décidé par la VEAF le 29 décembre 2026

1. Le point d'entrée donne la piste : Whiskey pour la 05 gauche, Sierra pour la 05 droite, November pour la 23 droite, Echo pour la 23 gauche.
2. Le vent vient aussi du sud-ouest : on utilise alors les pistes 23.
3. Le circuit est à 1 600 ft, comme sur les deux cartes VAD 13. Le break est 500 ft au-dessus, à 2 100 ft, comme partout. L'avion perd 500 ft en base.
4. La tour s'appelle « Pashkovsky », comme dans DCS. « Krasnodar » y est, côté OTAN, l'indicatif du terrain voisin, Krasnodar-Center (`Radio.lua`).
5. Le nom est difficile à dire : l'app doit écrire sa prononciation, « pach-kof-ski ». C'est la prononciation retenue.

### L'approche ILS à Kutaisi, à Batumi et à Kobuleti

Décidé avec la VEAF :

- **Le sujet** est la procédure et la radio, pas le pilotage. Il n'y a pas de vue de profil.
- **Un seul contrôleur**, sur la fréquence de la tour du terrain. Il donne un cap pour rejoindre l'axe.
- **Tous les avions** peuvent voler l'exercice. Le F/A-18C et le F-14 ne reçoivent pas l'ILS d'un terrain dans DCS : la présentation le dit (`noAirfieldIls`, à confirmer pour le F-14).
- **« Autorisé »** : le pilote collationne « autorisé approche ILS piste 07 », comme dans le manuel de la DGAC.
- **Chaque terrain suit ses cartes** (décision de la VEAF du 29 décembre 2026), comme en VFR. Le reste est pareil partout.

| Terrain | Piste | ILS dans DCS | Altitude | Prise du glide | Train et volets | Source de l'altitude |
|---|---|---|---|---|---|---|
| Kutaisi (`approche-ils`) | 07 | 109,75 IKS, 073° | 3 500 ft | Vers 10 NM | 7 NM | AIP, AD 2.22 : le minimum pour un avion guidé |
| Batumi (`approche-ils-batumi`) | 13 | 110,30 ILU, 124° | 2 000 ft | Vers 6 NM | 6 NM | AIP, cartes ILS de la piste 12, la 13 de DCS |
| Kobuleti (`approche-ils-kobuleti`) | 07 | 111,50 IKB, 070° | 2 000 ft | Vers 6 NM | 6 NM | Aucune carte : les valeurs de Batumi, à valider |

- **À Batumi, on arrive toujours en 13 à l'ILS** : c'est la seule piste qui en a un, et la règle de la VEAF pour l'IFR.
- **À Batumi et à Kobuleti**, le pilote a moins de temps : le glide, le train et l'appel en longue finale se suivent en 1 NM environ.
- **Krasnodar n'a pas d'approche ILS** : ni ILS ni TACAN dans DCS.
- **Le relief** : sur tout le vol, aucun sommet connu n'est à la fois à moins de 1 000 ft sous l'avion et à moins de 2,5 NM (OpenStreetMap, pas DCS). Un test le vérifie.
- **À vérifier dans DCS** : la réception, l'axe et la pente des trois ILS. Les fréquences viennent de `Beacons.lua`.

Comment c'est fait :

- **Dans les données**, le terrain a un bloc `ils` : piste, fréquence, indicatif et axe. L'exercice a un autre bloc `ils`, à la place de `arrival` : le début du vol, l'altitude, l'endroit où l'avion rejoint l'axe et le plafond.
- **Le début** : à 27 NM du seuil et à 3 NM de l'axe, à gauche ou à droite. Le côté est tiré au hasard. Un avion plus rapide que 250 kt part de plus loin, pour que le pilote ait le même temps pour parler.
- **Le cap** du contrôleur coupe l'axe sous 30° environ. Il est arrondi à la dizaine : à Kutaisi, 100 depuis la gauche de l'axe, 040 depuis la droite. L'avion rejoint l'axe vers 13 NM, avant le glide.
- **Cinq événements** suivent l'avion : `vectorPlace` (l'endroit où le cap se donne), `nearLocalizer` (il est temps de virer), `onLocalizer` (établi sur l'axe), `nearGlide` (un peu avant la descente) et `gearPoint` (le train et les volets).
- **En longue finale**, le pilote peut ajouter « train sorti, verrouillé ». Le contrôleur donne « numéro 1 » avec l'autorisation d'atterrir, et le pilote le répète : à valider pour une approche ILS.
- **L'avion prend le glide de lui-même** dès qu'il l'atteint, même si le pilote n'a pas encore dit « établi » (règle de la VEAF, 28 décembre 2026). L'appel est accepté dès que l'avion est dans l'axe, et jusqu'à l'endroit où le train sort. Avant, l'avion restait en palier jusqu'à l'autorisation d'approche : le pilote qui attendait le glide pour appeler passait au-dessus.
- **Le train et les volets** sortent sur la pente, au même endroit pour tous les avions (`gearNm`) : 7 NM à Kutaisi, 6 NM ailleurs. À Kutaisi, la prise du glide, vers 10 NM, était trop tôt (avis de la VEAF, 28 décembre 2026). L'appel « longue finale » est attendu à 5 NM, et accepté dès que le train sort.
- **Sur la carte**, l'axe de la piste remplace le circuit. La météo donne aussi le plafond.
- **Le cadran ILS** (demande de la VEAF du 2026-12-28) montre le localizer et le glide, dans tous les modes, en examen aussi. Le pilote voit ainsi quand il est établi, et s'il est au-dessus ou au-dessous du plan.
  - On vole vers les aiguilles. Elles arrivent au bord à 2,5° de l'axe et à 0,7° du glide : valeurs usuelles, à valider.
  - Le glide de l'aiguille est la pente que suit l'avion, donc l'aiguille est au centre quand la descente commence.
  - **Le DME** (même demande) est la distance en bas du cadran. Pendant l'approche ILS, elle va jusqu'au seuil : 5,0 est l'endroit où l'on appelle en longue finale.
  - **Dans les autres exercices**, le cadran est là aussi. Le DME donne la distance du terrain, et les aiguilles restent grises, figées sur le côté.
  - Tous les avions l'ont, même ceux qui ne reçoivent pas l'ILS d'un terrain dans DCS.
- Toutes ces distances et le plafond de 800 ft sont des choix de l'app : à valider.
- **Pas d'autre avion, pas de patrouille, pas d'approche interrompue** dans cet exercice.

### L'approche TACAN à Kutaisi, à Batumi et à Kobuleti

Décidé avec la VEAF le 29 décembre 2026 :

- **Un arc DME de 14 NM, par le nord**, puis l'axe de la piste, sur les trois terrains. L'AIP de Géorgie ne publie ni approche TACAN ni arc DME : l'arc est un choix de la VEAF, à valider. Les altitudes, elles, suivent les cartes du terrain.
- **Les phrases** suivent l'instruction n° 1950 de la DIRCAM (2021), p. 104 à 107. Elle écrit « le IAF » ; l'app dit « l'IAF », comme on le dit en français (choix de la VEAF).

Le vol : le pilote demande l'approche, vole vers la balise, et rappelle avant l'IAF (« Initial Approach Fix », le repère d'approche initiale), où l'arc commence. Il vole la procédure seul : le contrôleur ne lui donne pas de cap.

| Terrain | Piste | TACAN dans DCS | Altitude sur l'arc | Descente finale | Minima | Source |
|---|---|---|---|---|---|---|
| Kutaisi (`approche-tacan`) | 07 | 44X KTS, 073° | 3 500 ft, puis 2 000 ft à 11,3 NM | 6,3 NM | 590 ft | AIP : minima radar, carte VOR RWY 07 |
| Batumi (`approche-tacan-batumi`) | 13 | 16X BTM, 124° | 2 000 ft | 6,6 NM | 560 ft | AIP : carte NDB RWY 12, la 13 de DCS |
| Kobuleti (`approche-tacan-kobuleti`) | 07 | 67X KBL, 070° | 2 000 ft | 6,6 NM | 560 ft | Aucune carte : les valeurs de Batumi, à valider |

Les distances sont celles que montre le DME : elles partent de la balise, pas de la piste.

- **« Quittant »** : à Kutaisi, le contrôleur demande « rappelez quittant 3 500 pieds », puis « rappelez longue finale ». À Batumi et à Kobuleti, l'avion est déjà à 2 000 ft : cet appel tomberait en même temps que la longue finale. Le contrôleur demande donc tout de suite « rappelez longue finale ». C'est une décision de la VEAF du 29 décembre 2026.
- **À vérifier dans DCS** : la réception des trois balises, l'arc, l'axe et la descente.

Comment c'est fait :

- **Dans les données**, le terrain a un bloc `tacan` : piste, canal, indicatif, axe et place de la balise. L'exercice a un autre bloc `tacan` : le début de l'arc, les altitudes et les distances. Il est écrit sur la base de l'approche ILS. Une étape de la base qui ne sert pas est retirée : `gone` dans l'exercice, `null` dans les textes.
- **`src/exercise/tacan.ts`** calcule l'arc et les virages. L'avion vire avant l'arc et avant l'axe, pour ne pas les traverser. À partir de l'axe, l'approche ILS et l'approche TACAN ont le même code (`ils.ts`).
- **Quatre événements de plus** : `nearIaf` (l'appel avant l'arc), `arcTurn` (le virage vers l'arc), `leavingLevel` et `stepDown` (la première descente).
- **Le cadran TACAN** : la flèche montre la balise, la barre montre l'axe, et le DME donne la distance de la balise. La barre arrive au bord à 10° de l'axe : valeur usuelle, à valider. Il n'y a pas de glide.
- **Sur la carte**, un trait montre l'arc et l'axe.
- **Pour la voix**, « TACAN » s'écrit « tacan ». Pour « l'IAF », le service de voix allonge le I, pour garder le même temps entre les lettres, et fait une courte pause après le F, pour qu'on l'entende (écouté et choisi par la VEAF).
- Comme à l'ILS : plafond de 800 ft, pas d'autre avion, pas de patrouille, pas d'approche interrompue.

### Les autres appareils : ce qui est décidé

Demande de la VEAF : le F-16C, le F/A-18C, le F-14, le M-2000C, puis le F-15E.

- **Le choix** se fait à l'accueil. L'A-10C est l'avion par défaut.
- **Tous les exercices** acceptent tous les avions, seul ou en patrouille, dans tous les modes.
- **Le même circuit pour tous** : 1 000 ft, 3 NM d'écart, 45° d'inclinaison dans les virages rapides. L'initial est à 1 500 ft et l'écart du break à 1,7 NM.
- **Ce qui change** : les vitesses, les volets, les aérofreins, l'inclinaison au break, et le nom dit à la radio.
- **Les autres avions** ont toujours le type de leur indicatif, sur tous les terrains, avec ou sans tour (décision de la VEAF).
  - Une patrouille de la VEAF vole son avion : Archer en A-10C, Ninja en F-16C, Astro et Arctic en F/A-18C, Bengal en F-15E.
  - Pour les deux types sans patrouille connue, l'app a inventé des indicatifs, avec l'accord de la VEAF : Saphir et Topaze en M-2000C, Condor et Pélican en F-14. Le pilote ne peut pas les choisir (`invented`, dans les données).
  - Nickel et Nitro n'ont pas de type connu : seul le pilote peut porter ces noms.
  - Le type est écrit à côté de l'indicatif sur la carte.
  - Les ailiers volent le même avion que le pilote.
- **Le pilote choisit librement** son avion et son indicatif : la règle des patrouilles ne vaut que pour les autres.
- **Les leçons** se volent avec l'avion choisi. Leurs fiches donnent ses vitesses, et ne parlent des volets et des aérofreins que si le pilote s'en sert. Pour un avion à postcombustion, la fiche du briefing demande de dire si on l'utilise.

| | A-10C | F-16C | F/A-18C | F-14 | F-15E | M-2000C |
|---|---|---|---|---|---|---|
| Rotation | 135 kt | 146 kt | 140 kt | 135 kt | 150 kt | 140 kt |
| Initial | 250 kt | 300 kt | 350 kt | 300 kt | 300 kt | 300 kt |
| Vent arrière | 220 kt | 220 kt | 250 kt | 250 kt | 250 kt | 250 kt |
| Avant la base | 180 kt | 180 kt | 150 kt | 150 kt | 180 kt | 180 kt |
| Base | 180 kt | 180 kt | 150 kt | 150 kt | 180 kt | 170 kt |
| Finale | 140 kt | 150 kt | 140 kt | 135 kt | 155 kt | 145 kt |
| Volets en finale | Plein, 20° | automatiques | FULL, 45° | DOWN, 35° | sortis, 30° | aucun |
| Aérofreins en finale | 40 % | 70 % | rentrés | 100 % | 100 % | rentrés |
| Dit à la radio | « A dix » | « F seize » | « F dix-huit » | « F quatorze » | « F quinze » | « Mirage deux mille » |

La fiche de chaque avion dit d'où vient chaque valeur.
Les sources sont les manuels livrés avec les modules : ceux d'Eagle Dynamics pour le F-16C et le F/A-18C, celui de Heatblur pour le F-14.
Aucun manuel officiel n'a été trouvé pour le M-2000C : toutes ses valeurs sont à valider.
Celui du F-15E n'est pas publié en accès libre, et le module n'était pas installé : ses valeurs viennent de deux listes de vérification de la communauté DCS, ou sont à valider.
Les prononciations sont à valider aussi.

Ces cinq avions volent la finale à une incidence, et la vitesse dépend de la masse.
L'app garde une vitesse, pour une masse écrite dans la fiche.
Le pilote lit l'incidence dans les sources de l'exercice.

### Les autres appareils : comment c'est fait

- Un avion est un fichier dans `src/data/aircraft`, et son nom dans la liste `aircraft` des exercices. Aucun code ne connaît un avion par son nom.
- Ce qui manque à un avion ne s'écrit pas. Sans `flapLimits`, il n'a pas de volets. Avec `automaticFlaps`, ils bougent seuls. Avec `wingSweep`, l'app montre la flèche des ailes : elle n'agit pas sur le vol.
- **Les virages** suivent la vitesse. L'app garde l'inclinaison prévue, et l'augmente seulement si le rayon ne tient plus dans la place disponible. Le break du F/A-18C, à 350 kt, demande environ 65°. Le virage vers l'initial et l'attente hors de la zone dépassent aussi 45° : jusqu'à 63°.
- **Les temps** entre deux avions (base, break, dernier virage, courte finale) étaient écrits pour l'A-10C. L'app les mesure maintenant dans un vol sans vent, pour chaque avion : voir `src/exercise/timing.ts`. L'A-10C retrouve exactement les siens.
- **La descente après le break** : les derniers d'une patrouille breakent parfois au-dessus d'un avion du circuit, surtout si le leader annonce son break un peu tard. Chaque ailier regarde donc où les autres avions seront vraiment pendant toute sa descente. Il reste à 1 500 ft tant qu'il passerait à moins de 1 000 m d'eux avec moins de 420 ft d'écart. Il compte aussi avec le 360 qu'un avion peut faire pour lui céder le passage. Sans cela, un avion du circuit passait parfois à moins de 100 m de lui.
- **Les volets et le train attendent la bonne vitesse** : si l'avion vire en base encore trop vite, avec un fort vent arrière, ils ne sortent qu'une fois sous leur limite.
- **Les volets rentrent au freinage**, sur la piste, après un complet : règle donnée par la VEAF en décembre 2026, sans document publié.
  Un toucher garde les volets de décollage.
  La règle vaut aussi pour les ailiers et pour les autres avions.
  Rien ne change pour un avion sans volets, ou dont les volets bougent seuls.
- **Rapide derrière lent, lent derrière rapide** : personne ne double dans le circuit. Celui qui est derrière attend avec un 360, quel que soit son type. Avant un break, le pilote compte aussi avec le temps qu'un avion rapide gagne en ralentissant plus tard. Les tests volent les 36 couples d'avions.
- **Les textes** sont communs. Un morceau entre crochets ne s'écrit que si l'avion a de quoi le faire : `[flaps:, volets sur {takeoff.flaps}]`, ou `[!flaps:…]` pour le contraire.
- **Les mauvaises réponses** changent aussi. « Je sors les volets trop tôt » n'a pas de sens sans volets : l'option porte `for: "flaps"`, et une autre la remplace.
- **Les sources** : un texte appuyé sur le manuel d'un autre avion devient « à valider » pour celui-ci. `aircraft`, dans `sources.json`, dit de quel avion parle une source.
- **Les sons** : les phrases qui disent le type de l'avion sont enregistrées pour chaque avion. Il y en a 69 par avion, soit 10 Mo pour les quatre.
- **Les tests** : `tests/aircraft` vole 157 exercices sans faute avec chaque avion, seul, à deux et à quatre. Ils vérifient les limites, le toucher, les virages et la distance entre les avions. D'autres vols placent un avion partout dans le circuit : jamais deux en finale, et plus d'un mille entre eux. Un break à quatre annoncé de 0 à 14 s après l'ouverture de sa fenêtre garde aussi 900 m, ou 400 ft d'écart. Les vols de l'A-10C sont restés identiques, au chiffre près : seule la descente d'un ailier au-dessus d'un avion du circuit a changé.

### Les réglages du pilote : ce qui est décidé

Demande de la VEAF du 2026-12-23 : un écran de réglages lié au pilote, avec l'indicatif et les touches, et d'autres réglages plus tard.

- **Indicatif** : il se choisit à l'accueil, à côté de l'avion, pour les exercices et les leçons (demande de la VEAF : dans les réglages, on ne le trouvait pas). C'est une patrouille de la VEAF, dans l'ordre de la liste (Archer, Arctic, Astro, Nickel, Nitro, Ninja, Bengal), sans numéro : un avion seul dit juste « Archer ». Il vaut pour tous les exercices : la tour l'emploie aussi. Blade est une patrouille d'hélicoptères : `kind`, dans les données, le dit. Aucun avion ne porte ce nom, et un ancien réglage « Blade » revient à Archer.
- **Avion** : il se choisit à l'accueil depuis qu'il y en a plusieurs. Le choix vaut pour tous les exercices, et reste d'une visite à l'autre.
- **Touches** : chaque action a la sienne, et le pilote peut la changer. Les chiffres et les touches du système restent fixes.
- **Volume** : un seul curseur pour tous les sons, de 10 à 100 %, sous le journal radio et dans les réglages. Il ne descend pas à zéro : pour couper les voix, il y a la case « Voix », et un silence sans raison passerait pour un bug. Dans les réglages, « Écouter un message » sert à le régler.
- **Voix, effet radio et bip** : les mêmes réglages que pendant le vol. « Voix » coupe les messages parlés, et « Effet radio » est alors grisé. « Écouter » marche toujours. Le bip sert en temps réel, et avant un message sur la fréquence de la patrouille, dans tous les modes. Avant, une seule case « Son » réglait les voix et le bip : son choix est repris pour les deux.

### Les réglages du pilote : comment c'est fait

Ces choix restent à valider.

**L'enregistrement.**

- Les réglages sont un seul objet, enregistré en JSON dans le navigateur, avec un numéro de version.
- `src/settings/useSettings.ts` est le seul fichier qui sait où ils sont gardés. `src/account` en fait une copie dans le compte du pilote, s'il en a un.
- Chaque valeur est contrôlée à la lecture. Une valeur illisible, ou qui n'est plus proposée, revient à sa valeur par défaut. Les autres restent.
- Le moteur ne lit pas les réglages : l'interface lui donne l'indicatif et l'avion, comme la météo.

**Le volume.** Tous les sons passent par un même gain (`setVolume`, dans `src/audio/parts.ts`), même un fichier joué en entier : sur un iPhone, le volume d'un élément audio ne change rien. Le gain est le carré du réglage, car l'oreille n'entend pas la moitié d'un niveau comme la moitié d'un son. Un changement s'entend tout de suite, même pendant une phrase.

**Le son de l'indicatif.**
Enregistrer chaque phrase pour chaque indicatif demanderait environ 20 000 fichiers.
L'app enchaîne donc trois morceaux, comme les étiquettes du niveau 2 : le terrain, l'indicatif, puis le reste de la phrase d'un seul tenant.
L'indicatif est toujours d'un seul tenant : « Archer », « Archer leader », « Archer 2 ». Coupé en deux, il laissait entendre une pause.
La place dans le circuit et ce qui suit une direction sont aussi des morceaux à part.
« Kobuleti », « Archer », « finale 07, pour un toucher ».

Couper aussi le reste de la phrase à chaque virgule donnerait moins de fichiers, mais une phrase plus hachée.

**Un mot français après un mot anglais.**
Après « break », la voix de synthèse disait « main » à l'anglaise.
L'app écrit « brèque » pour la voix à la place de « break », dans tous les exercices : sinon, la fin du mot ne s'entend pas, et « main » se dit en anglais. Le texte affiché ne change pas.

**Un son refait** garde le nom de son fichier, qui dépend de sa phrase.
Son adresse porte le numéro de l'essai (`?take=3`) : le navigateur demande donc le nouveau son, même s'il garde les anciens 30 jours.

**Les touches.**

- Une touche est repérée par ce qu'elle écrit, pas par sa place : `A` reste la lettre A sur un clavier AZERTY comme sur un QWERTY.
- Sont refusés : les chiffres et leurs touches sur la rangée du haut, l'espace, Tab, les flèches, les touches F1 à F12, et les combinaisons avec Ctrl, Alt ou Maj.
- Une touche déjà prise est refusée, et l'app dit à quoi elle sert.
- Échap annule le changement, sauf pour l'action « Fermer », qui peut la reprendre.
- Une action ajoutée plus tard ne change pas les touches du pilote. Si sa touche de départ est déjà prise, elle en reçoit une autre.
- Sur un bouton, `Entrée` et l'espace appuient toujours sur ce bouton.

**L'avion.**
Un exercice donne la liste des avions qu'il accepte dans `aircraft`.
Ajouter un avion demande son fichier de données, et son nom dans cette liste.
Le nom dit à la radio (« un A-10 ») vient de la fiche de l'avion.

### Les comptes facultatifs : ce qui est décidé

Demande de la VEAF du 2026-12-25.

- **L'app est ouverte à tous**, et on peut voler sans compte. Le compte garde les réglages et la [progression dans les leçons](#la-progression-du-pilote) d'un appareil à l'autre. Il ne garde pas les vols : le [journal des vols](#le-journal-des-vols) reste dans le navigateur.
- **Trois façons d'en créer un** : l'inscription publique, en nombre limité ; Discord, avec une place assurée pour les membres et les cadets ; un lien d'inscription donné par l'administrateur, hors quota.

### Les comptes facultatifs : comment c'est fait

Ces choix restent à valider.

- **Un service à part**, dans `server` : FastAPI et SQLite. L'app l'appelle une fois à l'ouverture. Sans réponse valable, elle ne parle pas de compte.
- **Données gardées** : pseudo, mot de passe haché avec argon2 ou identifiant Discord, réglages, progression dans les leçons, façon d'entrer, date de création, date de dernière connexion. Pas d'adresse mail : un mot de passe oublié se change avec un lien de l'administrateur.
- **Réglages** : un compte neuf prend ceux de l'appareil. Ensuite, ceux du compte remplacent ceux de l'appareil à l'ouverture, mais jamais pendant un vol. Un changement que le service n'a pas reçu est donc perdu à l'ouverture suivante. L'écran le dit tant que le compte ne l'a pas.
- **Quota** : chaque requête prend le verrou d'écriture de la base avant sa première lecture. Deux inscriptions simultanées passent l'une après l'autre, et ne voient jamais la même dernière place. Le quota vaut 0 au départ.
- **Discord** : OAuth2 avec `state` et PKCE, portées `identify` et `guilds.members.read`. Les rôles sont lus à la connexion et ne sont pas gardés. Si Discord ne donne pas les rôles, l'app ne crée pas de compte : un membre prendrait une place publique.
- **Liens** : le jeton est après « # » dans l'adresse. Aucun serveur ne le voit dans ses journaux, et la base n'en garde que l'empreinte.
- **Connexion** : un jeton tiré au hasard, dans un cookie `HttpOnly`, `Secure`, `SameSite=Lax`. La base garde son empreinte, donc une déconnexion ou une suppression vaut tout de suite. Il n'y a pas de clé secrète à créer.
- **Requêtes d'un autre site** : le service refuse toute requête qui change quelque chose si l'en-tête `Origin` n'est pas l'adresse de l'app.
- **Un seul nom de domaine** : le conteneur de l'app passe `/api` au service des comptes, qui n'est joignable que par lui. Derrière le reverse proxy commun, l'app prend la dernière adresse de `X-Forwarded-For`, même privée : ce que le visiteur y écrit ne compte pas. La CI le contrôle avec un vrai nginx-proxy.
- **Essais limités** : par adresse IP, et par adresse et pseudo. Le compte est en mémoire : le service tourne donc en un seul processus.
- **Requêtes en même temps** : le service en traite quelques-unes à la fois, et les autres attendent leur tour. Celles qui attendent Discord ont leur propre file. Le serveur web limite aussi les demandes de chaque adresse.
- **Deux onglets** : le cookie est commun aux onglets d'un navigateur. L'app envoie donc le numéro du compte affiché, et le service refuse un changement ou une suppression si le cookie est celui d'un autre compte. L'onglet montre alors le bon compte.
- **Suppression** : SQLite efface vraiment ce qui est supprimé (`secure_delete`). Une sauvegarde faite après une suppression ne contient plus le compte.
- **En-têtes** : aucun autre site ne peut afficher l'app dans un cadre, et la page ne charge rien d'ailleurs.
- **Administrateur** : il n'y en a qu'un, créé au premier démarrage. Son compte ne peut pas être supprimé depuis l'app.

### La progression du pilote

Demande de la VEAF du 2026-12-26 : le menu montre à chaque pilote où il en est, leçon par leçon.

**Décidé.**

- Les états : « pas commencée », « commencée », « vue », puis, selon l'exercice lié, « à retravailler » (nombre d'erreurs, et fiches à revoir) ou « réussie » (sans erreur).
- Pendant une leçon, c'est l'app qui vole et parle : les erreurs viennent donc de l'exercice lié.
- L'app garde le meilleur et le dernier résultat, pas les vols.
- Sans compte, dans le navigateur. Avec un compte, sur le serveur, avec une fusion à la connexion.
- Un bouton efface tout, avec une confirmation.

**Comment c'est fait.**
Ces choix restent à valider.

- **Le résultat d'un exercice** va à la leçon d'où le pilote l'a lancé avec « À vous ». Lancé depuis l'accueil, il va à la leçon qui montre ce vol (`lessonOfFlight`).
- **Compte** : les erreurs sont celles du bilan. Une erreur rattrapée compte, comme au bilan.
- **Un vol incomplet** (étape sautée, message dit par l'app) sans erreur ne dit rien. Un vol arrêté faute d'autorisation est à retravailler.
- **L'état affiché** vient du dernier résultat. Une leçon déjà réussie le dit à côté.
- **Le format** (`src/progress/progress.ts`) a un numéro de version. Chaque valeur est contrôlée à la lecture. Une version plus récente n'est ni lue ni écrasée.
- **Par leçon et par rôle** : les leçons du dernier ailier gardent leurs résultats sous le rôle `wingman`, les autres sous `lead`. L'exercice de la leçon donne le rôle (`role.ts`). Un autre rôle ne changera pas le format.
- **Leçon renommée** : sa fiche de données liste ses anciens noms dans `formerIds`. Une leçon retirée reste enregistrée, pour un appareil qui l'a encore.
- **Fusion** : deux copies se combinent dans n'importe quel ordre sans rien perdre. « Repartir de zéro » garde sa date, et efface aussi les résultats plus anciens d'un autre appareil. Une horloge en avance ou en retard peut faire perdre un résultat fait juste après.
- **Deux appareils** : chaque envoi donne le numéro de la version lue. Le service refuse s'il a changé, et l'app relit, fusionne et renvoie.
- **Ordinateur partagé** : la progression faite sans compte n'entre dans un compte que si le pilote le dit, à la connexion. La copie d'un compte sur l'appareil est rangée sous son nom. Elle est effacée à la déconnexion, sauf si le compte n'a pas tout reçu.
- **Sans réseau** : l'app garde les résultats et les envoie au prochain échange.
- **Taille** : 48 Kio au plus par compte.

### Suggérer ou signaler

Demande de la VEAF du 2026-12-26 : un bouton pour envoyer des remarques, qui arrivent dans un salon Discord.

- **Partout** : à l'accueil, en leçon, en vol et au bilan. Le vol ou la leçon s'arrête pendant ce temps. Un examen blanc ne s'arrête jamais : le bouton y est caché jusqu'au bilan.
- **Ce qui part** : l'idée ou le problème, le texte, un pseudo facultatif, et ce que la fenêtre montre avant l'envoi (`src/feedback.ts`) : mode, leçon ou exercice, étape ou écran, avion, terrain, piste, heure du vol, version. La demande part sans le cookie ni le numéro du compte.
- **Le déroulement du vol** part aussi si le pilote le veut : voir [Le journal des vols](#le-journal-des-vols). La case est cochée si un vol est à l'écran, ou s'il a fini depuis moins de 5 minutes. Le pilote peut tout lire avant l'envoi. Si le vol n'est pas fini, la fenêtre prévient que le fichier dévoile la piste et les autres avions, et ne les montre pas d'elle-même.
- **La piste** reste cachée si le pilote doit encore la trouver : la fenêtre dit « pas encore trouvée ».
- **Sans le service**, ou si l'envoi échoue, le texte reste et le pilote peut le copier. Le texte copié tient toujours dans un message Discord, sous 2 000 caractères. Si c'est trop long, l'app raccourcit les détails, jamais le texte du pilote.
- **Le vol, dans ce cas**, est un fichier à part : « Télécharger le vol » donne le même contenu et le même nom que l'envoi direct. Le pilote le glisse dans son message. La fenêtre prévient encore si le vol n'est pas fini. Avant, le vol était dans le texte copié, et Discord le refusait (retour de la VEAF du 2026-12-27).
- **Dans le service** (`server/accounts/feedback.py`) : un webhook Discord, dont l'adresse ne sort ni dans une réponse ni dans le journal. Discord montre le texte tel qu'il est écrit, sans lien, sans mise en forme et sans notifier personne. Le nombre d'envois est limité par adresse IP et au total. Rien n'est gardé. Si le salon est un forum, Discord refuse le premier envoi : le service recommence une seule fois avec le nom d'un fil, et s'en souvient jusqu'à son arrêt. Le journal ne note que des nombres et des noms de champs connus. Le déroulement du vol arrive en fichier JSON joint au message, après un contrôle de sa forme et de sa taille (`server/accounts/flight.py`). Le service accepte 300 Kio par remarque. Discord accepte [20 Mio par fichier](https://docs.discord.com/developers/reference#uploading-files).

### Les scénarios

Décision de la VEAF du 2026-12-28 : un vol se décrit dans un petit fichier, que chacun peut refaire et partager.
Le code est dans `src/scenario`. Il n'a ni horloge ni hasard à lui : `src/sim` et `src/exercise` ne changent pas.

**Un scénario dit la situation, jamais l'aide.**
Le même scénario se vole en découverte comme en examen blanc.

**Le format** (`format.ts`) est un objet JSON, avec `format`, `version` et un choix par ligne :

```json
{
  "format": "veaf-academy-scenario",
  "version": 1,
  "title": "Arrivée à deux, vent faible",
  "flight": "arrival",
  "airfield": { "among": ["kobuleti", "kutaisi"] },
  "wingmen": 1,
  "others": { "random": true },
  "windKt": { "between": [5, 8] }
}
```

| Valeur | Sens |
|---|---|
| `"kutaisi"`, `1`, `true` | Cette valeur |
| `{ "random": true }`, ou rien | Au hasard, parmi tout ce que l'app sait faire |
| `{ "among": [...] }` | Au hasard parmi cette liste |
| `{ "between": [min, max] }` | Au hasard dans cet intervalle, pour les nombres de la météo |

- **Les choix** : `aircraft`, `callsign`, `flight`, `airfield`, `controlled`, `wingmen`, `role`, `together`, `from`, `points`, `others`, `mistakes`, `runway`, `windFromDeg`, `windKt`, `temperatureC`, `qnhHpa`. S'y ajoutent `title`, `about` et `number`, facultatifs.
- **Sans avion ou sans indicatif**, le scénario prend ceux du pilote.
- **La météo** se choisit dans l'éditeur ou dans un fichier, pas à l'accueil. Elle reste dans les limites de l'exercice. Elle est fixe à Kobuleti avec un contrôleur. À l'approche ILS, le vent est fixe.

**Le tirage** (`draw.ts`) se fait avant le vol, à partir d'un numéro de 1 à 999 999.

- Le même scénario et le même numéro donnent la même situation, à chaque niveau d'aide.
- Chaque choix a sa propre suite de nombres : fixer le vent ne change pas l'avion tiré.
- Les choix se tirent l'un après l'autre, parmi ce que les précédents laissent. Un tirage est donc toujours jouable.
- Le reste du vol vient de `newFlight`, comme avant. Des tests comparent les deux, exercice par exercice.
- **Un scénario impossible est refusé**, avec la raison : une approche ILS à Krasnodar, ou un choix qui ne sert dans aucun des vols possibles.
- **Une différence avec les vols d'avant** : pas à pas, le dernier ailier a maintenant la même situation qu'aux autres niveaux.
- **Une autre version de l'app** peut donner un autre vol pour le même numéro, si les exercices ont changé.

**Refaire et partager.**

- Le numéro est affiché avant un vol tiré au hasard, et il est gardé dans [le journal des vols](#le-journal-des-vols) avec le scénario.
- « Refaire ou partager un vol », à l'accueil, refait le dernier vol, prend un numéro, enregistre un fichier et en ouvre un. Aucun compte n'est nécessaire.
- Un fichier de « Exporter le dernier vol » contient le numéro : tout le monde vole la même situation.

**Un fichier vient de n'importe qui.**
`readScenario` le vérifie en entier avant de s'en servir : 20 000 caractères au plus, aucun champ inconnu, chaque valeur dans la liste de l'app, textes courts et sans signe invisible.
Un fichier d'une version plus récente est refusé, avec un message qui le dit.
Le titre et le texte s'affichent tels quels, jamais comme du HTML.

#### L'éditeur

Décision de la VEAF du 2026-12-28 : chacun peut préparer un scénario dans l'app, sans compte et sans serveur.

- **Sa place** : « Préparer un scénario », dans « Refaire ou partager un vol », à l'accueil. Un pilote qui ne s'en sert pas ne voit qu'un lien de plus, dans un bloc replié. Un scénario importé se modifie avec « Modifier dans l'éditeur » : l'accueil vole ensuite la version modifiée.
- **Le point de départ** : rien, les choix de l'accueil, le dernier vol ou un fichier.
- **Chaque choix du format** a son champ (`ParamEditor.vue`) : une valeur, « Au hasard », une liste, ou un intervalle pour la météo. Les valeurs viennent de `format.ts` et des données : un nouveau terrain apparaît tout seul.
- **Tous les choix restent visibles**, contrairement à l'accueil. L'éditeur dit si un choix ne sert pas, et quelle météo est possible avec les autres choix (`weatherLeft`).
- **Deux choix qui ne vont pas ensemble** : la raison s'affiche tout de suite, en bas de la page. Le brouillon est gardé, mais il ne peut être ni essayé ni exporté.
- **Cinq exemples de vols** montrent tout, météo et autres avions compris : ils sont pour l'auteur. « Garder ce vol pour tous » écrit le numéro dans le scénario.
- **« Essayer »** lance le vol au niveau d'aide choisi, sans la page qui présente le vol. À la fin, l'auteur revient à l'éditeur, avec les mêmes exemples.
- **Les scénarios sont gardés dans le navigateur** (`store.ts`), à chaque changement, 50 au plus. L'app prévient que ceux qui ne sont pas exportés sont perdus si le navigateur est vidé, et la liste dit lesquels ne le sont pas. Si le navigateur refuse d'en garder un, il reste dans la liste tant que l'app est ouverte, et l'app le dit.
- **Ce qui est gardé est relu comme un fichier** : `readScenario` le vérifie. Un scénario que l'app ne sait plus lire reste dans la liste, avec la raison.
- **Pas encore** : plusieurs autres avions placés à la main, un événement à un moment du vol, un aperçu sur la carte. Il faudrait étendre le moteur et le format.

#### La suite

La bibliothèque et les examens officiels existent : voir [La bibliothèque des instructeurs](#la-bibliothèque-des-instructeurs) et [Les examens officiels](#les-examens-officiels).

### La bibliothèque des instructeurs

Un instructeur publie un scénario, et tous les pilotes le trouvent à l'accueil, même sans compte.
Ces choix restent à valider.

- **Qui est instructeur** : l'administrateur le décide, compte par compte, dans sa page. Il l'est lui-même d'office. Le rôle Discord ne sert pas : il n'est lu qu'à la connexion, et tous les comptes ne viennent pas de Discord. Le droit est lu à chaque requête : le retirer vaut tout de suite.
- **Publier** : le bouton est dans l'éditeur, pour un instructeur seulement. Il faut un titre. Personne ne relit avant. Le brouillon garde le numéro de l'exercice, et l'éditeur dit si les pilotes voient la dernière version.
- **Modifier et retirer** : l'auteur seulement. L'administrateur peut retirer, pas modifier.
- **À l'accueil** : « Exercice d'un instructeur » apparaît quand il y a au moins un exercice. Le pilote choisit son niveau d'aide. Sans numéro dans le scénario, chaque vol est un nouveau tirage.
- **Un exercice impossible** pour cet avion ou cette version de l'app reste dans la liste, grisé, avec la raison.
- **Le lien** : `/#exercice=12`. Pendant un vol, l'app attend la fin pour l'ouvrir. Si l'exercice n'existe plus, ou si le service ne répond pas, l'accueil le dit. Un numéro ne sert jamais deux fois.
- **Un compte supprimé** laisse ses exercices, sans pseudo.
- **Dans le service** (`server/accounts/library.py`) : il contrôle la forme et la taille du scénario, 12 Kio au plus, et 200 exercices en tout. Il ne sait pas si le vol est jouable : l'app relit chaque scénario avec `readScenario` et `checkScenario`, comme un fichier venu de n'importe où.
- **Sans le service**, l'accueil ne change pas.

### Les examens officiels

Un instructeur ajoute un examen à un exercice publié : un seuil de réussite et une façon de parler.
L'exercice reste ouvert à tous pour s'entraîner.

- **Décidé par la VEAF le 1er janvier 2027** : les résultats restent dans l'app, et il faut un compte pour passer l'examen. Le pilote voit les siens, les instructeurs voient ceux de tous.
- **Le vol** est celui de l'examen blanc : rien n'est expliqué ni soufflé avant le bilan. Il finit une seule fois : on ne revient pas au terrain après le bilan.

Ces choix restent à valider :

- **Le seuil** est un pourcentage de messages justes, choisi par l'instructeur. L'app n'en conseille aucun. Une erreur rattrapée et un message jamais passé ne sont pas justes. C'est le compte du bilan (`markOf`), pas un second calcul.
- **Un vol arrêté** faute d'autorisation est toujours un échec. Un vol sans aucun message à passer aussi.
- **Un nouveau tirage à chaque essai**, fait par le service. Si le scénario a un numéro, tout le monde a la même situation.
- **Les essais** sont sans limite, et tous gardés. Le service en accepte 30 par heure pour un compte.
- **Un essai est noté dès le départ.** Le pilote le sait avant de commencer. S'il quitte ou ferme la page, l'essai reste « non terminé » : ce n'est pas un échec.
- **Le résultat garde l'examen de son jour** : titre, version de l'exercice, seuil, façon de parler et tirage. Modifier ou retirer l'exercice ne change rien aux anciens résultats. Si l'examen change pendant que le pilote le lit, il doit le relire.
- **Un résultat ne change jamais.** Le service accepte deux fois le même envoi, mais refuse une autre note.
- **Un envoi qui échoue** : l'app écrit le résultat dans le navigateur avant de l'envoyer, le dit au pilote, et réessaie quand ce compte revient. Un autre compte ne peut pas l'envoyer.
- **Un compte supprimé** emporte ses résultats.
- **La liste** montre les 500 derniers essais, et dit quand il y en a plus.

**Limite connue** : la note se calcule dans le navigateur, donc quelqu'un qui sait programmer peut en envoyer une fausse. L'instructeur valide de toute façon en vol, et la page des résultats le rappelle.

### Le journal des vols

Demande de la VEAF du 2026-12-26 : garder ce qui se passe dans un vol, pour comprendre un problème signalé.

- **De quoi refaire le vol, pas des positions.** Le moteur donne toujours le même vol avec les mêmes ordres. Le journal garde donc ce qui a été tiré au hasard, puis chaque action du pilote avec sa seconde de vol (`src/journal/format.ts`). Une nouvelle valeur tirée au hasard doit être ajoutée à `drawnFor`, et bornée dans `server/accounts/flight.py`. `replay.ts` refait le vol. Un test vérifie, dans chaque mode, que le vol refait finit dans le même état.
- **Le scénario et le numéro du tirage** (`draw`) y sont aussi, pour refaire la même situation : voir [Les scénarios](#les-scénarios). Une leçon et un ancien journal n'en ont pas. Le service refuse un champ qu'il ne connaît pas : l'app et le service se mettent en ligne ensemble.
- **Le moteur ne change pas.** Les écrans passent par `src/journal/live.ts`, `session.ts`, `lesson.ts` et `history.ts` : les mêmes fonctions que dans `src/exercise`, qui notent en plus ce qu'on leur donne. Une nouvelle fonction du moteur qui change le vol doit y être ajoutée, sinon le vol refait n'est plus le même.
- **Ce qui s'ajoute** : pauses, fiches ouvertes, regards sur la barre de temps, erreurs signalées, sons non joués, erreurs de l'app, fin ou abandon. Ni adresse IP, ni navigateur, ni compte.
- **Un autre navigateur** ne calcule pas les dernières décimales comme Node.js (`Math.sin`, `Math.hypot`). Un évènement tombe alors parfois un pas plus tôt ou plus tard, soit 0,1 seconde. Le vol refait attend donc, pendant 2 secondes au plus, le moment où l'action du pilote est possible. Les tests refont des vols dont ces décimales sont faussées.
- **Un vol qui ne se refait pas** est raconté quand même : `npm run flight` garde l'en-tête, refait le vol jusqu'à l'endroit où il casse, puis écrit seulement ce que le pilote a fait. La dernière ligne donne l'entrée du journal et la raison.
- **Un oubli que seul le bilan montre** est noté à part (`quiet`) : le récit ne parle pas d'une erreur signalée. Si l'app finit par l'expliquer au pilote, le journal le note aussi. Tant que le vol continue, le pilote qui lit son journal n'y voit pas cet oubli.
- **Une autre version de l'app** peut faire un autre vol. Le journal garde sa version et le dernier état connu : l'outil dit si le vol refait finit au même endroit.
- **Dans le navigateur** : les 10 derniers vols, 1,5 million de caractères au plus. Si le stockage est plein ou bloqué, le vol continue sans journal. Le pilote peut tout effacer dans les réglages.
- **Pendant les essais sur un PC**, `tools/try_accounts.py` écrit chaque vol dans `trial-flights/`. C'est lui qui donne l'adresse à la page : le vrai service n'a pas cette route, et un test le vérifie.

### L'erreur d'un autre avion : ce qui est décidé

Demande de la VEAF : un autre avion se trompe à la radio, et le pilote doit réagir.
Il y a quatre situations.

| Ce que fait l'autre | La bonne réponse | Origine de la phrase | S'il l'entend |
|---|---|---|---|
| Le pilote est sur la piste, au décollage ou à l'atterrissage, et l'autre s'annonce en finale | « Négatif Bengal, Archer sur la piste. » | VEAF | il remet les gaz, puis refait un tour |
| Le pilote est en finale, et l'autre annonce qu'il s'aligne | « Négatif Bengal, Archer en finale 07. » | à valider, sur le modèle de celle de la VEAF | il reste au point d'attente |
| L'autre annonce la mauvaise piste | « Négatif Bengal, piste en service 07. » | « négatif » en premier : VEAF, le reste est à valider | il redit son message avec la bonne piste |
| L'autre annonce sa vent arrière sans « numéro 2 », et le pilote est devant lui | « Bengal, Archer en base 07, numéro 2 derrière moi. » | la fin est de la VEAF, le début est à valider | il redit son message avec sa place |

- « Négatif » se dit en premier : l'autre s'arrête dès le premier mot. Ailleurs dans la phrase, il est accepté, avec un conseil.
- L'erreur arrive de temps en temps. Rien ne la signale à l'écran : il faut l'entendre.
- Le pilote a quelques secondes. Il appuie sur « Répondre à un autre avion », puis sur « Envoyer ».
- S'il se tait, l'app explique son erreur, avec un trait rouge sur la barre de temps.
- L'autre avion ne croise jamais le pilote : il finit par remettre les gaz, ou par attendre, de lui-même.
- Intervenir sans raison est aussi une erreur.
- Le choix « Erreurs des autres avions » de l'accueil les supprime. Il est sur « Oui » au départ.
- C'est un choix de l'exercice, comme le trafic (demande de la VEAF du 2026-12-25). Il sert avec et sans contrôle, quand le choix « Autres avions » n'est pas « Personne ».
- Avant, c'était un réglage du pilote. L'accueil reprend ce que le pilote avait choisi.

### L'erreur d'un autre avion : comment c'est fait

Ces choix restent à valider.

**Qui se trompe.**

- L'avion qui tourne dans le circuit se trompe de piste, ou oublie sa place. S'il s'annonce en finale quand le pilote est encore sur la piste, le pilote doit aussi le lui dire.
- Un **avion de passage** fait les deux erreurs les plus graves. Il vient une fois par vol au plus, et pour cela seulement. Il arrive de loin en finale directe, ou il roule du parking au point d'attente : il est alors au parking depuis le début du vol. Si un autre avion tourne déjà, il ne vient que du parking : après une remise de gaz, il n'y aurait pas de place pour trois dans le circuit.
- Cet avion de passage est la solution la plus simple. L'avion du circuit ne se pose jamais pour de bon, et ses tours sont calculés pour rester loin du pilote : il ne pourrait pas être au point d'attente au bon moment.
- L'avion qui remet les gaz le dit, monte dans l'axe, puis refait un tour. Il retrouve une place dans le circuit, et on peut être numéro 2 derrière lui. Il vire quand il y a la place derrière ou devant le pilote.
- Ensuite, l'avion du circuit continue ses touchers. L'avion de passage fait un toucher, puis quitte la zone : c'est la fin la plus simple.
- Le pilote aligné attend que l'avion qui remet les gaz soit passé avant de décoller.
- L'avion retenu au point d'attente suit la même règle que le pilote. Il s'aligne quand le dernier avion est passé devant lui, et que personne n'est en base ni en finale, pilote compris. Il annonce son décollage quand la piste est libre, puis il quitte la zone.
- L'avion de passage vient dans 40 % des vols. Une mauvaise piste arrive dans 12 % des messages de l'avion du circuit, et un oubli de sa place dans 50 % des cas où le pilote est devant lui.
- L'interface tire ces nombres, comme la météo. Avec le même tirage et les mêmes messages du pilote, le vol est le même.

**Le délai.**

- Le pilote a 12 secondes de vol, comme pour répondre à la tour. Le délai part à la fin de la phrase entendue. Pendant que le pilote prépare sa réponse, le temps passe à ×0,5.
- Une bonne réponse qui arrive un peu après le délai n'est pas une deuxième erreur.
- En accéléré, aucune erreur des autres ne commence : 12 secondes y passent en un instant. S'arrêter sur ces seuls messages donnerait la réponse. Une mauvaise piste ou un oubli passe à un message suivant, dit à ×1. L'avion de passage continue sa finale sans se tromper. Un avion en finale qui trouve le pilote sur la piste remet les gaz de lui-même.
- Tant qu'une erreur attend sa réponse, les boutons de vitesse ne font rien. Pendant le message lui-même, ils coupent le son, comme pour tous les autres. L'écran ne le montre pas : il dirait que quelqu'un se trompe.

**La réponse.**

- Le bouton « Répondre à un autre avion » est toujours affiché à côté de « Parler à la radio », ou dessous sur téléphone. Il ouvre directement les réponses, comme la touche `T`. Une fois la fenêtre ouverte, deux onglets passent de l'annonce à la réponse. Une seule liste dépasserait neuf choix.
- Tant que le pilote ne connaît pas la piste, le bouton est grisé et dit pourquoi. Il l'est aussi quand le pilote a supprimé les erreurs.
- La liste nomme le dernier avion entendu, qu'il ait tort ou raison. Rien d'autre n'y change pendant le vol. Ni elle ni le bouton ne disent donc que quelqu'un se trompe.
- « Négatif » est accepté partout, tant que le reste est juste et dans l'ordre. S'il vient après l'indicatif du pilote, la réponse passe, avec un conseil : le dire en premier arrête l'autre dès le premier mot.
- Pour une réponse composée fausse, l'app dit ce qui manque, ce qui est de trop, ou ce qui vient trop tôt.
- La liste a huit phrases, ou neuf étiquettes.
- Répondre ne passe aucun message du pilote et n'en efface aucun. Une phrase déjà prête revient après la réponse. Le délai du message suivant attend la fin de la situation.
- Une mauvaise piste ou un oubli n'arrive pas au moment où le pilote doit passer son propre message.

**La trajectoire de l'autre avion.**

- Son vol dépendait seulement de l'heure. Il dépend maintenant aussi des messages du pilote.
- L'état du vol garde la liste des **détours** : quel avion, à quelle heure, et lequel (longue finale, roulage, remise de gaz, nouveau tour, départ). La place d'un avion se calcule avec cette liste et l'heure.
- La barre de temps montre les messages radio : un triangle vert au-dessus pour un message du pilote, un disque bleu au-dessous pour un message reçu, une croix rouge au-dessus pour une erreur. Un message en erreur n'a que sa croix.
- Les marqueurs trop proches partagent un seul bouton, avec leur nombre. Au survol, au focus ou au toucher, une bulle donne l'heure, qui parle et la phrase. Les flèches passent d'un marqueur à l'autre.
- Les messages à venir et ceux que l'app a dits à la place du pilote n'ont pas de marqueur vert. En examen blanc, il n'y a pas de barre, donc pas de marqueur.
- La barre de temps garde l'état entier. Revoir un moment, reprendre de là et « Recommencer ce message » redonnent donc le même vol.
- Un test vérifie que les deux avions restent à plus de 1 NM l'un de l'autre en vol, que le pilote réponde ou se taise.

**Si le pilote se tait.**

- L'avion en finale remet les gaz de lui-même à 1,5 NM du seuil. L'avion au point d'attente voit le pilote et ne s'aligne pas.
- Pour une mauvaise piste ou un oubli, l'autre ne se corrige pas : il continue son tour, au bon endroit.
- Le silence n'est pas reproché si le pilote est sur le point de décoller : la piste sera libre à temps. Sa réponse reste juste.

### L'avion de passage vient de loin

Aucun avion n'apparaît en route : celui qui se pose en finale directe est là dès la première seconde (`visitor.ts`).

- Il parle dans les premières secondes : « Kobuleti, Nitro, un F-16 à l'ouest, je rappelle en finale 07. » La VEAF a validé la phrase. Il ne donne pas de minutes.
- Il nomme la piste. Un pilote sans la météo l'apprend donc de lui.
- Il suit l'axe de la piste et ralentit. À 6 NM, il regarde qui se pose. Si deux avions arrivaient trop près l'un de l'autre, il fait un 360 dehors, sans parler.
- Si le pilote annonce une longue finale, l'avion de passage lui laisse la place, dès 10 NM.
- **Son erreur** : entre 6 et 3 NM, il annonce sa finale alors que le pilote est sur la piste.
- Si le pilote n'est pas sur la piste, il annonce sa finale à 3 NM. Il fait un toucher, puis quitte la zone. Si la piste est encore prise à 1,5 NM, il remet les gaz.
- **Son heure** ne dépend pas de ce que fait le pilote. Elle est calculée au début, avec le vol d'un pilote seul et sans erreur : c'est ce qui rend la rencontre probable.
- Un ancien journal n'a pas `far` : son avion de passage apparaît encore à 4,5 NM, comme avant.

Mesuré sur 40 vols tirés au sort avec cet avion : l'erreur a lieu dans tous les vols, au pas à pas et en temps réel, même si le pilote attend 12 secondes avant chaque message.
Elle n'a pas lieu quand le pilote fait un toucher au lieu de se poser.
L'écart en vol reste au-dessus de 0,95 NM. Il descend à 0,55 NM si le pilote attend 25 secondes avant chaque message : il décolle au moment où l'autre remet les gaz.

### Les erreurs avec une tour

Avec une tour, l'avion qui passe avant le pilote se trompe aussi, et la tour le corrige (`corrections.ts`).
Le pilote n'a rien à dire.

| Erreur | L'échange |
| --- | --- |
| Collationnement faux | la tour parle, l'autre répète la mauvaise piste, « Négatif, Bengal, piste 25. », puis il collationne juste |
| Collationnement oublié | la tour parle, 5 secondes de silence, « Bengal, collationnez. », puis il collationne |
| Mauvaise piste | l'autre annonce l'autre piste, « Négatif, Bengal, piste 25. », « Correction, Bengal, base main gauche piste 25. », puis l'échange reprend |

- La VEAF a validé les quatre phrases nouvelles, avec celle de l'avion de passage. Elles sont dans les textes des exercices : `corrections` et `replies.fromFar`.
- Chaque erreur touche un échange sur dix, une au plus par échange : des parts choisies pour l'exercice. Elles sont tirées en dernier : le reste du vol ne change pas.
- Un échange commencé va à sa fin. Pendant le silence, la tour ne se tourne pas vers le pilote.
- Le choix « Erreurs des autres avions » de l'accueil les coupe. Avec une tour, l'aide dit qu'elle corrige, et que le pilote n'a rien à répondre.
- Au pas à pas, un échange corrigé fait un seul arrêt, comme les autres.

**Les sons.** Ces phrases sont dans la liste fermée, sans fichier de son. Un mot nouveau s'écoute avant d'entrer dans `src/audio/words.json`.

### Le pas à pas à l'écoute

Demande de la VEAF : au pas à pas aussi, les autres se trompent, et c'est au pilote de l'entendre.

- Le vol s'arrête après chaque message d'un autre avion, et après chaque échange de la tour avec un autre avion. Un échange entier fait un seul arrêt.
- L'écran montre les messages, puis demande : « Répondre » ou « Continuer ». Il est le même quand quelqu'un se trompe et quand tout est juste. Le retour vient après le choix.
- « Continuer » est faux s'il fallait répondre. L'app explique l'erreur, et le vol attend la bonne réponse.
- « Répondre » montre les réponses du temps réel. Une mauvaise phrase est barrée, avec la raison, et le pilote en essaie une autre. S'il n'y avait rien à répondre, l'app le dit, et le vol continue.
- Avec une tour, le pilote n'a rien à dire à un autre avion : répondre est toujours inutile, même quand l'autre se trompe. La tour s'en occupe.
- Une erreur compte comme un message faux de l'étape en cours. Au pas à pas, elle ne renvoie à aucune fiche. En temps réel, « Revoir la fiche » ouvre celle de cette erreur, dans la leçon « Les erreurs des autres avions ».
- La barre de temps montre la suite, volée sans erreur. Regarder plus loin donne donc la bonne réponse, comme pour toutes les autres questions du pas à pas.
- Le temps ne passe pas pendant l'arrêt. Il n'y a donc pas de délai pour répondre.

**Quand le vol ne s'arrête pas.**

- Les ailiers du pilote parlent. L'ailier qui suit un leader n'a aucun arrêt : c'est le leader qui répond.
- Le pilote ne connaît pas encore la piste en service : il ne pourrait pas répondre, et les réponses la donneraient.
- L'app montre l'effet d'un mauvais choix, ou le pilote a passé son dernier message.
- Le pilote a choisi « Non » à « Écoute des autres avions », à l'accueil. C'est le même réglage que « Erreurs des autres avions » en temps réel.

**Le même vol.** L'arrêt ne change rien au vol : un test compare la trajectoire et le journal avec et sans arrêts. `Flight` garde ce choix (`stops`). Un ancien journal ne l'a pas, et se rejoue comme avant.

**Le nombre d'arrêts**, mesuré sur 40 vols tirés au sort par cas, avec un autre avion (le moins, la médiane, le plus) :

| Vol | Arrêts | Dont erreurs |
| --- | --- | --- |
| Kobuleti, du parking, seul | 8, 12, 17 | 0, 2, 5 |
| Kobuleti, arrivée, seul | 7, 10, 17 | 0, 2, 4 |
| Kobuleti, départ à deux | 4, 6, 8 | 0, 0, 3 |
| Kobuleti, arrivée à deux | 7, 11, 13 | 0, 1, 3 |

Avec la tour, mesuré sur 24 vols par cas : 3 arrêts au départ de Kutaisi, 4 ou 5 à l'arrivée, 5 à Kobuleti avec un contrôleur. À Batumi, sur 70 vols, avant que le vent y choisisse la piste : 2 au départ, 4 à l'arrivée. À Krasnodar, sur 70 vols : 3 au départ et 4 à l'arrivée, mais 7 et 8 quand un avion vole aussi sur l'autre piste. En approche ILS, personne d'autre ne vole : aucun arrêt.

### Le pas à pas au clavier

Ces choix restent à valider.

- **Les mêmes touches qu'en temps réel** : un chiffre choisit une réponse ou une phrase, la touche « Envoyer le message » (`Entrée`, au départ) continue, et la touche « Fermer » revient en arrière. Il n'y a donc aucun réglage de plus.
- Chaque réponse porte son chiffre, et le bouton pour continuer porte le nom de sa touche. Sur téléphone, rien de cela ne s'affiche.
- Une réponse déjà refusée garde son chiffre : les autres ne changent pas de place.
- `src/components/stepKeys.ts` appuie sur le bouton affiché (`data-pick`, `data-go`, `data-back`). L'écran et le clavier ne peuvent donc pas se contredire.
- Une touche qui reste enfoncée ne compte qu'une fois. Les touches ne font rien pendant qu'on écrit dans le Scratchpad, ni sous une fenêtre ouverte.

### L'affichage sur téléphone

Ces choix restent à valider. Mesuré sur des écrans de 375 × 667, 390 × 844, 667 × 375 et 844 × 390.

- **Debout**, la carte, les cadrans et la barre de temps restent en haut, et la suite défile dessous. Ils prennent 365 px sur 667, au lieu de 513 : les voyants du train, des volets et des aérofreins n'ont que leurs mots, et la ligne de la carte VAC ne prend de la place qu'avec la carte.
- **Couché**, l'écran a deux colonnes : le vol à gauche, qui ne bouge pas, et ce que le pilote doit faire à droite. Avant, la carte et les cadrans remplissaient l'écran, et les phrases étaient dessous. La variante `beside` de `src/style.css` dit quand. Les boutons + et − n'y sont pas : deux doigts font pareil.
- `FlightDisplay` mesure la place qu'il couvre (`--display`) : ce que la page montre arrive juste dessous.

### L'hélicoptère de passage

La VEAF : les hélicoptères de Blade ne font pas comme les avions, ils arrivent droit vers le parking, et on les évite.
Le reste est à valider.

- Un Huey vient dans trois vols sur dix, jamais quand le pilote a demandé à être seul.
- Il vole à 90 kt et à 300 ft. Il vient du côté du parking, et parle à 5 NM. Avant, on le voit déjà arriver de plus loin. Il ne coupe donc jamais l'axe de la piste, et passe sous le circuit.
- Il ralentit, se pose au parking à côté du pilote, et y reste.
- Il dit deux phrases : « Kobuleti, Blade, un Huey au sud, arrivée directe parking. », puis « Kobuleti, Blade, posé parking. » La direction est celle d'où il vient vraiment.
- Il n'a pas de place dans le circuit : personne n'est numéro 2 derrière lui. Aucune réponse ne le nomme.
- Sa place dépend seulement de l'heure. Un test vérifie qu'il reste loin du pilote et des autres avions.

### Les points de report

C'est une option du vol, plus difficile, coupée par défaut (décision de la VEAF).
Elle vaut pour l'arrivée et pour le départ.
Sans elle, les vols sont les mêmes qu'avant : `tests/unchanged.test.ts` le vérifie.

**Sans contrôleur, tous les points sont justes**, à l'entrée comme à la sortie, sur tous les terrains (décision de la VEAF du 2026-12-29). Le pilote choisit. Avec la tour, rien ne change : c'est elle qui donne le point.

À Kobuleti, la carte VAC réserve chaque point à une piste :

| Piste en service | Entrée | Sortie |
|---|---|---|
| 07 | Black Sea, South | North-East, East |
| 25 | North-East, East | Black Sea, South |

**À l'arrivée**, le pilote passe deux messages.

1. Loin du terrain, il dit d'où il vient et choisit son point : « Kobuleti, Archer, un A-10 au sud, à 3 minutes de vos installations, je rappelle au point d'entrée Sierra. »
   « Un A-10 en arrivée », sans la position, reste juste : c'est une étiquette de plus (`or`, dans les données). Avec des ailiers, elle prend la place du piège sur le nom.
2. Au point, il choisit comment il s'intègre : « Kobuleti, Archer, un A-10 au point d'entrée Sierra, je rappelle en début de vent arrière 07. »

**Au départ**, il en passe deux aussi, après « airborne ».

1. Dans l'axe : « Kobuleti, Archer, je rappelle au point de sortie Echo. »
2. Au point : « Kobuleti, Archer, au point de sortie Echo, je quitte la zone et la fréquence, au revoir. »

- **Les noms** des points cardinaux se disent avec l'alphabet radio : « point d'entrée Sierra », « Echo », « November Echo ». Black Sea et les noms de l'AIP ne changent pas. La carte montre les deux, « Sierra (South) », ou « Sierra » seul quand la place manque.
- **« Point de sortie »**, au départ, suit le même modèle : à valider.
- **Tous les points** sont toujours dans la liste. Si le point sert l'autre piste sur la carte VAC, l'app le dit par une simple remarque (`offChart` dans les textes) : ce n'est pas une faute, et le bilan ne la compte pas. En examen blanc, elle ne dit rien. La remarque est une proposition, à valider.
- **Un terrain sans carte VAC**, comme Kutaisi, n'a que des points, donnés par l'AIP. Ils valent tous pour les deux pistes, sans remarque. L'app ne dessine pas de trajet : l'AIP n'en donne pas.
- **Sans la météo ni les autres avions**, rien ne donne la piste. L'app conseille le plus proche, dans le bloc météo et après une erreur, mais pas en examen blanc. Le pilote passe ensuite verticale terrain, pour voir la manche à air.
- **Le point d'entrée habituel** est le plus proche de la route du pilote (demande de la VEAF), parmi ceux qui mènent à la piste en service s'il y a une carte VAC, sinon parmi tous. Si rien ne donne la piste, il est choisi parmi tous les points de la carte : sinon, la route de l'avion la donnerait.
  L'app compte la longueur du trajet qui contourne la zone.
  C'est le point que l'app montre, nomme et rejoint, en leçon et quand le pilote ne dit rien.
  - Un autre point reste juste.
    À partir de 1 NM d'écart, l'app dit seulement quel point était plus près.
    Ce n'est pas une faute, et le bilan ne le compte pas.
    En examen blanc, elle ne dit rien.
  - Au départ, le pilote va où il veut. S'il ne dit rien, l'avion prend un point de sortie de la piste en service, ou, sans carte VAC, celui qui demande le plus petit virage.
- **L'altitude** : 2 000 ft MSL au plus, comme sur la carte. Seule la verticale terrain se fait à 3 000 ft MSL, au-dessus du plafond de la zone (décision de la VEAF). L'avion y reste s'il fait ensuite un break, et descend vers l'initial.
- **Le trajet d'arrivée** commence à 13 NM, et non à 10 : le point East est à 6,6 NM du terrain. À 13 NM, le pilote a encore 70 secondes au moins entre le départ et le message au point. À 12 NM, il n'aurait plus la minute prévue pour le premier message. L'avion contourne la zone, passe au point, puis va vers le terrain. Il ralentit à 220 kt dès le point : de là, il ne reste que 7 NM.
- **Après le point**, il vole comme les autres arrivées, sauf pour un break.
- **Pour un break**, il suit le trait plein de la carte jusqu'à l'axe, puis passe par l'initial de la carte, à 2,3 NM du seuil 07 et 2,4 NM du seuil 25 (demande de la VEAF). Il y passe son message, au lieu de 3 NM.
- Le virage vers l'axe se fait à 45° d'inclinaison, au lieu de 30° : avec 30°, l'avion serait encore en virage à l'initial. Le 45° est à valider. Les ailiers passent en échelon dès cette route : après l'initial, il ne reste qu'une trentaine de secondes avant le break.
- **Pour un break après la verticale terrain**, il part du côté opposé au circuit, à 45° d'inclinaison lui aussi, puis revient dans l'axe. Il ne traverse pas le circuit.
- **La finale directe** (demande de la VEAF du 2026-12-25) suit le trajet d'arrivée de la carte depuis le point, puis l'axe de la piste.
  - L'avion doit être dans l'axe, à la hauteur du circuit et à la bonne vitesse avant de rencontrer la pente de 3°. S'il manque de place, il rejoint l'axe un peu plus loin.
  - Il ne fait jamais de tour complet : moins de 200° en tout, du message au point jusqu'à la longue finale.
  - Quand il arrive du côté opposé au point, il doit faire demi-tour. Il tourne alors de 210 à 315°. Un test vérifie tous les points, dans les quatre directions.
- **Au départ**, il garde l'axe, puis suit la route de la carte vers le point.
- **Un point sans trajet sur la carte** (celui de l'autre piste, ou tous à Kutaisi) : l'avion contourne le circuit, jamais à travers.
  - En finale directe et vers l'initial, il va droit du point à l'axe, ou passe autour des coins du circuit.
  - Au départ, il dépasse la branche de vent traversier avant de virer.
  - Le virage large vers le début de vent arrière passe au-dessus du circuit, à 1 000 ft au moins. À Kutaisi, cela fait 2 150 ft MSL : au-dessus de la zone, qui s'arrête à 1 500 ft. L'avion remonte donc après le point.
  - Un point posé sur la limite de la zone, comme les trois de Kutaisi, se rejoint par l'extérieur.
- **Le message au point** se passe de 1,5 NM avant à 1,5 NM après. Le point le plus proche est le bon.
- **Dans les données** : deux étapes prennent la place de l'arrivée, et deux celle du départ (`points.instead`). Une phrase demande un choix par point avec `eachPoint`. Les noms viennent du terrain.
- Toutes les phrases sont à valider.

### Kutaisi, sans contrôleur

`auto-information-kutaisi` a pour `base` l'exercice de Kobuleti : mêmes étapes, mêmes phrases, avec le nom et les pistes de Kutaisi.

- **La fréquence** est celle de la tour, comme à Kobuleti (décision de la VEAF, sans document publié).
- **Le circuit** est main gauche sur les deux pistes (SERA.3225) : il change donc de côté avec la piste. Tant que le pilote doit trouver la piste, la carte le masque, et l'app dit pourquoi.
- **L'initial** est à 4 NM du seuil, comme avec la tour : un terrain n'a qu'une valeur, et c'est celle de la carte de l'app.
- **La verticale terrain** se fait à 3 150 ft MSL, avec ou sans les points de report : 2 000 ft au-dessus du circuit, et au-dessus de la zone.
- **L'arrivée par les points** commence à 16 NM, comme avec la tour, et non à 13 : la zone est plus grande qu'à Kobuleti, et l'avion doit être à 1 500 ft avant d'y entrer.
- **Pas encore là** : la place de dernier ailier, et des leçons propres à ce vol.
- **Tests** : `tests/kutaisi-alone.test.ts` vole chaque départ et chaque arrivée, avec les six avions, seul, à deux et à quatre, dans les deux modes et les deux sens de piste.

### Le journal radio

- Il montre tous les messages du vol, avec l'heure de vol et l'indicatif. Le plus récent est en bas.
- Il s'ouvre vide, dans tous les modes (demande de la VEAF) : le pilote prend la fréquence au moment où l'exercice commence, donc il n'a encore entendu personne. Un autre avion est connu quand il parle, ou quand on le voit sur la carte.
- Sans la météo, un message d'un autre avion donne la piste en service. Le tirage du vol le place assez tôt pour le premier appel. Pas à pas, la première question attend ce message, et une ligne dit d'écouter. Une explication sur la piste cite ensuite ce message, sauf en examen blanc.
- Si le pilote remonte pour relire, un nouveau message ne le ramène pas en bas. Un changement de taille ne compte pas comme un geste du pilote (`logScroll.ts`).
- Un message du pilote qui était faux, trop tôt ou inutile est en rouge, avec le mot « Refusé ».
- Un message sur la fréquence de la patrouille a un bord en pointillés et l'étiquette « Fréquence patrouille ».
- Il suit la barre de temps et « Recommencer ce message ».
- Il prend la place libre du panneau, aussi pendant que le pilote prépare son message. Il est réduit dans un examen sans les voix.
- En examen blanc, il montre seulement le dernier message émis et le dernier message reçu, jusqu'au bilan. Le pilote sait ainsi si on lui a répondu, même quand il n'a rien entendu.

### Le break avec du trafic

Seule une patrouille fait un break (décision de la VEAF du 2026-12-26) : il sert à espacer ses avions.
L'app ne le propose donc jamais à un pilote seul, ni comme bonne réponse, ni comme piège.
La règle reste la même : un seul avion dans chaque phase du circuit, et jamais deux avions en finale.

- **Au seuil**, si la place est libre, le leader vire.
- **Si la place est prise**, toute la patrouille fait un circuit blanc. Virer quand même est une erreur expliquée. Une patrouille ne prolonge pas dans l'axe.
- **La place** couvre tout le circuit court du break : le vent arrière à son arrivée, puis la base et la finale à son dernier virage, puis la piste. `spacing.ts` calcule où sera l'autre avion à ces moments.
- **L'autre avion** applique la même règle. Du break au dernier virage, il voit le pilote en vent arrière. Au dernier virage, il le voit en base, puis en finale. Il attend avec un 360, comme d'habitude.

**Le circuit blanc.**
C'est un tour sans break, qui laisse à la place le temps de se libérer.
L'avion passe la piste sans virer au break, fait le vent traversier, puis tout le vent arrière sur le tracé affiché. Il continue au-delà de la base, revient à l'initial et l'annonce de nouveau.
Sans contrôleur, le pilote doit l'annoncer sur la fréquence du terrain : « Kobuleti, Archer, circuit blanc, piste 07, 1 500 ft. »
La phrase est donnée par la VEAF, sans document publié.

- **L'altitude est facultative**, mais si le pilote la dit, c'est celle de l'initial. La manœuvre, la piste et l'altitude se disent dans n'importe quel ordre.
- **« Je rappelle à l'initial 07 »** en plus est juste aussi, sans remarque. Au retour, le pilote annonce l'initial de nouveau.
- **Il a 45 secondes** à partir du moment où le break n'est plus possible, soit à peu près jusqu'au virage en vent arrière. Cette durée est à valider. Avec 20 secondes, un pilote surpris ne trouvait déjà plus que les étiquettes de l'initial.
- **L'autre avion dit d'abord qu'il garde la place** : « Négatif Archer, Bengal en base 07. » La phrase est choisie par la VEAF, sans document publié. Il la dit une fois, au moment où la patrouille passe en circuit blanc.
- **Ce cas est une sécurité** : dans les mesures plus bas, les autres cèdent toujours à temps. Les tests le provoquent en plaçant un avion sur le chemin, juste avant le seuil.
- **Annoncer un circuit blanc quand la place est libre** n'est pas prévu : le vol suit l'étape, pas ce message.

La manœuvre vient d'un [document de simulation de la 3rd Wing](https://server.3rd-wing.net/public/Bureau_4thMEG/Procedures_communes/procedure_circuit_aerodrome_et_arrivee.pdf), § 3.5.1, et la VEAF l'a validée.

- **L'altitude** est celle de l'initial, tenue tout du long : 1 500 ft MSL sur les deux terrains. C'est 500 ft au-dessus du circuit à Kobuleti, et 350 ft à Kutaisi, où la carte limite les arrivées à 1 500 ft MSL et où le circuit est à 1 150 ft. La vitesse reste celle de l'arrivée, et la patrouille reste groupée.
- **Les sources** sont deux documents de simulation de la 3rd Wing, pas des textes officiels. Le premier décrit un retour de l'initial à l'initial par un « circuit large », sans changer d'altitude. Le second, [JTS, contenu théorique 0.94](https://server.3rd-wing.net/public/Photun/JTS%20-%20contenu%20theorique%200.94.pdf), lignes 511 à 515, dit que la patrouille ne se sépare pas et revient groupée.
- **Suivre le tracé du circuit** est une décision de la VEAF : aucun des deux documents ne dit par où passe le circuit large. Avant, l'avion revenait entre la piste et le vent arrière.
- **L'écart au tracé**, mesuré pour les cinq avions, à Kutaisi et à Kobuleti, sur les deux pistes, avec 5 et 15 kt de vent : environ 500 m à l'intérieur de chaque coin, le temps du virage. En vent arrière, 200 m au plus à la sortie du virage, puis environ 50 m au plus après le travers du seuil.
- **Avec la tour**, « Reçu » est accepté au début de la réponse, comme dans le premier document.
- Au deuxième initial, les autres laissent passer le pilote. Sur les 384 arrivées mesurées, aucune patrouille ne fait deux circuits blancs.

**La patrouille a la priorité.**

- **Les autres la laissent passer** à partir de l'initial, jusqu'à ce que son dernier avion ait quitté le vent arrière. Ensuite, elle est un avion comme un autre.
- **Avant l'initial, personne ne l'attend** (décision de la VEAF du 2026-12-28) : un autre avion vit sa vie. Avant, il lui laissait la place 60 secondes plus tôt.
- **Un 360 a toujours une raison.** Avant le break, l'autre avion calcule où il sera quand le leader arrivera en vent arrière, puis à son dernier virage. S'il n'est plus sur le chemin, il continue. Celui qui est en base ou en finale se pose d'abord.
- **Après le break**, il attend si la branche où il entre est prise. Pour virer en base, il regarde aussi si la piste sera libre à son arrivée en finale. Pour virer en vent arrière, l'état de la piste ne compte pas.
- **Après un 360**, son virage est parfois encore loin. Il juge la place au moment où il y sera, pas à la fin du 360.
- **Un avion déjà en vent arrière** n'attend pas son prochain virage. S'il doit gêner le break, il annonce son 360 et le fait aussitôt, avant le break (`inTheWay`, dans `spacing.ts`).
- **Celui qui fait un 360 a cédé la place** : le break est libre.
- Avant, un avion entré en vent arrière juste avant l'initial ne cédait qu'à la base, après le break. La patrouille faisait alors un circuit blanc que personne ne lui avait annoncé.
- **L'avion qui attend** est hors du circuit : il ne prend pas la place du vent arrière.

**Un break refusé se voit toujours.** Une phrase préparée avant le circuit blanc, et envoyée après, garde son sens : c'est le break qui est refusé, dans le journal et dans le bilan.
L'écran dit aussi ce que fait l'avion : « La place est prise par Bengal, en vent arrière : la patrouille fait un circuit blanc. »

En temps réel, l'avion passe sans virer. L'écran ne dit pas quand annoncer le break, ni le circuit blanc.

À deux et sans break, sur 192 arrivées avec un autre avion : aucun circuit blanc, et l'autre avion reste à 1,9 km au moins, à moins de 400 ft de hauteur d'écart.

Avec une patrouille de deux ou quatre, et un break, sur 192 arrivées par appareil, avec un A-10C dans le circuit :

| | A-10C | F/A-18C |
| --- | --- | --- |
| Circuits blancs, un par vol au plus | 12 | 5 |
| Écart le plus petit, à moins de 400 ft de hauteur d'écart | 1 232 m | 988 m |

Avant la décision, l'A-10C n'en faisait aucun sur les mêmes arrivées.

Pour les 360 des autres, l'app a volé 756 vols en A-10C avec un A-10C dans le circuit, avant et après le changement de règle.
Un 360 est utile si, sans lui, deux avions sont dans la même branche, ou si un avion est en finale avec la piste occupée.

| | 360 annoncés | Utiles | Sans utilité |
|---|---|---|---|
| Priorité jusqu'à « piste dégagée » | 1 487 | 901 | 586 |
| Priorité jusqu'à la fin du vent arrière | 827 | 818 | 9 |

Le même essai avec six autres couples d'avions donne moins de 5 % de 360 sans utilité.
Ceux qui restent sont à quelques secondes près : l'autre avion ne sait pas à quelle seconde le leader fera son break.
Sur les 2 016 arrivées en patrouille pour un break, avec les sept couples, aucun break n'est refusé, et l'autre avion reste à 985 m au moins.

### Les ailiers et le break

Le pilote choisit s'il a des ailiers. Depuis le 2026-12-28, ils peuvent aussi être tirés au hasard, mais seulement s'il le demande : « Au hasard », ou l'entraînement libre.
Il vole seul par défaut, ou il mène une patrouille de deux ou de quatre.
Pour un avion seul, les vols sont les mêmes qu'avant : `tests/unchanged.test.ts` le vérifie.

| | Sans break | Avec break |
|---|---|---|
| À deux | en formation jusqu'au toucher, le leader parle pour les deux | chacun son tour |
| À quatre | erreur expliquée : deux avions au plus par atterrissage (règle de la VEAF) | chacun son tour |

**Deux avions sans break.**

- L'ailier reste en formation du premier appel jusqu'au toucher. Il ne dit rien jusqu'au sol.
- Au sol, personne ne dit « sorti » (demande de la VEAF) : les deux avions se posent ensemble. Le leader regarde son ailier, puis dit « piste dégagée » une fois que l'ailier a quitté la piste lui aussi.
- « Piste dégagée » avant ce moment est trop tôt : l'app explique que l'ailier est encore sur la piste, et qu'il faut le regarder.
- La carte ne bouge que par la main du pilote, et de loin on ne distingue pas le bord de la piste. La [vue de près](#la-vue-de-près) garde donc l'ailier à l'image jusqu'à son roulage, avec les bords de la piste.
- « Archer leader, sorti » n'est pas une faute, une fois le leader sorti : c'est un message inutile, et l'app le dit. Il ne remplace pas « piste dégagée », qui reste à dire. Dans les données, c'est `aside`.
- Après un break, à deux ou à quatre, rien ne change : chacun dit « sorti ».
- Pour les autres, la patrouille compte pour un seul avion. Les règles du circuit et « numéro 2 » sont celles d'un avion seul.
- Chacun vise le milieu de sa moitié de piste. Au-delà de 5 kt de vent traversier, l'ailier est du côté d'où vient le vent (AFMAN 11-2A-10C, volume 3, § 3.27). Ce texte prévoit une approche de précision ou une longue finale. Le faire dans un circuit standard est une décision de la VEAF.
- L'ailier freine derrière le leader, et dégage après lui.
- Si le leader remet les gaz, l'ailier le suit. Aujourd'hui, aucun cas de l'app ne le demande au pilote.

**Le vol du break.**

1. L'initial se vole dans l'axe, à 250 kt et 1 500 ft MSL. Les ailiers passent en échelon, du côté opposé au virage.
2. Au seuil, le leader vire en palier. Les autres virent un par un, 10 secondes après le précédent (décision de la VEAF).
3. Le vent arrière se vole à 1 000 ft au-dessus du sol et à 180 kt, à 1,7 NM de la piste.
4. Le dernier virage est un demi-tour en descente. Il commence quand le seuil est à 45° derrière, pour chaque avion (règle de la VEAF). Il finit entre 1,3 et 1,5 NM du toucher et entre 410 et 490 ft, selon le vent. C'est la pente de 3°. Cette règle remplace le 1 NM et les 300 ft du manuel de l'US Air Force.
   Un circuit publié l'emporte : dans la fiche du terrain, `turnM` donne alors la distance entre le seuil et le début du virage. Kobuleti n'en a pas.
5. Tous se posent pour un complet, et dégagent à la dernière bretelle.

**Au sol**, à deux comme à quatre (demandes de la VEAF).

- **La sortie tardive** laisse de la piste aux suivants. Chacun garde sa vitesse après le toucher, et freine le plus tard possible, comme un avion seul : il atteint la vitesse de roulage à la dernière bretelle (demande de la VEAF). Un ailier qui se rapproche trop de l'avion précédent freine plus tôt. Un avion seul garde sa sortie d'avant.
- **L'attente** se fait sur la bretelle, l'un derrière l'autre (demande de la VEAF). Le leader va jusqu'au bout, et le dernier s'arrête juste après le point d'attente.
- **À 45°** : chacun s'arrête, puis pivote de 45°, pour éviter le souffle et les cailloux du précédent. Tous tournent du côté du parking : le souffle passe derrière l'extrémité de la piste. De l'autre côté, il irait vers la piste.
- **L'écart** est de 26 m entre deux avions à l'arrêt. La bretelle du dessin a 75 m entre le point d'attente et le taxiway : à 30 m, le quatrième avion serait encore avant le point d'attente. À quatre, le leader dépasse de 10 m l'axe du taxiway.
- **Le roulage** : personne ne bouge avant « piste dégagée » et l'annonce du roulage. Chacun s'aligne ensuite à son tour, quand le précédent est à 45 m.
- Les 200 m entre deux avions qui freinent, les 26 m, les 45 m et le côté du pivot sont des choix de l'app, à valider.

| Du toucher à la piste libre | Au début | Avec la sortie tardive | Avec le freinage tardif |
|---|---|---|---|
| À deux, sans break | 95 à 100 s | 85 à 86 s | 72 à 73 s |
| À deux, après un break | 65 à 78 s | 76 à 89 s | 79 à 81 s |
| À quatre | 109 à 119 s | 119 à 134 s | 127 à 136 s |

À quatre, le temps total ne baisse pas : l'écart entre deux touchers est plus grand, car le dernier virage se fait plus loin. Il est d'au moins 4 200 ft. Chaque avion reste 53 à 61 secondes sur la piste, avec au moins 205 m entre deux avions. Sur les 40 vols mesurés après un break, personne n'a remis les gaz.

**L'indicatif** suit celui dont on parle (règle de la VEAF).

| On parle de | Indicatif | Messages |
|---|---|---|
| la patrouille | « Archer » | premier appel, points, verticale terrain, initial, circuit blanc, « piste dégagée », roulage, « au parking » ; à deux sans break, vent arrière, base et finale |
| l'avion de tête | « Archer leader » | « break », « dernier virage et finale » après un break |
| un ailier | « Archer 2 » à « Archer 4 » | les mêmes que l'avion de tête |

Les autres disent aussi « Archer » : « numéro 2 derrière Archer ». Mettre l'un à la place de l'autre est une erreur expliquée.

**« On » pour la patrouille** (demande de la VEAF).

- Le leader dit « on » quand il parle pour la patrouille, au départ comme à l'arrivée : « on roule », « on décolle », « on rappelle ». Un avion seul garde « je ».
- « Aligné 07 » reste au singulier.
- Un message où un seul avion parle de lui ne change pas : « Archer leader, break », « Archer 2, break ».
- Les textes ne sont écrits qu'une fois, avec « je ». La table `wingmen.we` donne la forme en « on » de chaque verbe, et `scenario.ts` l'applique aux messages, aux pièges, aux erreurs, et aux phrases citées entre guillemets.
- Un test vérifie qu'aucune phrase du leader pour la patrouille ne contient « je » ni « j' ».

**La radio du break**, dictée par la VEAF.

| Moment | Qui | Message |
|---|---|---|
| En arrivant | le leader | « Kobuleti, Archer, quatre A-10 au sud, à 2 minutes de vos installations, on rappelle à l'initial 07 pour un break main droite. » |
| À l'initial | le leader | « Kobuleti, Archer, initial 07, pour un break main droite. » |
| Au virage | chacun | « Archer leader, break. », « Archer 2, break. » |
| Jusqu'à la fin de vent arrière | personne | silence |
| Au dernier virage | chacun | « Kobuleti, Archer 3, dernier virage et finale, piste 07, complet. » |
| Hors de la piste | chacun, sur la fréquence de la patrouille | « Leader, sorti. », puis « 2, sorti. », « 3, sorti. » et « 4, sorti. » |
| Après le « sorti » du dernier | le leader | « Kobuleti, Archer, piste dégagée. » |
| Quand tout le monde est arrêté au parking | le leader | « Kobuleti, Archer, au parking, on coupe, on quitte la fréquence, au revoir. » |

- **« Piste dégagée, je roule pour le parking »** en un seul message est juste aussi, seul ou en patrouille (« on roule »). L'app ne redemande pas le roulage ensuite.
- **Le vol finit au parking**, seul ou en patrouille (demande de la VEAF). Un seul message suffit, une fois tout le monde arrêté. « Au parking » et « je quitte la fréquence » sont obligatoires. « Je coupe » et « au revoir » sont facultatifs.
- **« Pour couper et quitter »** y est une erreur expliquée, comme « demande roulage » : c'est une demande à la tour, et ici personne ne répond.
- **« Sorti »** passe sur la fréquence de la patrouille, avec ou sans contrôleur. C'est une décision de la VEAF : son document radio donne la phrase avec l'indicatif.
- **Le silence** : annoncer le vent arrière ou la base après un break est une erreur expliquée.
- **« Piste dégagée »** rend la piste aux autres. Le dire avant que le dernier ailier soit sorti est une erreur expliquée. Un avion au point d'attente l'attend pour entrer sur la piste.
- **Seul**, le pilote suit la même séquence. Il dit « piste dégagée » dès qu'il est sorti, sans « sorti » avant : à valider.
- **Un autre avion dans le circuit** n'empêche pas le break : voir « Le break avec du trafic ».
- **Une entrée directe** en finale ou en base, avec des ailiers, est une erreur expliquée : elle amènerait tous les avions ensemble sur la piste.
- **Un toucher** aussi : une patrouille finit par un complet.
- **L'entrée en début de vent arrière** est possible à deux seulement.
- **« Dernier virage et finale »** et le virage direct vers la piste sont réservés à l'après-break. Un ailier qui a remis les gaz est seul dans le circuit normal : il annonce son vent arrière, sa base et sa finale, comme un avion seul.
- **« Un seul avion par branche »** vaut entre la patrouille et les autres, pas à l'intérieur de la patrouille. Personne ne passe entre deux de ses avions, et celui qui suit est « numéro 2 derrière » le dernier.
- **Aucun avion de passage** ne vient quand le pilote a des ailiers.
- **Au départ du parking** aussi, le pilote peut mener une patrouille : voir « Le départ en patrouille ».

**Les valeurs** sont dans le fichier de l'avion.
Un avion qui ne les a pas ne propose pas le break, ni les ailiers.

- **L'écart du vent arrière** est la seule valeur donnée : 1,7 NM. L'app en déduit l'inclinaison, avec la vitesse. En A-10C à 250 kt, elle obtient 47° et 1,5 G. La limite est de 70°.
- **Les sources** : le manuel de l'US Air Force [AFMAN 11-2A-10C, volume 3](https://static.e-publishing.af.mil/production/1/af_a3/publication/afman11-2a-10cv3/afman11-2a-10cv3.pdf) donne les 3 000 ft au moins entre deux avions au toucher (§ 3.22.1). Le manuel de l'A-10C de DCS donne 250 à 300 kt, mais 2 000 ft.

**Ce que le simulateur mesure**, avec 5 à 15 kt de vent, de face ou de travers, jusqu'à quatre avions.

- Le vent arrière passe entre 1,58 et 1,70 NM de la piste.
- Deux avions se posent à plus de 3 000 ft l'un de l'autre, donc les 10 secondes suffisent.
- Du break au toucher, tous restent dans la zone de contrôle.
- Deux messages d'ailiers ne se chevauchent pas.
- À deux sans break, les roues touchent à moins de 2 secondes d'écart. Les avions restent à 71 m au moins l'un de l'autre en vol, et à 42 m au sol.

**Comment c'est fait** (`wingmen.ts`).

- Les ailiers volent avec le même modèle que tous les avions. Ils reçoivent des ordres, sans trajet dessiné d'avance.
- En formation, chacun vise sa place à côté du leader. Il ralentit avant de passer derrière un autre avion.
- Avant son dernier virage, un ailier calcule son toucher avec le modèle de vol, vent compris. Il vire quand il se pose au moins 3 000 ft derrière l'avion précédent.
- Après un break, il remet les gaz si l'avion devant lui est encore trop près.
- La patrouille est dans l'état du vol : la barre de temps et « Réessayer » la ramènent aussi.
- Les phrases dont la forme vient de l'app sont à valider : `npm run to-validate` en donne la liste.

### Le départ en patrouille

À Kobuleti, sans contrôle, le pilote peut partir du parking avec un ou trois ailiers.
C'est un départ seulement : la patrouille décolle, se rassemble et sort de la zone. Elle ne fait pas de tour de piste.

**Ce que la VEAF a décidé.**

- Tous s'alignent ensemble sur la piste avant le premier décollage.
- Le leader choisit la façon de décoller : l'un après l'autre, avec 5 secondes d'écart, ou en même temps à deux.
- Le dernier ailier dit « 4, aligné. » quand il est arrêté à sa place sur la piste, et « 4, airborne. » quand il a décollé. À deux, c'est le 2.
- Le leader annonce ensuite « airborne » pour tous, sur la fréquence commune.
- **Sur la fréquence de la patrouille**, chacun dit « Leader » ou son numéro, puis l'information (règle de la VEAF). « Archer leader, sorti » n'y est pas une faute : l'app fait une remarque.
- **Le leader parle à tous de trois façons**, aussi justes l'une que l'autre : « Run up. », « Flight, run up. » ou « Archer, run up. » (règle de la VEAF). « Flight », ou le nom de la patrouille, précise qu'il ne parle pas à un seul ailier. Cela vaut pour tous ses messages sur cette fréquence, sans faute ni remarque.
- **Avant le premier appel**, le leader dit « Flight, on s'annonce. » sur la fréquence de la patrouille. Chaque ailier répond avec son indicatif, sur la fréquence du terrain ou de la tour. Le leader sait ainsi que tout le monde est sur la bonne fréquence.
- **Au premier appel qui suit**, le leader peut commencer par « Archer leader » (règle de la VEAF, sans document publié) : « Archer leader, Kutaisi, Archer, bonjour. »
  - Il finit ainsi l'annonce des ailiers, sur la fréquence où ils ont répondu, puis il appelle au nom de la patrouille.
  - « Archer leader » n'est juste qu'en premier, et « Archer » reste nécessaire. L'explication dit alors ce qui manque.
  - L'exemple reste la forme courte, et la fiche cite l'autre. Partout ailleurs, « Archer leader » pour la patrouille reste une erreur.
  - Dans les données, c'est `checkedIn`.
- **Le briefing de décollage** vient pendant le roulage ou au point d'attente, jamais avant le premier contact.
- **Le run-up** se fait une fois tous alignés, pour les jets seulement : le leader le demande, et chaque ailier répond à son tour.
- En sortant de la zone, la patrouille quitte la fréquence et le dit, comme un avion seul. L'oublier est une erreur.
- « Piste dégagée » ne se dit pas au décollage : « airborne » suffit.

**Les messages.** Les phrases du run-up et « 4, airborne. » viennent de la VEAF. « 4, aligné. » a été proposé par l'app et accepté par la VEAF. Aucune n'a de document publié.

| Moment | Fréquence | Message |
|---|---|---|
| Au parking, d'abord | patrouille | le leader : « Flight, on s'annonce. » |
| À tour de rôle | commune | « Archer 2. », « Archer 3. », « Archer 4. » |
| Au parking | commune | « Kobuleti, Archer, quatre A-10 au parking, bonjour. » |
| Avant le roulage | commune | « Archer, on roule pour la 07, pour une sortie par l'est, 2 000 pieds. » La sortie et l'altitude sont facultatives. |
| Au point d'attente | commune | « Archer, point d'attente 07, on s'aligne. » |
| Le dernier est à sa place | patrouille | « 4, aligné. » |
| Juste après | patrouille | le leader : « Run up. » |
| À tour de rôle | patrouille | « 2, run up, green. », « 3, run up, green. », « 4, run up, green. » |
| Tous ont répondu | commune | « Archer, aligné 07, on décolle. » |
| Le dernier a décollé | patrouille | « 4, airborne. » |
| Juste après | commune | « Archer, airborne, on rappelle en sortie de zone par l'est. » |
| À la limite de la zone | commune | « Archer, on quitte la zone par l'est, on quitte la fréquence, au revoir. » |

- Par les points de report, les deux derniers messages deviennent « airborne, on rappelle au point de sortie November Echo » et « au point de sortie November Echo, on quitte la zone et la fréquence, au revoir ».
- La patrouille garde l'axe de la piste : elle sort par l'est en 07, et par l'ouest en 25.
- Dire « airborne » avant le signal du dernier ailier est une erreur expliquée : un ailier est peut-être encore sur la piste.

**Le premier contact des ailiers.**

- C'est la première étape d'une patrouille au départ, pas à pas comme en temps réel (demande de la VEAF). Le journal est vide au début : les ailiers se taisent tant que le leader n'a rien demandé.
- Pas à pas, la question « Premier contact de la patrouille » a trois choix : demander aux ailiers de s'annoncer, appeler le terrain, ou rouler. Appeler le terrain est faux : le leader ne sait pas encore si ses ailiers sont sur la fréquence.
- La forme est libre : « annoncez-vous » et « check-in » sont acceptés aussi, avec « Flight », avec le nom de la patrouille, ou sans rien.
- Les ailiers répondent toutes les 3 secondes, comme au run-up, et chacun attend que la fréquence soit libre. À deux, seul le 2 répond.
- En temps réel, appeler le terrain avant est une erreur, expliquée comme les autres. L'explication ne parle pas de la fréquence : pour ce message, elle était la bonne. Appeler avant la dernière réponse est trop tôt, et l'explication dit qui manque.
- Sans demande pendant 60 secondes, le message compte comme oublié et l'exercice continue. Les ailiers se taisent toujours. Le leader peut encore le demander plus tard.
- **Dans les données**, `first` (dans `flights`) nomme cette étape, et l'ordre `checkIn` fait répondre les ailiers. En temps réel, ce sont les mots du leader qui donnent cet ordre. L'événement `checkedIn` attend la dernière réponse. `common: true` marque une phrase fausse qui était pour le terrain.

**Le run-up.**

- « Run up » avant « 4, aligné. » est trop tôt. « On décolle » avant la dernière réponse aussi. L'explication dit alors qui manque.
- Chaque ailier donne son résultat en entier : son numéro seul ne suffit pas (règle de la VEAF, 28 décembre 2026). Pour le briefing, le numéro seul suffit après le 2.
- **Le dernier ailier peut répondre dès que le précédent a fini**, au premier contact, au briefing et au run-up. Le délai de l'app entre deux réponses ne vaut que pour elle : le pilote ne l'attend pas (`comeForward`).
- Le pilote choisit à qui il parle, avec le même bouton que pour répondre à un autre avion : la fréquence du terrain ou de la tour, ou celle de la patrouille. Le nom de la fréquence est affiché avant l'envoi.
- Ce choix existe dans tout vol avec des ailiers, du début à la fin, même si aucun message n'est prévu pour eux. Il ne dit donc jamais quand s'en servir (`talksToFlight`). Le réglage du bip suit la même règle.
- Parler sur la mauvaise fréquence est une erreur expliquée, dans les deux sens. Le message reste à dire.
- Si le pilote se tait, la patrouille continue sans lui et l'exercice finit.
- Un avion seul n'a personne à qui l'annoncer : il n'a pas cette étape.
- Un ailier répond toutes les 3 secondes. Cette valeur est à valider.
- **Dans les données**, `runUp` dans la fiche de l'avion dit que c'est un jet. `runUpOnly` marque l'étape à sauter pour les autres. `flight: true` marque un message du pilote sur la fréquence de la patrouille.

**La façon de décoller** se choisit sur l'accueil, parce que le temps réel n'a pas de décision à cliquer. Aucune phrase radio ne l'annonce.

**La fréquence de la patrouille** (`Said.flight`, `useFlightRadio.ts`).

- Elle n'occupe jamais la fréquence commune : le pilote peut parler en même temps, et les autres avions ne l'entendent pas.
- Un message d'un ailier commence par un bip grave, et sa voix n'a pas l'effet radio. On la reconnaît sans regarder l'écran.
- Pendant l'accéléré, seul le bip est joué.

**Au sol.**

- Les avions roulent l'un derrière l'autre, puis attendent à 45° avant le point d'attente, à 26 m l'un de l'autre.
- Sur la piste, ils se placent de chaque côté de l'axe, à 45 m l'un derrière l'autre.
- La patrouille ne s'aligne pas quand quelqu'un est en base ou en finale.
- La piste est à la patrouille dès que le leader a dit « on s'aligne », avant même qu'elle bouge.
- Un autre avion arrive en fin de vent arrière pendant que la patrouille est sur la piste. Il fait un 360 si elle n'a pas encore annoncé son décollage.
- Une fois le décollage annoncé, il compare deux moments : l'envol du dernier ailier, et sa propre arrivée en finale. Il continue en base si le dernier est en l'air avant. Il passe alors le seuil 50 secondes au moins après le dernier envol. Cette marge est à valider.
- Derrière un avion seul qui décolle, personne n'attend : ni les autres avions, ni l'élève.
- Les 5 secondes viennent de la VEAF. Les 26 m, les 45 m et les délais des messages sont des choix de l'app, à valider.

**Ce que le simulateur mesure**, avec 5 et 15 kt de vent, sur les deux pistes.

| | À deux, 5 s d'écart | À deux, en même temps | À quatre |
|---|---|---|---|
| Écart minimal au sol | 26 m | 26 m | 26 m |
| Écart minimal en l'air | 106 m | 56 m | 105 m |
| Du premier message au dernier décollage | 4 min 15 s | 4 min 10 s | 5 min 15 s |
| Durée de l'exercice | 5 min 45 s à 6 min 20 s | 5 min 45 s à 6 min 20 s | 7 min 10 s à 7 min 40 s |
| Le dernier, au rassemblement | à 160 m, 1 920 à 2 000 ft | à 90 à 160 m, 180 à 1 880 ft | à 285 m, 2 000 ft |

- À quatre, sans les points, le rassemblement finit après la limite de la zone, à 8 ou 9 NM du terrain. L'exercice l'attend.
- Avec un autre avion dans le circuit, sur 624 vols, personne n'est venu à moins de 2 100 m d'une patrouille encore sur la piste.

**Dans les données**, le bloc `formationTakeoff` donne les 5 secondes, l'écart sur la piste et l'angle de l'attente. `flights.instead` remplace les étapes d'un avion seul après l'alignement.

### Le dernier ailier : ce qui est décidé

Dans une patrouille, le pilote peut prendre la place du dernier ailier : le 2 à deux, le 4 à quatre.
L'app joue alors le leader et les autres ailiers.
Cela vaut au départ et à l'arrivée, à Kobuleti sans contrôleur et à Kutaisi avec la tour, pour les six avions.

Ce qu'il dit (décisions de la VEAF, sans document publié) :

| Moment | À quatre | À deux | Fréquence |
|---|---|---|---|
| Premier contact | « Archer 4. » | « Archer 2. » | terrain ou tour |
| Briefing | « 4. » | tout le briefing, répété | patrouille |
| Alignement | « 4, aligné. » | « 2, aligné. » | patrouille |
| Run-up | « 4, run up, green. » | « 2, run up, green. » | patrouille |
| Décollage | « 4, airborne. » | « 2, airborne. » | patrouille |
| Break | « Archer 4, break. » | « Archer 2, break. » | terrain ou tour |
| Dernier virage | « Archer 4, dernier virage. » | « Archer 2, dernier virage. » | tour |
| Virage fini avant d'avoir pu parler | « Archer 4, finale. » | « Archer 2, finale. » | tour |
| Piste quittée | « 4, sorti. » | « 2, sorti. » | patrouille |

- **Il apprend aussi à se taire.** Il attend son tour, et ne parle jamais à la place du leader.
- **Le briefing** : à quatre, le 2 répète tout, puis les autres disent leur numéro. Ils confirment qu'ils ont entendu deux fois la même chose.
- À l'arrivée, les ailiers ne s'annoncent pas : le leader parle seul jusqu'au break.
- Sans contrôleur, le message du dernier virage est celui de l'app pour un ailier, avec la piste et « complet ».
- Avec la tour, « train sorti, verrouillé » est accepté au dernier virage et en finale, comme pour le leader. Rien ne le demande.
- Le numéro d'atterrissage est pour toute la patrouille : la tour le donne au leader, qui le répète. L'ailier ne le redit pas.
- « Flight » ou « Leader », pour s'adresser au leader sur la fréquence de la patrouille, n'est pas une faute. « Archer 4 » au lieu de « 4 » n'y est qu'une remarque.
- **Les leçons** montrent le cas le plus difficile, à deux. Une fiche dit ce qui change à quatre.
- **Le choix** est à l'accueil, seulement avec des ailiers. Il est gardé dans les réglages, donc dans le compte.

### Le dernier ailier : comment c'est fait

**Le vol du leader ne change pas.**
Le vol de l'ailier contient un vol de leader ordinaire, en temps réel : `Scenario.leads`, puis `led.world` dans la session.
L'app y pilote le leader et parle à sa place, comme dans une leçon.
Le pilote occupe le dernier avion de ce vol : c'est `seat`.
Il n'y a donc pas de deuxième règle pour le leader, la tour, le trafic ou les autres ailiers.
`tests/leader-unchanged.test.ts` compare les vols du leader à ceux de l'app sans le rôle d'ailier, à la décimale près.

**Le rôle est une donnée.**
L'exercice de l'ailier est un fichier de plus, avec `follows` : le nom de l'exercice du leader.
Il en reprend le terrain, la météo, le trafic et les règles de la patrouille (`withLeaders`, dans `src/data/base.ts`).
Il n'écrit que ses étapes, ses messages et ses erreurs.
`ofFour` donne les messages qui changent à quatre.
Le journal garde le nom de l'exercice, donc le rôle. Son format ne change pas, et les anciens vols se rejouent.

**Le leader attend le pilote.**
Là où l'app aurait fait parler le dernier ailier, elle donne un signal (`Cue`, dans `wingmen.ts`) et se tait.
Ce signal ouvre la fenêtre du message du pilote.
Le leader ne passe à la suite qu'une fois le message dit, ou compté comme oublié : aucun vol ne reste bloqué.
Les événements `my…` et `leader…` des données lisent ces signaux.

- `follow.ts` fait avancer le vol du leader, le fait parler, et donne le briefing. Il laisse 4 secondes au pilote quand c'est à lui de parler sur la fréquence commune.
- L'avion du pilote suit les ordres de ce vol : l'ordre `follow` ne change rien. En pas à pas, un mauvais choix est montré, puis le vol reprend.
- Les autres avions, la tour et l'hélicoptère sont dans le vol du leader : `worldOf` le donne à l'écran, au journal et au compte rendu.

**Pour la suite.**
Un autre rôle, le 3 par exemple, demande un autre `seat` et ses textes.
Un terrain où chaque avion a son plan de vol et ses messages peut reprendre la même idée : un avion se tait et attend, parce que quelqu'un d'autre parle pour lui.

**À valider par la VEAF.**

- Les mots du briefing répété : « run up à ton annonce » et « j'annonce airborne ».
- Les délais : 20 secondes en général, 30 pour le briefing, 25 pour le dernier virage, 8 pour le break.
- Le leader annonce toujours un break : c'est là que l'ailier a le plus à dire.
- L'ailier ne cherche jamais la piste en service : le leader s'en charge.

**Pas encore fait.**
À Kobuleti avec un contrôleur, le pilote est toujours le leader, et l'accueil le dit.
La remise de gaz de l'ailier n'a pas d'étape : l'app espace les avions, et le cas ne se présente pas.
Sur 234 arrivées tirées au hasard, il n'est jamais arrivé.

### La leçon : ce qui est décidé

Le but : un mode pour découvrir une procédure avant d'être interrogé, où « on ne joue pas, on regarde ».
Il sert aussi à un instructeur qui projette la leçon et la commente.

- La leçon est le premier mode proposé, avant « Pas à pas ».
- Le pilote choisit une leçon toute prête, avec un titre et une ligne de description.
  Il ne règle rien : ni exercice, ni départ, ni arrivée, ni trafic, ni météo, ni ailiers.
- L'app vole et dit les bonnes phrases, avec les voix et le journal radio des autres modes.
- À chaque moment important, le vol se fige.
  Une fiche se pose sur la pile : elle dit ce qu'on fait, ce qu'on dit et pourquoi.
  L'endroit concerné est mis en valeur sur la carte.
- Au recto, un gros titre, une image de ce moment et une phrase de résumé.
  L'explication est au verso.
  La fiche se retourne seule après trois secondes et demie, ou tout de suite sur un clic.
- Les fiches s'empilent, et le pilote les parcourt avec des boutons, la roulette ou les flèches du clavier.
  Relire une fiche ne déplace pas le vol ; « Revoir ce moment » y ramène l'avion.
- « Continuer » relance le vol.
- La barre de temps permet de revenir en arrière, ou de sauter à une étape.
- À la fin, toutes les fiches s'étalent pour être relues.
- Sur l'accueil, « Voir les fiches » ouvre ces fiches sans suivre la leçon (demande de la VEAF du 2026-12-27).
  Chaque leçon de la liste a son bouton. Les fiches prennent l'avion et l'indicatif du pilote.
  Rien ne vole sur cette page : « Revoir ce moment » n'y est pas, et « Commencer la leçon » lance le vol.
  « Menu » ramène à la même leçon dans la liste.
- « À vous » lance le même vol en exercice : mêmes conditions, même arrivée, mêmes ailiers.
- Le bilan d'un exercice propose « Revoir la leçon » (demande de la VEAF du 2026-12-24), dans les trois modes où le pilote joue.
- L'encadré rouge d'une erreur propose « Revoir la fiche », en vol et dans le bilan.
  La fiche s'ouvre dans une fenêtre, et le vol attend.
  La phrase écoutée dans la fiche s'arrête quand la fenêtre se ferme.
  Vol fini, « Voir toute la leçon » ouvre la leçon à cette fiche, avec les fiches précédentes dans la pile.
  En examen blanc, il n'y a rien avant le bilan.
- À la pause d'un exercice en temps réel, les fiches de la leçon s'affichent.
  La première est celle du message à dire maintenant.
  Si rien n'est à dire, c'est celle de l'étape en cours, ou la plus proche avant elle.
  Avec la tour, c'est alors celle du dernier message dit : chaque réponse change ce qui est autorisé, et une fiche ne revient pas en arrière.
- Sans leçon ou sans fiche pour ce cas, il n'y a ni lien ni fiches.
- Depuis un exercice, la leçon s'adapte au vol du pilote : météo, piste, avion, indicatif et direction d'arrivée.
  Il n'y a pas d'autre avion.
  - Le départ en patrouille et l'arrivée par les points de report prennent aussi le nombre d'avions du pilote (`anySize`).
    À deux, le départ prend aussi sa façon de décoller, « à 5 secondes » ou « ensemble ».
    Les phrases qui changent avec le nombre d'ailiers sont dans la fiche (`withWingmen`).
    À quatre, le leader rejoint l'initial pour un break, et la fiche le dit.
  - Les autres leçons gardent leur forme : le break reste à quatre, et l'arrivée par la verticale se fait avec un seul avion.
    Si le pilote a un autre nombre d'avions, la fiche l'écrit : « Exemple de la leçon, à quatre avions ».
  - Tant que le pilote ne connaît pas la piste en service, la leçon adaptée la donnerait.
    Les fiches gardent alors l'exemple de la leçon, et l'écrivent : « Exemple de la leçon, piste 07 ».
  - Une leçon sans tour, lue depuis un vol avec la tour, garde l'exemple : « Exemple de la leçon, sans contrôle, à Kobuleti ».
  - À Kobuleti avec un contrôleur, les leçons de la tour volent à Kobuleti (`here` dans la leçon) : leurs phrases sont celles du pilote.
    La fiche du premier appel ajoute quoi faire si personne ne répond : une seconde annonce, à tous, avec la position et le point d'entrée (`inExercise`).
  - Depuis un vol avec un contrôleur, aucune fiche ne montre une phrase d'une leçon sans contrôleur. Un test le vérifie.
- Depuis l'accueil, les conditions sont fixées d'avance : une leçon montre toujours la même chose.
- Les explications sont écrites, pas lues à voix haute.
- Il y a dix-huit leçons, dans l'ordre où un débutant les suit, puis six [leçons courtes](#les-leçons-courtes).
  L'accueil les numérote, les range en quatre groupes, et marque la première « Commencez par ici ».

| Groupe | Leçons |
|---|---|
| D'abord seul, sans contrôleur (Kobuleti) | 1. Le tour de piste. 2. Le départ. 3. L'arrivée par la verticale terrain. 4. L'arrivée par les points de report |
| Ensuite avec la tour (Kutaisi) | 5. Le tour de piste. 6. Le départ. 7. S'aligner derrière un avion. 8. L'arrivée. À Batumi : 9. Le départ. 10. L'arrivée. Aux instruments : 11. L'approche ILS. 12. L'approche TACAN |
| Enfin en patrouille | Sans contrôleur, à Kobuleti : 13. Le départ, à quatre. 14. Le break à quatre. Avec la tour, à Kutaisi : 15. Le break à quatre. 16. Le départ, à quatre. Comme dernier ailier, à deux : 17. Le départ, à Kobuleti. 18. Le break, à Kutaisi |
| Leçons courtes | Le 360 de retardement. Le circuit blanc. La remise de gaz. Les erreurs des autres avions. Le retour de mission, sans contrôleur, puis avec la tour |

- **Chaque message que le pilote compose a sa fiche**, donc « Revoir la fiche ».
  Un test échoue si un message n'en a pas.
  Seule exception : la réponse à l'erreur d'un autre avion n'est pas un message d'une étape. Elle a sa fiche dans une leçon courte.
- **Une fiche n'écrit ni le nom ni la vitesse d'un appareil** : ils viennent de la fiche de l'avion.
- Chaque pause tombe là où se passe ce qu'elle explique (demande de la VEAF du 2026-12-24).
  « Regarder avant de descendre » arrive donc dans le virage large, juste avant la descente.
- On s'annonce une fois établi sur la branche.
  Les pauses « Vent arrière », « Base » et « Finale » tombent à la sortie du virage. La fiche dit d'attendre d'être sur la branche, ailes à plat, avant de parler (demande de la VEAF).

### La leçon : comment c'est fait

Ces choix restent à valider, comme tous les textes des leçons.

- **Une leçon est un fichier** de `src/data/lessons` : le vol, ce que l'app annonce, et les pauses.
  En ajouter une ne demande pas de code.
- **Le moteur** est celui du temps réel (`live.ts`). `lesson.ts` y ajoute seulement les pauses et les messages dits à la place du pilote.
- **Une pause** est accrochée à une étape de l'exercice, jamais à une seconde : juste avant le message (`call`), juste après (`said`), ou quand l'avion arrive à un endroit (`now`, ou un autre événement du vol).
- **Le moment de virer** a sa propre pause, « Virer en base », juste avant le virage.
  Un trait va de l'avion au seuil, sur la carte et sur la fiche, avec l'angle mesuré : 45°.
  La pause « Dernier virage » du break a le même trait.
- **Des tests** comparent l'avion et le texte à ces pauses : position, altitude, vitesse et cap (`tests/lesson.test.ts`).
- **Le vol ne se fige jamais au milieu d'une phrase** : la pause attend la fin du message.
- **Les fiches** viennent du vol fait d'avance : elles ne changent pas pendant la leçon.
  L'image est un petit dessin de ce moment, sans villes ni rivières (`LessonPicture.vue`).
  Elle montre le circuit en l'air, avec ses virages arrondis, les bretelles au sol, ou seulement les avions quand leur place compte.
- **Le point d'attente** a son propre dessin (`HoldingPointPicture.vue`), demandé par la VEAF le 2026-12-24.
  Il montre la ligne jaune et les panneaux selon l'annexe 14 de l'OACI.
  C'est un exemple général : il ne montre pas Kobuleti.
- **La manche à air** a aussi son dessin (`WindsockPicture.vue`), sur la fiche « Verticale terrain ».
  Le vent entre par la grande ouverture, et on se pose de la pointe vers l'ouverture.
  Le dessin ne donne ni le vent ni la piste du vol.
  Pendant cette pause, le schéma entoure la manche à air et l'avion.
- **Un silence** suit la première annonce au parking (`quietS`, 5 secondes) : un contrôleur est peut-être en service.
- **La face cachée d'une fiche** n'est ni lue ni atteignable au clavier.
  Si le système demande moins de mouvement, la fiche change de face sans tourner.
- **Au téléphone**, la page va à la fiche quand le vol se fige, et à la carte quand il repart.
- **Les cadrans** portent un repère rose : la valeur que le pilote vise.
  Pendant une pause en vol, ils montrent déjà ce que la fiche explique.
  L'indicateur des aérofreins se met en évidence comme ceux du train et des volets.
- **Le journal radio** est ouvert sous les fiches, avec une hauteur fixe.
  Le pilote peut le replier : l'app retient ce choix.
- **La roulette** : un cran, une fiche, aussi vite qu'on la roule (`wheel.ts`).
  Un pavé tactile avance d'une fiche tous les 100 pixels.
- **La phrase affichée** avant un message vient de l'exercice.
  Elle n'est pas écrite dans la leçon, donc elle est toujours celle que l'app va dire.
- **L'app parle au bon endroit** : elle n'utilise pas l'avance permise au pilote sur certains messages.
- **La barre de temps** a une case par pause.
  Au départ, l'app vole d'avance toute la leçon, en 0,1 à 0,2 seconde.
  Les cases et les marqueurs montrent donc aussi la suite.
- **Se déplacer sur la barre** arrête le vol à cet endroit.
  « Continuer » le fait repartir de là.
- **La durée des phrases** dépend des voix, et le vol en dépend un peu.
  La place sur la barre se calcule donc avec ce qui est déjà fait et le chemin parcouru, pas avec l'heure.
- **La vitesse** se règle à ×1, ×5 ou ×10.
  Avec les voix, une phrase passe toujours en entier, à ×1.
  Sans les voix, le message va tout de suite dans le journal, et le vol garde sa vitesse (demande de la VEAF du 2026-12-24).
- **Les vols** se font en piste 07, sans autre avion.
  Le vent vient du 080° à 8 kt à Kobuleti, et du 070° à 8 kt à Kutaisi.
  Pour le départ en patrouille, il vient du 100° à 12 kt : les impairs sont alors à gauche.
  Les arrivées viennent du sud à Kobuleti, et du nord à Kutaisi, par OQIZO.
- **Les points de report** ont une leçon courte (`stopsEarly`) : deux fiches, « Choisir son point d'entrée » et « Au point d'entrée ».
  Elle s'arrête après le deuxième message, car la suite est celle de l'arrivée par la verticale terrain.
  L'image montre les deux points qui mènent à la piste, avec un cercle sur le plus proche de la route.
- **Avec la tour**, une étape contient plusieurs messages.
  Une pause dit lequel elle explique (`message`), et la fiche montre l'échange entier, avec la phrase de la tour.
  Le collationnement d'une autorisation se dit avant d'entrer dans l'étape suivante : la pause aussi tombe avant.
- **L'attente au point** : dans la leçon 7, la tour fait toujours attendre, pour montrer ce cas.
  La fiche « Entrer dans la zone » dit que la tour laisse souvent entrer tout de suite.
- **Le briefing décollage** n'est pas un message de l'exercice : la fiche le donne à lire et à écouter (`briefing`), et rien n'est noté.
  La vitesse de rotation vient de la fiche de l'avion, le nombre d'avions vient de la patrouille.
  Le côté des impairs vient du vent, comme sur la piste.
  Le leader dit seulement « impair à gauche » : le côté des pairs s'en déduit (demande de la VEAF du 2026-12-28).
- **L'arrivée par la verticale terrain** cache la météo, sauf la manche à air : le pilote vient choisir la piste.
  La fiche dit aussi qu'on peut rejoindre directement le début de vent arrière si on connaît la piste.
  « À vous » garde la météo cachée.
- **Le break** a une pause au début de la descente, avant la zone, puis une autre dans l'axe, avant l'initial.
- **L'indicatif** est celui que le pilote a choisi à l'accueil.
- **La météo** se replie après la première pause, pour laisser la place aux explications.
- **Du bilan à la leçon** : chaque leçon dit dans son fichier quels vols elle explique (`reviews`).
  - Un vol va à la leçon dont il a passé une étape clé : le break, l'arrivée, la sortie ou la vent arrière.
    S'il convient à plusieurs leçons, la dernière de la liste l'emporte.
  - Une étape sans fiche dans cette leçon prend celle d'une autre leçon, si elle existe.
  - « Airborne » a deux fiches : rester dans le circuit, ou partir.
    La leçon du départ n'explique ce message que si le pilote est parti juste après (`onlyBefore`).
  - Dans le bilan du mode pas à pas, chaque message raté d'une étape a son lien.
  - Quand une étape contient plusieurs messages, chacun a sa fiche : `étape:2` désigne le deuxième.
  - « Circuit blanc » et le 360 de retardement ont une phrase dans la fiche du break et dans celle de fin de vent arrière.
- **À côté d'un exercice** : l'app vole la leçon d'avance pour dessiner les fiches, une seule fois par vol.
  Mesuré sur un PC de bureau : 0,1 seconde, et 0,2 pour le break à quatre.
  - Les textes ont été vérifiés avec le simulateur : les deux pistes, les quatre directions, un vent de 5 et de 15 kt.
  - « Revoir ce moment » n'y est pas : il n'y a pas de vol de la leçon à déplacer.
- **« Revenir au bilan »**, en haut de la page, ramène au même bilan, au même endroit.
- **« À vous »** ouvre toujours l'exercice en temps réel, jamais l'examen blanc.

### Les leçons courtes

Six leçons montrent chacune un seul cas, en trois à cinq fiches. Leurs textes et leurs choix sont à valider.

| Leçon | Où | Ce qui se passe |
|---|---|---|
| Le 360 de retardement | Kobuleti, sans contrôleur | Un avion va entrer en vent arrière devant le pilote, qui fait un tour et entre ensuite |
| Le circuit blanc | Kutaisi, avec la tour, à quatre | Un avion est dans le circuit : la tour ne donne pas le break, et la patrouille revient à l'initial |
| La remise de gaz | Kobuleti, sans contrôleur | Un avion s'aligne quand le pilote est en finale, et n'écoute pas sa réponse |
| Les erreurs des autres avions | Kobuleti, sans contrôleur | Mauvaise piste, place oubliée, avion qui s'aligne, avion en finale quand le pilote est sur la piste |
| Le retour de mission, sans contrôleur | Kobuleti, à deux | Le leader annonce qu'il quitte la fréquence de Magic, fait changer son ailier, puis s'annonce au terrain |
| Le retour de mission avec la tour | Kutaisi, à deux | Magic donne la fréquence, le leader la répète, puis appelle la tour |

- **Le début** (`startsLate`) : la leçon commence à sa première fiche. Ce qui précède est volé d'avance, et le journal radio garde les messages déjà passés.
- **Les autres avions** sont dans le fichier de la leçon (`others`, `slips`, `visitor`, `taken`). Leur heure est réglée pour chaque avion du pilote (`beforeWith`) : un test vole ces quatre leçons avec les six avions, et avec des phrases courtes ou longues.
- **La météo reste celle de la leçon**, même à côté d'un exercice : avec un autre vent, les avions ne se rencontreraient pas. La fiche écrit « Exemple de la leçon ».
- **« À vous »** garde les mêmes avions et les mêmes erreurs : le pilote joue le cas qu'il vient de voir.
- **Une fiche sur l'erreur d'un autre** (`at: mistake`) s'arrête juste après son message. Elle montre ce qu'il a dit, la réponse du pilote, puis la sienne.
- **La remise de gaz est une étape** de l'auto-information (`go-around`). En courte finale, si un avion est sur la piste, le pilote remonte dans l'axe, le dit, et refait un tour. Le message est « … je remets les gaz », du manuel de phraséologie de la DGAC (p. 159), avec l'indicatif devant.
  - Les autres étapes et les autres vols ne changent pas : dans un vol ordinaire, la piste est toujours libre à temps.
  - L'avion qui n'écoute pas (`deaf`) n'existe que dans cette leçon. Aucun vol tiré au hasard ne l'a.
  - Avec la tour, la remise de gaz n'est pas encore dans les vols. Une fiche donne la phrase du contrôleur.

### Le mode relecture : ce qui est décidé

Un instructeur corrige les textes des leçons dans l'app, sans compte et sans toucher aux fichiers.
Le mode d'emploi est dans [RELECTURE.md](RELECTURE.md).

- **Discret** : la relecture s'ouvre au bas de l'aide, sous « Vous êtes instructeur ? », ou avec l'adresse `/#relecture`. Un pilote qui ne la cherche pas ne voit rien d'autre.
- **Sur place** : un crayon est à côté de chaque texte des fiches. Le changement se voit tout de suite, sur la fiche et dans la leçon. Un commentaire seul est possible.
- **Le vol ne change pas** : ni la trajectoire, ni l'ordre des étapes, ni les textes des exercices.
- **Un message changé est muet** : l'app affiche « Voix à enregistrer » à la place de « Écouter ».
- **Ce qui ne se change pas** : le nom d'une leçon et son résumé, l'erreur d'un autre avion et la réponse du pilote, les phrases fausses et les explications des exercices. Les morceaux d'un message se corrigent, mais on n'en ajoute pas et on n'en enlève pas.
- **Les changements restent dans le navigateur**, jusqu'à ce que l'instructeur envoie son fichier. Un fichier ouvert ne remplace jamais un changement déjà fait sans le demander.
- **Un fichier à télécharger, rien d'autre** : « Suggérer / signaler » n'accepte en pièce jointe que le déroulement d'un vol. Y joindre une relecture demanderait de changer le service.

### Le mode relecture : comment c'est fait

- **`src/review/format.ts`** décrit le fichier : la leçon, la fiche ou le message, le texte avant, le texte après, le commentaire, et la version de l'app. Le fichier peut venir de n'importe qui : l'app ne garde que ce qu'elle sait écrire elle-même.
- **Le vol garde les textes de l'app.** `src/review/places.ts` ne remplace les mots qu'à l'affichage : la trajectoire ne peut donc pas changer.
- **D'où vient un texte** : chaque morceau de message et chaque fiche porte une marque invisible, posée au chargement des données. Elle suit les copies que fait le moteur, et dit dans quel fichier le texte est écrit.
- **Les valeurs** : l'instructeur voit `{07}` là où le fichier dit `{runway}`. L'app fait l'aller-retour, et refuse une valeur que l'ancien texte n'avait pas.
- **Le texte « avant » sert de garde** : si l'app a changé depuis, le changement ne s'affiche plus, et la liste le dit.
- **Du texte, jamais du HTML** : Vue affiche ce qui est écrit, signe pour signe. Un test le vérifie.
- **`tools/apply-review.ts`** met un fichier reçu dans les données. Aucun chemin ne vient du fichier : il ne donne que le nom d'une leçon ou d'un exercice, cherché parmi ceux qui existent. Seul le texte prévu change, et l'outil le vérifie avant d'écrire. Voir [DEVELOPPEMENT.md](DEVELOPPEMENT.md#appliquer-une-relecture).

### Le tutoriel et l'aide : ce qui est décidé

Demande de la VEAF du 2026-12-27, avant la version 1.0 : un nouveau venu doit savoir se servir de l'app sans que personne ne lui explique.

- **Le tutoriel explique l'app, pas les procédures.** À la fin, il envoie vers la première leçon.
- **Apprendre en faisant** : le pilote se sert des vrais écrans, une bulle à la fois. Il choisit son vol, lit la carte et les instruments, envoie une phrase, en compose une, règle le temps, puis fait une erreur exprès et lit le bilan.
- **Il est proposé à la première visite**, sans s'imposer. Le navigateur retient qu'il a été suivi ou passé. On le quitte à tout moment, et un bouton reste à l'accueil.
- **Le vol attend le pilote pendant qu'il lit.** Seules les étapes sur la vitesse du temps laissent voler l'avion.
- **Le vol est toujours le même** : celui de la première leçon, avec l'avion et l'indicatif choisis, sans autre avion. Seules les phrases fausses changent.
- **Il reste court** : l'app saute deux fois en avant, après le point d'attente et après l'erreur. Elle parle alors à la place du pilote.
- **Les réglages du pilote ne changent pas**, et ce vol n'entre pas dans les 10 derniers vols. Une exception : les cases du son restent utilisables, pour couper les voix tout de suite, et ce choix est gardé.
- **La page « Aide »** dit par où commencer, à quoi servent les trois façons de commencer et les quatre niveaux d'aide, quelles sont les touches, et répond aux questions courantes.

### Le tutoriel et l'aide : comment c'est fait

- **Les étapes** sont dans `src/data/tutorial.json`. Une étape a un texte, un élément à montrer (`target`), et ce qui la termine (`until`). Sans `until`, le pilote appuie sur « Suivant ».
- **Un élément à montrer** porte l'attribut `data-tutorial` dans son composant. Un test échoue si une étape désigne un élément qui n'existe plus, ou si le texte cite un bouton qui a changé de nom.
- **`src/exercise/tutorial.ts`** donne le vol, dit si une étape est finie, et trouve la bonne phrase du moment. Aucun message n'est écrit dans le tutoriel : il lit ceux de l'exercice. Un test déroule tout le vol avec les six avions.
- **`TutorialView.vue`** affiche l'accueil et l'écran de vol habituels sous la bulle. Tout est désactivé (`inert`), sauf l'élément montré et les cases du son. Le pilote est donc toujours là où la bulle suivante l'attend.
- **La place de la bulle** est recalculée à chaque image (`tutorialPlace.ts`) : à côté de l'élément s'il y a la place, sinon dessous ou dessus. Elle ne le couvre pas. Sur un téléphone, la page défile pour montrer les deux.
- **Clavier et lecteur d'écran** : chaque bulle est une nouvelle boîte de dialogue, qui prend le focus et se fait lire. La touche Tab va de la bulle à l'élément montré. En vol, seules les touches dont parle la bulle répondent.
- **Les choix de l'accueil** passent par `useChoices` : enregistrés pour l'accueil, gardés en mémoire seulement pour le tutoriel.
- **L'aide** prend les touches dans les réglages du pilote, et les noms des boutons et des modes là où l'app les affiche.

### Le lexique

Demande de la VEAF du 1er janvier 2027 : un débutant trouve vite le sens d'un mot ou d'un sigle.

- **Une ou deux phrases par mot**, avec la source juste dessous. Sans source, le mot est « À valider », avec la raison.
- **Il s'ouvre par-dessus l'écran** : depuis l'accueil, l'aide, et pendant un vol ou une leçon. Le vol attend pendant la lecture. On ne perd donc rien à chercher un mot.
- **Pas en examen blanc** : le bouton disparaît, comme celui des remarques.
- **Il reste court** : seulement les mots que l'app emploie, ou que le pilote entend autour d'un terrain.
- **Une source qui ne donne que le sens d'un sigle** le dit dans sa note : l'explication est alors de VEAF-Academy.
- **Les mots** sont dans `src/data/lexicon.json`. La recherche (`src/components/lexicon.ts`) ignore les accents et les majuscules. `npm run to-validate` liste aussi les mots sans source.

### Les sources et les crédits

- **Les crédits et les documents viennent d'abord** : c'est ce qu'un pilote cherche. Chaque crédit a son lien et sa licence.
- **Deux listes à part**, derrière un bouton qui dit leur longueur : « À valider », et les phrases et valeurs qui ont une source. Elles s'ouvrent dans la même fenêtre, pour ne pas quitter un vol en cours.
- **Chaque élément n'y est qu'une fois** : ce que plusieurs vols partagent, puis chaque vol, puis chaque avion, puis le lexique. Les valeurs et les documents des six avions y sont, pas seulement ceux de l'A-10C.
- `src/exercise/sourceList.ts` fait ces listes, pour la fenêtre et pour `npm run to-validate`. Un test échoue si un document de `sources.json` ne sert plus.

### Choix par défaut, à changer si besoin

- L'app est en français, avec les textes rangés à part pour permettre une traduction.
- Le nom, choisi par la VEAF le 2026-12-22 : VEAF-Academy.

## Ce qui est déjà préparé pour la partie vocale

Le dossier [`etude-radio/`](etude-radio/README.md) garde l'étude faite avant l'app :

- les mesures de reconnaissance vocale en français, les seuils de réussite et la marche à suivre pour reprendre ;
- les scripts de l'essai, avec l'enregistreur ;
- les modes radio, dont l'AWACS et le JTAC, et l'ordre de priorité des sources ;
- la piste d'un contrôleur simulé sur SRS.

Les documents de travail de la VEAF ne se publient pas.

Ce travail ne couvre que les communications radio.
Les procédures et leurs schémas animés sont décrits plus haut.

## Le risque principal : la reconnaissance vocale

Avec la voix, l'app devra accepter plusieurs constructions d'un même message.
« Kobuleti, Archer, bonjour » vaut « Kobuleti, bonjour de Archer ».
Elle vérifiera les informations présentes, pas l'ordre des mots.
Au niveau 2, l'ordre des étiquettes reste imposé pour l'instant, sauf pour les formules de politesse, à l'intérieur d'un bloc (`block`) et pour les collationnements.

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

1. Faire enregistrer les phrases par deux ou trois pilotes de la VEAF.
2. Refaire les mesures sur ces voix.
3. Décider si on continue.
4. L'ajouter à l'app décrite plus haut, comme quatrième façon de passer un message.

Idée d'origine : [VEAF/website-2026#358](https://github.com/VEAF/website-2026/issues/358).
