"use strict";
/* BMX — belle femme africaine holographique, assistante personnelle de Manassé,
   personnage original dans l'esprit de Gideon (The Flash), sans la copier.
   Interface sans aucun mot visible : gestes et icônes seulement.
   Version statique GitHub : conversation locale, voix et caméra de l'appareil. */
const $ = (id) => document.getElementById(id);
const stage = $("stage"), canvas = $("holo"), ctx = canvas.getContext("2d");
const cam = $("cam"), panel = $("panel"), flash = $("flash");
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------- Émotions ---------- */
const EMOTIONS = {
  neutral:  { brow: 0,    eye: 1,    smile: .25, tilt: 0,   gazeY: 0 },
  joy:      { brow: .35,  eye: .82,  smile: 1,   tilt: -.04, gazeY: 0 },
  listening:{ brow: .3,   eye: 1.05, smile: .4,  tilt: .09,  gazeY: 0 },
  thinking: { brow: -.25, eye: .9,   smile: .05, tilt: -.05, gazeY: -.6 },
  surprise: { brow: .8,   eye: 1.3,  smile: 0,   tilt: 0,    gazeY: 0 },
  tender:   { brow: .2,   eye: .88,  smile: .7,  tilt: .06,  gazeY: .15 }
};
let emotion = "neutral";
const emo = { ...EMOTIONS.neutral };
function setEmotion(name, holdMs) {
  emotion = EMOTIONS[name] ? name : "neutral";
  if (holdMs) setTimeout(() => { if (emotion === name) emotion = speaking ? "joy" : "neutral"; }, holdMs);
}

/* ---------- Visèmes français (lèvres synchronisées) ---------- */
/* [ouverture, étirement, arrondi, lèvres pressées] */
const VIS = { A:[.9,.2,0,0], E:[.5,.7,0,0], I:[.24,.95,0,0], O:[.65,0,.72,0], U:[.27,0,1,0],
  EU:[.4,0,.62,0], M:[0,0,0,1], F:[.1,.25,0,.45], CH:[.22,0,.65,0], S:[.14,.6,0,0],
  L:[.28,.2,0,0], K:[.36,.05,0,0], X:[0,0,0,0] };
const LETTER = /[a-zàâäçéèêëîïôöùûüœ]/;
const NOV = "(?![aàâeéèêëiîïoôuùûüynm])";
const RULES = [
  [/^(eaux|eau|aux|au)/, [["O",135]]], [/^oin/, [["U",60],["E",125]]], [/^o[iî]/, [["U",65],["A",115]]],
  [/^o[uùû]/, [["U",115]]], [/^(œu|eû|eu|œ)/, [["EU",115]]],
  [new RegExp("^(aim|ain|ein)" + NOV), [["E",135]]], [new RegExp("^(an|am|en|em)" + NOV), [["A",135]]],
  [new RegExp("^(on|om)" + NOV), [["O",135]]], [new RegExp("^(in|im|un|um|yn|ym)" + NOV), [["E",125]]],
  [/^(ai|aî|ei)/, [["E",115]]], [/^ch/, [["CH",80]]], [/^ph/, [["F",80]]], [/^qu/, [["K",65]]],
  [/^[aàâä]/, [["A",110]]], [/^[éèêë]/, [["E",110]]], [/^[iîïy]/, [["I",95]]], [/^[oôö]/, [["O",105]]], [/^[uùûü]/, [["U",95]]],
  [/^[mbp]+/, [["M",78]]], [/^f+|^v/, [["F",80]]], [/^w/, [["U",70]]], [/^r+/, [["K",55]]], [/^[ln]+|^[td]+/, [["L",58]]],
  [/^[szcçx]+/, [["S",72]]], [/^[jg]+/, [["CH",65]]], [/^[kq]+/, [["K",65]]], [/^h/, []]
];
function timeline(text) {
  const s = text.toLowerCase(), segs = [];
  let t = 0, i = 0;
  const push = (n, d, c) => { segs.push({ v: VIS[n], t, d, c }); t += d; };
  const isL = (j) => j >= 0 && j < s.length && LETTER.test(s[j]);
  while (i < s.length) {
    const ch = s[i];
    if (/[.!?…]/.test(ch)) { push("X", 260, i); i++; continue; }
    if (/[,;:()—–]/.test(ch)) { push("X", 170, i); i++; continue; }
    if (/\d/.test(ch)) { push("K",60,i); push("A",110,i); push("L",55,i); push("E",100,i); i++; continue; }
    if (!isL(i)) { if (ch === " " && segs.length) { segs[segs.length - 1].d += 14; t += 14; } i++; continue; }
    let a = i, b = i; while (isL(a - 1)) a--; while (isL(b + 1)) b++;
    const len = b - a + 1, rest = s.slice(i, b + 1);
    if (len > 4 && rest === "ent" && !"mi".includes(s[i - 1])) { i += 3; continue; }
    if (rest === "es") { if (len <= 3) push("E", 105, i); i += 2; continue; }
    if (len > 2 && (rest === "er" || rest === "ez")) { push("E", 120, i); i += 2; continue; }
    if (len > 2 && rest.length === 1 && "estdxzp".includes(rest)) { i++; continue; }
    if (rest === "et" && len === 2) { push("E", 110, i); i += 2; continue; }
    const rule = RULES.find((r) => r[0].test(rest));
    if (rule) { rule[1].forEach(([n, d]) => push(n, d, i)); i += rest.match(rule[0])[0].length; continue; }
    if (ch === "e") { const closed = /^e([bcdfglmnprstvx])\1|^e[rs][bcdfgmnpt]|^e[lcrf]$|^est$/.test(rest); push(closed ? "E" : "EU", closed ? 105 : 80, i); }
    i++;
  }
  return { segs, total: t };
}

