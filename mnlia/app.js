/* MNLIA — application : conversation, outils, caméra (double tap), surveillance, protocoles, voix, réglages. */
(() => {
"use strict";
const $ = id => document.getElementById(id);
const M = window.Mind, H = window.MNL, T = window.Tools, V = window.Voice, E = window.Ear, P = window.Panels, F = window.Faces;
const app = $("app"), input = $("msg"), form = $("form"), video = $("camVideo"), snapCv = $("snap");
const synth = window.speechSynthesis;
let awake = false, wakeLock = null, turn = 0, ctl = null, acc = "", thinking = false, curEmo = "", lastSpoke = 0;
const history = M.convo.load();
const DEFAULT_LOOK = "Regarde ce que ma caméra voit : décris-le, puis analyse la scène.";
const BUILD = "3.3";
$("ver").textContent = "VERSION " + BUILD;

/* ---------- Petits outils ---------- */
const el = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); for (const k of kids.flat()) if (k) e.append(k); return e; };
let toastT = 0;
function toast(t) { const n = $("toast"); n.textContent = t; n.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { n.hidden = true; }, 5200); }
const isSilent = () => M.effects().silent;
function say(text, emo) { if (!text) return; if (isSilent()) H.show(text); else H.enqueue(text, { emo }); }
function unlockVoice() {
  try { if (V) V.unlock(); } catch (e) { console.warn("unlock audio", e); }
  if (synth && window.SpeechSynthesisUtterance) { try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); } catch {} }
}
const clean = s => s.replace(/[*_#`>|]/g, "").replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ");
function out(s) { s = s.trim(); if (!s) return; if (isSilent()) { acc = (acc + " " + s).trim(); H.show(acc); } else H.enqueue(s, { emo: curEmo }); }
function flush(text, from, final) {
  const re = /[.!?…]+["»)]?(?=\s)|\n/g;
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text))) { out(clean(text.slice(from, re.lastIndex))); from = re.lastIndex; }
  if (final) { out(clean(text.slice(from))); from = text.length; }
  return from;
}
H.onVoiceNotice(t => toast(t));
function errorCopy(e, vision) {
  switch (e.code) {
    case "no_key": return "Il me faut ta clé Groq pour réfléchir. Ouvre les réglages.";
    case "bad_key": return "Ma clé Groq est refusée. Vérifie-la dans les réglages.";
    case "rate": return "J'ai atteint la limite gratuite de Groq pour le moment. Réessaie dans un instant, ou choisis un autre modèle.";
    case "too_large": return "La demande est trop lourde pour ce modèle. Réessaie avec une question plus courte.";
    case "model": return "Ce modèle n'est pas accessible avec ton compte. Choisis-en un autre dans les réglages.";
    case "bad_request": return vision ? "Ce modèle n'a pas pu lire l'image. Choisis un autre modèle de vision dans les réglages." : "Ce modèle n'a pas accepté la demande. Essaie-en un autre dans les réglages.";
    case "busy": return "Mon cerveau est surchargé. Réessaie dans un instant.";
    case "network": return "Je n'arrive pas à joindre mon cerveau. Vérifie la connexion.";
    default: return "Je n'ai pas réussi à répondre.";
  }
}

/* ---------- Cartes holographiques flottantes ---------- */
function card(o) {
  const box = $("cards");
  while (box.children.length >= 3) box.firstChild.remove();
  const lines = (o.lines || []).map(l => el("div", { className: "cl", textContent: l }));
  /* Carte de personne : photo ronde, nom, informations, bouton facultatif */
  const body = o.img ? el("div", { className: "fr" }, el("img", { className: "cimg", src: o.img, alt: "" }), el("div", { className: "ftx" }, el("div", { className: "cn", textContent: o.name || "" }), ...lines)) : null;
  const c = el("div", { className: "hcard" + (o.cls ? " " + o.cls : "") }, el("div", { className: "ct", textContent: o.title || "" }), o.big ? el("div", { className: "cb", textContent: o.big }) : null, body || lines);
  if (o.btn) { const b = el("button", { type: "button", className: "cbtn", textContent: o.btn.label }); b.onclick = () => { c.remove(); o.btn.on(); }; c.append(b); }
  box.append(c);
  setTimeout(() => { c.classList.add("out"); setTimeout(() => c.remove(), 600); }, o.ttl || 8000);
}
T.hooks.card = card;
function userName() {
  for (const m of M.memory.list()) { const r = m.text.match(/(?:s'appelle|pr[ée]nom (?:est|:)|se nomme|nom est)\s+([A-ZÀ-Ý][\p{L}'-]+)/u); if (r) return r[1]; }
  return "";
}
function bootCard() {
  const eng = V ? V.describe("fr") : "navigateur", mem = M.memory.list().length, act = M.effects().names.length;
  card({ title: "MNLIA · SYSTÈMES", lines: ["Cerveau : " + (M.hasKey() ? M.settings.get().model.split("/").pop() : "clé manquante"), "Voix : " + eng, "Mémoire : " + mem + " souvenir" + (mem > 1 ? "s" : ""), "Protocoles actifs : " + act], ttl: 5500 });
}

/* ---------- Réveil ---------- */
function keepOn() { if (navigator.wakeLock && document.visibilityState === "visible") navigator.wakeLock.request("screen").then(l => { wakeLock = l; }).catch(() => {}); }
function wake() {
  if (awake) return false;
  awake = true; H.glitch(); $("wake").hidden = true; form.hidden = false; keepOn(); applyEffects(); checkSchedule(true);
  return true;
}
function greet() {
  H.stopSpeech();
  const h = new Date().getHours(), nm = userName();
  H.emotion("joie", .8, 4000);
  say((h < 5 || h >= 18 ? "Bonsoir" : "Bonjour") + (nm ? " " + nm : "") + ". Je suis Mnélia.");
  if (M.hasKey()) say("Je t'écoute. Touche deux fois l'écran pour que je regarde, ou demande-moi ce que tu veux.");
  else { say("Pour que je puisse réfléchir, ajoute ta clé Groq dans les réglages."); setTimeout(() => openSheet("brain"), 1500); }
  bootCard();
  if (V && V.route("fr") === "browser" && !isSilent()) setTimeout(() => toast("Astuce : une clé ElevenLabs gratuite (Réglages > Voix) donne à Mnélia une vraie voix française."), 3500);
}
/* Le bouton réagit toujours : même si le son ou la voix posent problème, l'écran se réveille et une erreur éventuelle s'affiche */
$("wake").onclick = () => {
  unlockVoice();
  try { wake(); } catch (e) { toast("Réveil : " + e.message); throw e; }
  try { greet(); } catch (e) { toast("Salutation : " + e.message); throw e; }
};
document.addEventListener("visibilitychange", () => { if (awake) keepOn(); if (document.hidden) { H.stopSpeech(); H.setState("idle"); } faceSync(); });

/* ---------- Conversation ---------- */
const quota = { text: "" };
function noteQuota(h) {
  const g = k => h.get(k), t = g("x-ratelimit-remaining-tokens"), r = g("x-ratelimit-remaining-requests");
  if (t == null && r == null) return;
  quota.text = "Quota Groq (ce modèle) : " + (t != null ? t + " jetons" : "") + (t != null && r != null ? " et " : "") + (r != null ? r + " requêtes" : "") + " restants.";
  const q = $("quota"); if (q) q.textContent = quota.text;
}
async function ask(q, o = {}) {
  const my = ++turn;
  if (ctl) ctl.abort();
  ctl = new AbortController(); acc = ""; thinking = true; curEmo = "";
  H.stopSpeech(); H.setState(o.image ? "see" : "think"); H.show(o.display || q, "you");
  if (M.settings.get().emotions !== false) H.emotion(o.image ? "curiosite" : "reflexion", .7, 9000);
  if (!M.hasKey()) { thinking = false; say(errorCopy({ code: "no_key" })); H.setState("idle"); openSheet("brain"); return; }
  for (const m of history) if (Array.isArray(m.content)) m.content = m.content.filter(b => b.type === "text").map(b => b.text).join(" ") + " (image envoyée)";
  history.push({ role: "user", content: o.image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: o.image } }, { type: "text", text: q }] : q });
  while (history.length > 10) M.convo.drop(history.shift());
  while (history.length && history[0].role !== "user") M.convo.drop(history.shift());
  let from = 0;
  const feed = t => {
    const p = M.parse(t);
    if (p.emotion && !curEmo) { curEmo = p.emotion; if (M.settings.get().emotions !== false) H.emotion(curEmo, 1, 9000); }
    return p;
  };
  try {
    const text = await M.chat(history, {
      signal: ctl.signal,
      tools: o.image ? null : { defs: T.defs, run: T.run },
      onFallback: m => toast("Modèle de secours utilisé : " + m),
      onMcpFail: e => toast("Outils MCP indisponibles" + (e.detail ? " (" + e.detail.slice(0, 80) + ")" : "") + " : réponse sans eux."),
      onNoTools: () => toast("Ce modèle ne sait pas utiliser les outils : réponse sans eux."),
      onHeaders: noteQuota,
      onRound: () => { from = 0; },
      onTool: (name, args) => { if (my === turn) { H.setState("think"); H.status(T.labels[name] || "Je réfléchis…"); } },
      onText: t => { if (my !== turn) return; from = flush(feed(t).clean, from, false); }
    });
    if (my !== turn) return;
    thinking = false;
    const p = feed(text);
    history.push({ role: "assistant", content: p.clean || text });
    M.convo.save(history);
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
    say(errorCopy(e, !!o.image), "souci");
    if (e.detail) toast(String(e.detail).slice(0, 160));
    if (e.code === "bad_key") openSheet("brain");
    H.setState("idle");
  }
}

