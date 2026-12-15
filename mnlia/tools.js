/* MNLIA — outils du cerveau : internet, météo, Wikipédia, calcul, rappels, mémoire, protocoles, caméra.
   Tout tourne dans le navigateur, avec des services gratuits sans clé. Expose window.Tools. */
(() => {
"use strict";
const M = window.Mind;
const hooks = {};   /* branchés par app.js : look, protocol, card, say */
const norm = M.norm;

/* ---------- Réseau ---------- */
async function jget(url, ms = 9000, init) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: c.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const card = o => { if (hooks.card) try { hooks.card(o); } catch {} };

/* ---------- Position et météo (Open-Meteo, sans clé) ---------- */
const WMO = { 0: "ciel dégagé", 1: "plutôt dégagé", 2: "partiellement nuageux", 3: "couvert", 45: "brouillard", 48: "brouillard givrant", 51: "bruine légère", 53: "bruine", 55: "bruine dense", 56: "bruine verglaçante", 57: "bruine verglaçante", 61: "pluie faible", 63: "pluie", 65: "forte pluie", 66: "pluie verglaçante", 67: "pluie verglaçante", 71: "neige faible", 73: "neige", 75: "forte neige", 77: "grains de neige", 80: "averses faibles", 81: "averses", 82: "fortes averses", 85: "averses de neige", 86: "fortes averses de neige", 95: "orage", 96: "orage avec grêle", 99: "orage violent avec grêle" };
async function geocode(name) {
  const j = await jget("https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&format=json&name=" + encodeURIComponent(name));
  const r = j.results && j.results[0];
  if (!r) throw new Error("lieu introuvable : " + name);
  return { lat: r.latitude, lon: r.longitude, name: r.name + (r.country ? ", " + r.country : ""), tz: r.timezone || "" };
}
async function here() {
  const s = M.settings.get();
  if (s.city) { try { return await geocode(s.city); } catch {} }
  if (s.lastPos && Date.now() - s.lastPos.t < 6 * 36e5) return s.lastPos;
  if (!navigator.geolocation) throw new Error("position indisponible : indique une ville dans Réglages");
  const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 9000, maximumAge: 600000 }));
  const p = { lat: pos.coords.latitude, lon: pos.coords.longitude, name: "ta position", t: Date.now() };
  M.settings.set({ lastPos: p });
  return p;
}
/* Données brutes de la météo (servent à la fois à la réponse parlée et à l'écran « Météo ») */
async function weatherData(place) {
  const loc = place ? await geocode(place) : await here();
  const j = await jget("https://api.open-meteo.com/v1/forecast?latitude=" + loc.lat + "&longitude=" + loc.lon + "&timezone=auto&forecast_days=3&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max");
  return { loc, c: j.current, d: j.daily, w: k => WMO[k] || "temps variable" };
}
async function weather({ place }) {
  const { loc, c, d, w } = await weatherData(place);
  const day = i => ["aujourd'hui", "demain", "après-demain"][i] + " " + Math.round(d.temperature_2m_min[i]) + " à " + Math.round(d.temperature_2m_max[i]) + " °C, " + w(d.weather_code[i]) + ", pluie " + (d.precipitation_probability_max[i] ?? 0) + " %";
  card({ title: "MÉTÉO · " + loc.name.toUpperCase(), big: Math.round(c.temperature_2m) + "°", lines: [w(c.weather_code), "Ressenti " + Math.round(c.apparent_temperature) + "° · humidité " + c.relative_humidity_2m + " %", "Vent " + Math.round(c.wind_speed_10m) + " km/h", "Demain " + Math.round(d.temperature_2m_min[1]) + "–" + Math.round(d.temperature_2m_max[1]) + "°"], ttl: 14000 });
  return loc.name + " maintenant : " + Math.round(c.temperature_2m) + " °C (ressenti " + Math.round(c.apparent_temperature) + "), " + w(c.weather_code) + ", humidité " + c.relative_humidity_2m + " %, vent " + Math.round(c.wind_speed_10m) + " km/h. Prévisions : " + [0, 1, 2].map(day).join(" ; ") + ".";
}

