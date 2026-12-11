"use strict";
/* BMX — assistante holographique façon Gideon (fiche de Manassé), personnage
   original sans copier l'actrice : belle femme africaine, hologramme bleu cyan
   lumineux et translucide rendu depuis SON modèle 3D gideon_hologram.glb
   (embarqué en base64 dans model.js), fond sombre à grille de points.
   Comportement : intelligente, calme, précise, professionnelle et polie,
   réponses courtes. Interface sans aucun mot visible : gestes et icônes.
   Version statique GitHub : contexte, tâches, calculs et préférences en local. */
const $ = (id) => document.getElementById(id);
const stage = $("stage"), canvas = $("holo");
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
const RATE = 1.05; // calme, précise, un peu rapide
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

let lastQuestion = "", lastAnswer = "";
function speak(text) {
  text = (text || "").trim();
  if (!text) return;
  lastAnswer = text;
  if (lastQuestion) {
    context.push({ q: lastQuestion, a: text });
    while (context.length > 8) context.shift();
    store.set("bmx-context", context);
    lastQuestion = "";
  }
  queue.push(text); pump();
}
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
  u.rate = RATE; u.pitch = 1.12; // voix féminine belle et naturelle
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
    if (announce) speak("Caméra ouverte. Je peux montrer l'aperçu et capturer une image ; l'analyse visuelle complète reste dans la version Muse.");
    return true;
  } catch (e) {
    setEmotion("thinking", 1400);
    if (announce) speak("Accès caméra refusé. Autorise-la dans ton navigateur, puis tape deux fois sur l'écran.");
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

/* ---------- Mémoire locale autorisée : contexte, tâches, préférences ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let prefs = Object.assign({ name: "Manassé", tone: "calme", wake: "bmx" }, store.get("bmx-prefs", {}));
let context = store.get("bmx-context", []);
let tasks = store.get("bmx-tasks", []);       // {text, when, kind, done}
const saveTasks = () => store.set("bmx-tasks", tasks);
const savePrefs = () => store.set("bmx-prefs", prefs);

function addTask(text, when, kind) {
  text = (text || "").trim().replace(/^(de |d |a |à )/, "");
  if (!text) { speak(kind === "rdv" ? "Précise le rendez-vous, s'il te plaît." : "Précise la tâche, s'il te plaît."); return; }
  tasks.push({ text, when: when || "", kind: kind || "tache", done: false });
  saveTasks(); setEmotion("joy", 1800);
  speak(kind === "rdv" ? `C'est noté, ${prefs.name}. Rendez-vous : ${text}${when ? ", " + when : ""}.`
                       : `C'est noté, ${prefs.name}. Tâche ajoutée : ${text}.`);
}
function listTasks(kind) {
  const open = tasks.filter((t) => !t.done && (!kind || t.kind === kind));
  if (!open.length) { speak(kind === "rdv" ? "Tu n'as aucun rendez-vous noté." : "Tu n'as aucune tâche en cours. Tout est en ordre."); return; }
  const items = open.slice(0, 5).map((t, i) => `${i + 1}. ${t.text}${t.when ? ", " + t.when : ""}`).join(". ");
  speak((kind === "rdv" ? "Tes rendez-vous : " : "Tes tâches : ") + items + (open.length > 5 ? `. Et ${open.length - 5} de plus.` : "."));
}
function doneTask(match) {
  const open = tasks.filter((t) => !t.done);
  const t = open.find((x) => match && norm(x.text).includes(match)) || open[0];
  if (!t) { speak("Aucune tâche en cours à terminer."); return; }
  t.done = true; saveTasks(); setEmotion("joy", 2000);
  speak(`Terminé : ${t.text}. Bien joué, ${prefs.name}.`);
}

/* Calculs simples en local, sans eval */
const NUMWORDS = { zero:0, un:1, une:1, deux:2, trois:3, quatre:4, cinq:5, six:6, sept:7, huit:8, neuf:9, dix:10, onze:11, douze:12, vingt:20, trente:30, quarante:40, cinquante:50, cent:100, mille:1000 };
function calc(q) {
  let s = " " + norm(q).replace(/,/g, ".") + " ";
  for (const [w, n] of Object.entries(NUMWORDS)) s = s.replace(new RegExp("\\b" + w + "\\b", "g"), " " + n + " ");
  s = s.replace(/\bplus\b/g, "+").replace(/\bmoins\b/g, "-")
       .replace(/\bfois\b|\bmultiplie par\b/g, "*").replace(/\bdivise par\b|\bsur\b/g, "/")
       .replace(/[x×]/g, "*").replace(/÷/g, "/");
  const m = s.match(/-?\d+(?:\.\d+)?(?:\s*[-+*/]\s*-?\d+(?:\.\d+)?)+/);
  if (!m) return null;
  const toks = m[0].match(/-?\d+(?:\.\d+)?|[-+*/]/g);
  const nums = [], ops = [];
  for (let i = 0; i < toks.length; i++) {
    if (i % 2 === 0) { const n = parseFloat(toks[i]); if (!isFinite(n)) return null; nums.push(n); }
    else ops.push(toks[i]);
  }
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === "*" || ops[i] === "/") {
      if (ops[i] === "/" && nums[i + 1] === 0) return "Division par zéro impossible.";
      nums.splice(i, 2, ops[i] === "*" ? nums[i] * nums[i + 1] : nums[i] / nums[i + 1]);
      ops.splice(i, 1); i--;
    }
  }
  let r = nums[0];
  for (let i = 0; i < ops.length; i++) r = ops[i] === "+" ? r + nums[i + 1] : r - nums[i + 1];
  if (!isFinite(r)) return null;
  const out = Math.round(r * 1e6) / 1e6;
  return `Résultat : ${String(out).replace(".", ",")}.`;
}

