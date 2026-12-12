/* MNLIA — cerveau : API Groq (avec vision), mémoire, protocoles, connecteurs.
   Tout est stocké dans le navigateur de l'appareil (localStorage). Expose window.Mind. */
(() => {
"use strict";

const store = {
  get(k, d) { try { const v = localStorage.getItem("mnlia." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("mnlia." + k, JSON.stringify(v)); } catch {} }
};
const uid = () => Math.random().toString(36).slice(2, 9);
const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const slug = s => norm(s).replace(/ /g, "-").slice(0, 24) || "srv";
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Protocoles de départ (modifiables dans l'application) ---------- */
const DEFAULT_PROTOCOLS = [
  { id: "jericho", builtin: true, name: "Mur de Jéricho", aliases: ["jericho", "mur jericho"],
    desc: "Sentinelle : la caméra surveille et MNLIA t'alerte à la voix et sur tes connecteurs d'alerte dès qu'un changement notable apparaît.",
    prompt: "Tu es en mode sentinelle : brève, factuelle, vigilante. Signale tout ce qui est inhabituel.",
    fx: { watch: true, every: 15 }, say: "Mur de Jéricho activé. Je surveille.", notify: true },
  { id: "sansrouge", builtin: true, name: "Sans rouge", aliases: ["sans rouge", "zero rouge"],
    desc: "Retire tout le rouge de l'écran. Ton très calme, aucune alarme.",
    prompt: "Ton très calme. Jamais d'alarmisme ni de vocabulaire d'alerte, sauf nécessité réelle.",
    fx: { noRed: true }, say: "Protocole sans rouge actif.", notify: false },
  { id: "silence", builtin: true, name: "Silence", aliases: ["mode silencieux", "silencieux"],
    desc: "MNLIA répond uniquement par écrit, sans voix.",
    prompt: "", fx: { silent: true }, say: "Mode silencieux : je répondrai par écrit.", notify: false }
];

const S = {
  settings: Object.assign({ apiKey: "", model: "qwen/qwen3.8-27b" }, store.get("settings", {})),
  memory: store.get("memory", []),
  protocols: store.get("protocols", null) || clone(DEFAULT_PROTOCOLS),
  active: store.get("active", []),
  connectors: store.get("connectors", [])
};
if (!/^qwen\/qwen3\.8-27b$/.test(S.settings.model)) { S.settings.model = "qwen/qwen3.8-27b"; store.set("settings", S.settings); }
for (const d of DEFAULT_PROTOCOLS) if (!S.protocols.some(p => p.id === d.id) && !store.get("protocols", null)) S.protocols.push(clone(d));

const listeners = [];
const on = fn => listeners.push(fn);
const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
const persist = k => store.set(k, S[k]);

/* ---------- Réglages ---------- */
const settings = {
  get: () => ({ ...S.settings }),
  set(patch) { Object.assign(S.settings, patch); persist("settings"); emit(); }
};
const hasKey = () => /^gsk_/.test(S.settings.apiKey.trim());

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
    const t = norm(text);
    let best = null, len = 0;
    for (const p of S.protocols) for (const n of [p.name, ...(p.aliases || [])].map(norm)) {
      if (n && (t.includes(n) || n === t) && n.length > len) { best = p; len = n.length; }
    }
    return best;
  },
  /* Effets cumulés de tous les protocoles actifs */
  effects() {
    const act = S.protocols.filter(p => S.active.includes(p.id));
    const fx = { noRed: false, silent: false, watch: false, every: 15, prompts: [], names: act.map(p => p.name) };
    const evs = [];
    for (const p of act) {
      const f = p.fx || {};
      if (f.noRed) fx.noRed = true;
      if (f.silent) fx.silent = true;
      if (f.watch) { fx.watch = true; evs.push(f.every || 15); }
      if (p.prompt) fx.prompts.push(p.name + " : " + p.prompt);
    }
    if (evs.length) fx.every = Math.max(8, Math.min(...evs));
    return fx;
  }
};

/* ---------- Commandes comprises sans passer par l'IA (rapides et gratuites) ---------- */
function command(raw) {
  const text = raw.trim();
  let t = norm(text).replace(/^(mnelia|mnlia|nelia|hey|ok|dis)\s+/, "").replace(/\s+(s il te plait|stp|svp|merci)$/, "");
  let m;
  if (/^(quels|quelle|quelles|liste|affiche|montre|donne)\b.*\bprotocoles?\b/.test(t) || /^protocoles?$/.test(t)) return { type: "list" };
  if ((m = t.match(/^(desactive|desactiver|desactivez|arrete|arreter|arretez|coupe|couper|stoppe|stopper|termine|annule|eteins)\s+(.*)$/))) {
    const rest = m[2];
    if (/^(tous|toutes|tout)?\s*(les\s+)?(protocoles?)?$/.test(rest) && /tou|protocole/.test(rest)) return { type: "offAll" };
    const p = protocols.find(rest);
    if (p) return { type: "off", p };
    if (/camera/.test(rest)) return { type: "camera", on: false };
    if (/protocole/.test(rest)) return { type: "unknown", name: rest.replace(/^.*protocoles?\s*/, "") };
  }
  if ((m = t.match(/^(active|activer|activez|lance|lancer|lancez|enclenche|enclencher|demarre|demarrer|mets|mettre)\s+(.*)$/))) {
    const rest = m[2];
    const p = protocols.find(rest);
    if (p) return { type: "on", p };
    if (/protocole/.test(rest)) return { type: "unknown", name: rest.replace(/^.*protocoles?\s*/, "") };
    if (/camera|vision/.test(rest)) return { type: "camera", on: true };
  }
  if (/^(ouvre|ouvrir|allume|allumer)\s+(la\s+)?camera/.test(t)) return { type: "camera", on: true };
  if (/^(ferme|fermer|eteins|eteindre)\s+(la\s+)?camera/.test(t)) return { type: "camera", on: false };
  if (t.split(" ").length <= 8 && (/^(regarde|regarder|analyse|analyser)\b/.test(t) || /^(que|qu est ce que|qu est ce qu)\s+(tu\s+)?(vois|voit)/.test(t))) return { type: "look" };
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
  const mem = S.memory.slice(-40).map(m => "- " + m.text).join("\n");
  const names = S.connectors.filter(c => c.type !== "mcp").map(c => c.name);
  const mcp = S.connectors.some(c => c.type === "mcp" && c.enabled !== false);
  return [
    "Tu es MNLIA (on prononce « Mnélia »), une assistante holographique de science-fiction, élégante, posée, précise et chaleureuse, avec une pointe d'humour. Dans tes réponses, écris toujours ton nom « Mnélia ».",
    "Tes réponses sont lues à voix haute : réponds en français (sauf si l'on te parle dans une autre langue), en une à quatre phrases courtes, sans listes, sans markdown, sans émojis. Développe seulement si on te le demande.",
    "Date et heure sur l'appareil : " + new Date().toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" }) + ".",
    mem && "Ce que ton utilisateur t'a appris (mémoire durable, à respecter) :\n" + mem,
    fx.prompts.length && "Protocoles actifs :\n" + fx.prompts.map(p => "- " + p).join("\n"),
    "Quand l'utilisateur t'apprend un fait durable (préférence, personne, règle, habitude), termine ta réponse par une ligne [[retenir: le fait en une phrase]]. N'en ajoute jamais pour une simple question.",
    names.length ? "Connecteurs d'envoi disponibles : " + names.join(", ") + ". Quand l'utilisateur te demande d'envoyer un message ou de déclencher une action, termine ta réponse par [[envoyer: NomExact | texte à envoyer]] et annonce-le dans ta phrase." : "Aucun connecteur d'envoi n'est configuré.",
    mcp ? "Tu disposes d'outils via des serveurs MCP connectés : utilise-les quand c'est utile." : "Tu ne peux pas consulter internet ni agir sur le téléphone.",
    "Si une image est jointe, c'est ce que voit ta caméra en ce moment : décris-le précisément puis analyse (personnes, objets, actions, texte lisible, ambiance, éléments inhabituels) sans rien inventer."
  ].filter(Boolean).join("\n\n");
}

/* ---------- Appel à Groq (streaming compatible OpenAI) ---------- */
const fail = (code, detail) => Object.assign(new Error(code), { code, detail });
function groqMessages(messages, systemText) {
  const out = [{ role: "system", content: systemText || system() }];
  for (const m of messages) {
    if (typeof m.content === "string") { out.push({ role: m.role, content: m.content }); continue; }
    const parts = (m.content || []).map(b => {
      if (b.type === "text") return { type: "text", text: b.text };
      if (b.type === "image" && b.source && b.source.type === "base64")
        return { type: "image_url", image_url: { url: "data:" + b.source.media_type + ";base64," + b.source.data } };
      return null;
    }).filter(Boolean);
    out.push({ role: m.role, content: parts });
  }
  return out;
}
async function chat(messages, o = {}) {
  if (!hasKey()) throw fail("no_key");
  const model = o.model || S.settings.model;
  const mcp = o.mcp === false ? [] : S.connectors.filter(c => c.type === "mcp" && c.enabled !== false && /^https:\/\//.test(c.url || ""));
  const headers = { "content-type": "application/json", "authorization": "Bearer " + S.settings.apiKey.trim() };
  let res, body;
  if (mcp.length) {
    const input = messages.map(m => ({
      type: "message", role: m.role,
      content: typeof m.content === "string" ? m.content : (m.content || []).map(b =>
        b.type === "text" ? { type: "input_text", text: b.text } :
        b.type === "image" && b.source && b.source.type === "base64" ? { type: "input_image", image_url: "data:" + b.source.media_type + ";base64," + b.source.data } : null
      ).filter(Boolean)
    }));
    body = {
      model, instructions: o.system || system(), input,
      max_output_tokens: o.maxTokens || 900,
      tools: mcp.map(c => ({
        type: "mcp", server_label: c.key || slug(c.name), server_url: c.url,
        ...(c.token ? { headers: { Authorization: "Bearer " + c.token } } : {}),
        require_approval: "never"
      })),
      stream: false
    };
    try {
      res = await fetch("https://api.groq.com/openai/v1/responses", { method: "POST", headers, body: JSON.stringify(body), signal: o.signal });
    } catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  } else {
    body = { model, messages: groqMessages(messages, o.system), max_completion_tokens: o.maxTokens || 900, stream: true };
    try {
      res = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: "POST", headers, body: JSON.stringify(body), signal: o.signal });
    } catch (e) { if (e.name === "AbortError") throw e; throw fail("network"); }
  }
  if (!res.ok) {
    let msg = "";
    try { const j = await res.json(); msg = j.error && (j.error.message || j.error.code) || ""; } catch {}
    throw fail(res.status === 401 || res.status === 403 ? "bad_key" : res.status === 429 ? "rate" : res.status === 529 || res.status === 503 ? "busy" : "http", msg);
  }
  if (mcp.length) {
    let data = {};
    try { data = await res.json(); } catch {}
    const text = data.output_text || (data.output || []).filter(x => x.type === "message" && x.role === "assistant")
      .flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("");
    if (!text) throw fail("http", data.error && data.error.message || "Réponse Groq vide.");
    if (o.onText) o.onText(text);
    return text;
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of chunk.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        let ev; try { ev = JSON.parse(raw); } catch { continue; }
        const delta = ev.choices && ev.choices[0] && ev.choices[0].delta && ev.choices[0].delta.content;
        if (typeof delta === "string" && delta) {
          text += delta;
          if (o.onText) o.onText(text);
        } else if (Array.isArray(delta)) {
          const part = delta.filter(x => x.type === "text").map(x => x.text || "").join("");
          if (part) { text += part; if (o.onText) o.onText(text); }
        }
        if (ev.error) throw fail("http", ev.error.message);
      }
    }
  }
  return text;
}