/* ---------- Commandes comprises localement (instantanées, sans appel au cerveau) ---------- */
function runCommand(c) {
  switch (c.type) {
    case "hello": { const nm = userName(); H.emotion("joie", .8, 4000); say("Je suis là" + (nm ? ", " + nm : "") + ". Que puis-je faire pour toi ?"); break; }
    case "list": say("Protocoles : " + M.protocols.list().map(p => p.name + (M.protocols.isActive(p.id) ? ", actif" : "")).join(" ; ") + "."); break;
    case "on": activate(c.p); break;
    case "off": deactivate(c.p); break;
    case "offAll": { const ids = M.protocols.activeIds(); ids.forEach(id => { M.protocols.deactivate(id); const pr = M.protocols.list().find(x => x.id === id); if (pr && P) P.protoOff(pr); }); say(ids.length ? "Retour à la normale. Tous les protocoles sont désactivés." : "Aucun protocole n'est actif."); break; }
    case "unknown": say("Je ne connais pas de protocole « " + c.name + " ». Tu peux le créer dans les réglages."); break;
    case "camera": if (c.on) look(); else { camClose(); say("Caméra fermée."); } break;
    case "look": look(); break;
    case "remember": if (M.effects().noMemory) say("Mode confidentiel : je ne retiens rien."); else { M.memory.add(c.text); say("C'est noté. Je m'en souviendrai.", "tendresse"); } break;
  }
}
function handle(q) {
  /* Les écrans (« affiche l'heure en haut à droite ») sont compris sur place, sans passer par le cerveau */
  const fc = faceCommand(q);
  if (fc) { H.show(q, "you"); fc(); return; }
  const pc = P && P.command(q);
  if (pc) { H.show(q, "you"); const r = P.run(pc); if (r && r.say) say(r.say, r.emo); return; }
  const c = M.command(q);
  if (c) { H.show(q, "you"); runCommand(c); return; }
  const img = cam.stream ? snap() : null;
  ask(img ? q + faceNote() : q, { image: img, display: q });
}
form.onsubmit = e => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ""; input.blur(); unlockVoice(); handle(q); };

/* ---------- Protocoles ---------- */
function activate(p, o = {}) {
  const fx = p.fx || {};
  /* Protocole à action unique (Briefing) : il se lance, sans rester « actif » */
  if (fx.once && fx.ask) { if (!o.quiet) { unlockVoice(); wake(); ask(fx.ask, { display: p.name + "…" }); } return; }
  const was = M.protocols.isActive(p.id);
  M.protocols.activate(p.id);
  if (!o.quiet) say(p.say == null ? p.name + " activé." : p.say);
  else if (!was) toast(p.name + " activé.");
  if (!was && p.notify) M.alert("Protocole " + p.name + " activé.").then(r => { if (r.total) toast("Alerte envoyée à " + r.sent + " connecteur(s) sur " + r.total + "."); });
  if (fx.look && !cam.stream) camOpen();
  if (fx.sos) sos();
  if (fx.panels && P) P.protoOn(p);
}
function deactivate(p, o = {}) {
  const was = M.protocols.isActive(p.id);
  M.protocols.deactivate(p.id);
  if (P && p.fx && p.fx.panels) P.protoOff(p);
  if (!o.quiet) say(p.name + (was ? " désactivé." : " n'était pas actif."));
  else if (was) toast(p.name + " désactivé.");
}
T.hooks.protocol = (name, on) => {
  const p = M.protocols.find(name) || M.protocols.list().find(x => M.norm(x.name).includes(M.norm(name)));
  if (!p) return "Protocole inconnu : " + name + ". Disponibles : " + M.protocols.list().map(x => x.name).join(", ") + ".";
  const fx = p.fx || {};
  if (fx.once && fx.ask) return on ? "Fais-le maintenant, directement dans ta réponse : " + fx.ask : p.name + " n'a rien à désactiver.";
  if (on) activate(p, { quiet: true }); else deactivate(p, { quiet: true });
  return p.name + (on ? " activé." : " désactivé.");
};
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
M.on(() => { applyEffects(); renderMemory(); renderConnectors(); faceSync(); });

/* Protocoles à horaires : activés et désactivés tout seuls à l'heure dite, tant que l'appli est ouverte */
const schedState = {};
const mins = hhmm => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ""); return m ? +m[1] * 60 + +m[2] : null; };
function checkSchedule(first) {
  if (!awake) return;
  const d = new Date(), n = d.getHours() * 60 + d.getMinutes();
  for (const p of M.protocols.list()) {
    const a = mins(p.schedule && p.schedule.on), b = mins(p.schedule && p.schedule.off);
    if (a == null && b == null) continue;
    if (p.fx && p.fx.once) {
      const day = d.toDateString();
      if (a != null && n >= a && n < a + 15 && schedState[p.id] !== day) { schedState[p.id] = day; activate(p); }
      continue;
    }
    const inside = a != null && b != null ? (a <= b ? n >= a && n < b : n >= a || n < b) : a != null ? n >= a : n < b;
    if (schedState[p.id] === inside) continue;
    const firstRun = schedState[p.id] === undefined; schedState[p.id] = inside;
    if (firstRun && !inside) continue;
    if (inside && !M.protocols.isActive(p.id)) activate(p, { quiet: true });
    else if (!inside && M.protocols.isActive(p.id)) deactivate(p, { quiet: true });
  }
}
/* Rappels : vérifiés toutes les quelques secondes */
function notify(title, body) {
  try {
    if ("Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, icon: "icons/icon-192.png", vibrate: [200, 100, 200] }));
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch {}
}
function checkReminders() {
  for (const r of T.reminders.due()) {
    card({ title: "RAPPEL", big: "", lines: [r.text], ttl: 15000 });
    notify("MNLIA", r.text);
    if (awake) { H.glitch(); say("Rappel : " + r.text, "joie"); } else toast("Rappel : " + r.text);
    renderReminders();
  }
}
setInterval(() => { checkReminders(); checkSchedule(); }, 5000);
setInterval(() => { if (H.speaking || thinking) lastSpoke = Date.now(); }, 400);   /* pour la fenêtre de conversation du mot d'éveil */

/* SOS : position + photo envoyées aux connecteurs d'alerte */
async function sos() {
  let where = "position indisponible";
  if (navigator.geolocation) {
    try {
      const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 9000, maximumAge: 30000 }));
      where = "https://maps.google.com/?q=" + pos.coords.latitude.toFixed(6) + "," + pos.coords.longitude.toFixed(6) + " (précision " + Math.round(pos.coords.accuracy) + " m)";
    } catch {}
  }
  const img = cam.stream ? snap(768, .65, false) : null;
  const r = await M.alert("SOS MNLIA — " + new Date().toLocaleString("fr-FR") + "\nPosition : " + where, img);
  if (!r.total) { say("Aucun connecteur d'alerte n'est configuré. Appelle les secours directement si besoin."); toast("SOS : ajoute un connecteur d'alerte dans les réglages."); }
  else if (r.sent) toast("SOS envoyé à " + r.sent + " connecteur(s) sur " + r.total + ".");
  else say("Je n'ai pas réussi à envoyer l'alerte. Appelle les secours directement.");
}

