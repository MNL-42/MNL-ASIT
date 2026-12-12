/* MNLIA — application : conversation, caméra (double tap), surveillance, protocoles, réglages. */
(() => {
"use strict";
const $ = id => document.getElementById(id);
const M = window.Mind, H = window.MNL;
const app = $("app"), input = $("msg"), form = $("form"), video = $("camVideo"), snapCv = $("snap");
const synth = window.speechSynthesis;
let awake = false, wakeLock = null, turn = 0, ctl = null, acc = "";
const history = [];

/* ---------- Petits outils ---------- */
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const k of kids.flat()) if (k) e.append(k); return e; };
let toastT = 0;
function toast(t) { const n = $("toast"); n.textContent = t; n.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { n.hidden = true; }, 4200); }
const isSilent = () => M.effects().silent;
function say(text) { if (!text) return; if (isSilent()) H.show(text); else H.enqueue(text); }
function unlockVoice() { if (synth && window.SpeechSynthesisUtterance) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch {} } }
const clean = s => s.replace(/[*_#`>|]/g, "").replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ");
function out(s) { s = s.trim(); if (!s) return; if (isSilent()) { acc = (acc + " " + s).trim(); H.show(acc); } else H.enqueue(s); }
function flush(text, from, final) {
  const re = /[.!?…]+["»)]?(?=\s)|\n/g;
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text))) { out(clean(text.slice(from, re.lastIndex))); from = re.lastIndex; }
  if (final) { out(clean(text.slice(from))); from = text.length; }
  return from;
}
function errorCopy(e) {
  switch (e.code) {
    case "no_key": return "Il me faut votre clé API pour réfléchir. Ouvrez les réglages.";
    case "bad_key": return "Ma clé API est refusée. Vérifiez-la dans les réglages.";
    case "rate": return "Trop de demandes pour l'instant. Réessayez dans un moment.";
    case "busy": return "Mon cerveau est surchargé. Réessayez dans un instant.";
    case "network": return "Je n'arrive pas à joindre mon cerveau. Vérifiez la connexion.";
    default: return "Je n'ai pas réussi à répondre.";
  }
}

/* ---------- Réveil ---------- */
function keepOn() { if (navigator.wakeLock && document.visibilityState === "visible") navigator.wakeLock.request("screen").then(l => { wakeLock = l; }).catch(() => {}); }
function wake() {
  if (awake) return false;
  awake = true; H.glitch(); $("wake").hidden = true; form.hidden = false; keepOn(); applyEffects();
  return true;
}
function greet() {
  H.stopSpeech();
  say("Bonjour. Je suis Mnélia.");
  if (M.hasKey()) say("Posez-moi une question, ou touchez deux fois l'écran pour que je regarde.");
  else { say("Pour que je puisse réfléchir, ajoutez votre clé dans les réglages."); setTimeout(() => openSheet("brain"), 1500); }
}
$("wake").onclick = () => { unlockVoice(); wake(); greet(); };
document.addEventListener("visibilitychange", () => { if (awake) keepOn(); if (document.hidden) { H.stopSpeech(); H.setState("idle"); } });

/* ---------- Conversation ---------- */
async function ask(q, o = {}) {
  const my = ++turn;
  if (ctl) ctl.abort();
  ctl = new AbortController(); acc = "";
  H.stopSpeech(); H.setState(o.image ? "see" : "think"); H.show(o.display || q, "you");
  if (!M.hasKey()) { say(errorCopy({ code: "no_key" })); H.setState("idle"); openSheet("brain"); return; }
  for (const m of history) if (Array.isArray(m.content)) m.content = m.content.filter(b => b.type === "text").map(b => b.text).join(" ") + " (image envoyée)";
  history.push({ role: "user", content: o.image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: o.image } }, { type: "text", text: q }] : q });
  while (history.length > 12) history.shift();
  while (history.length && history[0].role !== "user") history.shift();
  let from = 0;
  try {
    const text = await M.chat(history, {
      signal: ctl.signal,
      onText: t => { if (my !== turn) return; const cut = t.indexOf("[["); from = flush(cut >= 0 ? t.slice(0, cut) : t, from, false); }
    });
    if (my !== turn) return;
    const p = M.parse(text);
    history.push({ role: "assistant", content: p.clean || text });
    flush(p.clean, from, true);
    for (const f of p.remember) if (M.memory.add(f)) toast("Mémorisé : " + f);
    for (const s of p.sends) M.sendByName(s.to, s.text).then(r => toast(s.to + " : " + r)).catch(e => toast(s.to + " : " + e.message));
    if (!H.speaking) H.setState("idle");
  } catch (e) {
    if (my !== turn || e.name === "AbortError") return;
    history.pop();
    say(errorCopy(e));
    if (e.detail) toast(e.detail.slice(0, 160));
    if (e.code === "bad_key") openSheet("brain");
    H.setState("idle");
  }
}

