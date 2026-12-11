# BMX — assistante holographique façon Gideon

PWA statique plein écran, sans aucun mot visible sur l'interface : seulement
l'hologramme de BMX, belle femme africaine en hologramme bleu cyan lumineux
et translucide, de face, sur fond sombre bleu avec grille de points
lumineux et lignes de données, design élégant et minimaliste. Personnage
original dans l'esprit de Gideon dans la série Flash, sans copier l'actrice
ni le personnage. Nom : **BMX**, baptisée par Manassé.

## Modèle 3D

L'hologramme est rendu en WebGL depuis le modèle de Manassé
`gideon_hologram.glb` (317 352 octets, glTF 2.0, nœuds Head, Neck,
Upper_Torso, épaules, Hair_Cap, mèches, Left_Eye, Right_Eye, Nose, Mouth,
Holo_Ring_1/2/3, Projection_Base ; aucune animation ni morph d'origine).
Le connecteur GitHub ne poussant que du texte UTF-8, le modèle est embarqué
en base64 dans `model.js` (fichier texte, décodé au runtime) : **aucun
binaire n'a été poussé**. Les nœuds sont animés par code : Mouth
synchronisée aux visèmes français, Head émotions et mouvements naturels,
yeux clignements, anneaux en rotation, respiration et flottement.

## Comportement

Intelligente, calme, précise, professionnelle et polie, comme une
assistante scientifique avancée, réponses courtes sans longueur inutile.
Voix féminine belle et naturelle, lèvres synchronisées.

Fonctionne en local dans cette PWA statique :

- Conversation par voix (micro) et par texte (icône clavier cachée dans le
  panneau d'icônes, appui long pour l'afficher).
- Contexte de conversation court, mémorisé localement.
- Phrase d'activation personnalisée : « BMX », « Gideon », ou la phrase
  choisie (« phrase d'activation … »), détectée **quand le micro écoute**.
  Il n'y a **pas d'écoute permanente en arrière-plan**.
- Couper le micro : icône micro pendant l'écoute, ou « coupe le micro ».
- Calculs simples en local (« calcule 45 fois 3 », « combien font 12 + 7 »).
- Heure et date, aujourd'hui, demain, après-demain.
- Tâches et rendez-vous locaux (`localStorage`) : « ajoute une tâche … »,
  « rappelle-moi de … », « ajoute un rendez-vous … demain à 10h »,
  « mes tâches », « mes rendez-vous », « tâche terminée ».
- Préférences autorisées mémorisées localement : prénom
  (« appelle-moi … », Manassé par défaut), ton, phrase d'activation, voix.
  « Oublie tout » efface contexte, tâches et préférences locales.
- Quelques explications scientifiques courtes en local.
- Protocoles vocaux extensibles : « protocole accueil », « protocole
  caméra », « protocole silence », « protocole WhatsApp », « protocole
  Meta », « protocole plein écran », « protocole capture »,
  « protocole joie ». Pour en ajouter :
  `BMX_PROTOCOLS["nom"] = () => { ... }` dans `app.js`.
- Caméra au double-tap : aperçu discret et capture d'image locale.
- WhatsApp / Meta : icônes vers les accès officiels
  (`wa.me/243846464895`, `accountscenter.meta.com`).

## Gestes

- **Tap** : BMX s'éveille (plein écran + accueil), puis écoute au micro.
- **Double-tap** : ouvrir / fermer la caméra.
- **Appui long** : icônes (micro, clavier, caméra, capture, voix, plein
  écran, WhatsApp, Meta).
- Le regard suit le doigt.

## Limites honnêtes de cette version GitHub statique

- **Recherches en ligne, résumé de documents, analyse IA complète,
  identification biométrique et contrôle d'appareils** : impossibles ici
  sans backend, sans accès internet intégré et sans autorisation
  d'appareils compatibles. BMX le dit si on le lui demande. La version
  Muse de BMX garde le cerveau IA complet.
- **Vision** : aperçu caméra et capture locale seulement, pas d'analyse
  d'image en ligne dans cette PWA.
- **WhatsApp / Meta** : accès officiels par liens, pas de connexion
  directe au compte dans une PWA statique.
- **Voix et micro** : synthèse et reconnaissance du navigateur
  (meilleure expérience dans Chrome). Aucun service payant.
- **Icônes** : `icon.svg` seulement (les PNG ne passent pas par le
  connecteur) ; certains téléphones peuvent afficher une icône générique.
- **Hors ligne** : le service worker met l'interface et `model.js` en
  cache ; voix et micro dépendent de l'appareil.
- **Alternative modèle** : si le base64 ne convient pas, Manassé peut
  déposer `gideon_hologram.glb` directement dans `bmx/` sur GitHub ; il
  faudrait alors charger ce fichier au lieu de `model.js`.