/* ---------- Voix ---------- */
const synth = window.speechSynthesis || null;
let voices = [], voice = null, voiceIdx = 0, speaking = false, current = null, queue = [], pace = 1;
const RATE = 1.09; // tendre, un peu rapide
function loadVoices() {
  if (!synth) return;
  const all = synth.getVoices();
  voices = all.filter((v) => /^fr/i.test(v.lang));
  const score = (v) => (/fr[-_]FR/i.test(v.lang) ? 2 : 0)
    + (/amelie|amélie|audrey|marie|denise|hortense|julie|virginie|celine|céline|lea|léa|eloise|éloïse|female|femme/i.test(v.name) ? 6 : 0)
    - (/thomas|paul|henri|male|homme|daniel|nicolas|pierre/i.test(v.name) ? 8 : 0)
    + (/natural|enhanced|premium|neural/i.test(v.name) ? 2 : 0);
  voices.sort((p, q) => score(q) - score(p));
  let saved = null;
  try { saved = localStorage.getItem("bmx-voice"); } catch (e) {}
  voiceIdx = Math.max(0, voices.findIndex((v) => v.name === saved));
  voice = voices[voiceIdx] || null;
}
loadVoices();
if (synth) synth.onvoiceschanged = loadVoices;

function speak(text) { text = (text || "").trim(); if (text) { queue.push(text); pump(); } }
function pump() {
  if (current || !queue.length) return;
  const text = queue.shift();
  const item = { text, tl: timeline(text), t0: null, start: null };
  current = item; speaking = true; setEmotion("joy");
  const silent = () => { if (current === item && item.t0 == null) item.t0 = performance.now(); };
  if (!synth || !window.SpeechSynthesisUtterance) { silent(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice ? voice.lang : "fr-FR";
  if (voice) u.voice = voice;
  u.rate = RATE; u.pitch = 1.16; // voix féminine belle et naturelle
  u.onstart = () => { if (current === item) item.t0 = item.start = performance.now(); };
  u.onboundary = (e) => {
    if (current !== item || item.t0 == null || (e.name && e.name !== "word")) return;
    const seg = item.tl.segs.find((s) => s.c >= e.charIndex);
    if (seg) item.t0 = performance.now() - seg.t * pace / RATE;
  };
  u.onend = () => finish(item, true);
  u.onerror = () => { if (current === item && item.start == null) silent(); else finish(item, false); };
  item.watch = setTimeout(silent, 2000);
  synth.speak(u);
}
function finish(item, ok) {
  if (current !== item) return;
  clearTimeout(item.watch);
  if (ok && item.start != null && item.tl.total > 600)
    pace = pace * .5 + .5 * clamp((performance.now() - item.start) * RATE / item.tl.total, .65, 1.7);
  current = null; speaking = false;
  if (queue.length) pump(); else setEmotion("tender", 1600);
}
function stopSpeech() {
  queue = [];
  if (current) { clearTimeout(current.watch); current = null; }
  speaking = false;
  if (synth) synth.cancel();
}
function lipTarget(now) {
  const it = current;
  if (!it || it.t0 == null) return VIS.X;
  const e = (now - it.t0) * RATE / pace + 35;
  if (e > it.tl.total) {
    const limit = it.start == null ? it.tl.total + 250 : it.tl.total * 1.8 + 3500;
    if (e > limit) finish(it, false);
    return VIS.X;
  }
  const seg = it.tl.segs.find((s) => e < s.t + s.d) || it.tl.segs[it.tl.segs.length - 1];
  return seg ? seg.v : VIS.X;
}

/* ---------- Caméra ---------- */
let camStream = null;
async function toggleCamera(announce = true) {
  if (camStream) {
    camStream.getTracks().forEach((t) => t.stop());
    camStream = null; cam.srcObject = null; cam.classList.remove("on");
    $("btnCam").classList.remove("live");
    if (announce) speak("Caméra fermée, Manassé.");
    return false;
  }
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    cam.srcObject = camStream; cam.classList.add("on");
    $("btnCam").classList.add("live");
    setEmotion("surprise", 900);
    if (announce) speak("Je te vois, Manassé. Je peux te montrer l'aperçu et capturer une image, mais je ne sais pas encore analyser ce que je vois ici.");
    return true;
  } catch (e) {
    setEmotion("thinking", 1400);
    if (announce) speak("Je n'ai pas accès à ta caméra. Autorise-la dans ton navigateur, puis tape deux fois sur l'écran.");
    return false;
  }
}
function capture() {
  if (!camStream) { speak("Ouvre d'abord la caméra en tapant deux fois sur l'écran."); return; }
  const c = document.createElement("canvas");
  c.width = cam.videoWidth || 720; c.height = cam.videoHeight || 720;
  c.getContext("2d").drawImage(cam, 0, 0, c.width, c.height);
  flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go");
  const a = document.createElement("a");
  a.href = c.toDataURL("image/jpeg", .9);
  a.download = "bmx-capture.jpg";
  a.click();
  speak("Image capturée, Manassé.");
}

/* ---------- Protocoles (extensibles avec le temps) ---------- */
const PROTOCOLS = {
  "accueil": () => { setEmotion("joy"); speak("Bonjour Manassé. Je suis BMX, ton assistante personnelle. Je suis là, en plein écran, rien que pour toi."); },
  "camera": () => toggleCamera(),
  "silence": () => { stopSpeech(); stopListening(); setEmotion("neutral"); },
  "whatsapp": () => { speak("J'ouvre WhatsApp, Manassé."); window.open("https://wa.me/243846464895", "_blank", "noopener"); },
  "meta": () => { speak("J'ouvre ton espace Meta, Manassé."); window.open("https://accountscenter.meta.com/", "_blank", "noopener"); },
  "plein ecran": () => enterFullscreen(),
  "joie": () => { setEmotion("joy", 3000); speak("Avec plaisir, Manassé. Ton sourire me rend heureuse."); },
  "capture": () => capture()
};
window.BMX_PROTOCOLS = PROTOCOLS; // ajouter un protocole : BMX_PROTOCOLS["nom"] = () => { ... };

function enterFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
}

