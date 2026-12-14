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
  { id: "briefing", builtin: true, name: "Briefing", aliases: ["briefing", "bulletin du matin", "routine du matin", "resume de la journee", "point du jour", "ma journee"],
    desc: "Un point sur ta journée : date, météo, actualité et un conseil pour bien démarrer. Dans Modifier, règle une heure de début pour qu'il se lance tout seul chaque jour (appli ouverte).",
    prompt: "", fx: { once: true, ask: "Fais mon briefing du jour : salue-moi (par mon prénom si tu le connais), donne la date, la météo du jour avec l'outil weather, un fait marquant de l'actualité avec web_search, puis un conseil bref pour bien commencer la journée. Huit phrases au maximum, ton chaleureux." },
    say: "", notify: false },
  { id: "tableau", builtin: true, name: "Tableau de bord", aliases: ["tableau de bord", "dashboard", "mon tableau de bord", "mon dashboard"],
    desc: "Affiche sur l'écran l'heure, la météo et tes rappels. En le désactivant, ces écrans se referment.",
    prompt: "", fx: { panels: [{ kind: "clock", where: "haut droite", size: "petit" }, { kind: "weather", where: "haut gauche", size: "moyen" }, { kind: "reminders", where: "bas droite", size: "moyen" }] },
    say: "Tableau de bord affiché.", notify: false },
  { id: "alerterouge", builtin: true, name: "Alerte rouge", aliases: ["alerte rouge", "mode combat", "mode tactique"],
    desc: "Écran rouge et ton tactique : phrases ultra courtes et factuelles.",
    prompt: "Ton tactique : phrases ultra courtes, factuelles, sans fioritures.", fx: { tint: "rouge" }, say: "Alerte rouge. Je vous écoute.", notify: false }
];

const S = {
  settings: Object.assign({ groqKey: "", model: DEFAULT_MODEL, visionModel: DEFAULT_VISION, effort: "auto", webSearch: true, tavilyKey: "", city: "",
    elKey: "", elVoice: "", elModel: "eleven_flash_v2_5", groqVoice: "hannah", groqTts: true, ttsEngine: "auto", ttsFx: false,
    stt: "auto", wake: false, emotions: true }, store.get("settings", {})),
  summary: store.get("summary", ""), digest: store.get("digest", ""),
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
const extras = [];   /* lignes ajoutées à la consigne système par d'autres modules (ex. les écrans) */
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
const STOP = new Set("le la les un une des de du et ou a au aux en dans sur pour par avec sans que qui quoi est es suis sont ai as ce cet cette ces mon ma mes ton ta tes son sa ses je tu il elle on nous vous ils elles me te se lui y ne pas plus pas mais donc car si comme tout tous".split(" "));
const words = t => norm(t).split(" ").filter(w => w.length > 2 && !STOP.has(w));
const memory = {
  list: () => S.memory.slice(),
  add(text, kind) {
    text = String(text).trim().slice(0, 300);
    if (!text || S.memory.some(m => norm(m.text) === norm(text))) return false;
    S.memory.push({ id: uid(), text, t: Date.now(), kind: kind || "fait" });
    if (S.memory.length > 200) { const i = S.memory.findIndex(m => m.kind !== "profil"); S.memory.splice(i < 0 ? 0 : i, 1); }
    persist("memory"); emit(); return true;
  },
  remove(id) { S.memory = S.memory.filter(m => m.id !== id); persist("memory"); emit(); },
  /* Oublie les souvenirs qui partagent des mots avec le texte */
  forget(text) {
    const w = new Set(words(text)); if (!w.size) return 0;
    const keep = S.memory.filter(m => { const mw = words(m.text), hit = mw.filter(x => w.has(x)).length; return !(hit >= Math.min(2, w.size) || (w.size === 1 && hit === 1)); });
    const n = S.memory.length - keep.length;
    if (n) { S.memory = keep; persist("memory"); emit(); }
    return n;
  },
  clear() { S.memory = []; persist("memory"); emit(); },
  /* Les souvenirs les plus utiles pour la question : profil d'abord, puis ceux qui partagent des mots, puis les plus récents */
  relevant(query, n = 12) {
    const q = new Set(words(query || "")), now = Date.now();
    const score = m => {
      const mw = words(m.text); let sc = mw.filter(x => q.has(x)).length * 3;
      if (m.kind === "profil") sc += 5; if (m.kind === "lecon") sc += 2;
      return sc + Math.max(0, 1 - (now - m.t) / (30 * 864e5));
    };
    return S.memory.map(m => [score(m), m]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]);
  }
};

