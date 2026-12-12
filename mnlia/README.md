# MNLIA

Assistante holographique en plein écran, installable comme une appli (PWA). Elle parle avec les lèvres synchronisées, bouge la tête et le regard, voit par la caméra, apprend avec le temps, obéit à des protocoles et se branche à tes plateformes.

Tout tourne dans le navigateur du téléphone. Il n'y a pas de serveur : les réglages, la mémoire et les jetons restent dans l'appareil.

## Ouvrir et installer

1. Active GitHub Pages sur le dépôt (Settings, Pages, branche `main`, dossier racine).
2. Ouvre `https://MNL-42.github.io/MNL-ASIT/mnlia/` sur le téléphone.
3. Android (Chrome) : bouton **Installer l'appli** dans Réglages. iPhone (Safari) : Partager, puis **Sur l'écran d'accueil**.

L'appli installée s'ouvre en plein écran et démarre hors ligne. La conversation, elle, a besoin du réseau.

## Premier réglage : la clé API

Réglages, onglet **Cerveau** : colle une clé Anthropic (`sk-ant-…`). Crée une clé dédiée sur console.anthropic.com et fixe-lui une limite de dépense. La clé est stockée dans le téléphone et n'est envoyée qu'à `api.anthropic.com`.

## Utilisation

- **Double tap** sur l'écran : la caméra s'ouvre, MNLIA décrit ce qu'elle voit et l'analyse. Un nouveau double tap ferme la caméra. Tant que la caméra est ouverte, chaque question part avec une image fraîche.
- **Micro** : parle-lui (reconnaissance vocale du navigateur, Chrome Android surtout).
- **Mémoire** : « retiens que ma sœur s'appelle Clara ». Elle peut aussi retenir seule un fait durable. Onglet **Mémoire** pour relire et effacer.
- **Commandes locales** (instantanées, sans appel à l'IA) : « active le protocole … », « désactive le protocole … », « quels protocoles », « ouvre la caméra », « regarde ».

## Protocoles

Chaque protocole a une consigne pour MNLIA, une phrase d'activation et des effets. Trois sont fournis ; ils se modifient dans l'onglet **Protocoles**, et tu peux en créer d'autres.

| Protocole | Effets |
|---|---|
| Mur de Jéricho | Sentinelle : la caméra surveille, MNLIA parle et alerte tes connecteurs d'alerte quand l'image change de façon notable. |
| Sans rouge | Retire le rouge de l'écran, ton très calme. |
| Silence | Réponses écrites seulement. |

Effets disponibles : surveillance par la caméra, écran sans rouge, silencieux, consigne de comportement, prévenir les connecteurs d'alerte.

**Surveillance** : l'analyse part seulement si l'image change (comparaison locale), au plus toutes les 15 s, avec le modèle rapide. Elle ne fonctionne que pendant que l'appli est ouverte et l'écran allumé ; un navigateur ne laisse pas la caméra tourner en arrière-plan.

## Connecteurs

| Type | Usage |
|---|---|
| Telegram | Messages et photos d'alerte vers ton chat (bot créé avec @BotFather). |
| ntfy | Notifications sur le téléphone, sans compte. |
| Webhook | Zapier, Make, n8n, IFTTT, Home Assistant… MNLIA envoie du JSON. Le navigateur ne peut pas lire la réponse. |
| Serveur MCP distant | Outils d'un service (Gmail, Notion, GitHub…) utilisables pendant la conversation, via le connecteur MCP de l'API Anthropic. Adresse `https` obligatoire. |

Pour envoyer quelque chose, dis par exemple : « envoie-moi un message sur Telegram : je rentre à 18 h ».

## Fichiers

- `index.html`, `style.css` : interface.
- `holo.js` : tête 3D (WebGL), voix, synchronisation des lèvres.
- `mind.js` : API Claude, mémoire, protocoles, connecteurs.
- `app.js` : conversation, caméra, surveillance, réglages.
- `sw.js`, `manifest.webmanifest`, `icons/` : PWA.

L'hologramme est un personnage original.
