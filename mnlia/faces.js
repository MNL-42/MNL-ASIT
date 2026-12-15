/* MNLIA — visages : base de personnes enregistrées et reconnaissance, entièrement sur l'appareil.
   Moteur : face-api (licence MIT) copié dans vendor/faceapi, chargé seulement à la première utilisation.
   Les photos et les informations restent dans la base IndexedDB du téléphone : rien n'est envoyé sur internet. Expose window.Faces. */
(() => {
"use strict";
const M = window.Mind;
const BASE = "vendor/faceapi/";
const DBN = "mnlia-faces", STO = "people";
const THR = { strict: 0.44, normal: 0.5, loose: 0.56 };   /* distance maximale entre deux visages pour dire « c'est la même personne » */
const MARGIN = 0.05;                                      /* écart minimal avec la deuxième personne la plus proche */
const MAXPEOPLE = 200, MAXDESC = 8;
const Q = { enrolScore: 0.7, enrolMin: 90, enrolSharp: 55, enrolYaw: 0.38, liveScore: 0.6, liveMin: 60, liveSharp: 25 };

const listeners = [];
const emit = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });

/* ---------- Moteur (chargé à la demande) ---------- */
let engine = null, loading = null, backend = "";
const loadScript = src => new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("moteur introuvable")); document.head.append(s); });
async function load(onStep) {
  if (engine) return engine;
  if (!loading) {
    loading = (async () => {
      if (onStep) onStep("Chargement du moteur de visages (environ 8 Mo, une seule fois)…");
      if (!window.faceapi) await loadScript(BASE + "face-api.js");
      const fa = window.faceapi, tf = fa.tf;
      let ok = false;
      for (const b of ["webgl", "cpu"]) { try { if (await tf.setBackend(b)) { await tf.ready(); backend = tf.getBackend(); ok = true; break; } } catch {} }
      if (!ok) throw new Error("moteur indisponible");
      const u = BASE + "models";
      await Promise.all([fa.nets.tinyFaceDetector.loadFromUri(u), fa.nets.faceLandmark68TinyNet.loadFromUri(u), fa.nets.faceRecognitionNet.loadFromUri(u)]);
      engine = fa;
      return fa;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

/* ---------- Base de personnes (IndexedDB) ---------- */
let dbp = null, people = [], loaded = false, broken = false;
const idb = () => dbp || (dbp = new Promise((ok, ko) => {
  if (!window.indexedDB) return ko(new Error("stockage indisponible"));
  const r = indexedDB.open(DBN, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STO, { keyPath: "id" });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; ko(r.error || new Error("stockage indisponible")); };
}));
async function tx(mode, fn) {
  const d = await idb();
  return new Promise((ok, ko) => {
    const t = d.transaction(STO, mode), s = t.objectStore(STO); let res;
    const r = fn(s); if (r) r.onsuccess = () => { res = r.result; };
    t.oncomplete = () => ok(res); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error || new Error("écriture refusée"));
  });
}
const f32 = d => d instanceof Float32Array ? d : Float32Array.from(d);
const str = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
function normalize(p) {
  const n = Math.min(p.photos.length, p.descriptors.length, MAXDESC);
  return {
    id: p.id || "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    created: p.created || Date.now(), updated: Date.now(),
    nom: str(p.nom, 60), postnom: str(p.postnom, 60), prenom: str(p.prenom, 60), relation: str(p.relation, 40), tel: str(p.tel, 30),
    notes: String(p.notes == null ? "" : p.notes).trim().slice(0, 600),
    photos: p.photos.slice(0, n), descriptors: p.descriptors.slice(0, n).map(f32)
  };
}
async function init() {
  if (loaded) return people;
  try { people = ((await tx("readonly", s => s.getAll())) || []).map(p => ({ ...p, descriptors: (p.descriptors || []).map(f32) })).sort((a, b) => a.created - b.created); }
  catch { people = []; broken = true; }
  loaded = true; emit();
  return people;
}
async function save(p) {
  const x = normalize(p);
  if (!x.nom && !x.prenom && !x.postnom) throw new Error("name");
  if (!x.descriptors.length) throw new Error("photo");
  if (!people.some(q => q.id === x.id) && people.length >= MAXPEOPLE) throw new Error("max");
  await tx("readwrite", s => s.put(x));
  const i = people.findIndex(q => q.id === x.id);
  if (i >= 0) people[i] = x; else people.push(x);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch {}
  emit();
  return x;
}
async function remove(id) { await tx("readwrite", s => s.delete(id)); people = people.filter(p => p.id !== id); emit(); }
async function clear() { await tx("readwrite", s => s.clear()); people = []; emit(); }
const list = () => people.slice();
const get = id => people.find(p => p.id === id);
const exportAll = () => people.map(p => ({ ...p, descriptors: p.descriptors.map(d => Array.from(d, v => +v.toFixed(5))) }));
async function importAll(arr) {
  let n = 0;
  if (!Array.isArray(arr)) return 0;
  for (const p of arr) {
    if (!p || !Array.isArray(p.photos) || !Array.isArray(p.descriptors)) continue;
    if (!p.descriptors.length || p.descriptors.some(d => !Array.isArray(d) || d.length !== 128 || d.some(v => typeof v !== "number"))) continue;
    if (!p.photos.every(t => typeof t === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(t))) continue;
    try { await save({ ...p, id: typeof p.id === "string" && /^p[\w]{3,24}$/.test(p.id) ? p.id : undefined, photos: p.photos, descriptors: p.descriptors }); n++; } catch {}
  }
  return n;
}

/* ---------- Noms ---------- */
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
const fullName = p => [p.nom && p.nom.toUpperCase(), p.postnom && p.postnom.toUpperCase(), cap(p.prenom)].filter(Boolean).join(" ");
const spoken = p => [cap(p.prenom), cap(p.nom && p.nom.toLowerCase())].filter(Boolean).join(" ") || cap(p.postnom) || "cette personne";

/* ---------- Correspondance ---------- */
const dist = (a, b) => { let s = 0; for (let i = 0; i < 128; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };
const threshold = () => THR[M.settings.get().faceStrict] || THR.normal;
function match(desc) {
  let best = null, second = Infinity;
  for (const p of people) {
    let d = Infinity;
    for (const x of p.descriptors) { const v = dist(desc, x); if (v < d) d = v; }
    if (!best || d < best.dist) { if (best) second = Math.min(second, best.dist); best = { person: p, dist: d }; }
    else if (d < second) second = d;
  }
  if (!best) return null;
  if (best.dist > threshold()) return { person: null, dist: best.dist, near: best.person };
  if (isFinite(second) && second - best.dist < MARGIN) return { person: null, dist: best.dist, near: best.person, ambiguous: true };
  return { person: best.person, dist: best.dist, second };
}

/* ---------- Détection, netteté, qualité ---------- */
async function detect(src, size = 320) {
  const fa = await load();
  const r = await fa.detectAllFaces(src, new fa.TinyFaceDetectorOptions({ inputSize: size, scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptors();
  return r.map(x => ({ box: { x: x.detection.box.x, y: x.detection.box.y, w: x.detection.box.width, h: x.detection.box.height }, score: x.detection.score, pts: x.landmarks.positions, descriptor: x.descriptor }));
}
const dims = s => s.videoWidth ? [s.videoWidth, s.videoHeight] : s.naturalWidth ? [s.naturalWidth, s.naturalHeight] : [s.width, s.height];
const clampBox = (b, W, H) => { const x = Math.max(0, b.x), y = Math.max(0, b.y); return { x, y, w: Math.max(1, Math.min(W, b.x + b.w) - x), h: Math.max(1, Math.min(H, b.y + b.h) - y) }; };
let shCv = null;
/* Netteté : variance du laplacien sur le visage ramené à 96 × 96 (plus c'est haut, plus c'est net) */
function sharpness(src, box) {
  const [W, H] = dims(src), b = clampBox(box, W, H), S = 96;
  const c = shCv || (shCv = document.createElement("canvas")); c.width = c.height = S;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data, g = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
  let sum = 0, sum2 = 0, n = 0;
  for (let j = 1; j < S - 1; j++) for (let i = 1; i < S - 1; i++) { const k = j * S + i, l = g[k - S] + g[k + S] + g[k - 1] + g[k + 1] - 4 * g[k]; sum += l; sum2 += l * l; n++; }
  return sum2 / n - (sum / n) ** 2;
}
/* Visage de face ? Position du nez par rapport au milieu des yeux, en distances entre les yeux (0 = de face) */
function yawOf(p) {
  const avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += p[i].x; return s / (b - a); };
  const l = avg(36, 42), r = avg(42, 48), iod = Math.abs(r - l) || 1;
  return (p[30].x - (l + r) / 2) / iod;
}
function thumb(src, box) {
  const [W, H] = dims(src), side = Math.max(box.w, box.h) * 1.5, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const sx = Math.max(0, cx - side / 2), sy = Math.max(0, cy - side / 2), sw = Math.min(W - sx, side), sh = Math.min(H - sy, side);
  const c = document.createElement("canvas"); c.width = c.height = 96;
  const x = c.getContext("2d"); x.fillStyle = "#031017"; x.fillRect(0, 0, 96, 96);
  const k = 96 / Math.max(sw, sh); x.drawImage(src, sx, sy, sw, sh, 0, 0, sw * k, sh * k);
  return c.toDataURL("image/jpeg", .72);
}
const WHY = {
  none: "Je ne vois aucun visage sur cette photo.",
  many: "Il y a plusieurs visages. Utilise une photo avec une seule personne.",
  small: "Le visage est trop petit. Rapproche-toi ou recadre la photo.",
  blur: "La photo est floue. Prends-la nette et bien éclairée.",
  side: "Le visage n'est pas de face. Prends-le bien de face.",
  unsure: "Le visage n'est pas assez clair (lumière, lunettes noires, masque ?)."
};
/* Photo d'inscription : un seul visage, net, de face, assez grand. Rend { ok, face } ou { ok:false, why } */
async function enrol(src) {
  const all = (await detect(src, 416)).filter(f => f.score >= 0.5).sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h);
  if (!all.length) return { ok: false, why: "none" };
  const f = all[0];
  if (all.length > 1 && all[1].box.w * all[1].box.h > .4 * f.box.w * f.box.h) return { ok: false, why: "many" };
  if (f.score < Q.enrolScore) return { ok: false, why: "unsure" };
  if (f.box.w < Q.enrolMin) return { ok: false, why: "small" };
  const sh = sharpness(src, f.box);
  if (sh < Q.enrolSharp) return { ok: false, why: "blur", sharp: sh };
  const yaw = yawOf(f.pts);
  if (Math.abs(yaw) > Q.enrolYaw) return { ok: false, why: "side", yaw };
  return { ok: true, face: { descriptor: Array.from(f.descriptor), thumb: thumb(src, f.box), score: f.score, sharp: sh, yaw, box: f.box } };
}
/* Image ou fichier → canvas de 1280 px au plus (redresse aussi les photos tournées) */
async function toCanvas(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { bmp = await new Promise((ok, ko) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); ko(new Error("image illisible")); }; i.src = u; }); }
  const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, s = Math.min(1, 1280 / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return c;
}

/* ---------- Lecture de la caméra ---------- */
const sc = { timer: 0, busy: false, prev: new Set(), prevUnk: 0, video: null, cb: null };
async function scanOnce(video) {
  if (!video || !video.videoWidth || video.readyState < 2) return null;
  const vw = video.videoWidth, vh = video.videoHeight;
  const det = await detect(video, 320);
  const faces = det.map(f => {
    const o = { box: f.box, score: f.score, small: f.box.w < Q.liveMin, descriptor: f.descriptor };
    o.sharp = sharpness(video, f.box); o.blurry = o.sharp < Q.liveSharp;
    if (f.score >= Q.liveScore && !o.small && !o.blurry) { const m = match(f.descriptor); if (m) { o.person = m.person; o.dist = m.dist; o.ambiguous = !!m.ambiguous; } o.usable = true; }
    return o;
  });
  return { t: Date.now(), vw, vh, faces };
}
/* Demande explicite (« qui est-ce ? ») : deux lectures rapprochées, une personne n'est retenue que si elle sort des deux */
async function identify(video) {
  const a = await scanOnce(video); if (!a) return null;
  await new Promise(r => setTimeout(r, 250));
  const b = await scanOnce(video) || a;
  const ids = new Set(a.faces.filter(f => f.person).map(f => f.person.id));
  for (const f of b.faces) { f.confirmed = !!(f.person && ids.has(f.person.id)); }
  b.people = [...new Map(b.faces.filter(f => f.confirmed).map(f => [f.person.id, f.person])).values()];
  b.unknown = b.faces.filter(f => f.usable && !f.person).length;
  return b;
}
async function tick() {
  if (sc.busy || !sc.video) return;
  sc.busy = true;
  try {
    const r = await scanOnce(sc.video);
    if (r && sc.video) {
      const now = new Set(); let unk = 0;
      for (const f of r.faces) {
        f.confirmed = !!(f.person && sc.prev.has(f.person.id));
        if (f.person) now.add(f.person.id); else if (f.usable) unk++;
      }
      r.people = [...new Map(r.faces.filter(f => f.confirmed).map(f => [f.person.id, f.person])).values()];
      r.unknown = unk >= 1 && sc.prevUnk >= 1 ? unk : 0;
      sc.prev = now; sc.prevUnk = unk;
      if (sc.cb) sc.cb(r);
    }
  } catch (e) { if (sc.cb) sc.cb({ error: e }); }
  finally { sc.busy = false; }
}
function scanStart(video, cb) {
  scanStop(); sc.video = video; sc.cb = cb; sc.prev = new Set(); sc.prevUnk = 0;
  const every = () => backend === "cpu" ? 1800 : 900;
  const loop = () => { sc.timer = setTimeout(async () => { if (!sc.video) return; await tick(); if (sc.video) loop(); }, every()); };
  loop();
}
function scanStop() { clearTimeout(sc.timer); sc.timer = 0; sc.video = null; sc.cb = null; sc.prev = new Set(); sc.prevUnk = 0; }

window.Faces = {
  load, init, list, count: () => people.length, get, save, remove, clear, exportAll, importAll,
  match, dist, detect, enrol, toCanvas, sharpness, scanOnce, identify, scanStart, scanStop,
  fullName, spoken, why: c => WHY[c] || "Photo refusée.", onChange: f => listeners.push(f),
  ready: () => !!engine, backend: () => backend, broken: () => broken, scanning: () => !!sc.video, busy: () => sc.busy,
  limits: { maxPeople: MAXPEOPLE, maxPhotos: MAXDESC }, Q
};
})();
