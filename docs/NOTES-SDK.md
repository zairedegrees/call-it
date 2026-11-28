# NOTES-SDK — Even Hub / G2

Relevé du 21.11.2026. Chaque point renvoie à sa source ; `[local]` = mesuré sur cette machine, pas tiré de la doc.

## Sources

| Clé | Source |
|---|---|
| `[first]` | https://hub.evenrealities.com/docs/get-started/quickstart/first-app |
| `[display]` | https://hub.evenrealities.com/docs/build/display |
| `[device]` | https://hub.evenrealities.com/docs/build/device-apis |
| `[lifecycle]` | https://hub.evenrealities.com/docs/build/page-lifecycle |
| `[background]` | https://hub.evenrealities.com/docs/build/background-lifecycle |
| `[net]` | https://hub.evenrealities.com/docs/build/networking |
| `[pack]` | https://hub.evenrealities.com/docs/ship/packaging |
| `[faq]` | https://hub.evenrealities.com/docs/reference/faq |
| `[sim]` | https://hub.evenrealities.com/docs/test/simulator et README du paquet npm `@evenrealities/evenhub-simulator@0.9.5` |
| `[cli]` | README du paquet npm `@evenrealities/evenhub-cli@0.2.0` |
| `[sdk]` | README et `dist/index.d.ts` du paquet npm `@evenrealities/even_hub_sdk@0.0.16` |
| `[tpl]` | https://github.com/even-realities/evenhub-templates (README, dossier `minimal/`) |
| `[hack]` | https://dorahacks.io/hackathon/even-realities/detail (sections « Build for G2 » et « Submission and rules ») |
| `[local]` | simulateur 0.9.5 piloté par son API d'automatisation, SDK 0.0.10 puis 0.0.16 |

## Versions

| Paquet | Pin du template | Dans le projet et en global |
|---|---|---|
| `@evenrealities/even_hub_sdk` | `0.0.10` | `0.0.16` (projet seulement) |
| `@evenrealities/evenhub-cli` | `0.1.x` | `0.2.0` |
| `@evenrealities/evenhub-simulator` | `0.7.x` | `0.9.5` |

- Le projet est passé aux dernières versions dans le second commit ; le code du template tourne sans modification (type-check, rendu, tap, pack). `[local]`
- Apports depuis `0.0.10` : choix du micro `AudioInputSource` (`0.0.11`), `zOrderIndex` (`0.0.12`), `textColor`, appui long, menu contextuel (`0.0.14`). `[sdk]` changelog
- Le SDK `0.0.16` exige l'app Even ≥ `2.2.10` (`minAppVersion` publié sur npm). `[sdk]`

## 1. Afficher du texte

- Écran : `576 × 288` px par œil, origine en haut à gauche, niveaux de gris 4 bits (16 niveaux de vert), noir = pixel éteint. `[display]`
- Pas de HTML ni de CSS sur les lunettes : des conteneurs placés en pixels absolus. Par page : au plus 4 conteneurs image et 8 autres, et exactement un avec `isEventCapture: 1`. `[display]`
- Toujours `await waitForEvenAppBridge()` avant tout autre appel : avant, les appels SDK ne font rien, sans erreur. `[first]`
- Création, une seule fois au démarrage : `bridge.createStartUpPageContainer(new CreateStartUpPageContainer({ containerTotalNum: 1, textObject: [new TextContainerProperty({ xPosition, yPosition, width, height, containerID, containerName, content, isEventCapture: 1 })] }))`. Retour : `0` succès, `1` paramètres invalides, `2` trop grand, `3` mémoire. `[lifecycle]`
- Mise à jour sans scintillement : `bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content }))`. Un `containerID` ou `containerName` qui ne correspond pas ne fait rien, sans erreur. `[lifecycle]`
- Changement de mise en page : `rebuildPageContainer` (redessine tout, bref scintillement sur le matériel). `[lifecycle]`
- Limites de texte : `1000` caractères à la création et au rebuild, `2000` via `textContainerUpgrade` ; un plein écran contient environ 400 à 500 caractères ; `containerName` ≤ 16 caractères. `[display]`
- Rendu : texte brut aligné en haut à gauche, une seule police firmware (ni taille, ni gras, ni alignement), `\n` = saut de ligne, retour à la ligne automatique, défilement par le firmware si le conteneur capte les événements. Glyphes hors police ignorés sans erreur, pas d'emoji. `[display]` `[faq]`
- Décor : bordure seulement (`borderWidth` 0–5, `borderColor` 0–15, `paddingLength` 0–32), pas de fond. Luminosité du texte `textColor` 0–4 à partir du SDK `0.0.14`. `[display]`

