/* MNLIA — cerveau : API Groq (gratuite, avec vision), mémoire, protocoles, connecteurs.
   Tout est stocké dans le navigateur de l'appareil (localStorage). Expose window.Mind. */
(() => {
"use strict";

const store = {
  get(k, d) { try { const v = localStorage.getItem("mnlia." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("mnlia." + k, JSON.stringify(v)); } catch {} }
};
const uid = () => Math.random().toString(36).slice(2, 9);
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const clone = o => JSON.parse(JSON.stringify(o));
const slug = s => norm(s).replace(/ /g, "-").slice(0, 24) || "srv";

const API = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = "openai/gpt-oss-120b", DEFAULT_VISION = "qwen/qwen3.8-27b";
/* Liste de secours, si l'API des modèles n'est pas joignable */
const FALLBACK_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "minimaxai/minimax-m2.7", "meta-models/muse-spark-open", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
const VISION_RE = /qwen3|muse-spark|llama-4|vision|[-_]vl\b|scout|maverick|pixtral|llava/i;
const NONCHAT_RE = /whisper|tts|orpheus|playai|guard|embed|moderation/i;

/* ---------- Protocoles intégrés (modifiables dans l'application) ---------- */
const DEFAULT_PROTOCOLS = [
  { id: "jericho", builtin: true, name: "Mur de Jéricho", aliases: ["jericho", "mur jericho", "protege la maison", "garde la maison"],
    desc: "Sentinelle : la caméra surveille et MNLIA t'alerte à la voix et sur tes connecteurs d'alerte dès qu'un changement notable apparaît.",
    prompt: "Tu es en mode sentinelle : brève, factuelle, vigilante. Signale tout ce qui est inhabituel.",
    fx: { watch: true, every: 15 }, say: "Mur de Jéricho activé. Je surveille.", notify: true },
  { id: "sansrouge", builtin: true, name: "Sans rouge", aliases: ["sans rouge", "zero rouge"],
    desc: "Retire tout le rouge de l'écran. Ton très calme, aucune alarme.",
    prompt: "Ton très calme. Jamais d'alarmisme ni de vocabulaire d'alerte, sauf nécessité réelle.",
    fx: { noRed: true }, say: "Protocole sans rouge actif.", notify: false },
  { id: "silence", builtin: true, name: "Silence", aliases: ["mode silencieux", "silencieux"],
    desc: "MNLIA répond uniquement par écrit, sans voix.",
    prompt: "", fx: { silent: true }, say: "Mode silencieux : je répondrai par écrit.", notify: false },
  { id: "mainslibres", builtin: true, name: "Mains libres", aliases: ["mains libres", "ecoute continue", "conversation libre", "ecoute moi en continu"],
    desc: "MNLIA t'écoute en continu : tu parles, elle répond, sans toucher l'écran. Sur Android, le navigateur peut faire un petit bip à chaque écoute.",
    prompt: "", fx: { handsfree: true }, say: "Mains libres activé. Je vous écoute.", notify: false },
  { id: "nuit", builtin: true, name: "Nuit", aliases: ["mode nuit", "veille de nuit"],
    desc: "Écran tamisé et teinte bleue, voix posée, réponses très brèves.",
    prompt: "C'est la nuit : voix douce, une phrase très courte, aucune question inutile.",
    fx: { dim: true, tint: "bleu" }, say: "Mode nuit.", notify: false },
  { id: "sos", builtin: true, name: "SOS", aliases: ["urgence", "au secours", "alerte urgence", "appel a l aide"],
    desc: "Urgence : envoie ta position GPS et une photo (si la caméra est ouverte) à tous tes connecteurs d'alerte, puis te guide calmement.",
    prompt: "Situation d'urgence : reste calme, donne des consignes courtes et concrètes, rappelle d'appeler les secours locaux si la vie est en danger.",
    fx: { sos: true }, say: "Protocole SOS. J'alerte vos contacts avec votre position.", notify: false },
  { id: "interprete", builtin: true, name: "Interprète", aliases: ["interprete", "traducteur", "mode traducteur", "traduction"],
    desc: "Tu parles français, elle dit la traduction en anglais, à voix haute.",
    prompt: "Traduis en anglais tout ce que dit l'utilisateur (il parle français) et réponds uniquement par la traduction, sans commentaire ni explication.",
    fx: { lang: "en" }, say: "Interpreter mode on. I will translate into English.", notify: false },
  { id: "lecteur", builtin: true, name: "Lecteur", aliases: ["lecteur", "scanner de texte", "mode lecture", "lis moi ca"],
    desc: "Ouvre la caméra : MNLIA lit à voix haute le texte qu'elle voit (panneaux, documents, étiquettes) puis le résume.",
    prompt: "", fx: { look: "Lis à voix haute tout le texte visible sur l'image, dans l'ordre, puis résume-le en une phrase. Si le texte n'est pas en français, donne aussi la traduction." },
    say: "Lecteur activé. Cadrez le texte, puis touchez Voir.", notify: false },
  { id: "identification", builtin: true, name: "Identification", aliases: ["identification", "mode identification", "vision experte"],
    desc: "Ouvre la caméra : identifie un objet, une plante, un animal, un produit ou une panne, et dit quoi faire.",
    prompt: "", fx: { look: "Identifie précisément ce que montre la caméra (objet, plante, animal, produit, panne, plat) et dis en trois phrases ce qu'il faut savoir ou faire." },
    say: "Identification activée. Montrez-moi l'objet, puis touchez Voir.", notify: false },
  { id: "cuisinier", builtin: true, name: "Cuisinier", aliases: ["cuisinier", "mode cuisine", "chef cuisinier"],
    desc: "Ouvre la caméra : à partir de ce qu'elle voit dans ton frigo ou ton placard, elle propose des recettes.",
    prompt: "Tu es un chef cuisinier pragmatique : recettes simples, quantités principales, astuces courtes.",
    fx: { look: "Regarde les ingrédients visibles. Propose deux recettes réalisables avec ce qu'on voit, en quelques phrases chacune, avec les quantités principales." },
    say: "Chef en cuisine. Montrez-moi vos ingrédients, puis touchez Voir.", notify: false },
  { id: "professeur", builtin: true, name: "Professeur", aliases: ["professeur", "mode prof", "mode etude"],
    desc: "Explique pas à pas avec des exemples, puis vérifie que tu as compris avec une courte question.",
    prompt: "Tu es une enseignante patiente : explique pas à pas avec un exemple concret, puis pose une courte question pour vérifier la compréhension.",
    fx: {}, say: "Mode professeur. Qu'est-ce qu'on apprend ?", notify: false },
  { id: "coach", builtin: true, name: "Coach", aliases: ["coach", "mode coach", "motivation"],
    desc: "Ton motivant et direct : une idée claire et une action concrète à faire maintenant.",
    prompt: "Tu es un coach motivant, direct et bienveillant : une idée claire, une action concrète à faire maintenant.",
    fx: {}, say: "Mode coach. On avance : quel est ton objectif ?", notify: false },
  { id: "concis", builtin: true, name: "Concis", aliases: ["concis", "mode bref", "telegraphe"],
    desc: "Une seule phrase courte par réponse, sans introduction.",
    prompt: "Réponds en une seule phrase courte, sans introduction ni politesse.", fx: {}, say: "Mode concis.", notify: false },
  { id: "humour", builtin: true, name: "Humour", aliases: ["humour", "mode humour", "mode blague", "rigolo"],
    desc: "Une touche d'esprit et d'humour dans chaque réponse.",
    prompt: "Tu es drôle : une touche d'humour et d'esprit dans chaque réponse, sans te moquer de personne.", fx: {}, say: "Mode humour activé. Je suis très sérieuse, évidemment.", notify: false },
  { id: "bebe", builtin: true, name: "Gardien d'enfant", aliases: ["gardien d enfant", "garde bebe", "surveille bebe", "garde enfant", "surveille l enfant"],
    desc: "Surveille un enfant ou un bébé qui dort avec la caméra et t'alerte s'il se réveille, bouge beaucoup ou quitte son lit.",
    prompt: "Tu veilles sur un enfant : ton doux et rassurant.",
    fx: { watch: true, every: 12, watchPrompt: "Tu surveilles un enfant ou un bébé qui dort. Signale s'il se réveille, s'assoit, se lève, pleure, s'agite beaucoup, si son visage est couvert ou s'il quitte le lit." },
    say: "Je veille sur l'enfant. Placez la caméra face au lit.", notify: true },
  { id: "porte", builtin: true, name: "Porte d'entrée", aliases: ["porte d entree", "surveille la porte", "gardien de porte", "garde la porte"],
    desc: "Surveille un accès avec la caméra : personne qui s'approche, porte qui s'ouvre, colis laissé.",
    prompt: "Tu gardes une porte : brève et factuelle.",
    fx: { watch: true, every: 10, watchPrompt: "Tu surveilles une porte ou un accès. Signale toute personne qui apparaît ou s'approche, une porte qui s'ouvre ou se ferme, un colis ou un objet laissé." },
    say: "Je garde la porte.", notify: true },
  { id: "confidentiel", builtin: true, name: "Confidentiel", aliases: ["confidentiel", "mode prive", "incognito"],
    desc: "MNLIA ne retient rien et ne relit pas sa mémoire tant que ce mode est actif.",
    prompt: "Mode confidentiel : ne retiens rien et ne mentionne rien de ce que tu sais sur l'utilisateur.",
    fx: { noMemory: true }, say: "Mode confidentiel. Je ne retiens rien.", notify: false },
  { id: "alerterouge", builtin: true, name: "Alerte rouge", aliases: ["alerte rouge", "mode combat", "mode tactique"],
    desc: "Écran rouge et ton tactique : phrases ultra courtes et factuelles.",
    prompt: "Ton tactique : phrases ultra courtes, factuelles, sans fioritures.", fx: { tint: "rouge" }, say: "Alerte rouge. Je vous écoute.", notify: false }
];

const S = {
  settings: Object.assign({ groqKey: "", model: DEFAULT_MODEL, visionModel: DEFAULT_VISION }, store.get("settings", {})),
  memory: store.get("memory", []),
  protocols: store.get("protocols", null) || [],
  active: store.get("active", []),
  connectors: store.get("connectors", [])
};
/* Migration depuis la version Anthropic : ancienne clé et ancien modèle abandonnés */
/* L'ancien champ `apiKey` devient `groqKey` s'il contient une clé Groq ; une clé Anthropic est effacée */
if (!S.settings.groqKey && /^gsk_/.test(String(S.settings.apiKey || "").trim())) S.settings.groqKey = S.settings.apiKey.trim();
delete S.settings.apiKey;
if (/^claude/i.test(S.settings.model || "")) S.settings.model = DEFAULT_MODEL;
if (!S.settings.visionModel || /^claude/i.test(S.settings.visionModel)) S.settings.visionModel = DEFAULT_VISION;
/* Protocoles intégrés : ajoute les nouveaux et complète les alias, sans toucher à tes modifications */
for (const d of DEFAULT_PROTOCOLS) {
  const p = S.protocols.find(x => x.id === d.id);
  if (!p) S.protocols.push(clone(d));
  else if (p.builtin) p.aliases = [...new Set([...(p.aliases || []), ...d.aliases])];
}
store.set("settings", S.settings); store.set("protocols", S.protocols);

const listeners = [];
const on = fn => listeners.push(fn);
const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
const persist = k => store.set(k, S[k]);

/* ---------- Réglages et modèles ---------- */
const hasKey = () => /^gsk_/.test(S.settings.groqKey.trim());
const settings = {
  get: () => ({ ...S.settings }),
  set(patch) { Object.assign(S.settings, patch); persist("settings"); emit(); }
};
const models = {
  cache: store.get("models", { list: [], t: 0 }),
  all() { return this.cache.list.length ? this.cache.list : FALLBACK_MODELS; },
  chat() { return this.all().filter(id => !NONCHAT_RE.test(id)); },
  split() { const c = this.chat(); return { vision: c.filter(id => VISION_RE.test(id)), other: c.filter(id => !VISION_RE.test(id)) }; },
  stale() { return !this.cache.list.length || Date.now() - this.cache.t > 864e5; },
  async refresh() {
    if (!hasKey()) throw fail("no_key");
    let r;
    try { r = await fetch(API + "/models", { headers: { authorization: "Bearer " + S.settings.groqKey.trim() } }); } catch { throw fail("network"); }
    if (!r.ok) throw fail(r.status === 401 ? "bad_key" : "http");
    const j = await r.json();
    const list = (j.data || []).filter(m => m.active !== false).map(m => m.id).sort();
    if (list.length) { this.cache = { list, t: Date.now() }; store.set("models", this.cache); }
    return list.length;
  }
};

/* ---------- Mémoire : ce qu'on lui apprend avec le temps ---------- */
const memory = {
  list: () => S.memory.slice(),
  add(text) {
    text = String(text).trim().slice(0, 300);
    if (!text || S.memory.some(m => norm(m.text) === norm(text))) return false;
    S.memory.push({ id: uid(), text, t: Date.now() });
    if (S.memory.length > 80) S.memory.shift();
    persist("memory"); emit(); return true;
  },
  remove(id) { S.memory = S.memory.filter(m => m.id !== id); persist("memory"); emit(); },
  clear() { S.memory = []; persist("memory"); emit(); }
};

/* ---------- Protocoles ---------- */
const protocols = {
  list: () => S.protocols.slice(),
  isActive: id => S.active.includes(id),
  activeIds: () => S.active.slice(),
  activate(id) { if (!S.active.includes(id)) { S.active.push(id); persist("active"); emit(); } },
  deactivate(id) { if (S.active.includes(id)) { S.active = S.active.filter(x => x !== id); persist("active"); emit(); } },
  save(p) {
    const i = S.protocols.findIndex(x => x.id === p.id);
    if (i >= 0) S.protocols[i] = { ...S.protocols[i], ...p }; else S.protocols.push({ ...p, id: p.id || uid(), builtin: false });
    persist("protocols"); emit();
  },
  remove(id) {
    const p = S.protocols.find(x => x.id === id);
    if (!p || p.builtin) return;
    S.protocols = S.protocols.filter(x => x.id !== id); S.active = S.active.filter(x => x !== id);
    persist("protocols"); persist("active"); emit();
  },
  find(text) {
    const t = " " + norm(text) + " ";
    let best = null, len = 0;
    for (const p of S.protocols) for (const n of [p.name, ...(p.aliases || [])].map(norm)) {
      if (n && t.includes(" " + n + " ") && n.length > len) { best = p; len = n.length; }
    }
    return best;
  },
  /* Effets cumulés de tous les protocoles actifs */
  effects() {
    const act = S.protocols.filter(p => S.active.includes(p.id));
    const fx = { noRed: false, silent: false, watch: false, every: 15, dim: false, handsfree: false, noMemory: false, sos: false, tint: "", lang: "", lookPrompt: "", watchPrompt: "", prompts: [], names: act.map(p => p.name) };
    const evs = [];
    for (const p of act) {
      const f = p.fx || {};
      if (f.noRed) fx.noRed = true;
      if (f.silent) fx.silent = true;
      if (f.dim) fx.dim = true;
      if (f.handsfree) fx.handsfree = true;
      if (f.noMemory) fx.noMemory = true;
      if (f.sos) fx.sos = true;
      if (f.tint && !fx.tint) fx.tint = f.tint;
      if (f.lang && !fx.lang) fx.lang = f.lang;
      if (f.look && !fx.lookPrompt) fx.lookPrompt = f.look;
      if (f.watch) { fx.watch = true; evs.push(f.every || 15); if (f.watchPrompt && !fx.watchPrompt) fx.watchPrompt = f.watchPrompt; }
      if (p.prompt) fx.prompts.push(p.name + " : " + p.prompt);
    }
    if (evs.length) fx.every = Math.max(8, Math.min(...evs));
    return fx;
  }
};

/* ---------- Commandes comprises sans passer par l'IA (rapides et gratuites) ---------- */
function command(raw) {
  const text = raw.trim();
  const t = norm(text).replace(/^(mnelia|mnlia|nelia|hey|ok|dis|dites)\s+/, "").replace(/\s+(s il te plait|stp|svp|merci)$/, "");
  const words = t.split(" ").length;
  let m;
  if (/^(quels|quelle|quelles|liste|affiche|montre|donne)\b.*\b(protocoles?|modes?)\b/.test(t) || /^protocoles?$/.test(t)) return { type: "list" };
  if (/^(reviens a la normale|retour a la normale|mode normal|reinitialise|reinitialiser)/.test(t)) return { type: "offAll" };
  if (words <= 8 && (m = t.match(/^(desactive|desactiver|desactivez|arrete|arreter|arretez|coupe|couper|stoppe|stopper|termine|annule|eteins|sors du|sors de)\s+(.*)$/))) {
    const rest = m[2];
    if (/^(tous|toutes|tout)?\s*(les\s+)?(protocoles?|modes?)?$/.test(rest) && /tou|protocole/.test(rest)) return { type: "offAll" };
    const p = protocols.find(rest);
    if (p) return { type: "off", p };
    if (/camera/.test(rest)) return { type: "camera", on: false };
    if (/protocole/.test(rest)) return { type: "unknown", name: rest.replace(/^.*protocoles?\s*/, "") };
  }
  if (words <= 9 && (m = t.match(/^(active|activer|activez|lance|lancer|lancez|enclenche|enclencher|demarre|demarrer|mets|mettre|met|passe|passer|bascule|basculer)\s+(.*)$/))) {
    const rest = m[2];
    const p = protocols.find(rest);
    if (p) return { type: "on", p };
    if (/protocole/.test(rest)) return { type: "unknown", name: rest.replace(/^.*protocoles?\s*/, "") };
    if (/camera|vision/.test(rest)) return { type: "camera", on: true };
  }
  if (words <= 6 && /^(mode|protocole)\b/.test(t)) { const p = protocols.find(t); if (p) return { type: "on", p }; }
  { const ex = S.protocols.find(p => [p.name, ...(p.aliases || [])].map(norm).includes(t)); if (ex) return { type: "on", p: ex }; }
  if (/^(ouvre|ouvrir|allume|allumer)\s+(la\s+)?camera/.test(t)) return { type: "camera", on: true };
  if (/^(ferme|fermer|eteins|eteindre)\s+(la\s+)?camera/.test(t)) return { type: "camera", on: false };
  if (words <= 8 && (/^(regarde|regarder|analyse|analyser)\b/.test(t) || /^(que|qu est ce que|qu est ce qu)\s+(tu\s+)?(vois|voit)/.test(t))) return { type: "look" };
  if ((m = text.match(/^(?:mn[eé]lia[ ,]+)?(?:retiens|retenir|m[eé]morise|souviens[- ]toi|apprends|note)(?:\s+bien)?(?:\s+que|\s+ceci|\s*:)?\s+(.{3,})$/i))) return { type: "remember", text: m[1].trim() };
  return null;
}

/* ---------- Connecteurs ---------- */
const TYPES = { webhook: "Webhook", telegram: "Telegram", ntfy: "ntfy", mcp: "Serveur MCP" };
const connectors = {
  list: () => S.connectors.slice(),
  add(c) {
    c = { ...c, id: uid() };
    if (c.type === "mcp") c.key = "mcp-" + slug(c.name) + "-" + c.id.slice(0, 3);
    S.connectors.push(c); persist("connectors"); emit(); return c;
  },
  update(id, patch) { const c = S.connectors.find(x => x.id === id); if (c) { Object.assign(c, patch); persist("connectors"); emit(); } },
  remove(id) { S.connectors = S.connectors.filter(c => c.id !== id); persist("connectors"); emit(); },
  byName(name) { const n = norm(name); return S.connectors.find(c => norm(c.name) === n) || S.connectors.find(c => norm(c.name).includes(n) || n.includes(norm(c.name))); }
};
const b64Blob = b64 => { const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: "image/jpeg" }); };

async function sendTo(c, text, imageB64) {
  if (c.type === "telegram") {
    const base = "https://api.telegram.org/bot" + c.token + "/";
    let r;
    if (imageB64) {
      const fd = new FormData(); fd.append("chat_id", c.chatId); fd.append("caption", text.slice(0, 1000)); fd.append("photo", b64Blob(imageB64), "vue.jpg");
      r = await fetch(base + "sendPhoto", { method: "POST", body: fd });
    } else {
      r = await fetch(base + "sendMessage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: c.chatId, text }) });
    }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.description || "Telegram " + r.status); }
    return "envoyé";
  }
  if (c.type === "ntfy") {
    const url = (c.server || "https://ntfy.sh").replace(/\/+$/, "") + "/" + encodeURIComponent(c.topic) + "?title=MNLIA";
    const r = await fetch(url, { method: "POST", body: text });
    if (!r.ok) throw new Error("ntfy " + r.status);
    return "envoyé";
  }
  if (c.type === "webhook") {
    /* Requête simple (text/plain) : part sans pré-vérification, la réponse n'est pas lisible depuis un navigateur. */
    await fetch(c.url, { method: "POST", mode: "no-cors", headers: { "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify({ source: "MNLIA", text, time: new Date().toISOString() }) });
    return "envoyé (réponse non vérifiable)";
  }
  throw new Error("Ce connecteur n'envoie pas de messages.");
}
const send = (c, text, img) => sendTo(c, text, img);
const sendByName = async (name, text) => { const c = connectors.byName(name); if (!c) throw new Error("connecteur introuvable"); return sendTo(c, text); };
async function alertAll(text, img) {
  const targets = S.connectors.filter(c => c.alerts && c.type !== "mcp");
  const res = await Promise.allSettled(targets.map(c => sendTo(c, text, img)));
  return { sent: res.filter(r => r.status === "fulfilled").length, total: targets.length };
}

/* ---------- Consigne système ---------- */
function system() {
  const fx = protocols.effects();
  const mem = fx.noMemory ? "" : S.memory.slice(-40).map(m => "- " + m.text).join("\n");
  const names = S.connectors.filter(c => c.type !== "mcp").map(c => c.name);
  const mcp = S.connectors.some(c => c.type === "mcp" && c.enabled !== false);
  const plist = S.protocols.map(p => "- " + p.name + " : " + (p.desc || "") + (S.active.includes(p.id) ? " [ACTIF]" : "")).join("\n");
  return [
    "Tu es MNLIA (on prononce « Mnélia »), une assistante holographique de science-fiction, élégante, posée, précise et chaleureuse, avec une pointe d'humour. Dans tes réponses, écris toujours ton nom « Mnélia ».",
    "Tes réponses sont lues à voix haute : réponds en français (sauf consigne contraire), en une à quatre phrases courtes, sans listes, sans markdown, sans émojis. Développe seulement si on te le demande.",
    "Date et heure sur l'appareil : " + new Date().toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }) + ".",
    mem && "Ce que ton utilisateur t'a appris (mémoire durable, à respecter) :\n" + mem,
    fx.prompts.length && "Protocoles actifs, à appliquer :\n" + fx.prompts.map(p => "- " + p).join("\n"),
    "Protocoles que tu peux activer ou désactiver. L'utilisateur peut le demander avec ses propres mots (par exemple « protège la maison », « mets-toi en mode nuit », « sois plus brève ») :\n" + plist +
      "\nPour changer l'état d'un protocole, termine ta réponse par [[protocole: NomExact | on]] ou [[protocole: NomExact | off]] (une balise par protocole) et annonce-le en quelques mots. N'en change jamais sans demande claire.",
    fx.noMemory ? "Ne retiens rien : n'ajoute aucune balise [[retenir: …]]." : "Quand l'utilisateur t'apprend un fait durable (préférence, personne, règle, habitude), termine ta réponse par une ligne [[retenir: le fait en une phrase]]. N'en ajoute jamais pour une simple question.",
    names.length ? "Connecteurs d'envoi disponibles : " + names.join(", ") + ". Quand l'utilisateur te demande d'envoyer un message ou de déclencher une action, termine ta réponse par [[envoyer: NomExact | texte à envoyer]] et annonce-le dans ta phrase." : "Aucun connecteur d'envoi n'est configuré.",
    mcp ? "Tu disposes d'outils via des serveurs MCP connectés : utilise-les quand c'est utile." : "Tu ne peux pas consulter internet ni agir sur le téléphone.",
    "Si une image est jointe, c'est ce que voit ta caméra en ce moment : décris-le précisément puis analyse (personnes, objets, actions, texte lisible, ambiance, éléments inhabituels) sans rien inventer."
  ].filter(Boolean).join("\n\n");
}

/* ---------- Appel à Groq (streaming, compatible OpenAI) ---------- */
const fail = (code, detail) => Object.assign(new Error(code), { code, detail });
const toOpenAI = m => ({ role: m.role, content: typeof m.content === "string" ? m.content : m.content.map(b => b.type === "image" ? { type: "image_url", image_url: { url: "data:" + (b.source.media_type || "image/jpeg") + ";base64," + b.source.data } } : { type: "text", text: b.text }) });
/* Retire le raisonnement interne de certains modèles */
const strip = t => t.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, "").replace(/<(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/, "").trimStart();

/* Modèles à essayer, dans l'ordre : le choix de l'utilisateur, puis des solutions de repli */
function chain(vision) {
  const all = models.all(), sel = vision ? S.settings.visionModel : S.settings.model;
  const pref = vision ? ["qwen/qwen3.8-27b", "meta-models/muse-spark-open"] : ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"];
  const pool = models.chat().filter(id => !vision || VISION_RE.test(id));
  return [...new Set([sel, ...pref.filter(id => all.includes(id)), ...pool])].slice(0, 3);
}

async function stream(model, msgs, o) {
  const body = { model, messages: msgs, stream: true, temperature: .7, max_completion_tokens: o.maxTokens || 1400 };
  if (/gpt-oss/.test(model)) body.reasoning_effort = "low";
  let res;
  try {
    res = await fetch(API + "/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + S.settings.groqKey.trim() }, body: JSON.stringify(body), signal: o.signal });
  } catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  if (!res.ok) {
    let msg = ""; try { msg = (await res.json()).error.message; } catch {}
    const s = res.status;
    throw fail(s === 401 ? "bad_key" : s === 429 ? "rate" : s === 413 ? "too_large" : s === 403 || s === 404 ? "model" : s === 400 ? "bad_request" : s >= 500 ? "busy" : "http", msg);
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", raw = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (payload === "[DONE]") continue;
      let ev; try { ev = JSON.parse(payload); } catch { continue; }
      if (ev.error) throw fail("http", ev.error.message);
      const d = ev.choices && ev.choices[0] && ev.choices[0].delta;
      if (d && d.content) { raw += d.content; if (o.onText) o.onText(strip(raw)); }
    }
  }
  return strip(raw);
}

/* Serveurs MCP : l'API « Responses » de Groq appelle elle-même les outils du serveur (pas de streaming) */
async function respond(model, messages, sys, servers, o) {
  const input = messages.map(m => ({ type: "message", role: m.role, content: typeof m.content === "string" ? m.content
    : m.content.map(b => b.type === "image" ? { type: "input_image", image_url: "data:" + (b.source.media_type || "image/jpeg") + ";base64," + b.source.data } : { type: "input_text", text: b.text }) }));
  const body = { model, instructions: sys, input, max_output_tokens: o.maxTokens || 1200, stream: false,
    tools: servers.map(c => ({ type: "mcp", server_label: c.key || slug(c.name), server_url: c.url, ...(c.token ? { headers: { Authorization: "Bearer " + c.token } } : {}), require_approval: "never" })) };
  let res;
  try { res = await fetch(API + "/responses", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + S.settings.groqKey.trim() }, body: JSON.stringify(body), signal: o.signal }); }
  catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  if (!res.ok) { let msg = ""; try { const j = await res.json(); msg = (j.error && (j.error.message || j.error.code)) || ""; } catch {} throw fail(res.status === 401 ? "bad_key" : "http", msg); }
  let data = {}; try { data = await res.json(); } catch {}
  const raw = data.output_text || (data.output || []).filter(x => x.type === "message" && x.role === "assistant").flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("");
  const text = strip(raw || "");
  if (!text) throw fail("http", (data.error && data.error.message) || "Réponse Groq vide.");
  if (o.onText) o.onText(text);
  return text;
}