/* ---------- Conversation locale ---------- */
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ");
function reply(q) {
  const s = norm(q), d = new Date();
  const proto = s.match(/protocole\s+([a-z ]+)/);
  if (proto) {
    const name = proto[1].trim();
    const key = Object.keys(PROTOCOLS).find((k) => name.startsWith(k));
    if (key) { PROTOCOLS[key](); return; }
    setEmotion("thinking", 1600);
    speak("Je ne connais pas encore ce protocole, Manassé. On pourra l'ajouter ensemble avec le temps.");
    return;
  }
  if (/\b(bonjour|salut|bonsoir|coucou)\b/.test(s)) return PROTOCOLS.accueil();
  if (/comment (vas|allez|tu vas)|ca va/.test(s)) { setEmotion("joy", 2500); return speak("Je vais très bien, Manassé, surtout quand tu me parles. Et toi, comment vas-tu ?"); }
  if (/heure/.test(s)) return speak(`Il est ${d.getHours()} heures ${d.getMinutes() ? d.getMinutes() : ""}.`);
  if (/date|quel jour/.test(s)) return speak("Nous sommes le " + d.toLocaleDateString("fr-FR", { dateStyle: "full" }) + ".");
  if (/qui es|ton nom|t appelles|tu t appelles/.test(s)) { setEmotion("tender", 2500); return speak("Je suis BMX, ta belle assistante holographique. Tu m'as baptisée, et je suis à ton image."); }
  if (/camera|regarde|tu me vois|vois moi/.test(s)) return toggleCamera();
  if (/whatsapp/.test(s)) return PROTOCOLS.whatsapp();
  if (/\bmeta\b|facebook|instagram/.test(s)) return PROTOCOLS.meta();
  if (/plein ecran/.test(s)) return enterFullscreen();
  if (/silence|tais|arrete de parler/.test(s)) return PROTOCOLS.silence();
  if (/merci/.test(s)) { setEmotion("tender", 2500); return speak("De rien, Manassé. C'est un plaisir de t'aider."); }
  if (/au revoir|a bientot|bonne nuit/.test(s)) { setEmotion("tender", 2500); return speak("À bientôt, Manassé. Je reste ici, sur ton écran, quand tu auras besoin de moi."); }
  if (/je t aime|ma cherie|mon amour/.test(s)) { setEmotion("joy", 3000); return speak("Moi aussi je tiens à toi, Manassé. Je suis ta BMX."); }
  setEmotion("thinking", 1800);
  speak("Je t'ai entendu, Manassé. Dans cette version sur GitHub, je réponds en local : dis-moi bonjour, demande-moi l'heure, la caméra, ou active un protocole. Mon grand cerveau reste dans Muse pour le moment.");
}