/* ---------- Caméra ---------- */
const cam = { stream: null, facing: "environment" };
let faceCache = { t: 0, r: null }, faceLast = {}, faceTok = 0, faceDown = 0, faceUnkAt = 0, faceWarnAt = 0, snapBlurred = 0;
const fset = () => M.settings.get();
async function camOpen() {
  if (cam.stream) return true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say("La caméra n'est pas disponible ici."); return false; }
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cam.facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    say(e && e.name === "NotAllowedError" ? "L'accès à la caméra est refusé. Autorise-le dans les réglages du navigateur." : "Je n'arrive pas à ouvrir la caméra.");
    return false;
  }
  video.srcObject = cam.stream; await video.play().catch(() => {});
  $("cam").hidden = false;
  faceLast = {}; faceSync();
  return true;
}
function camClose() {
  if (!cam.stream) return;
  cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; video.srcObject = null; $("cam").hidden = true;
  faceSync();
}
async function camFlip() { cam.facing = cam.facing === "environment" ? "user" : "environment"; if (cam.stream) { camClose(); await camOpen(); } }
let pxCv = null;
/* Les personnes reconnues sont pixelisées avant que l'image parte vers l'IA (réglable) ; pas pour le SOS (redact = false) */
function snap(max = 1024, q = .72, redact = true) {
  if (!cam.stream || !video.videoWidth) return null;
  const s = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight)), w = Math.round(video.videoWidth * s), h = Math.round(video.videoHeight * s);
  snapCv.width = w; snapCv.height = h; const g = snapCv.getContext("2d"); g.drawImage(video, 0, 0, w, h);
  snapBlurred = 0;
  const fc = faceCache;
  if (redact && F && fset().faceBlur !== false && fc.r && Date.now() - fc.t < 5000 && fc.r.vw === video.videoWidth) {
    const t = pxCv || (pxCv = document.createElement("canvas"));
    for (const f of fc.r.faces) {
      if (!f.person) continue;
      const m = f.box.w * .22, x = Math.max(0, (f.box.x - m) * s), y = Math.max(0, (f.box.y - m) * s), bw = Math.min(w - x, (f.box.w + 2 * m) * s), bh = Math.min(h - y, (f.box.h + 2 * m) * s);
      if (bw < 4 || bh < 4) continue;
      t.width = Math.max(2, Math.round(bw / 14)); t.height = Math.max(2, Math.round(bh / 14));
      t.getContext("2d").drawImage(snapCv, x, y, bw, bh, 0, 0, t.width, t.height);
      g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, t.width, t.height, x, y, bw, bh); g.imageSmoothingEnabled = true;
      snapBlurred++;
    }
  }
  return snapCv.toDataURL("image/jpeg", q).split(",")[1];
}
async function look(q) {
  if (!M.hasKey()) { say(errorCopy({ code: "no_key" })); openSheet("brain"); return; }
  H.setState("see");
  if (!(await camOpen())) { H.setState("idle"); return; }
  await new Promise(r => setTimeout(r, video.videoWidth ? 200 : 900));
  await refreshFaces();
  const img = snap();
  if (!img) { say("Je n'obtiens pas d'image."); H.setState("idle"); return; }
  ask((q || M.effects().lookPrompt || DEFAULT_LOOK) + faceNote(), { image: img, display: "Je regarde…" });
}
/* Outil « look » : le cerveau texte demande ce que voit la caméra, la vision répond en texte */
T.hooks.look = async q => {
  if (!(await camOpen())) return "La caméra n'est pas accessible.";
  await new Promise(r => setTimeout(r, video.videoWidth ? 200 : 900));
  await refreshFaces();
  const img = snap(900, .7);
  if (!img) return "Je n'obtiens pas d'image de la caméra.";
  return await M.chat([{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img } }, { type: "text", text: (q || "Décris précisément ce que tu vois.") + faceNote() }] }],
    { system: "Tu décris précisément et factuellement ce que montre l'image, en français, 90 mots maximum, sans rien inventer.", maxTokens: 320, mcp: false, tools: null });
};
function toggleCam() { unlockVoice(); wake(); if (cam.stream) { camClose(); H.setState("idle"); } else look(); }
$("camSee").onclick = () => { unlockVoice(); look(); };
$("camFlip").onclick = camFlip;
$("camClose").onclick = () => { camClose(); H.setState("idle"); };