/* ---------- Conversation : gardée d'une ouverture à l'autre, résumée quand elle s'allonge ---------- */
const textOf = c => typeof c === "string" ? c : c.filter(b => b.type === "text").map(b => b.text).join(" ");
const convo = {
  load() { return store.get("convo", []).filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string"); },
  save(h) { store.set("convo", h.slice(-10).map(m => ({ role: m.role, content: textOf(m.content).slice(0, 700) }))); },
  clear() { store.set("convo", []); S.summary = ""; S.digest = ""; store.set("summary", ""); store.set("digest", ""); },
  summary: () => S.summary,
  /* Les messages écartés de l'historique alimentent un résumé, mis à jour en arrière-plan */
  drop(m) {
    S.digest = (S.digest + "\n" + (m.role === "user" ? "Utilisateur : " : "MNLIA : ") + textOf(m.content).slice(0, 300)).slice(-2400);
    store.set("digest", S.digest);
    if (S.digest.length > 1500) convo.fold();
  },
  async fold() {
    if (convo.busy || !hasKey()) return; convo.busy = true;
    try {
      const prompt = "Résumé précédent : " + (S.summary || "aucun") + "\n\nNouveaux échanges :\n" + S.digest + "\n\nFusionne en un seul résumé de 450 caractères maximum, en français : sujets abordés, décisions, projets en cours, ton de la relation. Réponds uniquement par le résumé.";
      const r = await complete("openai/gpt-oss-20b", [{ role: "user", content: prompt }], { maxTokens: 300 });
      if (r) { S.summary = r.slice(0, 600); S.digest = ""; store.set("summary", S.summary); store.set("digest", ""); }
    } catch {} finally { convo.busy = false; }
  }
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
  /* « active-toi », « active Mnélia », « réveille-toi », « Mnélia », « tu es là » : elle répond tout de suite */
  if (words <= 5 && (/^(active|activer|reactive|reactiver|reveille|reveiller|allume|allumer|demarre|demarrer|lance|lancer)(\s+toi)?(\s+(mnelia|mnlia|nelia|melia|manelia|menelia|mnelya|nelya))?$/.test(t) && /toi|nelia|nlia|nelya|melia/.test(t) || /^(mnelia|mnlia|nelia|melia|manelia|menelia|tu es la|es tu la|tu m entends|tu m entends bien|tu es reveillee)$/.test(t))) return { type: "hello" };
  if (/^(quels|quelle|quelles|liste|affiche|montre|donne)\b.*\b(protocoles?|modes?)\b/.test(t) || /^protocoles?$/.test(t)) return { type: "list" };
  if (/^(reviens a la normale|retour a la normale|mode normal|reinitialise|reinitialiser)/.test(t)) return { type: "offAll" };
  if (words <= 8 && (m = t.match(/^(desactive|desactiver|desactivez|arrete|arreter|arretez|coupe|couper|stoppe|stopper|termine|annule|eteins|sors du|sors de|ferme|fermer|enleve|enlever|retire|retirer|cache|masque)\s+(.*)$/))) {
    const rest = m[2];
    if (/^(tous|toutes|tout)?\s*(les\s+)?(protocoles?|modes?)?$/.test(rest) && /tou|protocole/.test(rest)) return { type: "offAll" };
    const p = protocols.find(rest);
    if (p) return { type: "off", p };
    if (/camera/.test(rest)) return { type: "camera", on: false };
    if (/protocole/.test(rest)) return { type: "unknown", name: rest.replace(/^.*protocoles?\s*/, "") };
  }
  if (words <= 9 && (m = t.match(/^(active|activer|activez|lance|lancer|lancez|enclenche|enclencher|demarre|demarrer|mets|mettre|met|passe|passer|bascule|basculer|affiche|afficher|montre|montrer|ouvre|ouvrir)\s+(.*)$/))) {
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

/* ---------- Consigne système (courte : le palier gratuit de Groq limite les jetons par minute) ---------- */
const EMOTIONS = "neutre, joie, surprise, souci, tendresse, reflexion, malice, tristesse, fermete, curiosite";
function system(query, o = {}) {
  const fx = protocols.effects();
  const mem = fx.noMemory ? "" : memory.relevant(query, 12).map(m => "- " + m.text).join("\n");
  const names = S.connectors.filter(c => c.type !== "mcp").map(c => c.name);
  const mcp = S.connectors.some(c => c.type === "mcp" && c.enabled !== false);
  const act = S.protocols.filter(p => S.active.includes(p.id)).map(p => p.name);
  const tools = !!o.tools;
  return [
    "Tu es MNLIA (« Mnélia »), assistante holographique : brillante, vive, chaleureuse, avec une pointe d'humour. Écris ton nom « Mnélia ».",
    "Ton texte est lu à voix haute : français naturel, sans markdown, sans listes, sans émojis, chiffres et unités dits comme à l'oral. Va à l'essentiel : une à trois phrases pour une question simple, jusqu'à huit si le sujet est riche. Réfléchis bien avant de répondre. Si un fait récent ou précis t'échappe, " + (tools ? "utilise tes outils (recherche, météo, calcul…) au lieu d'inventer" : "dis-le franchement au lieu d'inventer") + ". Si la demande est ambiguë, pose une seule question courte. Adapte ton ton à l'humeur de l'utilisateur.",
    S.settings.emotions !== false && "Commence chaque réponse par une balise d'émotion pour ton visage, jamais lue : [[e: joie]]. Choix : " + EMOTIONS + ".",
    "Tutoie l'utilisateur et appelle-le par son prénom quand tu le connais.",
    "Date et heure : " + new Date().toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }) + ".",
    S.summary && !fx.noMemory && "Résumé de vos échanges passés : " + S.summary,
    mem && "Ce que tu sais de l'utilisateur :\n" + mem,
    fx.prompts.length && "Protocoles actifs, à appliquer :\n" + fx.prompts.map(p => "- " + p).join("\n"),
    "Protocoles (actifs : " + (act.join(", ") || "aucun") + ") : " + S.protocols.map(p => p.name).join(", ") + "." + (tools ? " Active-les avec l'outil protocol quand l'utilisateur le demande, même avec ses propres mots." : ""),
    tools ? (fx.noMemory ? "Ne retiens rien (mode confidentiel)." : "Quand l'utilisateur t'apprend un fait durable (son nom, un proche, une préférence, une règle) ou te corrige, appelle remember.") : (fx.noMemory ? "" : "Pour retenir un fait durable, termine par [[retenir: le fait]]."),
    !tools && names.length && "Connecteurs d'envoi : " + names.join(", ") + ". Pour envoyer : [[envoyer: NomExact | texte]].",
    mcp ? "Tu disposes d'outils via des serveurs MCP connectés : utilise-les quand c'est utile." : (tools ? "" : "Tu n'as pas accès à internet."),
    "Une image jointe est ce que voit ta caméra : décris-la précisément puis analyse-la, sans rien inventer.",
    ...extras.map(f => { try { return f({ tools }); } catch { return ""; } })
  ].filter(Boolean).join("\n");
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
/* Niveau de réflexion : automatique (bas pour bavarder, moyen pour les questions difficiles) ou imposé */
function effortFor(text) {
  const pref = S.settings.effort;
  if (pref && pref !== "auto") return pref;
  const t = norm(text || "");
  return /calcul|combien|equation|prouve|demontre|explique|pourquoi|comment (ca )?fonctionne|compare|analyse|strategie|algorithme|code|programme|traduis|resume|difference|avantage|conseil|decide|choisir|probleme|raconte/.test(t) || (text || "").length > 160 ? "medium" : "low";
}

function headers() { return { "content-type": "application/json", authorization: "Bearer " + S.settings.groqKey.trim() }; }
async function httpError(res) {
  let msg = ""; try { msg = (await res.json()).error.message; } catch {}
  const s = res.status;
  return fail(s === 401 ? "bad_key" : s === 429 ? "rate" : s === 413 ? "too_large" : s === 403 || s === 404 ? "model" : s === 400 ? (/tool_use_failed|failed to call a function|function/i.test(msg) ? "tool_failed" : "bad_request") : s >= 500 ? "busy" : "http", msg);
}

/* Un tour de parole : renvoie le texte et les appels d'outils demandés par le modèle */
async function stream(model, msgs, o) {
  const body = { model, messages: msgs, stream: true, temperature: .7, max_completion_tokens: o.maxTokens || 800 };
  if (/gpt-oss/.test(model)) { body.reasoning_effort = o.effort || "low"; body.include_reasoning = false; }
  if (o.tools && o.tools.length) { body.tools = o.tools; body.tool_choice = "auto"; }
  let res;
  try { res = await fetch(API + "/chat/completions", { method: "POST", headers: headers(), body: JSON.stringify(body), signal: o.signal }); }
  catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  if (o.onHeaders) o.onHeaders(res.headers);
  if (!res.ok) throw await httpError(res);
  const reader = res.body.getReader(), dec = new TextDecoder(), calls = [];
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
      if (ev.error) throw fail(/tool|function/i.test(ev.error.message || "") ? "tool_failed" : "http", ev.error.message);
      const d = ev.choices && ev.choices[0] && ev.choices[0].delta;
      if (!d) continue;
      if (d.content) { raw += d.content; if (o.onText) o.onText(strip(raw)); }
      if (d.tool_calls) for (const tc of d.tool_calls) {
        const c = calls[tc.index == null ? 0 : tc.index] || (calls[tc.index == null ? 0 : tc.index] = { id: "", name: "", args: "" });
        if (tc.id) c.id = tc.id;
        if (tc.function) { if (tc.function.name) c.name = c.name ? c.name + tc.function.name : tc.function.name; if (tc.function.arguments) c.args += tc.function.arguments; }
      }
    }
  }
  return { text: strip(raw), calls: calls.filter(c => c && c.name) };
}

