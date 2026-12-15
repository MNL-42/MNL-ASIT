# MNLIA

Assistante holographique en plein écran, installable comme une appli (PWA). Elle parle avec les lèvres synchronisées, a des émotions sur le visage, bouge la tête et le regard, voit par la caméra, cherche sur internet, apprend avec le temps, obéit à des protocoles et se branche à tes plateformes.

Tout tourne dans le navigateur du téléphone. Il n'y a pas de serveur : les réglages, la mémoire et les clés restent dans l'appareil et ne sont envoyés qu'au service concerné.

Tout est gratuit : chaque option qui pourrait coûter de l'argent est désactivée par défaut.

## Ouvrir et installer

1. Active GitHub Pages sur le dépôt (Settings, Pages, branche `main`, dossier racine).
2. Ouvre `https://MNL-42.github.io/MNL-ASIT/mnlia/` sur le téléphone.
3. Android (Chrome) : bouton **Installer l'appli** dans Réglages, onglet Cerveau. iPhone (Safari) : Partager, puis **Sur l'écran d'accueil**.

L'appli installée s'ouvre en plein écran et démarre hors ligne. La conversation, elle, a besoin du réseau.

**Mises à jour.** MNLIA charge toujours la dernière version quand il y a du réseau (la copie gardée en mémoire ne sert que hors ligne). Le numéro de version s'affiche sous le bouton Activer et dans Réglages, onglet Système. Si tu ne vois pas les nouveautés (surtout juste après une publication, GitHub met 1 à 2 minutes à publier), ferme complètement l'appli et rouvre-la, ou touche **Mettre à jour maintenant** (Réglages, Système) : réglages, mémoire et clés sont conservés.

**Erreurs.** Si quelque chose se casse, un bandeau rouge s'affiche en haut de l'écran avec le message : une capture d'écran suffit pour le réparer.

## Réglages à faire une fois

### 1. La clé Groq (gratuite) : le cerveau, la vue et l'oreille

1. Crée un compte sur console.groq.com, puis une clé sur console.groq.com/keys (elle commence par `gsk_`).
2. Dans MNLIA : Réglages, onglet **Cerveau**, colle la clé. La liste des modèles se charge toute seule.

Le palier gratuit de Groq a des limites par minute et par jour, qui dépendent du modèle (environ 8 000 jetons par minute). MNLIA garde donc des requêtes légères et, quand une limite est atteinte, essaie d'autres modèles (un message l'indique). Le niveau de réflexion se règle seul : court pour une question simple, plus long pour un raisonnement.

### 2. La voix : ElevenLabs pour le français (gratuit, facultatif)

Groq ne sait pas parler français (sa voix synthétique n'existe qu'en anglais). Pour une vraie voix française, crée un compte gratuit sur elevenlabs.io, copie ta clé API, puis colle-la dans Réglages, onglet **Voix**. Le palier gratuit couvre quelques dizaines de minutes de parole par mois ; le modèle par défaut (`Flash`) est le plus économe.

| Langue | Voix utilisée |
|---|---|
| Français | ElevenLabs si une clé est saisie, sinon la voix du navigateur (secours). |
| Anglais | Groq Orpheus (même clé Groq) si disponible sur ton compte, sinon ElevenLabs, sinon le navigateur. |

La voix du navigateur n'est qu'un secours : elle prend le relais si le réseau ou le quota fait défaut. Le bouton **Voix du navigateur seulement** force ce mode. Un effet « voix holographique » (léger écho et brillance) est proposé, désactivé par défaut.

### 3. La recherche internet (facultatif)

MNLIA cherche d'abord avec Tavily (sans clé, ou avec une clé gratuite de 1 000 crédits par mois dans l'onglet **Système**), puis avec la recherche intégrée de Groq, puis avec Wikipédia. Le bouton **Tester la recherche** de l'onglet Système dit ce qui marche sur ton téléphone.

## Utilisation

- **Parler à voix haute** : touche le micro. L'écoute passe par Whisper (Groq) : pas de bip, bonne reconnaissance du français. Sans clé Groq ou si Whisper est indisponible, elle utilise la reconnaissance du navigateur.
- **Mains libres** : protocole « Mains libres ». Option **Mot d'éveil** (onglet Voix) : MNLIA n'écoute que ce qui commence par « Mnélia », puis reste attentive 25 s après sa réponse.
- **Double tap** sur l'écran : la caméra s'ouvre, MNLIA décrit ce qu'elle voit et l'analyse. Un nouveau double tap ferme la caméra.
- **Outils du cerveau** : elle choisit seule entre recherche sur internet, météo (Open-Meteo), Wikipédia, calcul exact, heure dans un fuseau, rappels et minuteurs, mémoire, protocoles et caméra. De petites cartes holographiques affichent les résultats importants.
- **Rappels** : « rappelle-moi dans dix minutes de sortir le riz ». Ils sonnent seulement si l'appli reste ouverte (un navigateur ne réveille pas une page fermée).
- **Mémoire** : « retiens que ma sœur s'appelle Clara ». Elle retient aussi seule les faits durables (prénom, proches, goûts) et les retrouve selon la question. Onglet **Mémoire** pour relire et effacer. Les vieux échanges sont résumés en arrière-plan, et la conversation survit à la fermeture de l'appli.
- **Émotions** : joie, surprise, souci, tendresse, réflexion, malice, tristesse, fermeté, curiosité. Le visage, les yeux, les sourcils, la tête, la joue, le bijou du front et les boucles d'oreilles suivent l'émotion de la réponse. Option désactivable dans l'onglet Cerveau.