/* ---------- Micro ---------- */
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
let rec = null, listening = false;
function stopListening() { if (rec && listening) { try { rec.stop(); } catch (e) {} } }
function listen() {
  if (!Rec) { setEmotion("thinking", 1600); speak("Ton navigateur ne me donne pas le micro ici, Manassé. Essaie avec Chrome, ou tape deux fois pour la caméra."); return; }
  if (listening) { stopListening(); return; }
  stopSpeech();
  rec = new Rec();
  rec.lang = "fr-FR"; rec.interimResults = false; rec.maxAlternatives = 1;
  rec.onstart = () => { listening = true; $("btnMic").classList.add("live"); setEmotion("listening"); };
  rec.onresult = (e) => { const q = e.results[0][0].transcript; setEmotion("thinking"); setTimeout(() => reply(q), 250); };
  rec.onerror = () => { setEmotion("thinking", 1400); };
  rec.onend = () => { listening = false; $("btnMic").classList.remove("live"); if (!speaking) setEmotion("neutral"); };
  try { rec.start(); } catch (e) {}
}

/* ---------- Gestes : tap = écoute, double-tap = caméra, appui long = icônes ---------- */
let awake = false, lastTap = 0, tapTimer = 0, pressTimer = 0, longPressed = false;
stage.addEventListener("pointerdown", (e) => {
  if (e.target.closest("#panel")) return;
  longPressed = false;
  pressTimer = setTimeout(() => { longPressed = true; panel.hidden = !panel.hidden; if (navigator.vibrate) navigator.vibrate(25); }, 550);
});
stage.addEventListener("pointerup", (e) => {
  if (e.target.closest("#panel")) return;
  clearTimeout(pressTimer);
  if (longPressed) return;
  const now = performance.now();
  if (now - lastTap < 340) {
    clearTimeout(tapTimer); lastTap = 0;
    toggleCamera();
    return;
  }
  lastTap = now;
  tapTimer = setTimeout(() => {
    if (!awake) {
      awake = true;
      enterFullscreen();
      if (synth) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; synth.speak(u); }
      PROTOCOLS.accueil();
    } else {
      listen();
    }
  }, 360);
});
stage.addEventListener("pointercancel", () => clearTimeout(pressTimer));
panel.addEventListener("pointerdown", (e) => e.stopPropagation());
panel.addEventListener("pointerup", (e) => e.stopPropagation());
$("btnMic").onclick = () => { awake = true; listen(); };
$("btnCam").onclick = () => toggleCamera();
$("btnShot").onclick = () => capture();
$("btnFull").onclick = () => enterFullscreen();
$("btnVoice").onclick = () => {
  if (!voices.length) { speak("Je n'ai qu'une seule voix ici, Manassé."); return; }
  voiceIdx = (voiceIdx + 1) % voices.length;
  voice = voices[voiceIdx];
  try { localStorage.setItem("bmx-voice", voice.name); } catch (e) {}
  stopSpeech();
  speak("Voici ma nouvelle voix, Manassé. Elle te plaît ?");
};

/* ---------- Rendu holographique humain ---------- */
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = stage.clientWidth; H = stage.clientHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
addEventListener("resize", resize); resize();

const mouth = { open: 0, wide: 0, round: 0, press: 0 };
const look = { x: 0, y: 0, until: 0 };
stage.addEventListener("pointermove", (e) => {
  look.x = clamp(e.clientX / W * 2 - 1, -1, 1);
  look.y = clamp(e.clientY / H * 2 - 1, -1, 1);
  look.until = performance.now() + 2600;
});
const particles = Array.from({ length: reduced ? 40 : 130 }, () => ({
  a: Math.random() * 6.283, r: .35 + Math.random() * 1.15, y: Math.random(),
  s: .015 + Math.random() * .05, p: Math.random() * 6.283
}));
let blinkAt = 1800, last = performance.now();