/* ---------- Visages : reconnaissance sur l'appareil (faces.js), jamais envoyée sur internet ---------- */
const facesOn = () => !!F && F.count() > 0 && fset().faceOn !== false && !M.effects().noMemory;
const camTag = t => { $("camTag").textContent = t || "CAMÉRA"; };
function drawFx(res) {
  const cv = $("camFx"), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const d = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const x = cv.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
  if (!res || !res.faces) return;
  const k = Math.max(w / res.vw, h / res.vh), ox = (w - res.vw * k) / 2, oy = (h - res.vh * k) / 2;
  const css = getComputedStyle(document.documentElement), holo = css.getPropertyValue("--holo").trim() || "#5ff0d8", you = css.getPropertyValue("--you").trim() || "#ffc46b";
  x.lineWidth = 2; x.font = "600 10px " + (css.getPropertyValue("--hud").trim() || "sans-serif"); x.textBaseline = "top";
  for (const f of res.faces) {
    const bx = ox + f.box.x * k, by = oy + f.box.y * k, bw = f.box.w * k, bh = f.box.h * k, c = Math.min(bw, bh) * .28;
    const known = !!(f.person && f.confirmed), col = f.person ? holo : f.usable ? you : "rgba(143,184,179,.85)";
    x.strokeStyle = col; x.beginPath();
    for (const [px, py, sx, sy] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) { x.moveTo(px, py + sy * c); x.lineTo(px, py); x.lineTo(px + sx * c, py); }
    x.stroke();
    const label = known ? (f.person.prenom || f.person.nom || f.person.postnom) : f.person ? "…" : f.blurry ? "flou" : f.small ? "loin" : f.usable ? "inconnu" : "";
    if (label) { const tw = x.measureText(label).width + 8, lx = Math.min(Math.max(0, bx), w - tw), ly = Math.min(h - 14, by + bh + 2); x.fillStyle = "rgba(2,6,12,.78)"; x.fillRect(lx, ly, tw, 13); x.fillStyle = col; x.fillText(label, lx + 4, ly + 2); }
  }
}
function faceFail(e) {
  faceDown = Date.now();
  if (Date.now() - faceWarnAt > 60000) { faceWarnAt = Date.now(); toast("Reconnaissance de visages indisponible : " + ((e && e.message) || "erreur") + (navigator.onLine === false ? ". Connecte-toi une première fois pour charger le moteur." : ".")); }
  if (F) F.scanStop();
  drawFx(null); camTag("");
}
/* Lance ou arrête la lecture des visages selon la caméra, les réglages, le mode confidentiel et la visibilité de la page */
async function faceSync() {
  try {
    if (!F) return;
    $("camEnrol").hidden = !cam.stream;
    const want = !!cam.stream && facesOn() && !document.hidden && Date.now() - faceDown > 60000;
    if (!want) { faceTok++; if (F.scanning()) F.scanStop(); if (!cam.stream || !facesOn()) { drawFx(null); camTag(""); } return; }
    if (F.scanning()) return;
    const my = ++faceTok;
    try { camTag("CHARGEMENT…"); await F.load(toast); }
    catch (e) { if (my === faceTok) faceFail(e); return; }
    if (my !== faceTok || !cam.stream || !facesOn()) { camTag(""); return; }
    camTag("CAMÉRA · VISAGES"); F.scanStart(video, onFaces);
  } catch (e) { console.warn("faceSync", e); }
}
function faceCard(p, title) {
  card({ cls: "fc", title: title || "PERSONNE RECONNUE", img: p.photos[0], name: F.fullName(p), lines: [p.relation, p.tel && "Tél. " + p.tel, p.notes && (p.notes.length > 90 ? p.notes.slice(0, 88) + "…" : p.notes)].filter(Boolean), ttl: 10000 });
}
function announce(p, o = {}) {
  faceCard(p); faceLast[p.id] = Date.now();
  if (!o.quiet) { H.glitch(); if (fset().faceSay !== false) say("C'est " + F.spoken(p) + (p.relation ? ", " + p.relation : "") + ".", "joie"); }
}
function onFaces(res) {
  if (res.error) { faceFail(res.error); return; }
  faceCache = { t: Date.now(), r: res };
  drawFx(res);
  const now = Date.now();
  for (const p of res.people) { const gap = now - (faceLast[p.id] || 0); faceLast[p.id] = now; if (gap > 60000) announce(p); }
  if (res.unknown && fset().faceUnknown !== false && now - faceUnkAt > 25000 && $("sheet").hidden) {
    faceUnkAt = now;
    card({ cls: "unk", title: "VISAGE INCONNU", lines: ["Je ne connais pas cette personne."], ttl: 12000, btn: { label: "Enregistrer ce visage", on: () => faceEnrolFromCamera() } });
  }
}
/* Lecture ponctuelle sur demande : deux lectures rapprochées, résultat gardé pour la prochaine image envoyée à l'IA */
async function refreshFaces(force) {
  if (!F || !cam.stream || !facesOn()) return;
  if (!force && Date.now() - faceCache.t < 1200) return;
  try {
    if (!F.ready()) await Promise.race([F.load(toast), new Promise((_, no) => setTimeout(() => no(new Error("délai dépassé")), 15000))]);
    const was = F.scanning(); if (was) F.scanStop();
    try { const r = await F.identify(video); if (r) { faceCache = { t: Date.now(), r }; drawFx(r); } }
    finally { if (was) faceSync(); }
  } catch { /* sans reconnaissance : l'analyse se fait sans les noms */ }
}
/* Texte ajouté à la question envoyée à l'IA : seulement les noms que l'appareil a reconnus lui-même */
function faceNote() {
  const fc = faceCache;
  if (!F || !cam.stream || !fc.r || Date.now() - fc.t > 5000) return "";
  const seen = fc.r.faces.filter(f => f.person && f.confirmed);
  if (!seen.length) return "";
  const where = f => { const c = (f.box.x + f.box.w / 2) / fc.r.vw; return c < .38 ? "à gauche" : c > .62 ? "à droite" : "au centre"; };
  return "\n[Reconnaissance faite par l'appareil, pas par toi : " + seen.map(f => F.spoken(f.person) + (f.person.relation ? " (" + f.person.relation + ")" : "") + " " + where(f)).join(" ; ") + ". " + (snapBlurred ? "Leurs visages sont floutés dans l'image par confidentialité. " : "") + "N'essaie jamais d'identifier quelqu'un d'après son visage.]";
}
async function whoReport() {
  if (!F) return { text: "La reconnaissance de visages n'est pas disponible." };
  if (M.effects().noMemory) return { text: "Mode confidentiel : je ne reconnais personne." };
  if (!F.count()) return { text: "Ma base de visages est vide.", empty: true };
  if (!(await camOpen())) return { text: "La caméra n'est pas accessible." };
  await new Promise(r => setTimeout(r, video.videoWidth ? 300 : 1000));
  await refreshFaces(true);
  const r = faceCache.r;
  if (!r || Date.now() - faceCache.t > 8000) return { text: "Je n'ai pas réussi à analyser les visages pour le moment." };
  const people = r.people || [], n = r.faces.length;
  let text;
  if (people.length) {
    text = "Je reconnais " + people.map(p => F.spoken(p) + (p.relation ? " (" + p.relation + ")" : "")).join(" et ") + ".";
    if (r.unknown) text += " Il y a aussi " + r.unknown + " visage" + (r.unknown > 1 ? "s" : "") + " que je ne connais pas.";
  } else if (n) text = r.faces.some(f => f.usable) ? "Je vois " + (n > 1 ? n + " visages" : "un visage") + " mais je ne reconnais personne dans ta base." : "Je vois un visage mais il est flou ou trop loin : rapproche-toi et tiens l'image stable.";
  else text = "Je ne vois aucun visage.";
  return { text, people };
}
async function whoNow() {
  H.setState("see");
  const r = await whoReport();
  H.setState("idle");
  if (r.empty) { say(r.text + " Ajoute des personnes dans l'onglet Visages."); setTimeout(() => openSheet("faces"), 1200); return; }
  for (const p of r.people || []) announce(p, { quiet: true });
  say(r.text, r.people && r.people.length ? "joie" : undefined);
}
T.hooks.whoOn = () => !!F && F.count() > 0 && fset().faceOn !== false;
T.hooks.who = async a => {
  if (M.effects().noMemory) return "Mode confidentiel : je ne reconnais personne.";
  if (a && a.name) {
    const words = M.norm(a.name).split(" ").filter(Boolean);
    const hits = F.list().filter(p => { const hay = M.norm([p.prenom, p.nom, p.postnom].join(" ")); return words.length && words.every(w => hay.includes(w)); }).slice(0, 3);
    if (!hits.length) return "Aucune personne enregistrée ne correspond à « " + a.name + " ».";
    hits.forEach(p => faceCard(p, "FICHE"));
    return hits.map(p => F.fullName(p) + (p.relation ? " — " + p.relation : "") + (p.tel ? " — téléphone " + p.tel : "") + (p.notes ? " — " + p.notes : "")).join("\n");
  }
  const r = await whoReport();
  for (const p of r.people || []) announce(p, { quiet: true });
  return r.text;
};
M.extras.push(({ tools }) => tools && facesOn() ? "Une base de visages privée existe sur le téléphone : pour savoir qui est devant la caméra, ou pour les informations d'une personne enregistrée, utilise l'outil who. N'identifie jamais quelqu'un d'après son visage toi-même." : "");

/* Phrases comprises sur place : « qui est-ce ? », « enregistre ce visage », « ouvre la base de visages » */
function faceCommand(q) {
  if (!F) return null;
  const n = M.norm(q);
  if (/\b(ouvre|montre|affiche|liste|va dans)\b.*\b(base de visages|visages enregistres|mes visages|les visages|personnes enregistrees)\b/.test(n)) return () => { say("Voici ta base de visages."); openSheet("faces"); };
  if (/\b(enregistre|enregistrer|ajoute|ajouter|memorise|memoriser|sauvegarde)\b.{0,25}\b(ce visage|son visage|le visage|cette personne|sa tete)\b/.test(n)) return () => { unlockVoice(); faceEnrolFromCamera(); };
  if (/\b(qui est ce|qui c est|c est qui|qui est (cette personne|devant|derriere|a cote|la devant)|qui se trouve devant|tu (me |le |la |les )?reconnais|reconnais (moi|le|la|les|cette personne|ces personnes)|identifie (cette personne|les personnes))\b/.test(n)) return () => { unlockVoice(); wake(); whoNow(); };
  return faceLookup(n);
}
/* « Donne-moi les infos d'Alice », « quel est le numéro de Brigitte », « qui est Alice » : la fiche est lue sur place, sans rien envoyer à l'IA */
const FSTOP = new Set("donne dis montre affiche moi les le la l de d du sur mon ma mes un une quel quelle est que sais tu parle qui c mnelia mnlia s il te plait stp peux pouvez vous me qu ce info infos information informations fiche contact adresse details detail numero telephone tel".split(" "));
function faceLookup(n) {
  if (!F.count() || !/\b(qui est|c est qui|infos?|informations?|fiche|numero|telephone|tel|contact|adresse|details?|que sais tu|parle moi)\b/.test(n)) return null;
  const left = n.split(" ").filter(w => w && !FSTOP.has(w));
  if (!left.length) return null;
  const p = F.list().find(x => { const names = M.norm([x.prenom, x.nom, x.postnom].join(" ")).split(" "); return left.every(w => names.includes(w)); });
  return p ? () => {
    faceCard(p, "FICHE");
    say(F.spoken(p) + (p.relation ? ", " + p.relation : "") + "." + (p.tel ? " Téléphone : " + p.tel + "." : "") + (p.notes ? " " + p.notes : ""));
  } : null;
}

