/* MNLIA — application : conversation, caméra (double tap), surveillance, protocoles, réglages. */
(() => {
"use strict";
const $ = id => document.getElementById(id);
const M = window.Mind, H = window.MNL;
const app = $("app"), input = $("msg"), form = $("form"), video = $("camVideo"), snapCv = $("snap");
const synth = window.speechSynthesis;
let awake = false, wakeLock = null, turn = 0, ctl = null, acc = "", thinking = false;
const history = [];
const DEFAULT_LOOK = "Regarde ce que ma caméra voit : décris-le, puis analyse la scène.";

/* ---------- Petits outils ---------- */
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const k of kids.flat()) if (k) e.append(k); return e; };
let toastT = 0;
function toast(t) { const n = $("toast"); n.textContent = t; n.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { n.hidden = true; }, 4600); }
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
function errorCopy(e, vision) {
  switch (e.code) {
    case "no_key": return "Il me faut votre clé Groq pour réfléchir. Ouvrez les réglages.";
    case "bad_key": return "Ma clé Groq est refusée. Vérifiez-la dans les réglages.";
    case "rate": return "J'ai atteint la limite gratuite de Groq pour le moment. Réessayez dans un instant, ou choisissez un autre modèle.";
    case "too_large": return "L'image est trop lourde pour ce modèle. Réessayez.";
    case "model": return "Ce modèle n'est pas accessible avec votre compte. Choisissez-en un autre dans les réglages.";
    case "bad_request": return vision ? "Ce modèle n'a pas pu lire l'image. Choisissez un autre modèle de vision dans les réglages." : "Ce modèle n'a pas accepté la demande. Essayez-en un autre dans les réglages.";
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
  if (M.hasKey()) say("Posez-moi une question, ou touchez deux fois l'écran pour que je regarde. Dites aussi : active un protocole.");
  else { say("Pour que je puisse réfléchir, ajoutez votre clé Groq dans les réglages."); setTimeout(() => openSheet("brain"), 1500); }
}
$("wake").onclick = () => { unlockVoice(); wake(); greet(); };
document.addEventListener("visibilitychange", () => { if (awake) keepOn(); if (document.hidden) { H.stopSpeech(); H.setState("idle"); } });

/* ---------- Conversation ---------- */
async function ask(q, o = {}) {
  const my = ++turn;
  if (ctl) ctl.abort();
  ctl = new AbortController(); acc = ""; thinking = true;
  H.stopSpeech(); H.setState(o.image ? "see" : "think"); H.show(o.display || q, "you");
  if (!M.hasKey()) { thinking = false; say(errorCopy({ code: "no_key" })); H.setState("idle"); openSheet("brain"); return; }
  for (const m of history) if (Array.isArray(m.content)) m.content = m.content.filter(b => b.type === "text").map(b => b.text).join(" ") + " (image envoyée)";
  history.push({ role: "user", content: o.image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: o.image } }, { type: "text", text: q }] : q });
  while (history.length > 12) history.shift();
  while (history.length && history[0].role !== "user") history.shift();
  let from = 0;
  try {
    const text = await M.chat(history, {
      signal: ctl.signal,
      onFallback: m => toast("Modèle de secours utilisé : " + m),
      onMcpFail: e => toast("Outils MCP indisponibles" + (e.detail ? " (" + e.detail.slice(0, 80) + ")" : "") + " : réponse sans eux."),
      onText: t => { if (my !== turn) return; const cut = t.indexOf("[["); from = flush(cut >= 0 ? t.slice(0, cut) : t, from, false); }
    });
    if (my !== turn) return;
    thinking = false;
    const p = M.parse(text);
    history.push({ role: "assistant", content: p.clean || text });
    flush(p.clean, from, true);
    if (!M.effects().noMemory) for (const f of p.remember) if (M.memory.add(f)) toast("Mémorisé : " + f);
    for (const s of p.sends) M.sendByName(s.to, s.text).then(r => toast(s.to + " : " + r)).catch(e => toast(s.to + " : " + e.message));
    for (const x of p.protos) {
      const pr = M.protocols.find(x.name);
      if (!pr) { toast("Protocole inconnu : " + x.name); continue; }
      if (x.on) activate(pr, { quiet: true }); else deactivate(pr, { quiet: true });
    }
    if (!H.speaking) H.setState("idle");
  } catch (e) {
    if (my !== turn || e.name === "AbortError") return;
    thinking = false;
    history.pop();
    say(errorCopy(e, !!o.image));
    if (e.detail) toast(e.detail.slice(0, 160));
    if (e.code === "bad_key") openSheet("brain");
    H.setState("idle");
  }
}