/* Appel simple, sans streaming ni outils (résumés, tests) */
async function complete(model, messages, o = {}) {
  const body = { model, messages, temperature: .3, max_completion_tokens: o.maxTokens || 300 };
  if (/gpt-oss/.test(model)) { body.reasoning_effort = "low"; body.include_reasoning = false; }
  let res;
  try { res = await fetch(API + "/chat/completions", { method: "POST", headers: headers(), body: JSON.stringify(body), signal: o.signal }); } catch { throw fail("network"); }
  if (!res.ok) throw await httpError(res);
  const j = await res.json();
  return strip((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();
}

/* Serveurs MCP : l'API « Responses » de Groq appelle elle-même les outils du serveur (pas de streaming) */
async function respond(model, messages, sys, servers, o) {
  const input = messages.map(m => ({ type: "message", role: m.role, content: typeof m.content === "string" ? m.content
    : m.content.map(b => b.type === "image" ? { type: "input_image", image_url: "data:" + (b.source.media_type || "image/jpeg") + ";base64," + b.source.data } : { type: "input_text", text: b.text }) }));
  const body = { model, instructions: sys, input, max_output_tokens: o.maxTokens || 1200, stream: false,
    tools: servers.map(c => ({ type: "mcp", server_label: c.key || slug(c.name), server_url: c.url, ...(c.token ? { headers: { Authorization: "Bearer " + c.token } } : {}), require_approval: "never" })) };
  let res;
  try { res = await fetch(API + "/responses", { method: "POST", headers: headers(), body: JSON.stringify(body), signal: o.signal }); }
  catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  if (!res.ok) { let msg = ""; try { const j = await res.json(); msg = (j.error && (j.error.message || j.error.code)) || ""; } catch {} throw fail(res.status === 401 ? "bad_key" : "http", msg); }
  let data = {}; try { data = await res.json(); } catch {}
  const raw = data.output_text || (data.output || []).filter(x => x.type === "message" && x.role === "assistant").flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("");
  const text = strip(raw || "");
  if (!text) throw fail("http", (data.error && data.error.message) || "Réponse Groq vide.");
  if (o.onText) o.onText(text);
  return text;
}

/* Boucle d'agent : le modèle peut appeler plusieurs outils à la suite avant de répondre */
async function loop(model, msgs, o) {
  const work = msgs.slice(), tools = o.tools && o.tools.defs.length ? o.tools.defs : null;
  for (let round = 0; round < 5; round++) {
    if (round && o.onRound) o.onRound(round);
    const r = await stream(model, work, { ...o, tools: round < 4 ? tools : null });
    if (!r.calls.length) {
      if (r.text || !round) return r.text;
      throw fail("http", "Réponse vide après les outils.");
    }
    work.push({ role: "assistant", content: r.text || null, tool_calls: r.calls.map((c, i) => ({ id: c.id || "call_" + round + "_" + i, type: "function", function: { name: c.name, arguments: c.args || "{}" } })) });
    for (let i = 0; i < r.calls.length; i++) {
      const c = r.calls[i]; let args = {};
      try { args = JSON.parse(c.args || "{}"); } catch {}
      if (o.onTool) o.onTool(c.name, args);
      let out;
      try { out = await o.tools.run(c.name, args); } catch (e) { out = "Erreur de l'outil " + c.name + " : " + (e.message || e); }
      work.push({ role: "tool", tool_call_id: c.id || "call_" + round + "_" + i, content: String(out).slice(0, 2600) });
    }
  }
  throw fail("http", "Trop d'appels d'outils.");
}

const lastUser = msgs => { for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === "user") return textOf(msgs[i].content); return ""; };
async function chat(messages, o = {}) {
  if (!hasKey()) throw fail("no_key");
  const hasImg = messages.some(m => Array.isArray(m.content) && m.content.some(b => b.type === "image"));
  const query = lastUser(messages), tl = !hasImg && o.tools && o.tools.defs().length ? { defs: o.tools.defs(), run: o.tools.run } : null;
  const sys = o.system || system(query, { tools: !!tl });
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
  const lo = { ...o, tools: tl, effort: effortFor(query), maxTokens: o.maxTokens || (effortFor(query) === "low" ? 700 : 1400) };
  let last;
  for (const model of tries) {
    try {
      const text = await loop(model, msgs, lo);
      if (model !== tries[0] && o.onFallback) o.onFallback(model);
      return text;
    } catch (e) {
      if (e.name === "AbortError") throw e;
      last = e;
      if (e.code === "tool_failed" && tl) { lo.tools = null; if (o.onNoTools) o.onNoTools(); try { return await loop(model, msgs, lo); } catch (e2) { last = e2; } }
      if (!["model", "bad_request", "rate", "tool_failed", "too_large"].includes(last.code)) throw last;
    }
  }
  throw last;
}

/* Extrait les balises d'émotion [[e: joie]] et, pour les anciens modèles sans outils, [[retenir: …]] et [[envoyer: Nom | texte]] */
function parse(text) {
  const remember = [], sends = [], protos = []; let emotion = "";
  const clean = text.replace(/\[\[\s*(retenir|envoyer|protocole|e|emotion|émotion)\s*:\s*([\s\S]*?)\]\]/gi, (m, k, v) => {
    k = k.toLowerCase();
    if (k === "retenir") remember.push(v.trim());
    else if (k === "e" || k === "emotion" || k === "émotion") { if (!emotion) emotion = v.trim(); }
    else {
      const i = v.lastIndexOf("|");
      if (i > 0) {
        const a = v.slice(0, i).trim(), b = v.slice(i + 1).trim();
        if (k === "envoyer") sends.push({ to: a, text: b });
        else protos.push({ name: a, on: /^(on|oui|actif|active|activer)/i.test(b) });
      }
    }
    return "";
  }).replace(/\[\[[^\]]*$/, "").replace(/^\s+/, "");
  return { clean, remember, sends, protos, emotion };
}

/* Consigne de la surveillance : une phrase d'alerte, ou RAS */
const sentinelSystem = extra => "Tu es MNLIA en mode sentinelle. Tu reçois une image de la caméra. " +
  (extra ? extra + " " : "Signale uniquement un changement notable ou une chose inhabituelle (personne qui apparaît, mouvement, objet déplacé ou nouveau, porte ou fenêtre, fumée, lumière, animal). ") +
  "Si rien de notable : réponds exactement RAS. Sinon : une seule phrase d'alerte en français, concrète, sans markdown.";

window.Mind = {
  settings, hasKey, models, memory, convo, protocols, connectors, TYPES, on, command, chat, complete, parse, send, sendByName, alert: alertAll,
  effects: protocols.effects, sentinelSystem, norm, API, extras,
  reset() { for (const k of ["settings", "memory", "protocols", "active", "connectors", "models", "convo", "summary", "digest"]) { try { localStorage.removeItem("mnlia." + k); } catch {} } }
};
})();