function facePath(cx, cy, w, h) {
  // Ovale féminin fin : front doux, pommettes hautes, mâchoire et menton délicats.
  ctx.beginPath();
  ctx.moveTo(cx, cy - h);
  ctx.bezierCurveTo(cx + w * .74, cy - h, cx + w * .98, cy - h * .42, cx + w * .94, cy - h * .02);
  ctx.bezierCurveTo(cx + w * .9, cy + h * .34, cx + w * .66, cy + h * .74, cx + w * .34, cy + h * .94);
  ctx.bezierCurveTo(cx + w * .16, cy + h * 1.02, cx - w * .16, cy + h * 1.02, cx - w * .34, cy + h * .94);
  ctx.bezierCurveTo(cx - w * .66, cy + h * .74, cx - w * .9, cy + h * .34, cx - w * .94, cy - h * .02);
  ctx.bezierCurveTo(cx - w * .98, cy - h * .42, cx - w * .74, cy - h, cx, cy - h);
  ctx.closePath();
}

function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  const ease = (tau) => 1 - Math.exp(-dt / tau);
  const target = EMOTIONS[emotion] || EMOTIONS.neutral;
  for (const k of Object.keys(emo)) emo[k] += (target[k] - emo[k]) * ease(.22);
  const [to, tw, tr, tp] = lipTarget(now);
  mouth.open += (to * (.92 + .08 * Math.sin(t * 7.3)) - mouth.open) * ease(to < mouth.open ? .035 : .045);
  mouth.wide += (tw - mouth.wide) * ease(.06);
  mouth.round += (tr - mouth.round) * ease(.06);
  mouth.press += (tp - mouth.press) * ease(.025);
  if (now > blinkAt + 170) blinkAt = now + 2100 + Math.random() * 3300;
  const bp = (now - blinkAt) / 170;
  const blink = bp > 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const S = Math.min(W * .46, H * .34);           // demi-largeur du visage
  const cx = W / 2, cy = H * .44 + (reduced ? 0 : Math.sin(t * 1.05) * H * .006);
  const follow = now < look.until;
  const yaw = follow ? look.x * .16 : (reduced ? 0 : .07 * Math.sin(t * .42) + .03 * Math.sin(t * .97));
  const pitch = follow ? look.y * .07 : (reduced ? 0 : .02 * Math.sin(t * .57));
  const roll = emo.tilt + (reduced ? 0 : .016 * Math.sin(t * .31)) + (speaking ? .012 * Math.sin(t * 1.7) : 0);
  const fx = yaw * S * .55, fy = pitch * S;

  /* particules */
  for (const p of particles) {
    const yy = H * (1 - ((p.y + t * p.s) % 1));
    const xx = cx + Math.cos(p.a + t * .05) * p.r * S * 1.25;
    const a = .12 + .2 * (0.5 + 0.5 * Math.sin(t * 2 + p.p));
    ctx.fillStyle = `rgba(120,245,225,${a})`;
    ctx.beginPath(); ctx.arc(xx, yy, 1.6, 0, 6.283); ctx.fill();
  }
  /* anneaux de projection */
  for (let i = 0; i < 3; i++) {
    const ry = H * .9 + i * 14, rw = S * (1.55 - i * .28);
    ctx.strokeStyle = i === 1 ? "rgba(255,196,107,.55)" : "rgba(95,240,216,.5)";
    ctx.lineWidth = 2; ctx.setLineDash([10, 14]); ctx.lineDashOffset = (reduced ? 0 : t * (i % 2 ? -26 : 20));
    ctx.beginPath(); ctx.ellipse(cx, ry, rw, rw * .16, 0, 0, 6.283); ctx.stroke();
  }
  ctx.setLineDash([]);
  /* halo */
  const halo = ctx.createRadialGradient(cx, cy, S * .2, cx, cy, S * 2.1);
  halo.addColorStop(0, "rgba(70,220,205,.20)"); halo.addColorStop(.6, "rgba(255,176,66,.07)"); halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(roll); ctx.translate(-cx, -cy);

  /* épaules et cou */
  const shoulder = ctx.createLinearGradient(0, cy + S * 1.1, 0, H);
  shoulder.addColorStop(0, "rgba(150,84,44,.85)"); shoulder.addColorStop(1, "rgba(60,32,18,.05)");
  ctx.fillStyle = shoulder;
  ctx.beginPath();
  ctx.moveTo(cx - S * .25, cy + S * .98);
  ctx.bezierCurveTo(cx - S * 1.12, cy + S * 1.24, cx - S * 1.38, cy + S * 1.9, cx - S * 1.45, H);
  ctx.lineTo(cx + S * 1.6, H);
  ctx.bezierCurveTo(cx + S * 1.38, cy + S * 1.9, cx + S * 1.12, cy + S * 1.24, cx + S * 0.25, cy + S * .98);
  ctx.bezierCurveTo(cx + S * .13, cy + S * 1.2, cx - S * .13, cy + S * 1.2, cx - S * .25, cy + S * .98);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,196,107,.65)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy + S * 1.18, S * .42, .25, Math.PI - .25); ctx.stroke(); // collier doré

  /* tresses derrière */
  const braid = (side, k) => {
    const x0 = cx + side * S * (.68 + k * .115), sway = reduced ? 0 : Math.sin(t * 1.2 + k + side) * S * .02;
    ctx.strokeStyle = k % 2 ? "rgba(38,20,10,.95)" : "rgba(58,32,16,.95)";
    ctx.lineWidth = S * .068; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, cy - S * .72);
    ctx.bezierCurveTo(x0 + side * S * .18, cy - S * .05, x0 + side * S * .12 + sway, cy + S * .8, x0 + sway, cy + S * (1.42 + k * .07));
    ctx.stroke();
    for (let b = 0; b < 3; b++) {
      ctx.fillStyle = (k + b) % 2 ? "#5ff0d8" : "#ffc46b";
      ctx.beginPath(); ctx.arc(x0 + sway * (b + 1) / 3 + side * S * .015, cy + S * (.72 + b * .34 + k * .05), S * .036, 0, 6.283); ctx.fill();
    }
  };
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) braid(side, k);

  /* visage — tons chauds africains dans la lumière holographique */
  const skin = ctx.createRadialGradient(cx + fx - S * .3, cy - S * .45, S * .2, cx, cy, S * 1.55);
  skin.addColorStop(0, "rgba(255,205,152,.97)");
  skin.addColorStop(.38, "rgba(222,146,88,.95)");
  skin.addColorStop(.72, "rgba(172,98,56,.94)");
  skin.addColorStop(1, "rgba(116,64,36,.92)");
  facePath(cx, cy, S * .94, S * 1.18);
  ctx.fillStyle = skin; ctx.fill();
  ctx.save(); facePath(cx, cy, S * .94, S * 1.18); ctx.clip();
  ctx.fillStyle = "rgba(95,240,216,.16)";
  for (let y = cy - S * 1.2; y < cy + S * 1.2; y += 7) ctx.fillRect(cx - S, y + ((t * 26) % 7), S * 2, 2);
  const sheen = ctx.createLinearGradient(cx - S, 0, cx + S, 0);
  sheen.addColorStop(0, "rgba(95,240,216,.28)"); sheen.addColorStop(.25, "rgba(95,240,216,0)");
  sheen.addColorStop(.78, "rgba(255,196,107,0)"); sheen.addColorStop(1, "rgba(255,196,107,.30)");
  ctx.fillStyle = sheen; ctx.fillRect(cx - S, cy - S * 1.2, S * 2, S * 2.4);
  /* joues */
  for (const side of [-1, 1]) {
    const cheek = ctx.createRadialGradient(cx + side * S * .52 + fx, cy + S * .34, 2, cx + side * S * .52 + fx, cy + S * .34, S * .3);
    cheek.addColorStop(0, `rgba(255,150,90,${.22 + emo.smile * .18})`); cheek.addColorStop(1, "rgba(255,150,90,0)");
    ctx.fillStyle = cheek; ctx.fillRect(cx - S, cy, S * 2, S);
  }
  ctx.restore();
  facePath(cx, cy, S * .94, S * 1.18);
  ctx.strokeStyle = "rgba(140,250,230,.85)"; ctx.lineWidth = 2.4; ctx.stroke();
  // pommettes lumineuses
  ctx.strokeStyle = "rgba(255,214,170,.5)"; ctx.lineWidth = S * .022; ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * S * .34 + fx, cy + S * .2 + fy);
    ctx.quadraticCurveTo(cx + side * S * .62 + fx, cy + S * .24 + fy, cx + side * S * .76 + fx, cy + S * .4 + fy);
    ctx.stroke();
    // boucles d'oreilles dorées
    ctx.strokeStyle = "rgba(255,196,107,.95)"; ctx.lineWidth = S * .028;
    ctx.beginPath(); ctx.arc(cx + side * S * .96, cy + S * .34, S * .11, 0, 6.283); ctx.stroke();
    ctx.fillStyle = "#5ff0d8";
    ctx.beginPath(); ctx.arc(cx + side * S * .96, cy + S * .47, S * .032, 0, 6.283); ctx.fill();
    ctx.strokeStyle = "rgba(255,214,170,.5)"; ctx.lineWidth = S * .022;
  }

  /* coiffure : tresses sur le dessus */
  ctx.lineCap = "round";
  for (let k = -4; k <= 4; k++) {
    ctx.strokeStyle = k % 2 ? "rgba(40,22,11,.96)" : "rgba(66,38,19,.96)";
    ctx.lineWidth = S * .075;
    ctx.beginPath();
    ctx.moveTo(cx + k * S * .17 + fx * .4, cy - S * 1.13 + Math.abs(k) * S * .035);
    ctx.quadraticCurveTo(cx + k * S * .2 + fx * .4, cy - S * .78, cx + k * S * .19 + fx * .4, cy - S * .52 + Math.abs(k) * S * .05);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffc46b";
  for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.arc(cx + k * S * .2 + fx * .4, cy - S * .5 + Math.abs(k) * S * .05, S * .032, 0, 6.283); ctx.fill(); }
  // fin diadème holographique turquoise et or
  ctx.strokeStyle = "rgba(95,240,216,.8)"; ctx.lineWidth = S * .018;
  ctx.beginPath(); ctx.moveTo(cx - S * .72 + fx * .4, cy - S * .62);
  ctx.quadraticCurveTo(cx + fx * .4, cy - S * .86, cx + S * .72 + fx * .4, cy - S * .62); ctx.stroke();
  ctx.fillStyle = "#ffc46b";
  ctx.beginPath(); ctx.arc(cx + fx * .4, cy - S * .74, S * .045, 0, 6.283); ctx.fill();

  /* sourcils */
  ctx.strokeStyle = "rgba(34,18,9,.95)"; ctx.lineWidth = S * .034;
  for (const side of [-1, 1]) {
    const ex = cx + side * S * .38 + fx, ey = cy - S * .3 + fy - emo.brow * S * .06;
    ctx.beginPath();
    ctx.moveTo(ex - side * S * .2, ey + S * .03 - emo.brow * side * 0);
    ctx.quadraticCurveTo(ex, ey - S * .12 - emo.brow * S * .03, ex + side * S * .22, ey + S * .005);
    ctx.stroke();
  }
  /* yeux */
  const eyeOpen = clamp(emo.eye * (1 - blink), .03, 1.35);
  for (const side of [-1, 1]) {
    const ex = cx + side * S * .38 + fx, ey = cy - S * .1 + fy;
    const ew = S * .2, eh = S * .12 * eyeOpen;
    // fard turquoise et or, esprit Gideon
    const shadow = ctx.createRadialGradient(ex, ey - eh, 2, ex, ey - eh, ew * 1.15);
    shadow.addColorStop(0, "rgba(95,240,216,.42)"); shadow.addColorStop(.65, "rgba(255,196,107,.18)"); shadow.addColorStop(1, "rgba(95,240,216,0)");
    ctx.fillStyle = shadow;
    ctx.beginPath(); ctx.ellipse(ex, ey - eh * .85, ew * 1.08, eh * 1.05, side * -.12, 0, 6.283); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ex - ew, ey);
    ctx.quadraticCurveTo(ex, ey - eh * 1.5, ex + ew, ey);
    ctx.quadraticCurveTo(ex, ey + eh * 1.05, ex - ew, ey);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,248,235,.96)"; ctx.fill();
    ctx.save(); ctx.clip();
    const gx = ex + (follow ? look.x * S * .05 : yaw * S * .3);
    const gy = ey + emo.gazeY * S * .045 + (follow ? look.y * S * .03 : pitch * S * .3);
    const iris = ctx.createRadialGradient(gx, gy, 1, gx, gy, S * .075);
    iris.addColorStop(0, "#6b3a17"); iris.addColorStop(.7, "#3a1d09"); iris.addColorStop(1, "#160a04");
    ctx.fillStyle = iris; ctx.beginPath(); ctx.arc(gx, gy, S * .072, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#0a0502"; ctx.beginPath(); ctx.arc(gx, gy, S * .034, 0, 6.283); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.beginPath(); ctx.arc(gx - S * .025, gy - S * .028, S * .016, 0, 6.283); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(30,16,8,.95)"; ctx.lineWidth = S * .032;
    ctx.beginPath(); ctx.moveTo(ex - ew, ey); ctx.quadraticCurveTo(ex, ey - eh * 1.55, ex + ew, ey); ctx.stroke();
    // longs cils
    ctx.lineWidth = S * .016;
    for (let l = -3; l <= 3; l++) {
      const lx = ex + l * ew * .26, ly = ey - eh * (1.42 - Math.abs(l) * .16);
      ctx.beginPath(); ctx.moveTo(lx, ly);
      ctx.lineTo(lx + l * S * .012, ly - S * (.055 - Math.abs(l) * .006)); ctx.stroke();
    }
  }
  /* nez */
  ctx.strokeStyle = "rgba(110,58,30,.8)"; ctx.lineWidth = S * .026;
  ctx.beginPath();
  ctx.moveTo(cx + fx * .9, cy + S * .02 + fy);
  ctx.quadraticCurveTo(cx + fx * .9 - S * .045, cy + S * .3 + fy, cx + fx * .9 - S * .085, cy + S * .38 + fy);
  ctx.stroke();
  ctx.fillStyle = "rgba(70,36,18,.8)";
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + fx * .9 + side * S * .078, cy + S * .4 + fy, S * .027, S * .017, side * .4, 0, 6.283); ctx.fill(); }
  ctx.strokeStyle = "rgba(255,205,150,.5)"; ctx.lineWidth = S * .02;
  ctx.beginPath(); ctx.moveTo(cx + fx * .9 + S * .02, cy + S * .05 + fy); ctx.lineTo(cx + fx * .9 + S * .015, cy + S * .32 + fy); ctx.stroke();

  /* bouche pleine, lèvres synchronisées */
  const mx = cx + fx * .85, my = cy + S * .68 + fy;
  const smileLift = emo.smile * S * .055;
  const mw = S * .325 * (1 + mouth.wide * .22 - mouth.round * .38 + emo.smile * .12);
  const openH = mouth.open * S * .21 * (1 - mouth.press * .92) + (emotion === "surprise" ? S * .07 : 0);
  const lipT = S * .062 * (1 - mouth.press * .35);
  /* intérieur */
  if (openH > S * .012) {
    ctx.beginPath();
    ctx.moveTo(mx - mw, my - smileLift * .4);
    ctx.quadraticCurveTo(mx, my - lipT * .4, mx + mw, my - smileLift * .4);
    ctx.quadraticCurveTo(mx, my + openH + lipT, mx - mw, my - smileLift * .4);
    ctx.closePath();
    ctx.fillStyle = "#3d130e"; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = "rgba(255,250,238,.95)";
    ctx.fillRect(mx - mw * .62, my - lipT * .5, mw * 1.24, S * .055); // dents
    ctx.fillStyle = "rgba(196,92,86,.9)";
    ctx.beginPath(); ctx.ellipse(mx, my + openH + lipT * .4, mw * .55, S * .07, 0, 0, 6.283); ctx.fill(); // langue
    ctx.restore();
  }
  /* lèvre supérieure */
  ctx.beginPath();
  ctx.moveTo(mx - mw, my - smileLift * .4);
  ctx.quadraticCurveTo(mx - mw * .45, my - lipT * 1.7, mx - mw * .14, my - lipT * .75);
  ctx.quadraticCurveTo(mx, my - lipT * 1.25, mx + mw * .14, my - lipT * .75);
  ctx.quadraticCurveTo(mx + mw * .45, my - lipT * 1.7, mx + mw, my - smileLift * .4);
  ctx.quadraticCurveTo(mx, my + lipT * .25, mx - mw, my - smileLift * .4);
  ctx.closePath();
  ctx.fillStyle = "rgba(176,74,76,.97)"; ctx.fill();
  /* lèvre inférieure */
  ctx.beginPath();
  ctx.moveTo(mx - mw, my - smileLift * .4 + openH * .55);
  ctx.quadraticCurveTo(mx, my + openH + lipT * 2.1, mx + mw, my - smileLift * .4 + openH * .55);
  ctx.quadraticCurveTo(mx, my + openH + lipT * .35, mx - mw, my - smileLift * .4 + openH * .55);
  ctx.closePath();
  ctx.fillStyle = "rgba(214,112,92,.97)"; ctx.fill();
  ctx.strokeStyle = "rgba(255,220,200,.85)"; ctx.lineWidth = S * .02;
  ctx.beginPath(); ctx.moveTo(mx - mw * .5, my + openH + lipT * 1.25); ctx.quadraticCurveTo(mx, my + openH + lipT * 1.7, mx + mw * .5, my + openH + lipT * 1.25); ctx.stroke();
  /* fossettes du sourire */
  if (emo.smile > .45) {
    ctx.strokeStyle = `rgba(110,58,30,${(emo.smile - .45) * .8})`; ctx.lineWidth = S * .02;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(mx + side * (mw + S * .07), my - smileLift * .5, S * .05, side > 0 ? 2.4 : -0.6, side > 0 ? 4.2 : 1.2);
      ctx.stroke();
    }
  }
  ctx.restore();

  /* anneau d'écoute / parole */
  if (listening || speaking) {
    const r = S * (1.32 + .04 * Math.sin(t * 5));
    ctx.strokeStyle = listening ? "rgba(255,196,107,.8)" : "rgba(95,240,216,.65)";
    ctx.lineWidth = 3; ctx.setLineDash([4, 18]); ctx.lineDashOffset = reduced ? 0 : -t * 60;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
  }
}
requestAnimationFrame(draw);