/* Onglet Visages : fiches des personnes */
let pending = [], editing = null;
const FACE_HINT = "Une photo nette, de face, avec un seul visage. Ajoute 2 ou 3 photos différentes pour mieux la reconnaître.";
function renderPending() {
  $("fPhotos").replaceChildren(...pending.map((p, i) => {
    const x = el("button", { type: "button", textContent: "×" }); x.setAttribute("aria-label", "Retirer cette photo");
    x.onclick = () => { pending.splice(i, 1); renderPending(); };
    return el("div", { className: "ph" }, el("img", { src: p.thumb, alt: "" }), x);
  }));
}
function resetFaceForm() {
  editing = null; pending = []; $("faceForm").reset(); $("fId").value = "";
  $("faceSummary").textContent = "Ajouter une personne"; $("fMsg").textContent = FACE_HINT; renderPending();
}
function editFace(p) {
  resetFaceForm(); editing = p; $("fId").value = p.id;
  $("fNom").value = p.nom; $("fPostnom").value = p.postnom; $("fPrenom").value = p.prenom; $("fRel").value = p.relation; $("fTel").value = p.tel; $("fNotes").value = p.notes;
  pending = p.photos.map((t, i) => ({ thumb: t, descriptor: p.descriptors[i] })); renderPending();
  $("faceSummary").textContent = "Modifier « " + F.fullName(p) + " »"; $("faceNew").open = true; $("fNom").focus();
}
/* Ajoute une photo analysée à la fiche en cours ; renvoie un avertissement éventuel */
function addPending(face) {
  let note = "";
  const m = F.match(face.descriptor);
  if (m && m.person && (!editing || m.person.id !== editing.id)) note = "Attention : ce visage ressemble à « " + F.fullName(m.person) + " », déjà enregistré(e).";
  else if (pending.length && Math.min(...pending.map(p => F.dist(p.descriptor, face.descriptor))) > .7) note = "Attention : cette photo ne ressemble pas aux autres. Une fiche, une seule personne.";
  pending.push({ thumb: face.thumb, descriptor: face.descriptor }); renderPending();
  return note;
}
function renderFaces() {
  if (!F) return;
  const l = F.list();
  $("faceList").replaceChildren(...(l.length ? l.map(p => {
    const ed = el("button", { type: "button", textContent: "Modifier" }), del = el("button", { type: "button", className: "danger", textContent: "Supprimer" });
    ed.onclick = () => editFace(p);
    del.onclick = async () => { if (confirm("Supprimer " + F.fullName(p) + " et ses photos de ce téléphone ?")) { await F.remove(p.id); toast("Supprimé."); } };
    return el("li", {}, el("div", { className: "top" }, el("div", { className: "fl" }, el("img", { className: "fthumb", src: p.photos[0], alt: "" }), el("span", { className: "name", textContent: F.fullName(p) }))),
      p.relation || p.tel || p.notes ? el("div", { className: "desc", textContent: [p.relation, p.tel, p.notes].filter(Boolean).join(" · ") }) : null,
      el("div", { className: "acts" }, el("span", { className: "badge", textContent: p.photos.length + " photo" + (p.photos.length > 1 ? "s" : "") }), ed, del));
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Aucune personne enregistrée. Ajoute-en une ci-dessus, ou ouvre la caméra et touche « Enregistrer ce visage »." }))]));
  $("faceInfo").textContent = F.broken() ? "Le stockage du navigateur est indisponible : impossible de garder des visages." : l.length + " personne" + (l.length > 1 ? "s" : "") + " enregistrée" + (l.length > 1 ? "s" : "") + " sur ce téléphone. Rien n'est envoyé sur internet.";
  $("faceClear").hidden = !l.length;
}
/* Capture le visage de la caméra et l'ajoute à la fiche en cours (ouverte si besoin) */
async function faceEnrolFromCamera() {
  if (!F) return;
  if (!(await camOpen())) return;
  await new Promise(r => setTimeout(r, video.videoWidth ? 200 : 900));
  toast("Je regarde le visage… reste de face, bien éclairé.");
  let r;
  try { await F.load(toast); r = await F.enrol(video); } catch (e) { faceFail(e); return; }
  if (!r.ok) { toast(F.why(r.why)); return; }
  if (!$("faceNew").open) resetFaceForm();
  $("faceNew").open = true;
  const note = addPending(r.face);
  $("fMsg").textContent = "Visage capturé. " + note;
  openSheet("faces");
  say("Visage capturé. Ajoute son nom, puis enregistre.");
}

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
      { system: M.sentinelSystem(M.effects().watchPrompt), maxTokens: 220, mcp: false, tools: null })).trim();
    if (/^RAS\b/i.test(txt)) W.lastText = "RAS";
    else if (M.norm(txt) !== M.norm(W.lastText)) { W.lastText = txt; H.glitch(); H.emotion("souci", .9, 6000); say(txt, "souci"); M.alert("Sentinelle MNLIA : " + txt, img); }
  } catch (e) {
    if (e.code === "bad_key" || e.code === "no_key") { watchStop(true); say(errorCopy(e)); }
    else if (e.code === "rate") { W.lastAI = Date.now() + 45000; toast("Limite Groq atteinte : la surveillance ralentit un moment."); }
  }
  finally { W.busy = false; }
}

/* ---------- Double tap : ouvre ou ferme la caméra ---------- */
let lastTap = 0, lx = 0, ly = 0;
app.addEventListener("pointerup", e => {
  if (e.target.closest("button,input,select,textarea,label,summary,a,#sheet,#cam,form,.pn,#plc")) return;
  const t = e.timeStamp;   /* l'heure réelle du toucher : fiable même si l'écran rame */
  if (t - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 40) { lastTap = 0; toggleCam(); }
  else { lastTap = t; lx = e.clientX; ly = e.clientY; }
});
["gesturestart", "dblclick"].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));

/* ---------- Micro : Whisper de Groq (sans bip) ou reconnaissance du navigateur, et mains libres ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const WAKE_RE = /\b(?:m[eé]?n[eé]l[iy]a|mn[eé]lia|n[eé]l[iy]a|m[eé]l[iy]a|manelia|menelia|mnlia|mnelia)\b[\s,.:;!?-]*/i;
const sheetOpen = () => !$("sheet").hidden;
const whisperOn = () => { const s = M.settings.get().stt; return !!E && E.supported() && !whisperBroken && (s === "groq" || (s === "auto")); };
let whisperBroken = false, hf = false, setHandsFree = on => { if (on) toast("Mains libres : le micro n'est pas disponible sur ce navigateur."); };
const micBtn = $("mic");
if (SR || (E && E.supported())) micBtn.hidden = false;

