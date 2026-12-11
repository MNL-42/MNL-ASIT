# BMX — belle femme africaine holographique, assistante personnelle

PWA statique plein écran, sans aucun mot visible sur l'interface : seulement
l'hologramme de BMX, une belle femme africaine lumineuse turquoise et or,
personnage original dans l'esprit de Gideon dans la série Flash (sans copier
l'actrice ni le personnage) : visage fin, grands yeux avec cils, lèvres
pleines, longues tresses perlées, boucles d'oreilles dorées. Elle bouge,
cligne des yeux, exprime des émotions féminines (sourire, tendresse, joie,
écoute, réflexion, surprise) et parle en français avec une voix féminine
belle, tendre et un peu rapide, lèvres synchronisées (visèmes).

## Gestes

- **Tap** sur l'écran : BMX s'éveille (plein écran + accueil), puis écoute au micro.
- **Double-tap** : ouvrir / fermer la caméra (aperçu discret en cercle).
- **Appui long** : afficher / masquer les icônes (micro, caméra, capture,
  voix, plein écran, WhatsApp, Meta).
- Le regard suit le doigt.

## Protocoles vocaux (locaux, extensibles)

Dire par exemple : « protocole accueil », « protocole caméra »,
« protocole silence », « protocole WhatsApp », « protocole Meta »,
« protocole plein écran », « protocole capture », « protocole joie ».
Pour en ajouter : `BMX_PROTOCOLS["nom"] = () => { ... }` dans `app.js`.

## Limites honnêtes de cette version GitHub statique

- **Cerveau** : conversation locale de base (salutations, heure, date,
  protocoles, réponses simples). Le cerveau IA complet reste dans la
  version Muse de BMX/Nova.
- **Vision** : la caméra donne un aperçu et permet de capturer une image
  en local ; il n'y a pas d'analyse d'image en ligne sans backend IA.
- **WhatsApp / Meta** : icônes vers les accès officiels
  (`wa.me/243846464895`, `accountscenter.meta.com`) ; pas de connexion
  directe intégrée dans une PWA statique.
- **Voix et micro** : synthèse et reconnaissance vocales du navigateur
  (meilleure expérience dans Chrome). Aucun service payant.
- **Icônes** : `icon.svg` seulement (les PNG ne passent pas par le
  connecteur GitHub utilisé) ; certains téléphones peuvent donc afficher
  une icône d'installation générique.
- **Hors ligne** : le service worker met l'interface en cache ; la voix
  et le micro dépendent de l'appareil.