/* ---------- Wikipédia ---------- */
async function wikiData(q) {
  const s = await jget("https://fr.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&origin=*&srsearch=" + encodeURIComponent(q));
  const hit = s.query && s.query.search && s.query.search[0];
  if (!hit) return null;
  const j = await jget("https://fr.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(hit.title.replace(/ /g, "_")));
  return { title: j.title || hit.title, text: (j.extract || "").slice(0, 900), url: (j.content_urls && j.content_urls.mobile && j.content_urls.mobile.page) || "" };
}
async function wiki({ q }) {
  const w = await wikiData(q);
  if (!w) return "Aucun article Wikipédia pour « " + q + " ».";
  const j = { title: w.title }, hit = { title: w.title }, text = w.text;
  card({ title: "WIKIPÉDIA", big: "", lines: [j.title || hit.title, text.slice(0, 140) + (text.length > 140 ? "…" : "")], ttl: 12000 });
  return (j.title || hit.title) + " : " + text;
}

/* ---------- Recherche internet : Tavily (gratuit, sans clé ou avec clé), puis Groq, puis Wikipédia ---------- */
const bad = {};   /* moteur → heure jusqu'à laquelle on évite de le réessayer */
const ok = k => !(bad[k] > Date.now());
async function tavily(q) {
  const key = (M.settings.get().tavilyKey || "").trim(), headers = { "content-type": "application/json" };
  if (key) headers.authorization = "Bearer " + key; else headers["x-tavily-access-mode"] = "keyless";
  const news = /actualit|aujourd|hier|ce soir|score|match|resultat|derniere|dernier|cette semaine|breaking/.test(norm(q));
  const j = await jget("https://api.tavily.com/search", 12000, { method: "POST", headers, body: JSON.stringify({ query: q, max_results: 5, include_answer: "basic", topic: news ? "news" : "general" }) });
  const results = (j.results || []).map(x => ({ title: x.title || "", url: x.url || "", text: (x.content || "").replace(/\s+/g, " ").slice(0, 300) }));
  if (!results.length && !j.answer) throw new Error("vide");
  return { answer: j.answer || "", results };
}
async function groqSearch(q) {
  const body = { model: "openai/gpt-oss-120b", reasoning_effort: "low", max_completion_tokens: 700, temperature: .3, tools: [{ type: "browser_search" }],
    messages: [{ role: "system", content: "Tu es un moteur de recherche. Cherche sur le web et réponds en français en 120 mots maximum : faits précis, chiffres, dates, et nomme les sites sources. Pas de markdown." }, { role: "user", content: q }] };
  const j = await jget("https://api.groq.com/openai/v1/chat/completions", 40000, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + M.settings.get().groqKey.trim() }, body: JSON.stringify(body) });
  const msg = j.choices && j.choices[0] && j.choices[0].message;
  const answer = ((msg && msg.content) || "").replace(/【[^】]*】/g, "").replace(/\s+/g, " ").trim();
  if (!answer) throw new Error("vide");
  const sr = (msg.executed_tools || []).flatMap(t => (t.search_results && t.search_results.results) || []).slice(0, 5).map(x => ({ title: x.title || "", url: x.url || "", text: "" }));
  return { answer, results: sr };
}
function formatSearch(r) {
  const src = r.results.slice(0, 4).map((x, i) => (i + 1) + ". " + x.title + " (" + host(x.url) + ")" + (x.text ? " : " + x.text : ""));
  return (r.answer ? "Synthèse : " + r.answer + "\n" : "") + (src.length ? "Sources :\n" + src.join("\n") : "");
}
/* Résultats bruts de la recherche (moteurs essayés dans l'ordre) : utilisés par la réponse parlée et par l'écran « Recherche » */
async function searchRaw(q, o = {}) {
  const engines = [["tavily", tavily], ["groq", M.hasKey() ? groqSearch : null]].filter(e => e[1] && ok(e[0]) && (!o.only || o.only === e[0]));
  const errs = [];
  for (const [name, fn] of engines) {
    try { const r = await fn(q); T.last = name; return { ...r, engine: name }; }
    catch (e) { errs.push(name + " : " + (e.message || e)); bad[name] = Date.now() + 10 * 6e4; }
  }
  throw Object.assign(new Error(errs.join(" ; ") || "moteur indisponible"), { errs });
}
async function webSearch({ q }, o = {}) {
  q = String(q || "").trim().slice(0, 300);
  if (!q) return "Requête vide.";
  const errs = [];
  try {
    const r = await searchRaw(q, o);
    card({ title: "RECHERCHE", big: "", lines: [q.slice(0, 70), ...r.results.slice(0, 3).map(x => host(x.url))], ttl: 9000 });
    return formatSearch(r).slice(0, 2400);
  } catch (e) { errs.push(...(e.errs || [e.message])); }
  if (o.only) throw new Error(errs.join(" ; ") || "moteur indisponible");
  try { const w = await wiki({ q }); return "La recherche web est indisponible (" + errs.join(" ; ") + "). Voici Wikipédia : " + w; }
  catch { return "Recherche web indisponible (" + errs.join(" ; ") + "). Réponds avec tes connaissances en précisant qu'elles peuvent être dépassées."; }
}