async function chat(messages, o = {}) {
  if (!hasKey()) throw fail("no_key");
  const hasImg = messages.some(m => Array.isArray(m.content) && m.content.some(b => b.type === "image"));
  const sys = o.system || system();
  let msgs = messages.map(toOpenAI);
  if (hasImg) {
    /* Avec une image, la consigne est glissée dans le dernier message : accepté par tous les modèles de vision */
    const last = msgs[msgs.length - 1], pre = sys + "\n\n---\nMessage de l'utilisateur :\n";
    if (typeof last.content === "string") last.content = pre + last.content;
    else { const t = last.content.find(b => b.type === "text"); if (t) t.text = pre + t.text; else last.content.unshift({ type: "text", text: pre }); }
  } else msgs = [{ role: "system", content: sys }, ...msgs];
  const tries = o.models || chain(hasImg);
  const servers = o.mcp === false ? [] : S.connectors.filter(c => c.type === "mcp" && c.enabled !== false && /^https:\/\//.test(c.url || ""));
  if (servers.length) {
    try { return await respond(tries[0], messages, sys, servers, o); }
    catch (e) { if (e.name === "AbortError" || e.code === "bad_key") throw e; if (o.onMcpFail) o.onMcpFail(e); }
  }
  let last;
  for (const model of tries) {
    try {
      const text = await stream(model, msgs, o);
      if (model !== tries[0] && o.onFallback) o.onFallback(model);
      return text;
    } catch (e) {
      if (e.name === "AbortError") throw e;
      last = e;
      if (!["model", "bad_request", "rate"].includes(e.code)) throw e;
    }
  }
  throw last;
}

/* Extrait les balises [[retenir: …]], [[envoyer: Nom | texte]] et [[protocole: Nom | on/off]] */
function parse(text) {
  const remember = [], sends = [], protos = [];
  const clean = text.replace(/\[\[\s*(retenir|envoyer|protocole)\s*:\s*([\s\S]*?)\]\]/gi, (m, k, v) => {
    k = k.toLowerCase();
    if (k === "retenir") remember.push(v.trim());
    else {
      const i = v.lastIndexOf("|");
      if (i > 0) {
        const a = v.slice(0, i).trim(), b = v.slice(i + 1).trim();
        if (k === "envoyer") sends.push({ to: a, text: b });
        else protos.push({ name: a, on: /^(on|oui|actif|active|activer)/i.test(b) });
      }
    }
    return "";
  }).replace(/\[\[[\s\S]*$/, "").trim();
  return { clean, remember, sends, protos };
}

/* Consigne de la surveillance : une phrase d'alerte, ou RAS */
const sentinelSystem = extra => "Tu es MNLIA en mode sentinelle. Tu reçois une image de la caméra. " +
  (extra ? extra + " " : "Signale uniquement un changement notable ou une chose inhabituelle (personne qui apparaît, mouvement, objet déplacé ou nouveau, porte ou fenêtre, fumée, lumière, animal). ") +
  "Si rien de notable : réponds exactement RAS. Sinon : une seule phrase d'alerte en français, concrète, sans markdown.";

window.Mind = {
  settings, hasKey, models, memory, protocols, connectors, TYPES, on, command, chat, parse, send, sendByName, alert: alertAll,
  effects: protocols.effects, sentinelSystem, norm
};
})();
