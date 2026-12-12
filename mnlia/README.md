# MNLIA

Assistante holographique en plein écran, installable comme une appli (PWA). Elle parle avec les lèvres synchronisées, bouge la tête et le regard, voit par la caméra, apprend avec le temps, obéit à des protocoles et se branche à tes plateformes.

Tout tourne dans le navigateur du téléphone. Il n'y a pas de serveur : les réglages, la mémoire et les jetons restent dans l'appareil.

## Ouvrir et installer

1. Active GitHub Pages sur le dépôt (Settings, Pages, branche `main`, dossier racine).
2. Ouvre `https://MNL-42.github.io/MNL-ASIT/mnlia/` sur le téléphone.
3. Android (Chrome) : bouton **Installer l'appli** dans Réglages. iPhone (Safari) : Partager, puis **Sur l'écran d'accueil**.

L'appli installée s'ouvre en plein écran et démarre hors ligne. La conversation, elle, a besoin du réseau.

## Premier réglage : la clé Groq (gratuite)

1. Crée un compte sur console.groq.com, puis une clé sur console.groq.com/keys (elle commence par `gsk_`).
2. Dans MNLIA : Réglages, onglet **Cerveau**, colle la clé. La liste des modèles se charge toute seule.
3. Choisis un **modèle de conversation** et un **modèle de vision** (utilisé par la caméra). Par défaut : `openai/gpt-oss-120b` et `qwen/qwen3.8-27b`.

La clé reste dans le téléphone et n'est envoyée qu'à `api.groq.com`. Le palier gratuit a des limites par minute et par jour, qui dépendent du modèle : quand l'une est atteinte, MNLIA essaie automatiquement d'autres modèles (un message l'indique). Le bouton **Actualiser les modèles** relit la liste de ton compte.

## Utilisation

- **Double tap** sur l'écran : la caméra s'ouvre, MNLIA décrit ce qu'elle voit et l'analyse. Un nouveau double tap ferme la caméra. Tant que la caméra est ouverte, chaque question part avec une image fraîche.
- **Micro** : parle-lui (reconnaissance vocale du navigateur, Chrome Android surtout).
- **Mémoire** : « retiens que ma sœur s'appelle Clara ». Elle peut aussi retenir seule un fait durable. Onglet **Mémoire** pour relire et effacer.
- **Protocoles à la voix** : voir ci-dessous.

## Protocoles

Un protocole = une consigne pour MNLIA, une phrase d'activation et des effets. Dix-huit sont fournis ; ils se modifient dans l'onglet **Protocoles** (couleur, alias, effets) et tu peux en créer d'autres.

**Les activer en parlant.** Trois niveaux, du plus rapide au plus souple :
1. Le nom seul : « silence », « mains libres », « au secours ».
2. Une commande : « active le mur de Jéricho », « mets-toi en mode nuit », « désactive le lecteur », « reviens à la normale ». Instantané, sans appel au cerveau.
3. Tes propres mots : « protège la maison », « traduis pour moi », « surveille le bébé ». Le cerveau connaît la liste des protocoles et active le bon (balise `[[protocole: Nom | on]]`, jamais affichée).

| Protocole | Effets |
|---|---|
| Mur de Jéricho | Sentinelle : la caméra surveille et alerte tes connecteurs quand l'image change. |
| Porte d'entrée | Surveille un accès : personne qui approche, porte qui s'ouvre, colis laissé. |
| Gardien d'enfant | Surveille un enfant qui dort : réveil, agitation, sortie du lit. |
| Mains libres | Écoute continue : tu parles, elle répond, sans toucher l'écran. |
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

Effets disponibles pour tes propres protocoles : surveillance par la caméra, écran sans rouge, silencieux, écran tamisé, teinte (rouge, ambre, vert, bleu, violet, rose), mains libres, consigne de comportement, prévenir les connecteurs d'alerte.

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

## Fichiers

- `index.html`, `style.css` : interface.
- `holo.js` : tête 3D (WebGL), voix, synchronisation des lèvres.
- `mind.js` : API Groq, modèles, mémoire, protocoles, connecteurs.
- `app.js` : conversation, caméra, surveillance, réglages.
- `sw.js`, `manifest.webmanifest`, `icons/` : PWA.

L'hologramme est un personnage original.