/* ---------- Commandes comprises localement ---------- */
function runCommand(c) {
  switch (c.type) {
    case "list": say("Protocoles : " + M.protocols.list().map(p => p.name + (M.protocols.isActive(p.id) ? ", actif" : "")).join(" ; ") + "."); break;
    case "on": activate(c.p); break;
    case "off": deactivate(c.p); break;
    case "offAll": M.protocols.activeIds().forEach(id => M.protocols.deactivate(id)); say("Tous les protocoles sont désactivés."); break;
    case "unknown": say("Je ne connais pas de protocole « " + c.name + " ». Vous pouvez le créer dans les réglages."); break;
    case "camera": if (c.on) look(); else { camClose(); say("Caméra fermée."); } break;
    case "look": look(); break;
    case "remember": M.memory.add(c.text); say("C'est noté. Je m'en souviendrai."); break;
  }
}
function handle(q) {
  const c = M.command(q);
  if (c) { H.show(q, "you"); runCommand(c); return; }
  ask(q, { image: cam.stream ? snap() : null });
}
form.onsubmit = e => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ""; input.blur(); unlockVoice(); handle(q); };

/* ---------- Protocoles ---------- */
function activate(p) {
  M.protocols.activate(p.id);
  say(p.say == null ? p.name + " activé." : p.say);
  if (p.notify) M.alert("Protocole " + p.name + " activé.").then(r => { if (r.total) toast("Alerte envoyée à " + r.sent + " connecteur(s) sur " + r.total + "."); });
}
function deactivate(p) { M.protocols.deactivate(p.id); say(p.name + " désactivé."); }
function applyEffects() {
  const f = M.effects();
  H.flags.noRed = f.noRed; document.body.classList.toggle("nored", f.noRed);
  $("chips").replaceChildren(...f.names.map(n => el("span", { textContent: n })));
  if (f.silent) H.stopSpeech();
  if (awake) { if (f.watch) watchStart(f.every); else watchStop(); }
  renderProtocols();
}
M.on(() => { applyEffects(); renderMemory(); renderConnectors(); });

/* ---------- Caméra ---------- */
const cam = { stream: null, facing: "environment" };
async function camOpen() {
  if (cam.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say("La caméra n'est pas disponible ici."); return false; }
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cam.facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    say(e && e.name === "NotAllowedError" ? "L'accès à la caméra est refusé. Autorisez-le dans les réglages du navigateur." : "Je n'arrive pas à ouvrir la caméra.");
    return false;
  }
  video.srcObject = cam.stream; await video.play().catch(() => {});
  $("cam").hidden = false;
  return true;
}
function camClose() {
  if (!cam.stream) return;
  cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; video.srcObject = null; $("cam").hidden = true;
}
async function camFlip() { cam.facing = cam.facing === "environment" ? "user" : "environment"; if (cam.stream) { camClose(); await camOpen(); } }
function snap(max = 1024, q = .72) {
  if (!cam.stream || !video.videoWidth) return null;
  const s = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight)), w = Math.round(video.videoWidth * s), h = Math.round(video.videoHeight * s);
  snapCv.width = w; snapCv.height = h; snapCv.getContext("2d").drawImage(video, 0, 0, w, h);
  return snapCv.toDataURL("image/jpeg", q).split(",")[1];
}
async function look(q) {
  if (!M.hasKey()) { say(errorCopy({ code: "no_key" })); openSheet("brain"); return; }
  H.setState("see");
  if (!(await camOpen())) { H.setState("idle"); return; }
  await new Promise(r => setTimeout(r, video.videoWidth ? 200 : 900));
  const img = snap();
  if (!img) { say("Je n'obtiens pas d'image."); H.setState("idle"); return; }
  ask(q || "Regarde ce que ma caméra voit : décris-le, puis analyse la scène.", { image: img, display: "Je regarde…" });
}
function toggleCam() { unlockVoice(); wake(); if (cam.stream) { camClose(); H.setState("idle"); } else look(); }
$("camSee").onclick = () => { unlockVoice(); look(); };
$("camFlip").onclick = camFlip;
$("camClose").onclick = () => { camClose(); H.setState("idle"); };