/* ---------- Commandes comprises localement (instantanées, sans appel au cerveau) ---------- */
function runCommand(c) {
  switch (c.type) {
    case "list": say("Protocoles : " + M.protocols.list().map(p => p.name + (M.protocols.isActive(p.id) ? ", actif" : "")).join(" ; ") + "."); break;
    case "on": activate(c.p); break;
    case "off": deactivate(c.p); break;
    case "offAll": { const ids = M.protocols.activeIds(); ids.forEach(id => M.protocols.deactivate(id)); say(ids.length ? "Retour à la normale. Tous les protocoles sont désactivés." : "Aucun protocole n'est actif."); break; }
    case "unknown": say("Je ne connais pas de protocole « " + c.name + " ». Vous pouvez le créer dans les réglages."); break;
    case "camera": if (c.on) look(); else { camClose(); say("Caméra fermée."); } break;
    case "look": look(); break;
    case "remember": if (M.effects().noMemory) say("Mode confidentiel : je ne retiens rien."); else { M.memory.add(c.text); say("C'est noté. Je m'en souviendrai."); } break;
  }
}
function handle(q) {
  const c = M.command(q);
  if (c) { H.show(q, "you"); runCommand(c); return; }
  ask(q, { image: cam.stream ? snap() : null });
}
form.onsubmit = e => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ""; input.blur(); unlockVoice(); handle(q); };

/* ---------- Protocoles ---------- */
function activate(p, o = {}) {
  const was = M.protocols.isActive(p.id);
  M.protocols.activate(p.id);
  const fx = p.fx || {};
  if (!o.quiet) say(p.say == null ? p.name + " activé." : p.say);
  else if (!was) toast(p.name + " activé.");
  if (!was && p.notify) M.alert("Protocole " + p.name + " activé.").then(r => { if (r.total) toast("Alerte envoyée à " + r.sent + " connecteur(s) sur " + r.total + "."); });
  if (fx.look && !cam.stream) camOpen();
  if (fx.sos) sos();
}
function deactivate(p, o = {}) {
  const was = M.protocols.isActive(p.id);
  M.protocols.deactivate(p.id);
  if (!o.quiet) say(p.name + (was ? " désactivé." : " n'était pas actif."));
  else if (was) toast(p.name + " désactivé.");
}
function applyEffects() {
  const f = M.effects(), root = document.documentElement;
  H.flags.noRed = f.noRed; document.body.classList.toggle("nored", f.noRed);
  const tint = f.noRed ? "" : f.tint;
  if (tint) root.dataset.tint = tint; else delete root.dataset.tint;
  document.body.classList.toggle("dim", f.dim);
  H.voice.lang(f.lang);
  $("chips").replaceChildren(...f.names.map(n => el("span", { textContent: n })));
  if (f.silent) H.stopSpeech();
  if (awake) { if (f.watch) watchStart(f.every); else watchStop(); }
  setHandsFree(awake && f.handsfree);
  renderProtocols();
}
M.on(() => { applyEffects(); renderMemory(); renderConnectors(); });

/* SOS : position + photo envoyées aux connecteurs d'alerte */
async function sos() {
  let where = "position indisponible";
  if (navigator.geolocation) {
    try {
      const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 }));
      where = "https://maps.google.com/?q=" + pos.coords.latitude.toFixed(6) + "," + pos.coords.longitude.toFixed(6) + " (précision " + Math.round(pos.coords.accuracy) + " m)";
    } catch {}
  }
  const img = cam.stream ? snap(768, .65) : null;
  const r = await M.alert("SOS MNLIA — " + new Date().toLocaleString("fr-FR") + "\nPosition : " + where, img);
  if (!r.total) { say("Aucun connecteur d'alerte n'est configuré. Appelez les secours directement si besoin."); toast("SOS : ajoute un connecteur d'alerte dans les réglages."); }
  else if (r.sent) toast("SOS envoyé à " + r.sent + " connecteur(s) sur " + r.total + ".");
  else say("Je n'ai pas réussi à envoyer l'alerte. Appelez les secours directement.");
}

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
  ask(q || M.effects().lookPrompt || DEFAULT_LOOK, { image: img, display: "Je regarde…" });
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
  if (W.busy || H.speaking || thinking || !M.hasKey()) return;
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
      { system: M.sentinelSystem(M.effects().watchPrompt), maxTokens: 220, mcp: false })).trim();
    if (/^RAS\b/i.test(txt)) W.lastText = "RAS";
    else if (M.norm(txt) !== M.norm(W.lastText)) { W.lastText = txt; H.glitch(); say(txt); M.alert("Sentinelle MNLIA : " + txt, img); }
  } catch (e) {
    if (e.code === "bad_key" || e.code === "no_key") { watchStop(true); say(errorCopy(e)); }
    else if (e.code === "rate") { W.lastAI = Date.now() + 45000; toast("Limite Groq atteinte : la surveillance ralentit un moment."); }
  }
  finally { W.busy = false; }
}

