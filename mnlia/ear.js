/* MNLIA — oreille : micro permanent + détection de la voix + transcription Whisper de Groq.
   Pas de bip de reconnaissance vocale, bonne compréhension du français, marche aussi sur iPhone. Expose window.Ear. */
(() => {
"use strict";
const M = window.Mind;
const AC = window.AudioContext || window.webkitAudioContext;
const supported = () => !!(AC && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && M.hasKey());
/* Whisper « invente » parfois des phrases sur du bruit : on les écarte */
const GHOST = /sous-?titr|amara\.org|merci d'avoir regard|abonnez-vous|thanks for watching|^\s*[♪\[(]?\s*musique\s*[♪\])]?\s*$/i;

function wav(chunks, rate) {
  let n = 0; for (const c of chunks) n += c.length;
  const step = rate / 16000, len = Math.floor(n / step), pcm = new Int16Array(len);
  const flat = new Float32Array(n); let o = 0; for (const c of chunks) { flat.set(c, o); o += c.length; }
  for (let i = 0; i < len; i++) {
    const a = Math.floor(i * step), b = Math.min(n, Math.floor((i + 1) * step)); let s = 0;
    for (let j = a; j < b; j++) s += flat[j];
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + len * 2), dv = new DataView(buf);
  const w = (p, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(p + i, t.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + len * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, len * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: "audio/wav" });
}

async function transcribe(blob, lang) {
  const fd = new FormData();
  fd.append("file", blob, "voix.wav"); fd.append("model", "whisper-large-v3-turbo"); fd.append("language", lang || "fr");
  fd.append("temperature", "0"); fd.append("response_format", "json"); fd.append("prompt", "Mnélia, MNLIA, protocole, Mur de Jéricho, Kinshasa.");
  let r;
  try { r = await fetch(M.API + "/audio/transcriptions", { method: "POST", headers: { authorization: "Bearer " + M.settings.get().groqKey.trim() }, body: fd }); }
  catch { throw Object.assign(new Error("network"), { code: "network" }); }
  if (!r.ok) {
    let d = ""; try { d = (await r.json()).error.message; } catch {}
    throw Object.assign(new Error("http"), { code: r.status === 401 ? "bad_key" : r.status === 429 ? "rate" : "http", detail: d });
  }
  const j = await r.json();
  return String(j.text || "").trim();
}

let run = null;
/* Écoute continue. opts : onText(texte), onState("wait"|"hear"|"send"), onError(e), shouldPause(), once, lang */
async function start(opts) {
  if (run) stop();
  const my = run = { opts, alive: true };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { run = null; throw e; }
  if (!my.alive) { stream.getTracks().forEach(t => t.stop()); return; }
  const ctx = new AC(), src = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain();
  mute.gain.value = 0; src.connect(node); node.connect(mute); mute.connect(ctx.destination);
  Object.assign(my, { stream, ctx, node, src, mute });
  const rate = ctx.sampleRate, blockMs = 4096 / rate * 1000;
  let floor = .006, pre = [], rec = null, hot = 0, quiet = 0, sinceStart = 0;
  const state = s => { if (my.state !== s) { my.state = s; if (opts.onState) opts.onState(s); } };
  state("wait");
  node.onaudioprocess = ev => {
    if (!my.alive) return;
    const d = ev.inputBuffer.getChannelData(0); let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const rms = Math.sqrt(s / d.length), thr = Math.max(.014, floor * 3.4);
    if (opts.shouldPause && opts.shouldPause()) { rec = null; pre = []; hot = 0; quiet = 0; state("wait"); return; }
    const copy = new Float32Array(d);
    if (!rec) {
      if (rms < thr) floor = floor * .96 + rms * .04;
      pre.push(copy); if (pre.length > 4) pre.shift();
      hot = rms > thr ? hot + 1 : 0;
      if (hot >= 2) { rec = { chunks: pre.slice(), voiced: 0 }; pre = []; quiet = 0; sinceStart = 0; state("hear"); }
      return;
    }
    rec.chunks.push(copy); sinceStart += blockMs;
    if (rms > thr * .75) { quiet = 0; rec.voiced += blockMs; } else quiet += blockMs;
    if (quiet > 950 || sinceStart > 22000) {
      const r = rec; rec = null; hot = 0; quiet = 0;
      if (r.voiced < 350) { state("wait"); return; }
      state("send");
      transcribe(wav(r.chunks, rate), opts.lang).then(text => {
        if (!my.alive) return;
        state("wait");
        if (text.length < 2 || GHOST.test(text)) return;
        if (opts.onText) opts.onText(text);
        if (opts.once) stop();
      }).catch(e => { if (!my.alive) return; state("wait"); if (opts.onError) opts.onError(e); });
    }
  };
}
function stop() {
  const r = run; run = null; if (!r) return;
  r.alive = false;
  try { r.node.onaudioprocess = null; r.src.disconnect(); r.node.disconnect(); r.mute.disconnect(); } catch {}
  try { r.stream.getTracks().forEach(t => t.stop()); } catch {}
  try { r.ctx.close(); } catch {}
  if (r.opts.onState) r.opts.onState("off");
}

window.Ear = { supported, start, stop, transcribe, wav, get active() { return !!run; } };
})();