/* ---------- Surveillance (protocoles à caméra) ---------- */
const W = { timer: 0, every: 0, prev: null, lastAI: 0, busy: false, lastText: "", cv: null };
function signature() {
  if (!cam.stream || !video.videoWidth) return null;
  const c = W.cv || (W.cv = document.createElement("canvas")); c.width = 32; c.height = 24;
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(video, 0, 0, 32, 24);
  const d = x.getImageData(0, 0, 32, 24).data, g = new Uint8Array(768);
  for (let i = 0; i < 768; i++) g[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
  return g;
}
async function watchStart(every) {
  if (W.timer && W.every === every) return;
  watchStop(true); W.every = every; W.timer = -1;
  if (!(await camOpen())) { W.timer = 0; return; }
  W.prev = null; W.lastAI = 0; W.lastText = "";
  W.timer = setInterval(watchTick, 2000);
  toast("Surveillance active : une analyse toutes les " + every + " s au plus, seulement si l'image change.");
}
function watchStop(quiet) { if (W.timer > 0) clearInterval(W.timer); if (W.timer && !quiet) toast("Surveillance arrêtée."); W.timer = 0; }
async function watchTick() {
  if (!cam.stream) { watchStop(true); toast("Caméra fermée : surveillance suspendue."); return; }
  if (W.busy || H.speaking || !M.hasKey()) return;
  const g = signature(); if (!g) return;
  let motion = 0;
  if (W.prev) { let s = 0; for (let i = 0; i < g.length; i++) s += Math.abs(g[i] - W.prev[i]); motion = s / g.length; }
  const first = !W.prev; W.prev = g;
  const now = Date.now(), due = now - W.lastAI;
  if (!(first || (motion > 9 && due > W.every * 1000) || due > 90000)) return;
  W.busy = true; W.lastAI = now;
  try {
    const img = snap(768, .65);
    const txt = (await M.chat([{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } }, { type: "text", text: "Dernière observation : " + (W.lastText || "aucune") + ". Que se passe-t-il maintenant ?" }] }],
      { system: M.sentinelSystem(), model: M.SENTINEL_MODEL, maxTokens: 160, mcp: false })).trim();
    if (/^RAS\b/i.test(txt)) W.lastText = "RAS";
    else if (M.norm(txt) !== M.norm(W.lastText)) { W.lastText = txt; H.glitch(); say(txt); M.alert("Sentinelle MNLIA : " + txt, img); }
  } catch (e) { if (e.code === "bad_key" || e.code === "no_key") { watchStop(true); say(errorCopy(e)); } }
  finally { W.busy = false; }
}

/* ---------- Double tap : ouvre ou ferme la caméra ---------- */
let lastTap = 0, lx = 0, ly = 0;
app.addEventListener("pointerup", e => {
  if (e.target.closest("button,input,select,textarea,label,summary,#sheet,#cam,form")) return;
  const t = performance.now();
  if (t - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 40) { lastTap = 0; toggleCam(); }
  else { lastTap = t; lx = e.clientX; ly = e.clientY; }
});
["gesturestart", "dblclick"].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));

/* ---------- Micro (reconnaissance vocale du navigateur) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR) {
  const mic = $("mic"); mic.hidden = false;
  let rec = null, listening = false;
  mic.onclick = () => {
    unlockVoice(); wake();
    if (listening) { if (rec) rec.stop(); return; }
    H.stopSpeech(); input.value = "";
    rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = true; rec.continuous = false;
    rec.onstart = () => { listening = true; mic.setAttribute("aria-pressed", "true"); H.setState("listen"); };
    rec.onresult = e => { let t = ""; for (const r of e.results) t += r[0].transcript; input.value = t; H.show(t, "you"); };
    rec.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { mic.hidden = true; H.show("Micro refusé. Vous pouvez écrire à MNLIA."); } };
    rec.onend = () => { listening = false; mic.setAttribute("aria-pressed", "false"); if (H.state === "listen") H.setState("idle"); if (input.value.trim()) form.requestSubmit(); };
    try { rec.start(); } catch {}
  };
}

/* ---------- Plein écran, installation, hors ligne ---------- */
const fs = $("fsBtn");
if (document.fullscreenEnabled && app.requestFullscreen && !matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches) {
  fs.hidden = false;
  fs.onclick = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else app.requestFullscreen().catch(() => { fs.hidden = true; }); };
  document.addEventListener("fullscreenchange", () => { fs.textContent = document.fullscreenElement ? "Quitter" : "Plein écran"; });
}
let deferred = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("install").hidden = false; });
$("install").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $("install").hidden = true; };
if ("serviceWorker" in navigator) addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });

/* ---------- Réglages ---------- */
function openSheet(tab) { $("sheet").hidden = false; selectTab(tab || "brain"); }
function closeSheet() { $("sheet").hidden = true; }
function selectTab(t) {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
  document.querySelectorAll(".sheetBody>section").forEach(s => { s.hidden = s.id !== "tab-" + t; });
}
$("menuBtn").onclick = () => openSheet("brain");
$("sheetClose").onclick = closeSheet;
document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => selectTab(b.dataset.tab); });
addEventListener("keydown", e => { if (e.key === "Escape" && !$("sheet").hidden) closeSheet(); });

/* Cerveau */
{
  const st = M.settings.get();
  $("apiKey").value = st.apiKey; $("model").value = st.model;
  $("apiKey").onchange = e => { const v = e.target.value.trim(); M.settings.set({ apiKey: v }); toast(/^sk-ant-/.test(v) ? "Clé enregistrée sur cet appareil." : "Une clé Anthropic commence par sk-ant-."); };
  $("model").onchange = e => M.settings.set({ model: e.target.value });
  $("voice").onchange = e => H.voice.set(e.target.value);
  $("rate").onchange = e => H.voice.rate(+e.target.value);
  $("test").onclick = () => { unlockVoice(); wake(); H.stopSpeech(); say("Voici ma voix. Est-ce qu'elle vous plaît ?"); };
}

/* Protocoles */
function resetProtoForm() {
  $("protoForm").reset(); $("pId").value = ""; $("protoSummary").textContent = "Nouveau protocole"; $("protoNew").open = false;
}
function renderProtocols() {
  $("protoList").replaceChildren(...M.protocols.list().map(p => {
    const on = M.protocols.isActive(p.id);
    const sw = el("button", { type: "button", className: "switch" });
    sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", String(on)); sw.setAttribute("aria-label", p.name);
    sw.onclick = () => { unlockVoice(); wake(); if (M.protocols.isActive(p.id)) deactivate(p); else activate(p); };
    const fx = p.fx || {};
    const badges = [fx.watch && "caméra", fx.noRed && "sans rouge", fx.silent && "silencieux", p.notify && "alertes"].filter(Boolean).map(x => el("span", { className: "badge", textContent: x }));
    const edit = el("button", { type: "button", textContent: "Modifier" });
    edit.onclick = () => {
      $("pId").value = p.id; $("pName").value = p.name; $("pDesc").value = p.desc || ""; $("pPrompt").value = p.prompt || ""; $("pSay").value = p.say || "";
      $("pWatch").checked = !!fx.watch; $("pNoRed").checked = !!fx.noRed; $("pSilent").checked = !!fx.silent; $("pNotify").checked = !!p.notify;
      $("protoSummary").textContent = "Modifier « " + p.name + " »"; $("protoNew").open = true; $("pName").focus();
    };
    const acts = el("div", { className: "acts" }, badges, edit);
    if (!p.builtin) { const del = el("button", { type: "button", className: "danger", textContent: "Supprimer" }); del.onclick = () => { if (confirm("Supprimer le protocole « " + p.name + " » ?")) M.protocols.remove(p.id); }; acts.append(del); }
    return el("li", { className: on ? "on" : "" }, el("div", { className: "top" }, el("span", { className: "name", textContent: p.name }), sw), el("div", { className: "desc", textContent: p.desc || "" }), acts);
  }));
}
$("protoForm").onsubmit = e => {
  e.preventDefault();
  const id = $("pId").value || undefined, old = id && M.protocols.list().find(p => p.id === id);
  const fx = {};
  if ($("pWatch").checked) { fx.watch = true; fx.every = (old && old.fx && old.fx.every) || 15; }
  if ($("pNoRed").checked) fx.noRed = true;
  if ($("pSilent").checked) fx.silent = true;
  M.protocols.save({ id, name: $("pName").value.trim(), desc: $("pDesc").value.trim(), prompt: $("pPrompt").value.trim(), say: $("pSay").value.trim(), fx, notify: $("pNotify").checked, aliases: (old && old.aliases) || [] });
  resetProtoForm(); toast("Protocole enregistré.");
};
$("pCancel").onclick = resetProtoForm;