/* ---------- Calcul (analyseur sûr, sans eval) ---------- */
const FN = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, pow: Math.pow };
function calc({ expr }) {
  const s = String(expr).toLowerCase().replace(/,/g, ".").replace(/×/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^").replace(/(?<=[\d)])\s*x\s*(?=[\d(])/g, "*").replace(/\s+/g, "");
  const tk = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|[a-z]+|[-+*/^%(),]/g) || [];
  if (tk.join("") !== s) throw new Error("expression non comprise");
  let i = 0;
  const peek = () => tk[i], next = () => tk[i++];
  const num = () => {
    const t = next();
    if (t === undefined) throw new Error("expression incomplète");
    if (t === "(") { const v = add(); if (next() !== ")") throw new Error("parenthèse manquante"); return v; }
    if (t === "-") return -pow();
    if (t === "+") return pow();
    if (/^\d/.test(t)) return parseFloat(t);
    if (t === "pi") return Math.PI;
    if (t === "e") return Math.E;
    if (FN[t]) { if (next() !== "(") throw new Error("parenthèse attendue après " + t); const a = []; if (peek() !== ")") { a.push(add()); while (peek() === ",") { next(); a.push(add()); } } if (next() !== ")") throw new Error("parenthèse manquante"); return FN[t](...a); }
    throw new Error("terme inconnu : " + t);
  };
  const pow = () => { const b = num(); if (peek() === "^") { next(); return Math.pow(b, pow()); } return b; };
  const mul = () => { let v = pow(); while (peek() === "*" || peek() === "/" || peek() === "%") { const o = next(), r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r; } return v; };
  const add = () => { let v = mul(); while (peek() === "+" || peek() === "-") { const o = next(), r = mul(); v = o === "+" ? v + r : v - r; } return v; };
  const v = add();
  if (i < tk.length) throw new Error("expression non comprise");
  if (!Number.isFinite(v)) return "Résultat indéfini (division par zéro ?).";
  return String(Number(v.toPrecision(12)));
}

/* ---------- Heure ---------- */
function now({ timezone }) {
  try { return new Date().toLocaleString("fr-FR", { timeZone: timezone || undefined, dateStyle: "full", timeStyle: "short" }) + (timezone ? " (" + timezone + ")" : ""); }
  catch { return "Fuseau horaire inconnu : " + timezone + ". Utilise un nom comme Europe/Paris."; }
}