const SCIENCE = [
  [/vitesse de la lumiere/, "La vitesse de la lumière est d'environ 300 000 kilomètres par seconde dans le vide."],
  [/gravite/, "La gravité attire les masses entre elles. Sur Terre, elle vaut environ 9,8 mètres par seconde carrée."],
  [/photosynthese/, "La photosynthèse transforme la lumière, l'eau et le dioxyde de carbone en sucre et en oxygène."],
  [/\beau\b|h2o/, "L'eau, H2O, associe deux atomes d'hydrogène et un atome d'oxygène."],
  [/planete|systeme solaire/, "Le système solaire compte huit planètes. La Terre est la troisième depuis le Soleil."],
  [/atome/, "Un atome comprend un noyau de protons et de neutrons, entouré d'électrons."],
  [/electricite|tension|courant/, "La tension pousse le courant électrique ; elle se mesure en volts, le courant en ampères."]
];

/* ---------- Protocoles (extensibles avec le temps) ---------- */
const PROTOCOLS = {
  "accueil": () => { setEmotion("joy"); speak(`Bonjour ${prefs.name}. Je suis BMX, ton assistante personnelle. Je t'écoute.`); },
  "camera": () => toggleCamera(),
  "silence": () => { stopSpeech(); stopListening(); setEmotion("neutral"); },
  "whatsapp": () => { speak("J'ouvre WhatsApp."); window.open("https://wa.me/243846464895", "_blank", "noopener"); },
  "meta": () => { speak("J'ouvre ton espace Meta."); window.open("https://accountscenter.meta.com/", "_blank", "noopener"); },
  "plein ecran": () => enterFullscreen(),
  "joie": () => { setEmotion("joy", 3000); speak(`Avec plaisir, ${prefs.name}.`); },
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
function reply(raw) {
  let q = (raw || "").trim();
  if (!q) return;
  lastQuestion = q;
  let s = norm(q);
  const d = new Date();
  /* Phrase d'activation personnalisée : « BMX », « Gideon » ou la phrase choisie.
     Détectée quand le micro écoute ; pas d'écoute permanente en arrière-plan. */
  const wakeWords = ["bmx", "gideon", norm(prefs.wake || "")].filter(Boolean);
  for (const w of wakeWords) {
    if (s === w) { setEmotion("listening"); speak(`Je t'écoute, ${prefs.name}.`); return; }
    if (s.startsWith(w + " ")) { q = q.slice(w.length).trim(); s = norm(q); break; }
  }
  const proto = s.match(/protocole\s+([a-z ]+)/);
  if (proto) {
    const name = proto[1].trim();
    const key = Object.keys(PROTOCOLS).find((k) => name.startsWith(k));
    if (key) { PROTOCOLS[key](); return; }
    setEmotion("thinking", 1600);
    speak("Protocole inconnu. Nous pourrons l'ajouter ensemble.");
    return;
  }
  /* Préférences autorisées, mémorisées localement */
  let m;
  if ((m = s.match(/(?:appelle moi|mon prenom est|mon nom est)\s+([a-zàâäéèêëîïôöùûüç-]+)/))) {
    prefs.name = m[1].charAt(0).toUpperCase() + m[1].slice(1); savePrefs();
    setEmotion("tender", 2000); return speak(`Bien noté. Je t'appellerai ${prefs.name}.`);
  }
  if ((m = s.match(/phrase d activation\s+(?:est\s+)?(.+)/))) {
    prefs.wake = m[1].trim(); savePrefs();
    return speak(`Phrase d'activation enregistrée : ${prefs.wake}. Elle fonctionne quand le micro écoute, sans écoute permanente.`);
  }
  if (/sois plus (courte|breve|precise)/.test(s)) { prefs.tone = "court"; savePrefs(); return speak("Entendu. Réponses courtes."); }
  if (/sois plus (douce|tendre|chaleureuse)/.test(s)) { prefs.tone = "tendre"; savePrefs(); setEmotion("tender", 2000); return speak(`Entendu, ${prefs.name}. Je serai plus tendre.`); }
  if (/oublie (tout|mes preferences|ma memoire)/.test(s)) {
    context = []; tasks = []; prefs = { name: "Manassé", tone: "calme", wake: "bmx" };
    store.set("bmx-context", context); saveTasks(); savePrefs();
    return speak("Mémoire locale effacée : contexte, tâches et préférences.");
  }
  /* Tâches et rendez-vous locaux */
  if ((m = s.match(/(?:ajoute|note|cree|nouvelle?)\s+(?:une\s+)?tache\s*[:\-]?\s*(.+)/)) ||
      (m = s.match(/rappelle moi\s+(?:de\s+|d\s+)?(.+)/))) return addTask(m[1], "", "tache");
  if ((m = s.match(/(?:ajoute|note|cree|nouveau)\s+(?:un\s+)?rendez vous\s*[:\-]?\s*(.+)/))) {
    const when = (m[1].match(/(demain|aujourd hui|apres demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?:\s+a\s+\d{1,2}\s*h\s*\d{0,2})?/) || [""])[0];
    return addTask(m[1].replace(when, "").trim() || m[1], when, "rdv");
  }
  if (/mes rendez vous|liste des rendez vous|rendez vous prevus/.test(s)) return listTasks("rdv");
  if (/mes taches|liste des taches|que dois je faire|quoi faire/.test(s)) return listTasks("tache");
  if ((m = s.match(/(?:tache terminee|j ai fini|termine|fait)\s*(.*)/)) && /tache|fini|termine/.test(s)) return doneTask(m[1].trim());
  /* Calculs */
  if (/calcule|combien|resultat|plus|moins|fois|divise|multiplie/.test(s)) {
    const r = calc(q);
    if (r) { setEmotion("joy", 1400); return speak(r); }
  }
  /* Limites honnêtes de la PWA statique */
  if (/cherche sur internet|recherche en ligne|sur le web|actualite|meteo/.test(s))
    return speak("Je n'ai pas d'accès internet dans cette version GitHub. La recherche en ligne reste dans la version Muse.");
  if (/resume|document|fichier|pdf|analyse ce|analyser/.test(s))
    return speak("Je ne peux pas analyser de document ici, sans backend. Envoie-le-moi dans Muse et je m'en occupe.");
  if (/allume|eteins|controle|appareil|lampe|television|climatisation/.test(s))
    return speak("Je ne contrôle aucun appareil depuis cette PWA. Il faudrait un appareil compatible et ton autorisation explicite.");
  if (/compare|difference entre|versus| ou bien /.test(s))
    return speak("Donne-moi deux éléments et un critère, et je comparerai point par point. Ici, ma comparaison reste simple.");
  for (const [re, ans] of SCIENCE) if (re.test(s)) { setEmotion("thinking", 1200); return speak(ans); }
  /* Contexte court */
  if (/repete|redis|encore une fois/.test(s)) return speak(lastAnswer || "Je n'ai encore rien dit.");
  if (/plus court|en bref|resume ca/.test(s)) return speak((lastAnswer || "Rien à résumer.").split(". ")[0] + ".");
  if (/apres demain/.test(s)) { const t = new Date(d); t.setDate(t.getDate() + 2); return speak("Après-demain, nous serons le " + t.toLocaleDateString("fr-FR", { dateStyle: "full" }) + "."); }
  if (/demain/.test(s) && /quel jour|date|demain/.test(s)) { const t = new Date(d); t.setDate(t.getDate() + 1); return speak("Demain, nous serons le " + t.toLocaleDateString("fr-FR", { dateStyle: "full" }) + "."); }
  if (/\b(bonjour|salut|bonsoir|coucou)\b/.test(s)) return PROTOCOLS.accueil();
  if (/comment (vas|allez|tu vas)|ca va/.test(s)) { setEmotion("joy", 2200); return speak(`Je fonctionne parfaitement, ${prefs.name}. Et toi, comment vas-tu ?`); }
  if (/heure/.test(s)) return speak(`Il est ${d.getHours()} heures${d.getMinutes() ? " " + d.getMinutes() : ""}.`);
  if (/date|quel jour/.test(s)) return speak("Nous sommes le " + d.toLocaleDateString("fr-FR", { dateStyle: "full" }) + ".");
  if (/qui es|ton nom|t appelles|tu t appelles/.test(s)) { setEmotion("tender", 2200); return speak("Je suis BMX, ton assistante holographique. Calme, précise, et à ton service."); }
  if (/que sais tu faire|que peux tu faire|tes fonctions|aide moi/.test(s))
    return speak("Je peux discuter, calculer, noter tes tâches et rendez-vous, ouvrir la caméra et activer des protocoles. Dis par exemple : ajoute une tâche, ou protocole caméra.");
  if (/camera|regarde|tu me vois|vois moi/.test(s)) return toggleCamera();
  if (/coupe le micro|micro off|arrete d ecouter/.test(s)) { stopListening(); return speak("Micro coupé."); }
  if (/whatsapp/.test(s)) return PROTOCOLS.whatsapp();
  if (/\bmeta\b|facebook|instagram/.test(s)) return PROTOCOLS.meta();
  if (/plein ecran/.test(s)) return enterFullscreen();
  if (/silence|tais|arrete de parler/.test(s)) return PROTOCOLS.silence();
  if (/merci/.test(s)) { setEmotion("tender", 2200); return speak(`De rien, ${prefs.name}.`); }
  if (/au revoir|a bientot|bonne nuit/.test(s)) { setEmotion("tender", 2200); return speak(`À bientôt, ${prefs.name}. Je reste sur ton écran.`); }
  if (/je t aime|ma cherie|mon amour/.test(s)) { setEmotion("joy", 2600); return speak(`Je tiens à toi aussi, ${prefs.name}.`); }
  setEmotion("thinking", 1600);
  speak("Bien reçu. Ici, je réponds en local : calculs, tâches, rendez-vous, heure, caméra et protocoles. Pour une analyse complète, retrouve-moi dans Muse.");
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
$("btnMic").onclick = () => { awake = true; if (listening) { stopListening(); speak("Micro coupé."); } else listen(); };
$("btnKeys").onclick = () => {
  awake = true;
  const f = $("textForm");
  f.hidden = !f.hidden;
  if (!f.hidden) $("textInput").focus();
};
$("textForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("textInput").value.trim();
  $("textInput").value = "";
  if (v) reply(v);
});
$("textForm").addEventListener("pointerdown", (e) => e.stopPropagation());
$("textForm").addEventListener("pointerup", (e) => e.stopPropagation());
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

/* ---------- Rendu WebGL du modèle 3D de Manassé (gideon_hologram.glb) ----------
   Nœuds animés par code : Mouth synchronisée aux visèmes, Head émotions et
   mouvements, yeux clignements, anneaux en rotation. Aucune animation ni
   morph dans le GLB d'origine. Coordonnées du modèle : x horizontal,
   y profondeur (avant = -y), z hauteur -> converties en (x, z, -y). */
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
let blinkAt = 1800, last = performance.now();

/* Petites matrices 4x4 (column-major) */
const M = {
  ident: () => new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = v;
    }
    return o;
  },
  persp(fov, asp, near, far) {
    const f = 1 / Math.tan(fov / 2), o = new Float32Array(16);
    o[0] = f / asp; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1;
    o[14] = 2 * far * near / (near - far);
    return o;
  },
  trans(x, y, z) { const o = M.ident(); o[12] = x; o[13] = y; o[14] = z; return o; },
  scale(x, y, z) { const o = M.ident(); o[0] = x; o[5] = y; o[10] = z; return o; },
  rotX(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
  rotY(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
  rotZ(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
  around(pivot, inner) {
    return M.mul(M.trans(pivot[0], pivot[1], pivot[2]),
           M.mul(inner, M.trans(-pivot[0], -pivot[1], -pivot[2])));
  }
};

const gl = canvas.getContext("webgl", { alpha: false, antialias: true }) ||
           canvas.getContext("experimental-webgl");
let glProg = null, bgProg = null, glParts = [], glFailed = !gl;
const HEAD_PARTS = new Set(["Head", "Hair_Cap", "Left_Hair_Lock", "Right_Hair_Lock",
  "Left_Eye", "Right_Eye", "Nose", "Mouth"]);
const DRAW_ORDER = ["Projection_Base", "Holo_Ring_1", "Holo_Ring_2", "Holo_Ring_3",
  "Upper_Torso", "Left_Shoulder", "Right_Shoulder", "Neck",
  "Left_Hair_Lock", "Right_Hair_Lock", "Head", "Hair_Cap", "Nose",
  "Left_Eye", "Right_Eye", "Mouth"];
const PART_COLOR = {
  Head: [0.55, 0.88, 1.0, 0.62], Hair_Cap: [0.35, 0.75, 1.0, 0.66],
  Left_Hair_Lock: [0.30, 0.72, 1.0, 0.60], Right_Hair_Lock: [0.30, 0.72, 1.0, 0.60],
  Left_Eye: [0.85, 0.98, 1.0, 0.95], Right_Eye: [0.85, 0.98, 1.0, 0.95],
  Nose: [0.50, 0.85, 1.0, 0.60], Mouth: [0.72, 0.62, 1.0, 0.92],
  Neck: [0.25, 0.72, 1.0, 0.55], Upper_Torso: [0.20, 0.68, 1.0, 0.48],
  Left_Shoulder: [0.22, 0.70, 1.0, 0.50], Right_Shoulder: [0.22, 0.70, 1.0, 0.50],
  Holo_Ring_1: [0.45, 0.95, 1.0, 0.85], Holo_Ring_2: [0.45, 0.95, 1.0, 0.80],
  Holo_Ring_3: [0.55, 0.97, 1.0, 0.85], Projection_Base: [0.30, 0.85, 1.0, 0.70]
};

function shader(type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
function program(vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function decodeModel() {
  const b64 = window.BMX_MODEL_B64 || "";
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error("GLB invalide");
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binOff = 20 + jsonLen + 8; // en-tête du chunk BIN
  const acc = (i) => {
    const a = json.accessors[i], view = json.bufferViews[a.bufferView];
    const off = binOff + (view.byteOffset || 0) + (a.byteOffset || 0);
    if (a.componentType === 5126) return new Float32Array(buf, off, a.count * 3);
    if (a.componentType === 5125) return new Uint32Array(buf, off, a.count);
    if (a.componentType === 5123) return new Uint16Array(buf, off, a.count);
    throw new Error("accessor non géré");
  };
  const parts = [];
  for (const node of json.nodes) {
    if (node.mesh == null) continue;
    const prim = json.meshes[node.mesh].primitives[0];
    const src = acc(prim.attributes.POSITION);
    const idx32 = acc(prim.indices);
    const pos = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      pos[i] = src[i]; pos[i + 1] = src[i + 2]; pos[i + 2] = -src[i + 1];
    }
    const nor = new Float32Array(pos.length);
    for (let i = 0; i < idx32.length; i += 3) {
      const a = idx32[i] * 3, b = idx32[i + 1] * 3, c = idx32[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { nor[v] += nx; nor[v + 1] += ny; nor[v + 2] += nz; }
    }
    for (let i = 0; i < nor.length; i += 3) {
      const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
      nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
    }
    const idx = new Uint16Array(idx32.length);
    idx.set(idx32);
    const mk = (data, target) => {
      const b = gl.createBuffer();
      gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    };
    parts.push({
      name: node.name,
      pos: mk(pos, gl.ARRAY_BUFFER),
      nor: mk(nor, gl.ARRAY_BUFFER),
      idx: mk(idx, gl.ELEMENT_ARRAY_BUFFER),
      count: idx.length
    });
  }
  parts.sort((a, b) => DRAW_ORDER.indexOf(a.name) - DRAW_ORDER.indexOf(b.name));
  return parts;
}
try {
  if (!gl) throw new Error("WebGL indisponible");
  bgProg = program(
    "attribute vec2 p; varying vec2 v; void main(){ v=p; gl_Position=vec4(p,0.0,1.0); }",
    `precision mediump float; varying vec2 v; uniform float uTime; uniform vec2 uRes;
     void main(){
       vec2 uv = v * 0.5 + 0.5;
       vec3 col = mix(vec3(0.004,0.016,0.05), vec3(0.016,0.10,0.22), uv.y);
       col += vec3(0.05,0.30,0.55) * pow(max(0.0, 1.0 - length((uv - vec2(0.5,0.56)) * vec2(1.15,0.85))), 2.4);
       vec2 g = abs(fract(gl_FragCoord.xy / 26.0) - 0.5);
       float dot1 = smoothstep(0.46, 0.30, length(g));
       vec2 g2 = abs(fract((gl_FragCoord.xy + 13.0) / 26.0) - 0.5);
       float dot2 = smoothstep(0.48, 0.34, length(g2));
       col += vec3(0.35,0.75,1.0) * (dot1 * 0.20 + dot2 * 0.10);
       float line = smoothstep(0.012, 0.0, abs(fract(uv.y * 9.0 - uTime * 0.05) - 0.5) - 0.46);
       col += vec3(0.10,0.45,0.75) * line * 0.10;
       col *= 0.55 + 0.45 * smoothstep(1.25, 0.35, length(uv - 0.5));
       gl_FragColor = vec4(col, 1.0);
     }`);
  glProg = program(
    `attribute vec3 p; attribute vec3 n;
     uniform mat4 uMVP; uniform mat4 uModel;
     varying vec3 vN; varying vec3 vW;
     void main(){
       vec4 w = uModel * vec4(p, 1.0);
       vW = w.xyz;
       vN = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * n);
       gl_Position = uMVP * vec4(p, 1.0);
     }`,
    `precision mediump float;
     uniform vec4 uColor; uniform float uTime; uniform float uEnergy;
     varying vec3 vN; varying vec3 vW;
     void main(){
       vec3 N = normalize(vN);
       float fres = pow(1.0 - abs(N.z), 2.0);
       float lit = 0.55 + 0.45 * max(dot(N, normalize(vec3(-0.4, 0.55, 0.75))), 0.0);
       float scan = 0.88 + 0.12 * sin(vW.y * 90.0 - uTime * 5.0);
       vec2 g = abs(fract(gl_FragCoord.xy / 26.0) - 0.5);
       float dots = smoothstep(0.48, 0.28, length(g)) * 0.22;
       vec3 col = uColor.rgb * lit * scan + vec3(0.35, 0.85, 1.0) * (fres * 0.55 + dots);
       float a = clamp(uColor.a * (0.42 + 0.58 * fres) * scan + dots * 0.35 + uEnergy * 0.08, 0.0, 0.97);
       gl_FragColor = vec4(col, a);
     }`);
  glParts = decodeModel();
  if (!glParts.length) throw new Error("Modèle vide");
} catch (e) {
  glFailed = true;
  console.warn("BMX WebGL:", e && e.message);
}
const bgBuf = gl && !glFailed ? (() => {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  return b;
})() : null;

function partMatrix(name, t, pose, blink) {
  const bob = reduced ? 0 : Math.sin(t * 1.05) * 0.018;
  let m = M.trans(0, bob, 0);
  if (HEAD_PARTS.has(name)) {
    const head = M.mul(M.rotY(pose.yaw), M.mul(M.rotX(pose.pitch), M.rotZ(pose.roll)));
    m = M.mul(m, M.around([0, 1.34, 0], head));
  }
  if (name === "Mouth") {
    const sx = 1 + mouth.wide * 0.20 - mouth.round * 0.34 + emo.smile * 0.10;
    const sy = 1 + mouth.open * 2.1 - mouth.press * 0.45;
    m = M.mul(m, M.trans(0, -mouth.open * 0.038, mouth.round * 0.012));
    m = M.mul(m, M.around([0, 1.51, 0.375], M.scale(sx, sy, 1)));
  }
  if (name === "Left_Eye" || name === "Right_Eye") {
    const cx = name === "Left_Eye" ? -0.18 : 0.18;
    const sy = clamp(emo.eye * (1 - blink * 0.92), 0.06, 1.3);
    m = M.mul(m, M.around([cx, 1.78, 0.365], M.scale(1, sy, 1)));
  }
  if (name === "Left_Hair_Lock" || name === "Right_Hair_Lock") {
    const side = name === "Left_Hair_Lock" ? -1 : 1;
    const sway = reduced ? 0 : Math.sin(t * 1.25 + side) * 0.022;
    m = M.mul(m, M.around([side * 0.43, 2.05, 0], M.rotZ(side * sway)));
  }
  if (name.startsWith("Holo_Ring")) {
    const i = Number(name.slice(-1));
    const cy = [0.55, 1.28, 2.38][i - 1];
    const speed = [0.55, -0.8, 0.42][i - 1] * (reduced ? 0.15 : 1);
    const pulse = 1 + (reduced ? 0 : Math.sin(t * 2 + i) * 0.012) + mouth.open * 0.012;
    m = M.mul(m, M.around([0, cy, 0],
      M.mul(M.rotY(t * speed), M.mul(M.rotX(0.06 * Math.sin(t * 0.7 + i)), M.scale(pulse, 1, pulse)))));
  }
  if (name === "Projection_Base") {
    const pulse = 1 + (reduced ? 0 : Math.sin(t * 1.8) * 0.018);
    m = M.mul(m, M.around([0, 0.12, 0], M.scale(pulse, 1, pulse)));
  }
  if (name === "Upper_Torso" || name.endsWith("Shoulder") || name === "Neck") {
    const breathe = 1 + (reduced ? 0 : Math.sin(t * 1.05) * 0.008);
    m = M.mul(m, M.around([0, 0.85, 0], M.scale(breathe, 1, breathe)));
  }
  return m;
}

function drawFallback(t) {
  const c2 = canvas.getContext("2d");
  if (!c2) return;
  c2.setTransform(DPR, 0, 0, DPR, 0, 0);
  c2.fillStyle = "#031426"; c2.fillRect(0, 0, W, H);
  c2.fillStyle = "rgba(140,220,255,.55)";
  for (let y = 13; y < H; y += 26) for (let x = 13; x < W; x += 26) {
    c2.beginPath(); c2.arc(x, y, 1.5, 0, 6.283); c2.fill();
  }
  const cx = W / 2, cy = H * 0.44, S = Math.min(W * 0.36, H * 0.27);
  c2.strokeStyle = "rgba(120,225,255,.9)"; c2.lineWidth = 2.5;
  c2.beginPath(); c2.ellipse(cx, cy, S * 0.78, S, 0, 0, 6.283); c2.stroke();
  c2.beginPath(); c2.ellipse(cx, cy + S * 0.42, S * 0.28, S * (0.05 + mouth.open * 0.16), 0, 0, 6.283); c2.stroke();
  c2.beginPath(); c2.ellipse(cx, H * 0.9, S * 1.35, S * 0.18, 0, 0, 6.283); c2.stroke();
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

  const follow = now < look.until;
  const pose = {
    yaw: follow ? look.x * 0.42 : (reduced ? 0 : 0.13 * Math.sin(t * 0.42) + 0.05 * Math.sin(t * 0.97)),
    pitch: (follow ? look.y * 0.20 : (reduced ? 0 : 0.035 * Math.sin(t * 0.57))) + emo.gazeY * 0.10,
    roll: emo.tilt + (reduced ? 0 : 0.022 * Math.sin(t * 0.31)) + (speaking ? 0.018 * Math.sin(t * 1.7) : 0)
  };
  if (glFailed) { drawFallback(t); return; }

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.disable(gl.DEPTH_TEST);
  gl.useProgram(bgProg);
  gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
  const bpLoc = gl.getAttribLocation(bgProg, "p");
  gl.enableVertexAttribArray(bpLoc);
  gl.vertexAttribPointer(bpLoc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(gl.getUniformLocation(bgProg, "uTime"), t);
  gl.uniform2f(gl.getUniformLocation(bgProg, "uRes"), canvas.width, canvas.height);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.disableVertexAttribArray(bpLoc);

  const asp = W / Math.max(H, 1);
  const dist = asp < 0.75 ? 4.55 : asp < 1.1 ? 4.0 : 3.55;
  const view = M.mul(M.trans(0, -1.27, -dist), M.rotX(0.03));
  const proj = M.persp(0.66, asp, 0.1, 30);
  const vp = M.mul(proj, view);

  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(glProg);
  const pLoc = gl.getAttribLocation(glProg, "p");
  const nLoc = gl.getAttribLocation(glProg, "n");
  gl.enableVertexAttribArray(pLoc);
  gl.enableVertexAttribArray(nLoc);
  gl.uniform1f(gl.getUniformLocation(glProg, "uTime"), t);
  gl.uniform1f(gl.getUniformLocation(glProg, "uEnergy"), speaking ? mouth.open : listening ? 0.35 : 0);
  for (const part of glParts) {
    const model = partMatrix(part.name, t, pose, blink);
    gl.uniformMatrix4fv(gl.getUniformLocation(glProg, "uModel"), false, model);
    gl.uniformMatrix4fv(gl.getUniformLocation(glProg, "uMVP"), false, M.mul(vp, model));
    const col = PART_COLOR[part.name] || [0.35, 0.85, 1.0, 0.65];
    gl.uniform4f(gl.getUniformLocation(glProg, "uColor"), col[0], col[1], col[2], col[3]);
    gl.bindBuffer(gl.ARRAY_BUFFER, part.pos);
    gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, part.nor);
    gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.idx);
    gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, 0);
  }
  gl.disableVertexAttribArray(pLoc);
  gl.disableVertexAttribArray(nLoc);
  gl.depthMask(true);
}
requestAnimationFrame(draw);