/* Mémoire */
function renderMemory() {
  const items = M.memory.list().slice().reverse();
  $("memList").replaceChildren(...(items.length ? items.map(m => {
    const del = el("button", { type: "button", textContent: "Oublier", className: "danger" });
    del.onclick = () => M.memory.remove(m.id);
    return el("li", {}, el("div", { className: "desc", textContent: m.text, style: "color:var(--fg);font-size:14px" }), el("div", { className: "acts" }, el("span", { className: "badge", textContent: new Date(m.t).toLocaleDateString("fr-FR") }), del));
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Rien pour l'instant. Dis « retiens que… » à MNLIA." }))]));
}
$("memForm").onsubmit = e => { e.preventDefault(); if (M.memory.add($("memIn").value)) toast("C'est noté."); $("memIn").value = ""; };
$("memClear").onclick = () => { if (M.memory.list().length && confirm("Effacer toute la mémoire de MNLIA ?")) M.memory.clear(); };

/* Connecteurs */
const HINTS = {
  telegram: "Crée un bot avec @BotFather pour obtenir le jeton. Écris-lui un message, puis ouvre api.telegram.org/bot<jeton>/getUpdates pour lire ton identifiant de chat.",
  ntfy: "Installe l'appli ntfy, abonne-toi à un sujet secret de ton choix et saisis le même sujet ici.",
  webhook: "Colle l'adresse d'un webhook (Zapier « Catch Hook », Make, n8n, IFTTT, Home Assistant). MNLIA y envoie du JSON ; le navigateur ne peut pas lire la réponse.",
  mcp: "Adresse https d'un serveur MCP distant et, si besoin, son jeton. MNLIA pourra utiliser ses outils pendant la conversation."
};
function syncConnForm() {
  const t = $("cType").value;
  document.querySelectorAll("#connForm [data-for]").forEach(n => { n.hidden = !n.dataset.for.split(" ").includes(t); });
  $("cHint").textContent = HINTS[t];
}
$("cType").onchange = syncConnForm; syncConnForm();
function renderConnectors() {
  const items = M.connectors.list();
  $("connList").replaceChildren(...(items.length ? items.map(c => {
    const acts = el("div", { className: "acts" }, el("span", { className: "badge", textContent: M.TYPES[c.type] }));
    if (c.alerts) acts.append(el("span", { className: "badge", textContent: "alertes" }));
    if (c.type === "mcp") {
      const sw = el("button", { type: "button", className: "switch" });
      sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", String(c.enabled !== false)); sw.setAttribute("aria-label", "Activer " + c.name);
      sw.onclick = () => M.connectors.update(c.id, { enabled: c.enabled === false });
      acts.append(sw);
    } else {
      const test = el("button", { type: "button", textContent: "Tester" });
      test.onclick = async () => { test.disabled = true; try { toast(c.name + " : " + await M.send(c, "Test de connexion depuis MNLIA.")); } catch (e) { toast(c.name + " : " + e.message); } test.disabled = false; };
      acts.append(test);
    }
    const del = el("button", { type: "button", className: "danger", textContent: "Supprimer" });
    del.onclick = () => { if (confirm("Supprimer le connecteur « " + c.name + " » ?")) M.connectors.remove(c.id); };
    acts.append(del);
    return el("li", {}, el("div", { className: "top" }, el("span", { className: "name", textContent: c.name })), acts);
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Aucun connecteur. Ajoute-en un pour recevoir des messages et des alertes." }))]));
}
$("connForm").onsubmit = e => {
  e.preventDefault();
  const type = $("cType").value, name = $("cName").value.trim(), c = { type, name };
  if (type === "webhook" || type === "mcp") { c.url = $("cUrl").value.trim(); if (!/^https:\/\//.test(c.url)) return toast("L'adresse doit commencer par https://"); }
  if (type === "mcp") { c.token = $("cMcpToken").value.trim(); c.enabled = true; }
  if (type === "telegram") { c.token = $("cToken").value.trim(); c.chatId = $("cChat").value.trim(); if (!c.token || !c.chatId) return toast("Jeton et identifiant de chat obligatoires."); }
  if (type === "ntfy") { c.topic = $("cTopic").value.trim(); c.server = $("cServer").value.trim(); if (!c.topic) return toast("Le sujet est obligatoire."); }
  if (type !== "mcp") c.alerts = $("cAlerts").checked;
  M.connectors.add(c);
  $("connForm").reset(); syncConnForm(); $("connNew").open = false; toast("Connecteur ajouté : " + name + ".");
};

/* ---------- Démarrage ---------- */
selectTab("brain"); renderProtocols(); renderMemory(); renderConnectors(); applyEffects();
})();