/* ---------- Rappels et minuteurs ---------- */
const RKEY = "mnlia.reminders";
const rload = () => { try { return JSON.parse(localStorage.getItem(RKEY) || "[]"); } catch { return []; } };
const rsave = l => { try { localStorage.setItem(RKEY, JSON.stringify(l)); } catch {} };
const reminders = {
  list: () => rload().sort((a, b) => a.at - b.at),
  remove(id) { rsave(rload().filter(r => r.id !== id)); },
  /* appelée toutes les quelques secondes par l'application : renvoie les rappels arrivés à échéance */
  due() { const t = Date.now(), all = rload(), due = all.filter(r => r.at <= t); if (due.length) rsave(all.filter(r => r.at > t)); return due; }
};
function remind({ text, minutes, at }) {
  let when;
  if (minutes != null && isFinite(+minutes) && +minutes > 0) when = Date.now() + Math.round(+minutes * 6e4);
  else if (at && /^(\d{1,2})[h:](\d{2})?/.test(String(at))) {
    const m = String(at).match(/^(\d{1,2})[h:](\d{2})?/), d = new Date();
    d.setHours(+m[1], +(m[2] || 0), 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    when = d.getTime();
  } else throw new Error("indique minutes ou une heure (HH:MM)");
  const r = { id: Math.random().toString(36).slice(2, 8), at: when, text: String(text || "Rappel").slice(0, 140) };
  rsave([...rload(), r]);
  try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); } catch {}
  const lab = new Date(when).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  card({ title: "RAPPEL", big: lab, lines: [r.text], ttl: 7000 });
  return "Rappel programmé à " + lab + " : " + r.text + ". Il ne sonnera que si l'application reste ouverte.";
}

/* ---------- Définition des outils pour le cerveau ---------- */
const str = d => ({ type: "string", description: d });
const fn = (name, description, props, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties: props, required: required || [] } } });
function defs() {
  const s = M.settings.get(), d = [];
  if (s.webSearch !== false) d.push(fn("web_search", "Cherche sur internet : actualités, faits récents, prix, résultats, tout ce dont tu n'es pas sûre.", { q: str("Requête précise") }, ["q"]));
  d.push(fn("weather", "Météo actuelle et prévisions. Sans lieu : là où se trouve l'utilisateur.", { place: str("Ville (facultatif)") }));
  d.push(fn("wiki", "Résumé Wikipédia d'un sujet, d'une personne ou d'un lieu.", { q: str("Sujet") }, ["q"]));
  d.push(fn("calc", "Calcule exactement (+ - * / ^ %, sqrt, sin, ln, pi…).", { expr: str("Expression") }, ["expr"]));
  d.push(fn("now", "Date et heure dans un fuseau horaire.", { timezone: str("Ex. Europe/Paris, America/New_York") }, ["timezone"]));
  d.push(fn("remind", "Programme un minuteur ou un rappel : donne minutes, ou at (HH:MM en 24 h).", { text: str("Ce qu'il faut rappeler"), minutes: { type: "number" }, at: str("HH:MM") }, ["text"]));
  d.push(fn("remember", "Retient un fait durable : nom de l'utilisateur, goût, proche, habitude, ou correction de ta façon de répondre.", { fact: str("Le fait, en une phrase"), kind: { type: "string", enum: ["profil", "preference", "personne", "fait", "lecon"] } }, ["fact"]));
  d.push(fn("forget", "Oublie un souvenir.", { text: str("Mots du souvenir à oublier") }, ["text"]));
  d.push(fn("protocol", "Active ou désactive un protocole de la liste.", { name: str("Nom exact"), on: { type: "boolean" } }, ["name", "on"]));
  d.push(fn("look", "Regarde avec la caméra et décris ce qu'elle voit.", { question: str("Ce qu'il faut chercher (facultatif)") }));
  if (hooks.whoOn && hooks.whoOn()) d.push(fn("who", "Dit qui est devant la caméra d'après la base de visages privée de l'utilisateur (la reconnaissance est faite sur le téléphone), ou donne les informations enregistrées sur une personne que l'utilisateur nomme. N'identifie jamais quelqu'un d'après son visage toi-même.", { name: str("Nom ou prénom d'une personne enregistrée (facultatif ; sans nom, regarde la caméra)") }));
  d.push(fn("screen", "Gère les écrans flottants (widgets) affichés sur l'écran du téléphone : ajouter, déplacer, modifier, agrandir, retirer, lister. À utiliser dès que l'utilisateur demande d'afficher quelque chose à l'écran ou à un endroit.", {
    action: { type: "string", enum: ["add", "move", "update", "resize", "remove", "clear", "list"], description: "add par défaut" },
    kind: { type: "string", enum: ["clock", "weather", "note", "list", "timer", "stopwatch", "text", "search", "wiki", "reminders", "protocols", "status"], description: "clock=heure, weather=météo, note=note modifiable, list=liste à cocher, timer=minuteur, stopwatch=chronomètre, text=texte libre que TU rédiges (recette, résumé, consignes…), search=résultats web d'une requête, wiki=Wikipédia, reminders=rappels, protocols=protocoles, status=batterie et système" },
    where: str("Emplacement : haut gauche, haut, haut droite, gauche, centre, droite, bas gauche, bas, bas droite. « ici » ou « là-bas » : l'utilisateur touche ensuite l'endroit voulu. Vide : emplacement libre choisi automatiquement."),
    size: { type: "string", enum: ["petit", "moyen", "grand"] },
    title: str("Titre court de l'écran (facultatif)"),
    text: str("Contenu : texte d'une note ou d'un écran texte ; éléments d'une liste, un par ligne"),
    place: str("Ville (météo, ou heure d'un autre lieu)"),
    query: str("Requête (search ou wiki)"),
    minutes: { type: "number", description: "Durée du minuteur en minutes" },
    target: str("Pour move, update, resize, remove : le type (ex. weather), le titre ou l'id de l'écran visé"),
    append: { type: "boolean", description: "update : ajouter au contenu au lieu de le remplacer (par défaut : ajoute pour une liste, remplace pour une note ou un texte)" }
  }));
  if (M.connectors.list().some(c => c.type !== "mcp")) d.push(fn("send", "Envoie un message par un connecteur.", { to: str("Nom exact du connecteur"), text: str("Message") }, ["to", "text"]));
  return d;
}
const LABELS = { web_search: "Je cherche sur internet…", weather: "Je regarde la météo…", wiki: "Je consulte Wikipédia…", calc: "Je calcule…", now: "Je vérifie l'heure…", remind: "Je programme le rappel…", remember: "Je retiens ça…", forget: "J'oublie ça…", protocol: "Je règle les protocoles…", look: "Je regarde…", screen: "Je règle l'écran…", who: "Je regarde qui est là…", send: "J'envoie le message…" };