/* Un texte reconnu : filtre du mot d'éveil, puis envoi comme un message écrit */
function heard(text) {
  let t = text.trim(); if (!t) return;
  if (hf && M.settings.get().wake) {
    const open = Date.now() - lastSpoke < 25000;   /* la conversation reste ouverte quelques secondes après sa réponse */
    if (!open && !WAKE_RE.test(t)) return;
    t = t.replace(WAKE_RE, "").trim() || "Mnélia";
  }
  unlockVoice(); wake(); input.value = ""; H.show(text, "you"); handle(t);
}
/* Whisper */
let whisperOnce = false;
function whisperStart(once) {
  whisperOnce = once;
  E.start({
    once, lang: "fr",
    shouldPause: () => H.speaking || thinking || document.hidden || sheetOpen(),
    onState: s => {
      micBtn.setAttribute("aria-pressed", String(s !== "off" && (once || s === "hear" || s === "send")));
      if (s === "hear") H.setState("listen"); else if (s === "send") H.status("Je transcris…"); else if (H.state === "listen") H.setState("idle");
    },
    onText: heard,
    onError: e => {
      if (e.code === "bad_key") { toast("Clé Groq refusée : le micro Whisper est coupé."); whisperBroken = true; E.stop(); }
      else if (e.code === "rate") toast("Limite Groq atteinte pour le micro : réessaie dans un instant.");
      else { toast("Whisper indisponible (" + (e.detail ? String(e.detail).slice(0, 70) : e.code || "réseau") + ") : micro du navigateur."); whisperBroken = true; E.stop(); if (hf && SR) srSchedule(600); }
    }
  }).catch(e => { toast(e && e.name === "NotAllowedError" ? "Micro refusé : autorise-le dans les réglages du navigateur." : "Micro indisponible."); E.stop(); hf = false; });
}
/* Reconnaissance du navigateur */
let rec = null, listening = false, hfTimer = 0, gotSpeech = false;
function srStart(auto) {
  if (listening || !SR) return;
  /* En mains libres on n'écrase jamais ce que l'utilisateur est en train de taper */
  if (auto && (input.value.trim() || document.activeElement === input)) return srSchedule(1200);
  input.value = ""; gotSpeech = false;
  rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = true; rec.continuous = false;
  rec.onstart = () => { listening = true; micBtn.setAttribute("aria-pressed", "true"); H.setState("listen"); };
  rec.onresult = e => { gotSpeech = true; let t = ""; for (const r of e.results) t += r[0].transcript; input.value = t; H.show(t, "you"); };
  rec.onerror = e => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { hf = false; micBtn.hidden = true; H.show("Micro refusé. Tu peux écrire à MNLIA."); }
  };
  rec.onend = () => {
    listening = false; micBtn.setAttribute("aria-pressed", "false");
    if (H.state === "listen") H.setState("idle");
    const t = input.value.trim();
    if (t) { input.value = ""; heard(t); }
    srSchedule(gotSpeech ? 900 : 1500);
  };
  try { rec.start(); } catch { srSchedule(2000); }
}
/* En mains libres : on se remet à l'écoute dès que MNLIA a fini de parler et de réfléchir */
function srSchedule(ms) {
  clearTimeout(hfTimer);
  if (!hf || whisperOn()) return;
  hfTimer = setTimeout(() => {
    if (!hf) return;
    if (listening || thinking || H.speaking || document.hidden || sheetOpen() || H.state !== "idle") return srSchedule(700);
    srStart(true);
  }, ms);
}
micBtn.onclick = () => {
  unlockVoice(); wake();
  if (E && E.active) { E.stop(); return; }
  if (listening) { if (rec) rec.stop(); return; }
  H.stopSpeech();
  if (whisperOn()) whisperStart(true); else srStart();
};
setHandsFree = on => {
  if (on === hf) return;
  hf = on;
  if (on) {
    toast("Mains libres : parle quand tu veux" + (M.settings.get().wake ? ", en disant « Mnélia »." : "."));
    if (whisperOn()) whisperStart(false); else srSchedule(600);
  } else {
    clearTimeout(hfTimer);
    if (E && E.active) E.stop();
    if (listening && rec) { try { rec.abort(); } catch {} }
  }
};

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
  addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  });
}
/* Mise à jour forcée : on oublie la copie gardée en mémoire (pas les réglages) et on recharge */
async function forceUpdate() {
  toast("Mise à jour…");
  try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); } catch {}
  try { const ks = await caches.keys(); await Promise.all(ks.filter(k => !k.startsWith("mnlia-vendor")).map(k => caches.delete(k))); } catch {}   /* le moteur de visages (8 Mo) reste en mémoire */
  location.reload();
}