## 2. Recevoir les entrées

Un seul point d'abonnement : `const unsubscribe = bridge.onEvenHubEvent(event => { … })`. `[device]`

**Touch sur les lunettes**

| Geste | `OsEventTypeList` | Valeur |
|---|---|---|
| Tap | `CLICK_EVENT` | `0` |
| Swipe haut / bas | `SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT` | `1` / `2` |
| Double-tap | `DOUBLE_CLICK_EVENT` | `3` |
| Appui long, relâchement (SDK ≥ `0.0.14`, Even App ≥ `2.2.9`) | `LONG_PRESS_EVENT` / `LONG_PRESS_RELEASE_EVENT` | `9` / `10` |

`[device]`

- Piège du tap : `CLICK_EVENT` vaut `0` et n'est pas transmis, donc `eventType` est `undefined`. Tester d'abord les valeurs explicites, et ne résoudre le défaut qu'à l'intérieur de l'enveloppe présente (fonction `eventTypeOf` du template). `[tpl]`
- Enveloppe : la doc annonce `event.textEvent` quand le conteneur capteur est un texte (`listEvent` pour une liste) `[device]` ; le README des templates annonce tap et double-tap sur `sysEvent`, défilement sur `textEvent` `[tpl]`. Mesuré dans le simulateur : tap = `{"sysEvent":{"eventSource":1}}`, double-tap = `{"sysEvent":{"eventType":3,"eventSource":1}}`. `[local]` Lire le type dans les deux enveloppes.
- Sortie : `bridge.shutDownPageContainer(1)` (dialogue de confirmation système) est obligatoire sur la page racine, sinon rejet en revue. `[lifecycle]`

**Bague R1**

- Mêmes gestes et mêmes types d'événements ; seule la source change. `[device]`
- `eventSource` : `TOUCH_EVENT_FROM_GLASSES_R = 1`, `TOUCH_EVENT_FROM_RING = 2`, `TOUCH_EVENT_FROM_GLASSES_L = 3` (`EventSourceType`). `[sdk]` `index.d.ts`
- Le simulateur envoie toujours `eventSource: 1` : la bague ne s'y distingue pas. `[sim]` changelog v0.6.1, confirmé `[local]`

**Micro**

- `await bridge.audioControl(true)` pour démarrer, `audioControl(false)` pour arrêter ; pour le micro des lunettes, la page de démarrage doit déjà exister. Second argument facultatif : `AudioInputSource.Glasses` (défaut) ou `AudioInputSource.Phone`. `[device]`
- Audio brut dans `event.audioEvent.audioPcm` (`Uint8Array`) : PCM `16 kHz`, 16 bits signés little-endian, mono. `[device]`
- Dans le simulateur : un événement toutes les `100 ms`, soit `3200` octets (`1600` échantillons), pris sur un micro du Mac (`--list-audio-input-devices`, `--aid`). `[sim]` Non testé ici.
- Permission à déclarer dans `app.json` : `{"name": "g2-microphone", "desc": "…"}` (`phone-microphone` pour le micro du téléphone). `[pack]`
- Pas de reconnaissance vocale dans le SDK : envoyer l'audio à son propre serveur. `[hack]`
- La capture s'arrête si la WebView est suspendue ; la relancer au retour. `[background]`

## 3. Domaines externes dans app.json