/* Extrait les balises [[retenir: …]] et [[envoyer: Nom | texte]] de la réponse */
function parse(text) {
  const remember = [], sends = [];
  const clean = text.replace(/\[\[\s*(retenir|envoyer)\s*:\s*([\s\S]*?)\]\]/gi, (m, k, v) => {
    if (/^retenir/i.test(k)) remember.push(v.trim());
    else { const i = v.indexOf("|"); if (i > 0) sends.push({ to: v.slice(0, i).trim(), text: v.slice(i + 1).trim() }); }
    return "";
  }).replace(/\[\[[\s\S]*$/, "").trim();
  return { clean, remember, sends };
}

/* Consigne et analyse pour la surveillance (modèle rapide, sans MCP) */
const SENTINEL_MODEL = "qwen/qwen3.8-27b";
const sentinelSystem = () => "Tu es MNLIA en mode sentinelle. Tu reçois une image de la caméra. Signale uniquement un changement notable ou une chose inhabituelle (personne qui apparaît, mouvement, objet déplacé ou nouveau, porte ou fenêtre, fumée, lumière, animal). Si rien de notable : réponds exactement RAS. Sinon : une seule phrase d'alerte en français, concrète, sans markdown.";

window.Mind = {
  settings, hasKey, memory, protocols, connectors, TYPES, on, command, chat, parse, send, sendByName, alert: alertAll,
  effects: protocols.effects, sentinelSystem, SENTINEL_MODEL, norm
};
})();