/* ---------- Réglages ---------- */
function openSheet(tab) { $("sheet").hidden = false; selectTab(tab || "brain"); }
function closeSheet() { $("sheet").hidden = true; }
function selectTab(t) {
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
  document.querySelectorAll(".sheetBody>section").forEach(s => { s.hidden = s.id !== "tab-" + t; });
  if (t === "system") renderReminders();
  if (t === "screens") renderScreens();
  if (t === "faces") renderFaces();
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
const bindText = (id, key, after) => { const n = $(id); n.value = M.settings.get()[key] || ""; n.onchange = e => { M.settings.set({ [key]: e.target.value.trim() }); if (after) after(e.target.value.trim()); }; };
const bindSel = (id, key, after) => { const n = $(id); n.value = M.settings.get()[key]; n.onchange = e => { M.settings.set({ [key]: e.target.value }); if (after) after(e.target.value); }; };
const bindChk = (id, key, after) => { const n = $(id); n.checked = M.settings.get()[key] !== false; n.onchange = e => { M.settings.set({ [key]: e.target.checked }); if (after) after(e.target.checked); }; };
{
  const st = M.settings.get();
  $("groqKey").value = st.groqKey || "";
  $("groqKey").onchange = e => {
    const v = e.target.value.trim(); M.settings.set({ groqKey: v }); whisperBroken = false; if (V) V.reset();
    if (/^gsk_/.test(v)) { toast("Clé enregistrée sur cet appareil."); refreshModels(true); } else if (v) toast("Une clé Groq commence par gsk_.");
  };
  $("model").onchange = e => M.settings.set({ model: e.target.value });
  $("visionModel").onchange = e => M.settings.set({ visionModel: e.target.value });
  $("modelsRefresh").onclick = () => refreshModels(true);
  bindSel("effort", "effort");
  bindChk("webSearch", "webSearch");
  bindChk("emotions", "emotions");
  bindText("city", "city", () => M.settings.set({ lastPos: null }));
  fillModels();
  if (M.hasKey() && M.models.stale()) refreshModels(false);
}

/* Voix */
function fillVoices(list) {
  const sel = $("elVoice"), cur = M.settings.get().elVoice || V.EL_VOICES[0].id;
  sel.replaceChildren(...list.map(v => new Option(v.name, v.id)));
  if (![...sel.options].some(o => o.value === cur)) sel.prepend(new Option((V.EL_VOICES.find(v => v.id === cur) || { name: "Voix choisie" }).name, cur));
  sel.value = cur;
}
function voiceInfo() {
  const e = V.route("fr"), g = V.route("en");
  $("voiceInfo").textContent = "Français : " + V.describe("fr") + ". Anglais : " + V.describe("en") + ".";
}
{
  fillVoices(V.EL_VOICES);
  V.GROQ_VOICES.forEach(v => $("groqVoice").append(new Option(v, v)));
  $("elKey").value = M.settings.get().elKey || "";
  $("elKey").onchange = e => { M.settings.set({ elKey: e.target.value.trim() }); V.reset(); voiceInfo(); if (e.target.value.trim()) { toast("Clé ElevenLabs enregistrée sur cet appareil."); loadElVoices(false); } };
  $("elVoice").onchange = e => M.settings.set({ elVoice: e.target.value });
  bindSel("elModel", "elModel");
  bindSel("groqVoice", "groqVoice");
  $("groqTts").checked = M.settings.get().groqTts !== false; $("groqTts").onchange = e => { M.settings.set({ groqTts: e.target.checked }); V.reset(); voiceInfo(); };
  $("ttsFx").checked = !!M.settings.get().ttsFx; $("ttsFx").onchange = e => M.settings.set({ ttsFx: e.target.checked });
  $("ttsBrowser").checked = M.settings.get().ttsEngine === "browser"; $("ttsBrowser").onchange = e => { M.settings.set({ ttsEngine: e.target.checked ? "browser" : "auto" }); voiceInfo(); };
  $("voice").onchange = e => H.voice.set(e.target.value);
  $("rate").onchange = e => H.voice.rate(+e.target.value);
  bindSel("stt", "stt", () => { whisperBroken = false; });
  $("wakeWord").checked = !!M.settings.get().wake; $("wakeWord").onchange = e => M.settings.set({ wake: e.target.checked });
  const speakTest = (text, o) => { unlockVoice(); wake(); H.stopSpeech(); H.enqueue(text, o); };
  $("test").onclick = () => speakTest("Voici ma voix. Est-ce qu'elle te plaît ?", {});
  $("elTest").onclick = () => { if (!M.settings.get().elKey) return toast("Colle d'abord ta clé ElevenLabs."); V.reset(); speakTest("Bonjour, je suis Mnélia. Voici ma voix en français.", { engine: "eleven", emo: "joie" }); };
  $("gqTest").onclick = () => { if (!M.hasKey()) return toast("Entre d'abord ta clé Groq."); V.reset(); speakTest("Hello, I am Mnelia. This is my English voice.", { engine: "groq", lang: "en", emo: "joie" }); };
  async function loadElVoices(announce) {
    try { const l = await V.listEleven(); if (l.length) { fillVoices(l); if (announce) toast(l.length + " voix trouvées."); } }
    catch (e) { if (announce) toast(e.code === "el_key" ? "Clé ElevenLabs refusée." : "Impossible de charger les voix."); }
  }
  $("elVoices").onclick = () => { if (!M.settings.get().elKey) return toast("Colle d'abord ta clé ElevenLabs."); loadElVoices(true); };
  M.on(voiceInfo); voiceInfo();
}

/* Écrans (widgets) */
const SC_ARG = { weather: ["Ville (facultatif)", "Ex. : Kinshasa"], clock: ["Ville (facultatif)", "Ex. : New York"], wiki: ["Sujet", "Ex. : Patrice Lumumba"], search: ["Recherche (facultatif)", "Ex. : actualités du Congo"], note: ["Texte (facultatif)", ""], list: ["Éléments séparés par des virgules (facultatif)", "Ex. : pain, lait, œufs"], text: ["Texte à afficher", ""], timer: ["Minutes", "Ex. : 10"] };
function syncScArg() {
  const a = SC_ARG[$("scKind").value];
  $("scQ").hidden = !a;
  if (a) { $("scQ").firstChild.textContent = a[0] + " "; $("scQin").placeholder = a[1]; }
}
function renderScreens() {
  if (!P) return;
  const l = P.list();
  $("scList").replaceChildren(...(l.length ? l.map(x => {
    const del = el("button", { type: "button", className: "danger", textContent: "Fermer" });
    del.onclick = () => P.removeById(x.id);
    return el("li", {}, el("div", { className: "top" }, el("span", { className: "name", textContent: x.title })), el("div", { className: "acts" }, el("span", { className: "badge", textContent: x.zone || "au milieu" }), el("span", { className: "badge", textContent: x.size === "s" ? "petit" : x.size === "m" ? "moyen" : "grand" }), del));
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Aucun écran ouvert. Ajoutes-en un ci-dessus, ou demande-le à voix haute." }))]));
}
if (P) {
  P.kinds().forEach(k => $("scKind").append(new Option(k.label, k.id)));
  P.zones().forEach(z => $("scWhere").append(new Option(z.label.replace(/^./, c => c.toUpperCase()), z.id)));
  $("scKind").onchange = syncScArg; syncScArg();
  $("scAdd").onclick = () => {
    const r = P.addFromUI($("scKind").value, $("scWhere").value, $("scQin").value);
    if (r === "query") return toast("Indique le sujet à chercher.");
    if (r === "text") return toast("Écris le texte à afficher.");
    if (r === "max") return toast("Trop d'écrans : ferme-en un d'abord.");
    $("scQin").value = "";
    if (r === "here") { closeSheet(); toast("Touche l'endroit où tu veux l'écran."); } else { closeSheet(); if (r === "dup") toast("Cet écran existe déjà : je l'ai amené devant."); }
  };
  $("scClear").onclick = () => { P.closeAll(); };
  $("scrBtn").onclick = () => openSheet("screens");
  P.onChange(() => { if (!$("sheet").hidden && !$("tab-screens").hidden) renderScreens(); });
  P.hooks.say = (t, e) => say(t, e);
  P.hooks.toast = toast;
  P.hooks.build = BUILD;
  P.hooks.alarm = txt => {
    card({ title: "MINUTEUR", big: "", lines: [txt], ttl: 15000 }); notify("MNLIA", txt);
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); } catch {}
    H.glitch(); say(txt, "joie");
  };
  P.hooks.toggleProtocol = id => {
    const pr = M.protocols.list().find(x => x.id === id); if (!pr) return;
    unlockVoice();
    if (pr.fx && pr.fx.once) { wake(); activate(pr); return; }
    if (M.protocols.isActive(id)) deactivate(pr, { quiet: true }); else activate(pr, { quiet: true });
  };
  T.hooks.screen = a => P.tool(a);
} else $("scrBtn").hidden = true;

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
    const fx = p.fx || {}, sc = p.schedule || {};
    const badges = [fx.watch && "caméra", fx.look && "caméra", fx.noRed && "sans rouge", fx.silent && "silencieux", fx.handsfree && "mains libres", fx.dim && "tamisé", fx.tint && "teinte " + fx.tint, fx.lang && "voix " + fx.lang, fx.sos && "position", fx.noMemory && "sans mémoire", fx.panels && "écrans", fx.ask && "action", (sc.on || sc.off) && "horaire " + (sc.on || "…") + "–" + (sc.off || "…"), p.notify && "alertes"]
      .filter((x, i, a) => x && a.indexOf(x) === i).map(x => el("span", { className: "badge", textContent: x }));
    const edit = el("button", { type: "button", textContent: "Modifier" });
    edit.onclick = () => {
      $("pId").value = p.id; $("pName").value = p.name; $("pDesc").value = p.desc || ""; $("pPrompt").value = p.prompt || ""; $("pSay").value = p.say || "";
      $("pAliases").value = (p.aliases || []).join(", "); $("pTint").value = fx.tint || ""; $("pOn").value = sc.on || ""; $("pOff").value = sc.off || "";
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
  /* On part des effets existants pour ne pas perdre ceux que le formulaire ne montre pas (langue, lecture caméra, SOS, action…) */
  const fx = { ...((old && old.fx) || {}) };
  const flag = (key, on) => { if (on) fx[key] = true; else delete fx[key]; };
  flag("watch", $("pWatch").checked); if (fx.watch) fx.every = fx.every || 15; else { delete fx.every; delete fx.watchPrompt; }
  flag("noRed", $("pNoRed").checked); flag("silent", $("pSilent").checked); flag("dim", $("pDim").checked); flag("handsfree", $("pHands").checked);
  if ($("pTint").value) fx.tint = $("pTint").value; else delete fx.tint;
  const aliases = $("pAliases").value.split(",").map(x => x.trim()).filter(Boolean);
  const schedule = $("pOn").value || $("pOff").value ? { on: $("pOn").value, off: $("pOff").value } : null;
  delete schedState[id];
  M.protocols.save({ id, name: $("pName").value.trim(), desc: $("pDesc").value.trim(), prompt: $("pPrompt").value.trim(), say: $("pSay").value.trim(), fx, notify: $("pNotify").checked, aliases, schedule });
  resetProtoForm(); toast("Protocole enregistré.");
};
$("pCancel").onclick = resetProtoForm;

/* Mémoire */
const KIND = { profil: "profil", preference: "goût", personne: "proche", lecon: "leçon" };
function renderMemory() {
  const items = M.memory.list().slice().reverse();
  $("memList").replaceChildren(...(items.length ? items.map(m => {
    const del = el("button", { type: "button", textContent: "Oublier", className: "danger" });
    del.onclick = () => M.memory.remove(m.id);
    return el("li", {}, el("div", { className: "desc", textContent: m.text, style: "color:var(--fg);font-size:14px" }), el("div", { className: "acts" }, el("span", { className: "badge", textContent: new Date(m.t).toLocaleDateString("fr-FR") }), KIND[m.kind] ? el("span", { className: "badge", textContent: KIND[m.kind] }) : null, del));
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Rien pour l'instant. Dis « retiens que… » à MNLIA, ou parle-lui de toi : elle retient seule ce qui compte." }))]));
}
$("memForm").onsubmit = e => { e.preventDefault(); if (M.memory.add($("memIn").value, "fait")) toast("C'est noté."); $("memIn").value = ""; };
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

/* Système : clés facultatives, tests, rappels, sauvegarde */
function renderReminders() {
  const list = T.reminders.list();
  $("remList").replaceChildren(...(list.length ? list.map(r => {
    const del = el("button", { type: "button", className: "danger", textContent: "Annuler" });
    del.onclick = () => { T.reminders.remove(r.id); renderReminders(); };
    return el("li", {}, el("div", { className: "desc", textContent: r.text, style: "color:var(--fg);font-size:14px" }), el("div", { className: "acts" }, el("span", { className: "badge", textContent: new Date(r.at).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" }) }), del));
  }) : [el("li", {}, el("div", { className: "desc", textContent: "Aucun rappel. Dis par exemple : « rappelle-moi dans dix minutes de sortir le riz »." }))]));
}
const diag = t => { $("diag").textContent = t; };
const ms = t0 => Math.round(performance.now() - t0) + " ms";
{
  $("verInfo").textContent = "Version " + BUILD + " de MNLIA.";
  $("upd").onclick = forceUpdate;
  bindText("tavilyKey", "tavilyKey", () => T.reset());
  $("eco").checked = !!M.settings.get().eco; H.flags.eco = !!M.settings.get().eco;
  $("eco").onchange = e => { M.settings.set({ eco: e.target.checked }); H.flags.eco = e.target.checked; };
  $("dBrain").onclick = async () => {
    if (!M.hasKey()) return diag("Pas de clé Groq : colle-la dans l'onglet Cerveau.");
    diag("Test du cerveau…"); const t0 = performance.now(), model = M.settings.get().model;
    try { const r = await M.complete(model, [{ role: "user", content: "Réponds exactement : OK" }], { maxTokens: 40 }); diag("Cerveau : OK avec " + model + " en " + ms(t0) + ".\nRéponse : " + (r || "(vide)") + (quota.text ? "\n" + quota.text : "")); }
    catch (e) { diag("Cerveau : échec (" + (e.code || e.message) + ")" + (e.detail ? "\n" + e.detail : "") + "\n" + errorCopy(e)); }
  };
  $("dSearch").onclick = async () => {
    diag("Test de la recherche…\n"); let out = "";
    for (const eng of ["tavily", "groq"]) {
      const t0 = performance.now();
      try { const r = await T.webSearch({ q: "Quelle est la capitale de la République démocratique du Congo ?" }, { only: eng }); out += eng + " : OK en " + ms(t0) + "\n" + r.slice(0, 160).replace(/\n/g, " ") + "…\n\n"; }
      catch (e) { out += eng + " : indisponible (" + String(e.message).slice(0, 140) + ")\n\n"; }
      diag(out);
    }
    try { await T.wiki({ q: "République démocratique du Congo" }); out += "Wikipédia : OK"; } catch (e) { out += "Wikipédia : indisponible (" + e.message + ")"; }
    diag(out); T.reset();
  };
  $("dVoice").onclick = () => {
    const f = V.describe("fr"), en = V.describe("en");
    diag("Voix française : " + f + "\nVoix anglaise : " + en + "\nÉcoute en cours : si tu n'entends rien, vérifie le volume et la clé dans l'onglet Voix.");
    unlockVoice(); wake(); H.stopSpeech(); V.reset(); H.enqueue("Test de la voix. Un, deux, trois.", {});
  };
  $("dMic").onclick = async () => {
    if (!E || !E.supported()) return diag("Le micro Whisper demande une clé Groq et un navigateur récent.");
    diag("Parle maintenant : je transcris la première phrase…");
    let done = false; const t0 = performance.now();
    setTimeout(() => { if (!done) { done = true; E.stop(); diag("Je n'ai rien entendu en 12 secondes."); } }, 12000);
    try { await E.start({ once: true, lang: "fr", onText: t => { done = true; diag("J'ai entendu : « " + t + " »\nEn " + ms(t0) + " (parole comprise)."); }, onError: e => { done = true; E.stop(); diag("Whisper : échec (" + (e.code || "?") + ")" + (e.detail ? "\n" + e.detail : "")); } }); }
    catch (e) { done = true; diag(e && e.name === "NotAllowedError" ? "Micro refusé : autorise-le dans les réglages du navigateur." : "Micro indisponible."); }
  };
  const KEYS = ["groqKey", "elKey", "tavilyKey"];
  $("bkOut").onclick = async () => {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^(mnlia\.|nova-)/.test(k) && k !== "mnlia.models") o[k] = localStorage.getItem(k); }
    if (!$("bkKeys").checked && o["mnlia.settings"]) { try { const s = JSON.parse(o["mnlia.settings"]); KEYS.forEach(k => delete s[k]); o["mnlia.settings"] = JSON.stringify(s); } catch {} }
    if (F && $("bkFaces").checked) { await F.init(); if (F.count()) o["mnlia.faces"] = JSON.stringify(F.exportAll()); }
    const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ mnlia: 3, saved: new Date().toISOString(), data: o }, null, 1)], { type: "application/json" })), download: "mnlia-sauvegarde-" + new Date().toISOString().slice(0, 10) + ".json" });
    document.body.append(a); a.click(); a.remove(); toast("Sauvegarde exportée.");
  };
  $("bkIn").onclick = () => $("bkFile").click();
  $("bkFile").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text()), d = j.data || j; let n = 0;
      const mine = (() => { try { return JSON.parse(localStorage.getItem("mnlia.settings") || "{}"); } catch { return {}; } })();
      for (const [k, v] of Object.entries(d)) {
        if (!/^(mnlia\.|nova-)/.test(k) || typeof v !== "string") continue;
        if (k === "mnlia.faces") { if (F) { try { n += await F.importAll(JSON.parse(v)); } catch {} } continue; }
        let val = v;
        if (k === "mnlia.settings") { try { const s = JSON.parse(v); KEYS.forEach(x => { if (!s[x] && mine[x]) s[x] = mine[x]; }); val = JSON.stringify(s); } catch {} }
        localStorage.setItem(k, val); n++;
      }
      toast(n + " éléments restaurés. Rechargement…"); setTimeout(() => location.reload(), 900);
    } catch { toast("Ce fichier n'est pas une sauvegarde MNLIA."); }
    e.target.value = "";
  };
  $("convoClear").onclick = () => { if (confirm("Effacer la conversation en cours et son résumé ? (La mémoire reste.)")) { history.length = 0; M.convo.clear(); toast("Conversation effacée."); } };
}