- Deux contrôles indépendants sur chaque requête : la liste blanche `network` de `app.json`, appliquée par l'app Even avant l'envoi, puis le CORS standard de la WebView. La liste blanche ne contourne pas le CORS. `[net]`
- Déclaration : `"permissions": [{ "name": "network", "desc": "…", "whitelist": ["https://api.example.com"] }]`. `[net]`
- Une entrée par origine complète (`https://…`), ni nom d'hôte nu ni joker ; `desc` de 1 à 300 caractères ; `permissions` est un tableau d'objets, pas un dictionnaire. `[net]` `[pack]`
- API tierce sans en-têtes CORS : passer par un serveur à soi qui les pose, et mettre ce serveur dans la liste. `[net]`
- Aucune clé dans le bundle : un `.ehpk` publié s'extrait. Clés côté serveur uniquement. `[pack]` `[hack]` Avec Vite, toute variable `VITE_*` finit dans le bundle (https://vite.dev/guide/env-and-mode).
- Le simulateur n'exécute pas les permissions réelles `[sim]` ; la liste blanche reste donc à valider sur le matériel (déduction, non testée).

## 4. Produire un build .ehpk

```bash
npm run build                                   # tsc + vite build -> dist/
evenhub pack app.json dist --sdk-ver 0.0.16 -o heads-up-g2.ehpk
```

- Syntaxe `evenhub pack <manifest> <dossier buildé> [-o fichier]`, sortie par défaut `out.ehpk`. `[cli]` `[pack]`
- Raccourci du template : `npm run pack` (build puis `evenhub pack app.json dist`, CLI locale). `[tpl]`
- Passer `--sdk-ver <SDK installé>` : sans lui, le plancher `min_app_version` vient du SDK `latest` de npm, donc d'une version plus récente dès qu'il en sort une. Le script `npm run pack` ne passe pas l'option. `[pack]`
- Mesuré avec le SDK `0.0.16` : plancher `2.2.10`, aucun avertissement, fichier de `35 909` octets. `min_app_version` est retiré de `app.json` : la CLI le dérive. `[pack]` `[local]`
- Contraintes `app.json` : `package_id` en domaine inversé, minuscules et chiffres, sans tiret, au moins 2 segments ; `name` ≤ 20 caractères ; `version` en `x.y.z` ; `edition: "202601"` ; `min_sdk_version` obligatoire, à aligner sur le SDK installé. `[pack]`
- Envoi sur le portail : `evenhub login` (interactif, compte Even) puis `evenhub create <fichier.ehpk> --name … --tagline …`. `[cli]` Non fait ici.
- Pour le hackathon, le `.ehpk` est facultatif ; dépôt public et vidéo de démo sont obligatoires. `[hack]`

## 5. Limites connues

| Limite | Détail | Source |
|---|---|---|
| Une seule app à l'écran | App ouverte : données en direct et entrées. Dès que l'utilisateur en change : plus d'affichage ni d'alerte. | `[hack]` ; `[faq]` (plugins au premier plan uniquement) |
| Pas de notifications app fermée | Pas de push pour les plugins ; pas d'accès aux notifications des autres apps, il faut interroger l'API du service. | `[faq]` ; `[hack]` |
| Google sign-in | Ne fonctionne pas dans la WebView ; prévoir une page de login séparée ou un code d'appairage. Absent de la doc officielle, qui indique seulement qu'il n'existe pas d'ouverture de lien dans le navigateur système. | `[hack]` ; `[faq]` |
| Arrière-plan | iOS garde la WebView active ; Android peut la suspendre : état mémoire, WebSocket et capture audio perdus. Persister dans `localStorage`. | `[background]` |
| Matériel | Ni caméra ni haut-parleur sur les lunettes, pas de retour haptique. | `[hack]` ; `[faq]` |
| Simulateur | Rendu des polices et timings différents du matériel ; ni permissions réelles ni cycle d'arrière-plan. | `[sim]` |

## Boucle de dev vérifiée `[local]`

- Lancement : `npm run dev`, puis `evenhub-simulator http://localhost:5173`. Tap : clic dans la fenêtre du simulateur `[first]`, ou `POST /api/input` (testé).
- Après une sauvegarde, Vite recharge la page mais `createStartUpPageContainer` renvoie `1` et l'écran garde l'ancien contenu (SDK `0.0.10` et `0.0.16`). Cohérent avec l'appel unique décrit dans `[lifecycle]`.
- Pour voir un changement : double-tap (l'app se ferme, écran vide) puis sauvegarder, ou relancer le simulateur.
- Après un double-tap, les entrées sont ignorées jusqu'au prochain rechargement.
- API d'automatisation (`--automation-port 9898`) : `GET /api/screenshot/glasses`, `GET /api/console`, `POST /api/input` avec `{"action":"click"}`. `[sim]`
