/* MNLIA — voix : ElevenLabs (français naturel), Groq Orpheus (anglais), lecture WebAudio.
   La voix du navigateur n'est qu'un secours (gérée dans holo.js). Expose window.Voice. */
(() => {
"use strict";
const M = window.Mind;
const st = () => M.settings.get();
const EL = "https://api.elevenlabs.io/v1", GQ = "https://api.groq.com/openai/v1";

/* Voix prêtes à l'emploi d'ElevenLabs (disponibles avec un compte gratuit) */
const EL_VOICES = [
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah (douce, posée)" },
  { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda (chaleureuse)" },
  { id: "FGY2WhTYpPnrIDTdsKH5", name: "Laura (vive)" },
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel (claire)" },
  { id: "9BWtsMINqrJLrRacOk9x", name: "Aria (expressive)" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", name: "Alice (élégante)" }
];
const GROQ_VOICES = ["hannah", "diana", "autumn", "austin", "daniel", "troy"];
const err = (code, detail) => Object.assign(new Error(code), { code, detail });

/* ---------- Audio : lecture, analyse, effet « holographique » ---------- */
let ctx = null, an = null, wet = null, shelf = null, lfo = null, playing = null;
const aborts = new Set();
function ac() {
  if (ctx) return ctx;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  ctx = new C();
  shelf = ctx.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = 3200;
  const dry = ctx.createGain(), out = ctx.createGain();
  wet = ctx.createGain();
  const dl = ctx.createDelay(.05); dl.delayTime.value = .018;
  lfo = ctx.createOscillator(); lfo.frequency.value = .7;
  const depth = ctx.createGain(); depth.gain.value = .0025; lfo.connect(depth); depth.connect(dl.delayTime); lfo.start();
  shelf.connect(dry); shelf.connect(dl); dl.connect(wet); dry.connect(out); wet.connect(out);
  an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = .5;
  out.connect(an); an.connect(ctx.destination);
  ctx._in = shelf;
  applyFx();
  return ctx;
}
function applyFx() { if (!ctx) return; const on = !!st().ttsFx; wet.gain.value = on ? .2 : 0; shelf.gain.value = on ? 3 : 0; }
M.on(applyFx);
function unlock() {
  const c = ac(); if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => {});
  try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch {}
}
const td = new Uint8Array(512), fd = new Uint8Array(256);
function level() {
  if (!an || !playing) return 0;
  an.getByteTimeDomainData(td);
  let s = 0; for (let i = 0; i < td.length; i++) { const x = (td[i] - 128) / 128; s += x * x; }
  return Math.sqrt(s / td.length);
}
function spectrum() { if (!an) return null; an.getByteFrequencyData(fd); return fd; }

function play(res, o = {}) {
  const c = ac(); if (!c) throw err("noaudio");
  if (c.state === "suspended") c.resume().catch(() => {});
  const src = c.createBufferSource(); src.buffer = res.buf; src.playbackRate.value = o.rate || 1; src.connect(c._in);
  const h = { src, dur: res.buf.duration / (o.rate || 1), stop() { src.onended = null; try { src.stop(); } catch {} if (playing === h) playing = null; } };
  src.onended = () => { if (playing === h) playing = null; if (o.onend) o.onend(); };
  playing = h; src.start(); if (o.onstart) o.onstart();
  return h;
}
const decode = async data => {
  const c = ac(); if (!c) throw err("noaudio");
  try { return await c.decodeAudioData(data); } catch { throw err("decode"); }
};

/* ---------- Choix du moteur ---------- */
const down = {};   /* moteur → message, pour ne plus insister après un échec définitif */
const hasGroq = () => M.hasKey();
function route(lang) {
  const s = st();
  if (s.ttsEngine === "browser") return "browser";
  if (lang === "en" && hasGroq() && s.groqTts !== false && !down.groq) return "groq";
  if (s.elKey && !down.eleven) return "eleven";
  return "browser";
}
function describe(lang) {
  const e = route(lang);
  return e === "eleven" ? "ElevenLabs" : e === "groq" ? "Groq Orpheus" : "voix du navigateur (secours)";
}

/* ---------- Appels réseau, avec limite de 2 en parallèle ---------- */
let busy = 0; const waiting = [];
const slot = () => new Promise(ok => { const go = () => { busy++; ok(); }; if (busy < 2) go(); else waiting.push(go); });
const release = () => { busy--; const n = waiting.shift(); if (n) n(); };

async function elevenLabs(text, o) {
  const s = st(), voice = s.elVoice || EL_VOICES[0].id, ctl = new AbortController(); aborts.add(ctl);
  const speed = Math.min(1.2, Math.max(.7, o.rate || 1));
  const body = { text, model_id: s.elModel || "eleven_flash_v2_5", voice_settings: { stability: .42, similarity_boost: .8, style: .3, use_speaker_boost: true, speed } };
  if (/v2_5/.test(body.model_id)) body.language_code = o.lang || "fr";   /* seuls Flash et Turbo v2.5 acceptent ce réglage */
  const headers = { "content-type": "application/json", "xi-api-key": s.elKey.trim() };
  const go = async path => {
    let r;
    try { r = await fetch(EL + "/text-to-speech/" + encodeURIComponent(voice) + path, { method: "POST", headers, body: JSON.stringify(body), signal: ctl.signal }); }
    catch (e) { if (e.name === "AbortError") throw e; throw err("network"); }
    if (!r.ok) {
      let d = ""; try { const j = await r.json(); d = (j.detail && (j.detail.message || j.detail.status || j.detail)) || ""; if (typeof d !== "string") d = JSON.stringify(d); } catch {}
      throw err(r.status === 401 ? (/unusual|abuse|flag/i.test(d) ? "el_blocked" : "el_key") : r.status === 402 || r.status === 429 ? "el_quota" : r.status === 400 || r.status === 422 ? "el_bad" : "el_http", d);
    }
    return r;
  };
  await slot();
  try {
    let r;
    try { r = await go("/with-timestamps?output_format=mp3_44100_64"); }
    catch (e) { if (e.name === "AbortError" || ["el_key", "el_blocked", "el_quota", "network"].includes(e.code)) throw e; r = null; }
    if (r) {
      try {
        const j = await r.json(), bin = atob(j.audio_base64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        return { buf: await decode(u.buffer), align: j.alignment || null, rate: 1 };
      } catch (e) { if (e.name === "AbortError") throw e; }
    }
    const r2 = await go("?output_format=mp3_44100_64");
    return { buf: await decode(await r2.arrayBuffer()), align: null, rate: 1 };
  } finally { release(); aborts.delete(ctl); }
}

const chunks = (text, max = 190) => {
  const out = []; let cur = "";
  for (const part of text.split(/(?<=[.!?…,;:])\s+/)) {
    if ((cur + " " + part).trim().length <= max) cur = (cur + " " + part).trim();
    else { if (cur) out.push(cur); cur = part; while (cur.length > max) { const i = cur.lastIndexOf(" ", max); out.push(cur.slice(0, i > 20 ? i : max)); cur = cur.slice(i > 20 ? i + 1 : max); } }
  }
  if (cur) out.push(cur); return out;
};
async function orpheus(text, o) {
  const s = st(), voice = GROQ_VOICES.includes(s.groqVoice) ? s.groqVoice : GROQ_VOICES[0];
  const tag = o.emo === "joie" || o.emo === "malice" || o.emo === "curiosite" ? "[cheerful] " : o.emo === "tendresse" ? "[whisper] " : "";
  const parts = chunks(text, 190 - tag.length), ctl = new AbortController(); aborts.add(ctl);
  await slot();
  try {
    const bufs = [];
    for (let i = 0; i < parts.length; i++) {
      let r;
      try { r = await fetch(GQ + "/audio/speech", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + s.groqKey.trim() }, body: JSON.stringify({ model: "canopylabs/orpheus-v1-english", voice, input: (i === 0 ? tag : "") + parts[i], response_format: "wav" }), signal: ctl.signal }); }
      catch (e) { if (e.name === "AbortError") throw e; throw err("network"); }
      if (!r.ok) {
        let d = ""; try { d = (await r.json()).error.message; } catch {}
        throw err(r.status === 401 ? "gq_key" : /terms/i.test(d) ? "gq_terms" : r.status === 429 ? "gq_quota" : r.status === 403 || r.status === 404 || r.status === 400 ? "gq_denied" : "gq_http", d);
      }
      bufs.push(await decode(await r.arrayBuffer()));
    }
    if (bufs.length === 1) return { buf: bufs[0], align: null, rate: o.rate && o.rate !== 1 ? Math.min(1.15, Math.max(.9, o.rate)) : 1 };
    const sr = bufs[0].sampleRate, total = bufs.reduce((a, b) => a + b.length, 0), out = ac().createBuffer(1, total, sr);
    let off = 0; for (const b of bufs) { out.getChannelData(0).set(b.getChannelData(0), off); off += b.length; }
    return { buf: out, align: null, rate: 1 };
  } finally { release(); aborts.delete(ctl); }
}

/* Texte → son. Rejette avec une erreur typée si le moteur échoue. */
function synth(text, lang, engine, o = {}) {
  const p = engine === "groq" ? orpheus(text, { ...o, lang }) : elevenLabs(text, { ...o, lang });
  p.catch(() => {});
  return p;
}
function abortAll() { for (const c of aborts) c.abort(); aborts.clear(); waiting.length = 0; }
function stopPlaying() { if (playing) playing.stop(); }

/* Message lisible pour l'utilisateur, et blocage du moteur si l'échec est définitif */
function explain(engine, e) {
  const c = e && e.code;
  if (engine === "eleven") {
    if (c === "el_key") { down.eleven = 1; return "Clé ElevenLabs refusée : vérifie-la dans Réglages > Voix."; }
    if (c === "el_blocked") { down.eleven = 1; return "ElevenLabs bloque ce compte gratuit (activité inhabituelle). Désactive un éventuel VPN, ou utilise un autre compte."; }
    if (c === "el_quota") { down.eleven = 1; return "Quota gratuit ElevenLabs atteint : voix du navigateur en secours."; }
    if (c === "el_bad") return "ElevenLabs a refusé cette phrase" + (e.detail ? " : " + String(e.detail).slice(0, 80) : "") + ".";
  }
  if (engine === "groq") {
    if (c === "gq_terms") { down.groq = 1; return "Pour la voix Groq, accepte les conditions du modèle Orpheus dans la console Groq (console.groq.com/playground, modèle canopylabs/orpheus-v1-english)."; }
    if (c === "gq_denied" || c === "gq_quota" || c === "gq_key") { down.groq = 1; return "La voix Groq n'est pas disponible avec ton compte" + (e.detail ? " (" + String(e.detail).slice(0, 80) + ")" : "") + " : voix de secours."; }
  }
  if (c === "network") return "Voix réseau injoignable : voix de secours.";
  if (c === "noaudio" || c === "decode") return "Le son n'a pas pu être lu : voix de secours.";
  return "La voix a échoué : voix de secours.";
}

/* Liste des voix du compte ElevenLabs de l'utilisateur */
async function listEleven() {
  const s = st(); if (!s.elKey) throw err("el_key");
  let r; try { r = await fetch(EL + "/voices", { headers: { "xi-api-key": s.elKey.trim() } }); } catch { throw err("network"); }
  if (!r.ok) throw err(r.status === 401 ? "el_key" : "el_http");
  const j = await r.json();
  return (j.voices || []).map(v => ({ id: v.voice_id, name: v.name + (v.labels && v.labels.accent ? " (" + v.labels.accent + ")" : ""), cat: v.category || "" }));
}

window.Voice = {
  EL_VOICES, GROQ_VOICES, unlock, route, describe, synth, play, abortAll, stopPlaying, level, spectrum, explain, listEleven, applyFx,
  get playing() { return !!playing; },
  reset() { delete down.eleven; delete down.groq; }
};
})();