async function run(name, a) {
  a = a || {};
  switch (name) {
    case "web_search": return await webSearch(a);
    case "weather": return await weather(a);
    case "wiki": return await wiki(a);
    case "calc": return calc(a);
    case "now": return now(a);
    case "remind": return remind(a);
    case "remember": {
      if (M.effects().noMemory) return "Mode confidentiel : rien n'est retenu.";
      return M.memory.add(a.fact, a.kind) ? "C'est retenu : " + a.fact : "Déjà en mémoire.";
    }
    case "forget": { const n = M.memory.forget(a.text); return n ? n + " souvenir(s) oublié(s)." : "Je n'ai rien trouvé à oublier."; }
    case "protocol": {
      if (!hooks.protocol) throw new Error("indisponible");
      return hooks.protocol(a.name, a.on !== false);
    }
    case "look": {
      if (!hooks.look) throw new Error("caméra indisponible");
      return await hooks.look(a.question || "");
    }
    case "screen": {
      if (!hooks.screen) throw new Error("écrans indisponibles");
      return await hooks.screen(a);
    }
    case "who": {
      if (!hooks.who) throw new Error("visages indisponibles");
      return await hooks.who(a);
    }
    case "send": return "Message " + (await M.sendByName(a.to, a.text)) + " via " + a.to + ".";
    default: throw new Error("outil inconnu : " + name);
  }
}

const T = window.Tools = { hooks, defs, run, labels: LABELS, reminders, webSearch, calc, weather, wiki, geocode, weatherData, wikiData, searchRaw, ok, last: "", reset() { for (const k in bad) delete bad[k]; } };
})();