/* ---------- Double tap : ouvre ou ferme la caméra ---------- */
let lastTap = 0, lx = 0, ly = 0;
app.addEventListener("pointerup", e => {
  if (e.target.closest("button,input,select,textarea,label,summary,a,#sheet,#cam,form")) return;
  const t = performance.now();
  if (t - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 40) { lastTap = 0; toggleCam(); }
  else { lastTap = t; lx = e.clientX; ly = e.clientY; }
});
["gesturestart", "dblclick"].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));

/* ---------- Micro (reconnaissance vocale du navigateur) et mains libres ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let setHandsFree = on => { if (on) toast("Mains libres : la reconnaissance vocale n'existe pas sur ce navigateur."); };
if (SR) {
  const mic = $("mic"); mic.hidden = false;
  let rec = null, listening = false, hf = false, hfTimer = 0, gotSpeech = false;
  const sheetOpen = () => !$("sheet").hidden;
  function start(auto) {
    if (listening) return;
    /* En mains libres on n'écrase jamais ce que l'utilisateur est en train de taper */
    if (auto && (input.value.trim() || document.activeElement === input)) return schedule(1200);
    input.value = ""; gotSpeech = false;
    rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = true; rec.continuous = false;
    rec.onstart = () => { listening = true; mic.setAttribute("aria-pressed", "true"); H.setState("listen"); };
    rec.onresult = e => { gotSpeech = true; let t = ""; for (const r of e.results) t += r[0].transcript; input.value = t; H.show(t, "you"); };
    rec.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { hf = false; mic.hidden = true; H.show("Micro refusé. Vous pouvez écrire à MNLIA."); }
    };
    rec.onend = () => {
      listening = false; mic.setAttribute("aria-pressed", "false");
      if (H.state === "listen") H.setState("idle");
      if (input.value.trim()) form.requestSubmit();
      schedule(gotSpeech ? 900 : 1500);
    };
    try { rec.start(); } catch { schedule(2000); }
  }
  /* En mains libres : on se remet à l'écoute dès que MNLIA a fini de parler et de réfléchir */
  function schedule(ms) {
    clearTimeout(hfTimer);
    if (!hf) return;
    hfTimer = setTimeout(() => {
      if (!hf) return;
      if (listening || thinking || H.speaking || document.hidden || sheetOpen() || H.state !== "idle") return schedule(700);
      start(true);
    }, ms);
  }
  mic.onclick = () => {
    unlockVoice(); wake();
    if (listening) { if (rec) rec.stop(); return; }
    H.stopSpeech(); start();
  };
  setHandsFree = on => {
    if (on === hf) return;
    hf = on;
    if (on) { toast("Mains libres : parle quand le micro est actif."); schedule(600); }
    else { clearTimeout(hfTimer); if (listening && rec) { try { rec.abort(); } catch {} } }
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
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller; let reloaded = false;
  /* Une nouvelle version vient d'être installée : on recharge tout de suite si MNLIA n'est pas encore réveillée */
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had || reloaded) return;
    if (!awake) { reloaded = true; location.reload(); } else toast("Mise à jour installée : elle sera active à la prochaine ouverture.");
  });
  addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
}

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