## Écrans (widgets)

Demande-les à voix haute ou par écrit, comme n'importe quelle commande ; MNLIA les comprend sur place (rapide, sans appel au cerveau). Le cerveau sait aussi les gérer avec l'outil `screen` pour les demandes plus libres (« affiche la recette du poulet braisé en bas »).

- **Ajouter** : « affiche l'heure en haut à droite », « ajoute un écran météo en bas à gauche », « mets un minuteur de dix minutes », « affiche une note qui dit acheter du pain », « affiche les actualités du Congo », « affiche Wikipédia sur Lumumba ».
- **Emplacements** : haut, bas, gauche, droite, centre, et les quatre coins. Sans précision, MNLIA choisit un coin libre. Dis **« ici »** ou **« là-bas »** : elle te demande de toucher l'endroit voulu (un cadre en pointillé suit ton doigt).
- **Types** : heure (aussi celle d'une autre ville), météo, note modifiable, liste à cocher, minuteur, chronomètre, texte libre, recherche internet, Wikipédia, rappels, protocoles, état du système (batterie, réseau).
- **Modifier** : « déplace la météo en haut à gauche », « agrandis la note », « ajoute du pain à ma liste de courses », « arrête le chrono », « ferme l'écran météo », « ferme tous les écrans ».
- **Au doigt** : glisse un écran par sa barre de titre ; le bouton en flèches change sa taille ; la croix le ferme ; le bouton rond actualise la météo, la recherche et Wikipédia.
- **Mémoire** : les écrans reviennent à leur place quand tu rouvres MNLIA, et ils font partie de la sauvegarde. Onglet **Écrans** (ou le bouton en forme de grille) : ajouter, lister, fermer.
- Protocole **Tableau de bord** : affiche l'heure, la météo et tes rappels ; le désactiver les referme.
- Maximum dix écrans à la fois. Le minuteur sonne si l'appli reste ouverte.

## Visages (base de personnes)

Onglet **Visages** : tu enregistres des personnes (une à trois photos nettes de face, puis nom, post-nom, prénom, lien avec toi, téléphone, notes). Quand la caméra est ouverte et qu'une personne enregistrée apparaît, MNLIA affiche sa carte (photo, nom, informations) et peut l'annoncer à voix haute.

- **Tout reste sur le téléphone** : photos réduites et empreintes numériques des visages dans la base IndexedDB du navigateur. Le moteur de reconnaissance (face-api, licence MIT, dossier `vendor/faceapi/`) tourne dans le téléphone ; il se télécharge une seule fois (environ 8 Mo) à la première utilisation, puis marche hors ligne. Rien n'est envoyé sur internet.
- **Seules les personnes enregistrées sont reconnues.** Un visage inconnu est signalé « inconnu » avec un bouton **Enregistrer ce visage** ; MNLIA n'enregistre jamais un visage toute seule. N'enregistre que des personnes qui sont d'accord et garde leurs informations privées.
- **L'IA (Groq) ne reconnaît personne.** Quand tu lui montres une image, les personnes reconnues par le téléphone sont **floutées** dans l'image (réglable) et seul leur prénom, leur nom et leur lien sont ajoutés au texte de la question. Téléphone et notes ne partent vers l'IA que si tu l'interroges sur une personne par son nom et qu'elle consulte sa fiche ; « donne-moi les infos de… » est lu sur place, sans rien envoyer.
- **Précision** : elle n'est jamais certaine. Plus les photos d'inscription sont nettes et variées, mieux ça marche. Une reconnaissance demande deux lectures concordantes, et le réglage « prudence » (très prudente, normale, souple) change le seuil.
- **Photos refusées** à l'inscription : floues, visage trop petit, de profil, plusieurs visages, aucun visage. Un avertissement s'affiche si le visage ressemble à quelqu'un déjà enregistré.
- **Mode confidentiel** : la lecture des visages s'arrête.
- **Commandes** : « qui est-ce ? », « tu me reconnais ? », « enregistre ce visage », « ouvre la base de visages », « donne-moi les infos de Brigitte », « quel est le numéro d'Alice ? » (comprises sur place). Le cerveau a aussi l'outil `who`.
- **Sauvegarde** : les visages ne sont dans le fichier que si tu coches « Inclure les visages ». « Effacer tous les visages » vide la base.

## Protocoles

Un protocole = une consigne pour MNLIA, une phrase d'activation et des effets. Dix-neuf sont fournis ; ils se modifient dans l'onglet **Protocoles** (couleur, alias, effets, horaire) et tu peux en créer d'autres.

**Les activer en parlant.** Trois niveaux, du plus rapide au plus souple :
1. Le nom seul : « silence », « mains libres », « au secours ».
2. Une commande : « active le mur de Jéricho », « mets-toi en mode nuit », « désactive le lecteur », « reviens à la normale ». Instantané, sans appel au cerveau.
3. Tes propres mots : « protège la maison », « traduis pour moi », « surveille le bébé ». Le cerveau connaît la liste et active le bon protocole.

| Protocole | Effets |
|---|---|
| Mur de Jéricho | Sentinelle : la caméra surveille et alerte tes connecteurs quand l'image change. |
| Porte d'entrée | Surveille un accès : personne qui approche, porte qui s'ouvre, colis laissé. |
| Gardien d'enfant | Surveille un enfant qui dort : réveil, agitation, sortie du lit. |
| Mains libres | Écoute continue : tu parles, elle répond, sans toucher l'écran. |
| Briefing | Date, météo, actualité et un conseil pour bien démarrer. Avec une heure dans Modifier, il se lance seul chaque jour (appli ouverte). |
| Nuit | Écran tamisé, teinte bleue, réponses très brèves. |
| Alerte rouge | Hologramme rouge, ton tactique. |
| Sans rouge | Retire le rouge de l'écran, ton très calme. |
| Silence | Réponses écrites seulement. |
| SOS | Envoie ta position GPS (et une photo si la caméra est ouverte) à tes connecteurs d'alerte. |
| Interprète | Tu parles français, elle dit la traduction en anglais à voix haute. |
| Lecteur | Ouvre la caméra et lit le texte à voix haute. |
| Identification | Ouvre la caméra et identifie objet, plante, animal, panne. |
| Cuisinier | Propose des recettes d'après ce que la caméra voit. |
| Professeur, Coach, Concis, Humour | Changent le ton et la manière de répondre. |
| Confidentiel | Ne retient rien et ne relit pas la mémoire. |

Effets disponibles pour tes propres protocoles : surveillance par la caméra, écran sans rouge, silencieux, écran tamisé, teinte (rouge, ambre, vert, bleu, violet, rose), mains libres, consigne de comportement, prévenir les connecteurs d'alerte, heures de début et de fin.

**Surveillance** : l'analyse part seulement si l'image change (comparaison locale), au plus toutes les 8 à 15 s selon le protocole. Elle ne fonctionne que pendant que l'appli est ouverte et l'écran allumé ; un navigateur ne laisse pas la caméra tourner en arrière-plan. Si la limite gratuite de Groq est atteinte, elle ralentit toute seule.

**SOS** : envoie ce qu'il faut aux connecteurs marqués « alertes ». Sans connecteur, MNLIA le dit et te conseille d'appeler les secours. Ce n'est pas un service d'urgence.

## Connecteurs

| Type | Usage |
|---|---|
| Telegram | Messages et photos d'alerte vers ton chat (bot créé avec @BotFather). |
| ntfy | Notifications sur le téléphone, sans compte. |
| Webhook | Zapier, Make, n8n, IFTTT, Home Assistant… MNLIA envoie du JSON. Le navigateur ne peut pas lire la réponse. |
| Serveur MCP distant | Outils d'un service (Gmail, Notion, GitHub…) utilisables pendant la conversation, via l'API « Responses » de Groq (bêta). Adresse `https` obligatoire. Si le serveur ou l'API ne répond pas, MNLIA répond sans les outils. |

Pour envoyer quelque chose, dis par exemple : « envoie-moi un message sur Telegram : je rentre à 18 h ».

## Onglet Système

- **Tests** : cerveau, recherche (moteur par moteur), voix, micro. Chaque test affiche le résultat en clair, utile pour savoir ce que le palier gratuit permet vraiment.
- **Quota Groq** : jetons et requêtes restants, lus dans les réponses de l'API.
- **Mode éco** : moins d'images par seconde et définition réduite, pour économiser la batterie.
- **Rappels** en attente, **sauvegarde** et **restauration** de tout (mémoire, protocoles, connecteurs, réglages). Les clés ne sont exportées que si tu coches la case.

## Fichiers

- `index.html`, `style.css` : interface.
- `holo.js` : tête 3D (WebGL), oreilles, émotions, synchronisation des lèvres, lecture des voix.
- `voice.js` : voix réseau (ElevenLabs, Groq Orpheus), analyse du son.
- `ear.js` : micro continu, détection de la parole, transcription Whisper.
- `mind.js` : API Groq, boucle d'agent, modèles, mémoire, protocoles, connecteurs.
- `tools.js` : outils du cerveau (internet, météo, Wikipédia, calcul, rappels, écrans…).
- `panels.js` : écrans flottants (widgets) et leurs commandes en français.
- `faces.js` : base de personnes et reconnaissance des visages sur l'appareil ; `vendor/faceapi/` : moteur et modèles (MIT).
- `app.js` : conversation, caméra, surveillance, cartes, réglages.
- `sw.js`, `manifest.webmanifest`, `icons/` : PWA.

L'hologramme est un personnage original.