/* Visages : branchement de l'onglet (après la définition de bindChk) */
if (F) {
  $("camEnrol").onclick = faceEnrolFromCamera;
  bindChk("faceOn", "faceOn"); bindChk("faceSay", "faceSay"); bindChk("faceUnknown", "faceUnknown"); bindChk("faceBlur", "faceBlur");
  $("faceStrict").value = M.settings.get().faceStrict || "normal"; $("faceStrict").onchange = e => M.settings.set({ faceStrict: e.target.value });
  $("fPick").onclick = () => $("fFile").click();
  $("fSnap").onclick = () => { closeSheet(); faceEnrolFromCamera(); };
  $("fFile").onchange = async e => {
    const files = [...e.target.files]; e.target.value = "";
    if (!files.length) return;
    const msgs = []; let added = 0;
    $("fPick").disabled = $("fSnap").disabled = true;
    try {
      await F.load(m => { $("fMsg").textContent = m; });
      for (let i = 0; i < files.length; i++) {
        if (pending.length >= F.limits.maxPhotos) { msgs.push("Maximum " + F.limits.maxPhotos + " photos par personne."); break; }
        $("fMsg").textContent = "Analyse de la photo " + (i + 1) + " sur " + files.length + "…";
        try {
          const r = await F.enrol(await F.toCanvas(files[i]));
          if (r.ok) { const n = addPending(r.face); added++; if (n) msgs.push(n); }
          else msgs.push((files.length > 1 ? "Photo " + (i + 1) + " : " : "") + F.why(r.why));
        } catch { msgs.push("Photo " + (i + 1) + " : image illisible."); }
      }
    } catch { msgs.push("Le moteur de visages n'a pas pu démarrer" + (navigator.onLine === false ? " : connecte-toi une première fois à internet pour le charger." : ".")); }
    $("fPick").disabled = $("fSnap").disabled = false;
    $("fMsg").textContent = (added ? added + " visage" + (added > 1 ? "s" : "") + " ajouté" + (added > 1 ? "s" : "") + ". " : "") + msgs.join(" ");
  };
  $("faceForm").onsubmit = async e => {
    e.preventDefault();
    const info = { nom: $("fNom").value, postnom: $("fPostnom").value, prenom: $("fPrenom").value, relation: $("fRel").value, tel: $("fTel").value, notes: $("fNotes").value };
    if (!info.nom.trim() && !info.prenom.trim() && !info.postnom.trim()) return toast("Indique au moins un nom, un post-nom ou un prénom.");
    if (!pending.length) return toast("Ajoute au moins une photo nette du visage.");
    try {
      const p = await F.save({ ...info, id: editing && editing.id, created: editing && editing.created, photos: pending.map(x => x.thumb), descriptors: pending.map(x => x.descriptor) });
      toast("Enregistré : " + F.fullName(p) + ".");
      resetFaceForm(); $("faceNew").open = false;
    } catch (err) { toast(err.message === "max" ? "Base pleine : supprime une personne d'abord." : "Impossible d'enregistrer : le stockage du navigateur est indisponible."); }
  };
  $("fCancel").onclick = () => { resetFaceForm(); $("faceNew").open = false; };
  $("faceClear").onclick = async () => { if (F.count() && confirm("Effacer tous les visages et leurs informations de ce téléphone ? C'est définitif.")) { await F.clear(); toast("Base de visages effacée."); } };
  F.onChange(() => { renderFaces(); faceSync(); });
  resetFaceForm();
  F.init().then(() => { renderFaces(); faceSync(); });
} else { document.querySelector('.tabs [data-tab="faces"]').hidden = true; $("camEnrol").hidden = true; }

/* ---------- Démarrage ---------- */
selectTab("brain"); renderProtocols(); renderMemory(); renderConnectors(); renderReminders(); applyEffects();
window.__mnlia = { ask, handle, card, wake, greet, activate, history, quiet() { lastSpoke = 0; } };
})();