/* Cerveau : clé Groq, modèles */
function fillModels() {
  const st = M.settings.get(), m = M.models.split(), custom = M.models.cache.list.length > 0;
  const group = (label, ids) => { if (!ids.length) return null; const g = el("optgroup", { label }); ids.forEach(id => g.append(new Option(id, id))); return g; };
  const withCurrent = (sel, groups, cur) => {
    sel.replaceChildren(...groups.filter(Boolean));
    if (cur && ![...sel.options].some(o => o.value === cur)) sel.prepend(new Option(cur, cur));
    sel.value = cur;
  };
  withCurrent($("model"), [group("Texte et images", m.vision), group("Texte", m.other)], st.model);
  withCurrent($("visionModel"), [group("Modèles qui voient", m.vision)], st.visionModel);
  $("modelsInfo").textContent = custom ? M.models.chat().length + " modèles de chat disponibles avec ta clé." : "Liste de secours. Entre ta clé puis actualise.";
}
async function refreshModels(announce) {
  const btn = $("modelsRefresh");
  if (!M.hasKey()) { if (announce) toast("Entre d'abord ta clé Groq."); return; }
  btn.disabled = true;
  try { const n = await M.models.refresh(); fillModels(); if (announce) toast(n + " modèles trouvés."); }
  catch (e) { if (announce || e.code === "bad_key") toast(e.code === "bad_key" ? "Clé Groq refusée." : "Impossible de charger la liste des modèles."); }
  btn.disabled = false;
}
{
  const st = M.settings.get();
  $("groqKey").value = st.groqKey || "";
  $("groqKey").onchange = e => {
    const v = e.target.value.trim(); M.settings.set({ groqKey: v });
    if (/^gsk_/.test(v)) { toast("Clé enregistrée sur cet appareil."); refreshModels(true); } else if (v) toast("Une clé Groq commence par gsk_.");
  };
  $("model").onchange = e => M.settings.set({ model: e.target.value });
  $("visionModel").onchange = e => M.settings.set({ visionModel: e.target.value });
  $("modelsRefresh").onclick = () => refreshModels(true);
  $("voice").onchange = e => H.voice.set(e.target.value);
  $("rate").onchange = e => H.voice.rate(+e.target.value);
  $("test").onclick = () => { unlockVoice(); wake(); H.stopSpeech(); say("Voici ma voix. Est-ce qu'elle vous plaît ?"); };
  fillModels();
  if (M.hasKey() && M.models.stale()) refreshModels(false);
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
    const badges = [fx.watch && "caméra", fx.look && "caméra", fx.noRed && "sans rouge", fx.silent && "silencieux", fx.handsfree && "mains libres", fx.dim && "tamisé", fx.tint && "teinte " + fx.tint, fx.lang && "voix " + fx.lang, fx.sos && "position", fx.noMemory && "sans mémoire", p.notify && "alertes"]
      .filter((x, i, a) => x && a.indexOf(x) === i).map(x => el("span", { className: "badge", textContent: x }));
    const edit = el("button", { type: "button", textContent: "Modifier" });
    edit.onclick = () => {
      $("pId").value = p.id; $("pName").value = p.name; $("pDesc").value = p.desc || ""; $("pPrompt").value = p.prompt || ""; $("pSay").value = p.say || "";
      $("pAliases").value = (p.aliases || []).join(", "); $("pTint").value = fx.tint || "";
      $("pWatch").checked = !!fx.watch; $("pNoRed").checked = !!fx.noRed; $("pSilent").checked = !!fx.silent; $("pDim").checked = !!fx.dim; $("pHands").checked = !!fx.handsfree; $("pNotify").checked = !!p.notify;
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
  /* On part des effets existants pour ne pas perdre ceux que le formulaire ne montre pas (langue, lecture caméra, SOS…) */
  const fx = { ...((old && old.fx) || {}) };
  const flag = (key, on) => { if (on) fx[key] = true; else delete fx[key]; };
  flag("watch", $("pWatch").checked); if (fx.watch) fx.every = fx.every || 15; else { delete fx.every; delete fx.watchPrompt; }
  flag("noRed", $("pNoRed").checked); flag("silent", $("pSilent").checked); flag("dim", $("pDim").checked); flag("handsfree", $("pHands").checked);
  if ($("pTint").value) fx.tint = $("pTint").value; else delete fx.tint;
  const aliases = $("pAliases").value.split(",").map(x => x.trim()).filter(Boolean);
  M.protocols.save({ id, name: $("pName").value.trim(), desc: $("pDesc").value.trim(), prompt: $("pPrompt").value.trim(), say: $("pSay").value.trim(), fx, notify: $("pNotify").checked, aliases });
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
  mcp: "Adresse https d'un serveur MCP distant et, si besoin, son jeton. Groq appelle ses outils pendant la conversation (fonction en bêta : si le serveur ne répond pas, MNLIA répond sans lui)."
};
function syncConnForm() {
  const t = $("cType").value;
  document.querySelectorAll("#connForm [data-for]").forEach(n => { n.hidden = !n.dataset.for.split(" ").includes(t); });
  $("cHint").textContent = HINTS[t] || "";
}
$("cType").onchange = syncConnForm; syncConnForm();
function renderConnectors() {
  const items = M.connectors.list();
  $("connList").replaceChildren(...(items.length ? items.map(c => {
    const acts = el("div", { className: "acts" }, el("span", { className: "badge", textContent: M.TYPES[c.type] || c.type }));
    if (c.type === "mcp") {
      const sw = el("button", { type: "button", className: "switch" });
      sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", String(c.enabled !== false)); sw.setAttribute("aria-label", "Activer " + c.name);
      sw.onclick = () => M.connectors.update(c.id, { enabled: c.enabled === false });
      acts.append(sw);
    } else {
      if (c.alerts) acts.append(el("span", { className: "badge", textContent: "alertes" }));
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
