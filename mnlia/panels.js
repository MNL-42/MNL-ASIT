/* MNLIA — écrans flottants (widgets) : « affiche l'heure en haut à droite », « ajoute un écran météo ici »…
   Chaque écran se déplace au doigt (barre de titre), se redimensionne, se ferme, et se souvient de sa place.
   Expose window.Panels. Tout reste dans le téléphone (localStorage). */
(() => {
"use strict";
const M = window.Mind, T = window.Tools;
const layer = document.getElementById("panels");
if (!layer || !M || !T) { window.Panels = null; return; }
const $ = id => document.getElementById(id);
const KEY = "mnlia.panels", MAX = 10;
const hooks = {};   /* branchés par app.js : say, toast, alarm, toggleProtocol, build */
const strip = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const low = s => strip(s).toLowerCase();
const uid = () => Math.random().toString(36).slice(2, 8);
const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
const pad2 = n => String(n).padStart(2, "0");
const h = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const ICON = {
  refresh: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/></svg>',
  size: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
const iconBtn = (cls, label, svg) => { const b = h("button", cls); b.type = "button"; b.setAttribute("aria-label", label); b.title = label; b.innerHTML = svg; return b; };
const safe = u => /^https?:\/\//i.test(u || "") ? u : "";
const fmtClock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return (hh ? hh + ":" + pad2(mm) : pad2(mm)) + ":" + pad2(ss); };
const fmtSpoken = ms => { const m = Math.round(ms / 6e4), hh = Math.floor(m / 60), mm = m % 60; if (ms < 6e4) return Math.round(ms / 1000) + " secondes"; return (hh ? hh + (hh > 1 ? " heures" : " heure") + (mm ? " " + mm : "") : mm + (mm > 1 ? " minutes" : " minute")); };
const splitItems = t => String(t || "").split(/\n|;|,/).map(x => x.replace(/^[\s\-•*☐✓]+/, "").trim()).filter(Boolean).map(x => x.slice(0, 120));
const caps = s => s.replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

/* ---------- Emplacements ---------- */
const ZONES = { "haut gauche": [-1, -1], "haut": [0, -1], "haut droite": [1, -1], "gauche": [-1, 0], "centre": [0, 0], "droite": [1, 0], "bas gauche": [-1, 1], "bas": [0, 1], "bas droite": [1, 1] };
const ZONE_FR = { "haut gauche": "en haut à gauche", "haut": "en haut", "haut droite": "en haut à droite", "gauche": "à gauche", "centre": "au centre", "droite": "à droite", "bas gauche": "en bas à gauche", "bas": "en bas", "bas droite": "en bas à droite" };
const ZONE_BY = {}; for (const [k, v] of Object.entries(ZONES)) ZONE_BY[v.join(",")] = k;
const AUTO = ["haut droite", "haut gauche", "bas gauche", "bas droite", "haut", "bas"];
function parseWhere(s) {
  s = low(s || "").replace(/[’'\-]/g, " ");
  if (/\b(ici|la bas|la haut|par ici|par la|here|over there)\b/.test(s)) return "here";
  const top = /\b(haut|dessus|top|up)\b/.test(s), bot = /\b(bas|dessous|bottom|down)\b/.test(s), mid = /\b(milieu|centre|center|middle)\b/.test(s);
  const l = /\b(gauche|left)\b/.test(s), r = /\b(droite|right)\b/.test(s);
  if (!(top || bot || mid || l || r)) return null;
  return ZONE_BY[(l ? -1 : r ? 1 : 0) + "," + (top ? -1 : bot ? 1 : 0)] || null;
}
const parseSize = s => { s = low(s || ""); return /\b(petit|petite|mini|minuscule|reduit|small)\b/.test(s) ? "s" : /\b(moyen|moyenne|medium)\b/.test(s) ? "m" : /\b(grand|grande|gros|grosse|large|enorme|geant|plein ecran)\b/.test(s) ? "l" : null; };
const SIZE_FR = { s: "petit", m: "moyen", l: "grand" };

/* Zone utile de l'écran : sous le titre, au-dessus de la zone de saisie */
function area() {
  const r = layer.getBoundingClientRect(), hd = document.querySelector("header"), dk = $("dock");
  const num = (e, k, d) => { try { return parseFloat(getComputedStyle(e)[k]) || d; } catch { return d; } };
  const padT = hd ? num(hd, "paddingTop", 14) : 14, padB = dk ? num(dk, "paddingBottom", 16) : 16, padL = hd ? num(hd, "paddingLeft", 16) : 16, padR = hd ? num(hd, "paddingRight", 16) : 16;
  return { W: r.width, H: r.height, left: padL, right: r.width - padR, top: padT + 56, bottom: r.height - (padB + 120), minY: padT, gap: 8 };
}
const widthFor = (size, a) => Math.round(clamp((a.right - a.left) * ({ s: .44, m: .64, l: 1 }[size] || .64), 130, 520));

/* ---------- État ---------- */
let panels = [], zTop = 1, placing = null, saveT = 0;
const listeners = [];
const changed = () => listeners.forEach(f => { try { f(); } catch {} });
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(panels.map(p => ({ id: p.id, kind: p.kind, title: p.title || "", size: p.size, cx: +p.cx.toFixed(4), cy: +p.cy.toFixed(4), z: p.z, by: p.by || "", data: p.data })))); } catch {}
  }, 120);
  changed();
}
const bus = [];   /* écrans qui réagissent aux changements de l'application (protocoles…) */
M.on(() => bus.forEach(f => { try { f(); } catch {} }));

/* ---------- Types d'écrans ---------- */
const KINDS = {
  clock: {
    label: "Heure", size: "s", single: true, id: d => d.place || d.tz || "",
    init(p, s) { if (s.place) p.data.place = s.place; },
    build(p, box, api) {
      const t = h("div", "ck-t"), hm = h("span"), ss = h("span", "ck-s"), d = h("div", "ck-d"); t.append(hm, ss); box.append(t, d);
      let tz = p.data.tz || undefined;
      const tick = () => {
        const n = new Date(); let o = { timeZone: tz }, a;
        try { a = n.toLocaleTimeString("fr-FR", { ...o, hour: "2-digit", minute: "2-digit" }); const ds = n.toLocaleDateString("fr-FR", { ...o, weekday: "long", day: "numeric", month: "long" }); d.textContent = (p.data.name || p.data.place ? (p.data.name || p.data.place) + " · " : "") + ds.charAt(0).toUpperCase() + ds.slice(1); }
        catch { tz = undefined; return tick(); }
        hm.textContent = a; ss.textContent = ":" + pad2(n.getSeconds());
      };
      tick(); const iv = setInterval(tick, 1000);
      if (p.data.place && !p.data.tz) T.geocode(p.data.place).then(g => { if (g.tz) { p.data.tz = g.tz; p.data.name = g.name.split(",")[0]; tz = g.tz; api.save(); tick(); } else d.textContent = "Fuseau inconnu"; }).catch(() => { d.textContent = "Lieu introuvable"; });
      return { destroy() { clearInterval(iv); } };
    }
  },
  weather: {
    label: "Météo", size: "m", single: true, id: d => d.place || "",
    init(p, s) { if (s.place) p.data.place = s.place; },
    build(p, box, api) {
      const nm = h("div", "wx-n"), big = h("div", "wx-t"), cond = h("div", "wx-c"), info = h("div", "wx-i"), days = h("div", "wx-d"), err = h("div", "pn-err"); box.append(nm, big, cond, info, days, err);
      const paint = w => {
        nm.textContent = w.name.toUpperCase(); big.textContent = w.temp + "°"; cond.textContent = w.cond.charAt(0).toUpperCase() + w.cond.slice(1);
        info.textContent = "Ressenti " + w.feel + "° · humidité " + w.hum + " % · vent " + w.wind + " km/h";
        days.replaceChildren(...w.days.map(x => { const c = h("div", "wx-day"); c.append(h("b", null, x.d), h("span", null, x.min + "–" + x.max + "°"), h("i", null, "pluie " + x.rain + " %")); return c; }));
      };
      let busy = false;
      const load = async () => {
        if (busy) return; busy = true; err.textContent = "";
        try {
          const { loc, c, d, w } = await T.weatherData(p.data.place);
          const o = { name: loc.name.split(",")[0], temp: Math.round(c.temperature_2m), cond: w(c.weather_code), feel: Math.round(c.apparent_temperature), hum: c.relative_humidity_2m, wind: Math.round(c.wind_speed_10m), t: Date.now(),
            days: [0, 1, 2].map(i => ({ d: i === 0 || !d.time || !d.time[i] ? ["auj.", "demain", "après"][i] : new Date(d.time[i] + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short" }), min: Math.round(d.temperature_2m_min[i]), max: Math.round(d.temperature_2m_max[i]), rain: d.precipitation_probability_max[i] ?? 0 })) };
          p.data.last = o; api.save(); paint(o);
        } catch (e) { err.textContent = (p.data.last ? "Hors ligne : dernières données de " + new Date(p.data.last.t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + ". " : "Météo indisponible : ") + String(e.message || e).slice(0, 90); }
        busy = false;
      };
      if (p.data.last) paint(p.data.last); else big.textContent = "…";
      load(); const iv = setInterval(load, 15 * 6e4);
      return { refresh: load, destroy() { clearInterval(iv); } };
    }
  },
  note: {
    label: "Note", size: "m",
    init(p, s) { p.data.text = s.text || ""; },
    build(p, box, api) {
      const ta = h("textarea", "nt"); ta.placeholder = "Écris ici…"; ta.maxLength = 2000; ta.setAttribute("aria-label", "Note");
      const fit = () => { ta.rows = clamp(ta.value.split("\n").length + (ta.value.length > 120 ? 1 : 0), 3, 9); };
      ta.value = p.data.text || ""; fit(); let tm = 0;
      ta.addEventListener("input", () => { p.data.text = ta.value; fit(); clearTimeout(tm); tm = setTimeout(api.save, 300); });
      box.append(ta);
      p.update = (text, append) => { ta.value = append && ta.value ? ta.value + "\n" + text : text; p.data.text = ta.value; fit(); api.save(); };
    }
  },
  list: {
    label: "Liste", size: "m",
    init(p, s) { p.data.items = splitItems(s.text).map(t => ({ t })); },
    build(p, box, api) {
      p.data.items = p.data.items || [];
      const ul = h("ul", "ls"), form = h("form", "ls-f"), inp = h("input"), add = iconBtn("pb", "Ajouter", '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'); add.type = "submit";
      inp.placeholder = "Ajouter…"; inp.maxLength = 120; inp.setAttribute("aria-label", "Nouvel élément"); inp.enterKeyHint = "done"; form.append(inp, add);
      const clear = h("button", "ls-clr", "Retirer les éléments cochés"); clear.type = "button";
      const draw = () => {
        ul.replaceChildren(...(p.data.items.length ? p.data.items.map((it, i) => {
          const li = h("li", it.d ? "done" : ""), b = h("button", "ls-b"); b.type = "button"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", String(!!it.d));
          b.append(h("i", "ls-x"), h("span", null, it.t)); b.onclick = () => { it.d = !it.d; api.save(); draw(); };
          const del = iconBtn("ls-del", "Retirer", ICON.close); del.onclick = () => { p.data.items.splice(i, 1); api.save(); draw(); };
          li.append(b, del); return li;
        }) : [h("li", "ls-empty", "Liste vide")]));
        clear.hidden = !p.data.items.some(x => x.d);
      };
      form.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (v) { p.data.items.push({ t: v.slice(0, 120) }); inp.value = ""; api.save(); draw(); } };
      clear.onclick = () => { p.data.items = p.data.items.filter(x => !x.d); api.save(); draw(); };
      p.update = (text, append = true) => { if (!append) p.data.items = []; for (const t of splitItems(text)) p.data.items.push({ t }); api.save(); draw(); };
      draw(); box.append(ul, form, clear);
    }
  },
  timer: {
    label: "Minuteur", size: "s",
    init(p, s) { const ms = Math.max(1000, Math.round((+s.minutes || 5) * 6e4)); Object.assign(p.data, { total: ms, end: Date.now() + ms, left: 0, fired: false, label: s.title || "" }); },
    build(p, box, api) {
      const d = p.data, big = h("div", "tm-t"), bar = h("div", "tm-b"), fill = h("i"), row = h("div", "tm-r"); bar.append(fill);
      const go = h("button", "tm-btn"), rst = h("button", "tm-btn", "Recommencer"), plus = h("button", "tm-btn", "+1 min"); [go, rst, plus].forEach(b => { b.type = "button"; }); row.append(go, rst, plus);
      const lab = h("div", "tm-l"); box.append(lab, big, bar, row);
      const rem = () => d.end ? d.end - Date.now() : d.left;
      const paint = () => {
        const r = rem(); big.textContent = fmtClock(r); fill.style.width = clamp(100 - r / d.total * 100, 0, 100) + "%";
        go.textContent = d.end ? "Pause" : r <= 0 ? "Relancer" : "Reprendre"; lab.textContent = d.label || ""; lab.hidden = !d.label; box.parentElement.classList.toggle("done", r <= 0);
      };
      const tick = () => { if (d.end && d.end - Date.now() <= 0) { d.end = 0; d.left = 0; if (!d.fired) { d.fired = true; api.save(); if (hooks.alarm) hooks.alarm("Le minuteur" + (d.label ? " « " + d.label + " »" : "") + " est terminé."); } } paint(); };
      go.onclick = () => { if (d.end) { d.left = rem(); d.end = 0; } else { if (rem() <= 0) { d.left = d.total; d.fired = false; } d.end = Date.now() + d.left; } api.save(); paint(); };
      rst.onclick = () => { d.left = 0; d.end = Date.now() + d.total; d.fired = false; api.save(); paint(); };
      plus.onclick = () => { if (d.end) d.end += 6e4; else d.left += 6e4; d.total += 6e4; d.fired = false; api.save(); paint(); };
      p.ctl = a => { if (a === "pause" && d.end) { d.left = rem(); d.end = 0; } else if (a === "resume" && !d.end) { if (rem() <= 0) { d.left = d.total; d.fired = false; } d.end = Date.now() + d.left; } else if (a === "reset") { d.left = 0; d.end = Date.now() + d.total; d.fired = false; } api.save(); paint(); };
      tick(); const iv = setInterval(tick, 250);
      return { destroy() { clearInterval(iv); } };
    }
  },
  stopwatch: {
    label: "Chrono", size: "s",
    init(p) { p.data.acc = 0; p.data.start = Date.now(); },
    build(p, box, api) {
      const d = p.data, big = h("div", "tm-t"), row = h("div", "tm-r"), go = h("button", "tm-btn"), rst = h("button", "tm-btn", "Zéro"); [go, rst].forEach(b => { b.type = "button"; }); row.append(go, rst); box.append(big, row);
      const el = () => (d.acc || 0) + (d.start ? Date.now() - d.start : 0);
      const paint = () => { const ms = el(), s = Math.floor(ms / 1000); big.textContent = Math.floor(s / 60) + ":" + pad2(s % 60) + "." + Math.floor(ms % 1000 / 100); go.textContent = d.start ? "Stop" : "Départ"; };
      go.onclick = () => { if (d.start) { d.acc = el(); d.start = 0; } else d.start = Date.now(); api.save(); paint(); };
      rst.onclick = () => { d.acc = 0; d.start = d.start ? Date.now() : 0; api.save(); paint(); };
      p.ctl = a => { if (a === "pause" && d.start) { d.acc = el(); d.start = 0; } else if (a === "resume" && !d.start) d.start = Date.now(); else if (a === "reset") { d.acc = 0; d.start = d.start ? Date.now() : 0; } api.save(); paint(); };
      paint(); const iv = setInterval(() => { if (d.start) paint(); }, 100);
      return { destroy() { clearInterval(iv); } };
    }
  },
  text: {
    label: "Texte", size: "m",
    init(p, s) { p.data.text = String(s.text || "").slice(0, 3000); },
    build(p, box, api) {
      const body = h("div", "tx");
      const draw = () => body.replaceChildren(...String(p.data.text || "").split("\n").filter(l => l.trim()).map(l => { const b = /^\s*(?:[-•*]|\d+[.)])\s+/.test(l); return h("div", b ? "tx-b" : "tx-p", l.replace(/^\s*(?:[-•*]\s+)/, "").replace(/[*_#`]/g, "")); }));
      p.update = (text, append) => { p.data.text = (append && p.data.text ? p.data.text + "\n" + text : String(text)).slice(0, 3000); api.save(); draw(); };
      draw(); box.append(body);
    }
  },
  search: {
    label: "Recherche", size: "l", single: true, id: d => d.q || "",
    init(p, s) { p.data.q = s.query || "actualités du jour"; },
    build(p, box, api) {
      const q = h("div", "sr-q"), ans = h("div", "sr-a"), ul = h("ul", "sr-l"), err = h("div", "pn-err"); box.append(q, ans, ul, err);
      const paint = r => {
        ans.textContent = (r.answer || "").slice(0, 420) + ((r.answer || "").length > 420 ? "…" : "");
        ul.replaceChildren(...r.results.slice(0, 4).map(x => { const li = h("li"), u = safe(x.url); if (u) { const a = h("a", null, x.title || u); a.href = u; a.target = "_blank"; a.rel = "noopener"; li.append(a); } else li.append(h("span", null, x.title)); return li; }));
      };
      let busy = false;
      const load = async () => {
        if (busy) return; busy = true; err.textContent = ""; q.textContent = p.data.q;
        try { const r = await T.searchRaw(p.data.q); p.data.last = { answer: r.answer || "", results: r.results.slice(0, 4).map(x => ({ title: x.title || "", url: x.url || "" })), t: Date.now() }; api.save(); paint(p.data.last); }
        catch (e) { err.textContent = (p.data.last ? "Hors ligne : derniers résultats gardés. " : "Recherche indisponible : ") + String(e.message || e).slice(0, 90); }
        busy = false;
      };
      q.textContent = p.data.q; if (p.data.last) paint(p.data.last); else ans.textContent = "Recherche en cours…";
      if (!p.data.last || Date.now() - p.data.last.t > 20 * 6e4) load();
      return { refresh: load };
    }
  },
  wiki: {
    label: "Wikipédia", size: "l", single: true, id: d => d.q || "",
    init(p, s) { p.data.q = s.query || ""; },
    build(p, box, api) {
      const t = h("div", "wk-t"), body = h("div", "tx-p"), link = h("a", "wk-l", "Lire sur Wikipédia"), err = h("div", "pn-err"); link.target = "_blank"; link.rel = "noopener"; link.hidden = true; box.append(t, body, link, err);
      const paint = w => { t.textContent = w.title; body.textContent = w.text.slice(0, 520) + (w.text.length > 520 ? "…" : ""); const u = safe(w.url); link.hidden = !u; if (u) link.href = u; };
      let busy = false;
      const load = async () => {
        if (busy) return; busy = true; err.textContent = "";
        try { const w = await T.wikiData(p.data.q); if (!w) err.textContent = "Aucun article pour « " + p.data.q + " »."; else { p.data.last = w; api.save(); paint(w); } }
        catch (e) { err.textContent = (p.data.last ? "Hors ligne. " : "Wikipédia indisponible : ") + String(e.message || e).slice(0, 80); }
        busy = false;
      };
      t.textContent = p.data.q; if (p.data.last) paint(p.data.last); else body.textContent = "Chargement…";
      if (!p.data.last) load();
      return { refresh: load };
    }
  },
  reminders: {
    label: "Rappels", size: "m", single: true, id: () => "",
    build(p, box, api) {
      const ul = h("ul", "rm"); box.append(ul); let sig = "";
      const draw = () => {
        const l = T.reminders.list(), s = JSON.stringify(l); if (s === sig) return; sig = s;
        ul.replaceChildren(...(l.length ? l.map(r => { const li = h("li"), x = iconBtn("ls-del", "Annuler le rappel", ICON.close); x.onclick = () => { T.reminders.remove(r.id); sig = ""; draw(); };
          li.append(h("b", null, new Date(r.at).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })), h("span", null, r.text), x); return li; }) : [h("li", "ls-empty", "Aucun rappel. Dis : « rappelle-moi dans dix minutes de… »")]));
      };
      draw(); const iv = setInterval(draw, 4000);
      return { destroy() { clearInterval(iv); } };
    }
  },
  protocols: {
    label: "Protocoles", size: "m", single: true, id: () => "",
    build(p, box, api) {
      const wrap = h("div", "pr");
      const draw = () => wrap.replaceChildren(...M.protocols.list().map(x => { const b = h("button", "pr-b" + (M.protocols.isActive(x.id) ? " on" : ""), x.name); b.type = "button"; b.setAttribute("aria-pressed", String(M.protocols.isActive(x.id))); b.onclick = () => { if (hooks.toggleProtocol) hooks.toggleProtocol(x.id); }; return b; }));
      draw(); box.append(wrap); bus.push(draw);
      return { destroy() { const i = bus.indexOf(draw); if (i >= 0) bus.splice(i, 1); } };
    }
  },
  status: {
    label: "Système", size: "s", single: true, id: () => "",
    build(p, box, api) {
      const ul = h("ul", "st"); box.append(ul); let bat = null;
      const row = (k, v) => { const li = h("li"); li.append(h("b", null, k), h("span", null, v)); return li; };
      const draw = () => {
        const c = navigator.connection, e = M.effects(), rows = [];
        if (bat) rows.push(row("Batterie", Math.round(bat.level * 100) + " %" + (bat.charging ? " · en charge" : "")));
        rows.push(row("Réseau", navigator.onLine ? "en ligne" + (c && c.effectiveType ? " · " + c.effectiveType : "") : "hors ligne"));
        rows.push(row("Cerveau", M.hasKey() ? M.settings.get().model.split("/").pop() : "clé manquante"));
        rows.push(row("Mémoire", M.memory.list().length + " souvenir" + (M.memory.list().length > 1 ? "s" : "")));
        rows.push(row("Protocoles", e.names.length ? e.names.join(", ") : "aucun"));
        if (hooks.build) rows.push(row("Version", hooks.build));
        ul.replaceChildren(...rows);
      };
      if (navigator.getBattery) navigator.getBattery().then(b => { bat = b; ["levelchange", "chargingchange"].forEach(ev => b.addEventListener(ev, draw)); draw(); }).catch(() => {});
      addEventListener("online", draw); addEventListener("offline", draw);
      draw(); const iv = setInterval(draw, 15000); bus.push(draw);
      return { destroy() { clearInterval(iv); const i = bus.indexOf(draw); if (i >= 0) bus.splice(i, 1); removeEventListener("online", draw); removeEventListener("offline", draw); } };
    }
  }
};
const NOUN = { clock: "l'heure", weather: "la météo", note: "ta note", list: "ta liste", timer: "le minuteur", stopwatch: "le chronomètre", text: "ton texte", search: "les résultats", wiki: "l'article", reminders: "tes rappels", protocols: "les protocoles", status: "l'état du système" };

/* ---------- Montage d'un écran ---------- */
function titleOf(p) { return p.title || KINDS[p.kind].label; }
function mount(p) {
  const K = KINDS[p.kind];
  const el = h("div", "pn " + p.size), hd = h("div", "ph"), tt = h("span", "pt", titleOf(p).toUpperCase()), act = h("span", "pa"), box = h("div", "pc");
  el.dataset.id = p.id; el.dataset.kind = p.kind; el.style.zIndex = p.z;
  el.setAttribute("role", "group"); el.setAttribute("aria-label", "Écran " + titleOf(p));
  const bRef = iconBtn("pb", "Actualiser", ICON.refresh), bSize = iconBtn("pb", "Changer la taille", ICON.size), bClose = iconBtn("pb", "Fermer cet écran", ICON.close);
  act.append(bRef, bSize, bClose); hd.append(tt, act); el.append(hd, box); layer.append(el);
  p.el = el; p.tt = tt;
  const api = { save, title: t => { tt.textContent = t.toUpperCase(); el.setAttribute("aria-label", "Écran " + t); } };
  const inst = K.build(p, box, api) || {};
  p.inst = inst; bRef.hidden = !inst.refresh;
  bRef.onclick = () => inst.refresh && inst.refresh();
  bSize.onclick = () => setSize(p, p.size === "s" ? "m" : p.size === "m" ? "l" : "s");
  bClose.onclick = () => remove(p);
  /* au premier plan dès qu'on le touche */
  el.addEventListener("pointerdown", () => { if (p.z !== zTop) { p.z = ++zTop; el.style.zIndex = p.z; } }, true);
  /* glisser par la barre de titre */
  let id = null, sx = 0, sy = 0, ox = 0, oy = 0;
  hd.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    id = e.pointerId; try { hd.setPointerCapture(id); } catch {} sx = e.clientX; sy = e.clientY; ox = el.offsetLeft; oy = el.offsetTop; p.dragging = true; el.classList.add("drag");
  });
  hd.addEventListener("pointermove", e => {
    if (e.pointerId !== id) return;
    const a = area(), w = el.offsetWidth, hg = el.offsetHeight;
    el.style.left = clamp(ox + e.clientX - sx, 6, a.W - w - 6) + "px"; el.style.top = clamp(oy + e.clientY - sy, a.minY, a.H - hg - 6) + "px";
  });
  const end = e => { if (e.pointerId !== id) return; id = null; p.dragging = false; el.classList.remove("drag"); record(p); save(); };
  hd.addEventListener("pointerup", end); hd.addEventListener("pointercancel", end);
  /* garde l'écran entier visible quand son contenu change de taille */
  if (window.ResizeObserver) {
    p.lastH = 0;
    p.ro = new ResizeObserver(() => {
      if (p.dragging || !el.isConnected) return;
      const hg = el.offsetHeight;
      if (p.lastH && hg !== p.lastH && p.cy > .5) el.style.top = (el.offsetTop + p.lastH - hg) + "px";
      p.lastH = hg; fit(p); record(p);
    });
    p.ro.observe(el);
  }
  return p;
}
function fit(p) {
  const a = area(), el = p.el, w = el.offsetWidth, hg = el.offsetHeight;
  el.style.left = clamp(el.offsetLeft, 6, a.W - w - 6) + "px"; el.style.top = clamp(el.offsetTop, a.minY, a.H - hg - 6) + "px";
}
function record(p) { const a = area(); if (!a.W || !a.H) return; p.cx = (p.el.offsetLeft + p.el.offsetWidth / 2) / a.W; p.cy = (p.el.offsetTop + p.el.offsetHeight / 2) / a.H; }
/* Place un écran à partir de son centre mémorisé (fractions de l'écran) */
function applyPos(p) {
  const a = area(), el = p.el; el.style.width = widthFor(p.size, a) + "px";
  const w = el.offsetWidth, hg = el.offsetHeight;
  el.style.left = clamp(p.cx * a.W - w / 2, 6, a.W - w - 6) + "px"; el.style.top = clamp(p.cy * a.H - hg / 2, a.minY, a.H - hg - 6) + "px";
}
const rectOf = q => ({ x: q.el.offsetLeft, y: q.el.offsetTop, w: q.el.offsetWidth, h: q.el.offsetHeight });
const hits = (r, x, y, w, hg) => x < r.x + r.w - 4 && x + w > r.x + 4 && y < r.y + r.h - 4 && y + hg > r.y + 4;
function zoneXY(zone, w, hg, a) {
  const [hh, vv] = ZONES[zone];
  return { x: hh < 0 ? a.left : hh > 0 ? a.right - w : (a.left + a.right - w) / 2, y: vv < 0 ? a.top : vv > 0 ? a.bottom - hg : (a.top + a.bottom - hg) / 2 };
}
/* Dans une zone : si elle est occupée, l'écran s'empile à côté (vers le bas, ou vers le haut en bas d'écran) */
function placeZone(p, zone) {
  const a = area(), el = p.el; el.style.width = widthFor(p.size, a) + "px";
  const w = el.offsetWidth, hg = el.offsetHeight, others = panels.filter(q => q !== p && q.el).map(rectOf);
  let { x, y } = zoneXY(zone, w, hg, a);
  const down = ZONES[zone][1] <= 0;
  for (let i = 0; i < 12; i++) {
    const o = others.find(r => hits(r, x, y, w, hg)); if (!o) break;
    const ny = down ? o.y + o.h + a.gap : o.y - hg - a.gap;
    if (ny < a.minY || ny + hg > a.H - 6) { ({ x, y } = zoneXY(zone, w, hg, a)); break; }
    y = ny;
  }
  el.style.left = clamp(x, 6, a.W - w - 6) + "px"; el.style.top = clamp(y, a.minY, a.H - hg - 6) + "px"; record(p);
}
/* Sans consigne : premier coin libre, sinon on empile en haut à droite */
function placeAuto(p) {
  const a = area(), el = p.el; el.style.width = widthFor(p.size, a) + "px";
  const w = el.offsetWidth, hg = el.offsetHeight, others = panels.filter(q => q !== p && q.el).map(rectOf);
  for (const z of AUTO) { const { x, y } = zoneXY(z, w, hg, a); if (!others.some(r => hits(r, x, y, w, hg))) { el.style.left = clamp(x, 6, a.W - w - 6) + "px"; el.style.top = clamp(y, a.minY, a.H - hg - 6) + "px"; record(p); return z; } }
  placeZone(p, "haut droite"); return "haut droite";
}
function placeAt(p, x, y) {
  const a = area(), el = p.el; el.style.width = widthFor(p.size, a) + "px";
  const w = el.offsetWidth, hg = el.offsetHeight;
  el.style.left = clamp(x - w / 2, 6, a.W - w - 6) + "px"; el.style.top = clamp(y - hg / 2, a.minY, a.H - hg - 6) + "px"; record(p);
}
function setSize(p, size) {
  p.size = size; p.el.className = "pn " + size + (p.el.classList.contains("done") ? " done" : "");
  applyPos(p); applyPos(p); record(p); save();
}
function front(p) { p.z = ++zTop; p.el.style.zIndex = p.z; save(); }
function remove(p) {
  if (p.inst && p.inst.destroy) p.inst.destroy();
  if (p.ro) p.ro.disconnect();
  p.el.remove(); panels = panels.filter(q => q !== p); save();
}
function closeAll(by) { for (const p of panels.slice()) if (!by || p.by === by) remove(p); }

/* Crée un écran. where : emplacement (zone) ; at : {x, y} en pixels ; sans rien : emplacement libre */
function add(spec, o = {}) {
  const K = KINDS[spec.kind]; if (!K) return null;
  if (panels.length >= MAX) return null;
  const p = { id: uid(), kind: spec.kind, title: String(spec.title || "").slice(0, 40), size: spec.size || K.size, z: ++zTop, by: spec.by || "", cx: .5, cy: .5, data: {} };
  if (K.init) K.init(p, spec);
  panels.push(p); mount(p);
  let zone = null;
  if (o.at) placeAt(p, o.at.x, o.at.y); else if (spec.where && ZONES[spec.where]) { placeZone(p, spec.where); zone = spec.where; } else zone = placeAuto(p);
  save(); return Object.assign(p, { zone });
}
const same = (spec, q) => { const K = KINDS[spec.kind]; return K && K.single && q.kind === spec.kind && (K.id(q.data) || "").toLowerCase() === ((K.id({ place: spec.place, q: spec.query, tz: "" }) || "").toLowerCase()); };

/* ---------- Placement au toucher : « ici » ---------- */
function stopPlacing() { if (!placing) return; clearTimeout(placing.t); placing = null; $("plc").hidden = true; $("plcGhost").hidden = true; }
function startPlacing(job, text) {
  stopPlacing();
  const K = KINDS[job.spec ? job.spec.kind : job.panel.kind], size = job.spec ? job.spec.size || K.size : job.panel.size;
  placing = { job, t: setTimeout(stopPlacing, 30000) };
  $("plcTxt").textContent = text || "Touche l'endroit où tu veux l'écran.";
  const a = area(), g = $("plcGhost"); g.style.width = widthFor(size, a) + "px"; g.style.height = ({ s: 90, m: 130, l: 170 }[size] || 120) + "px"; g.hidden = true;
  $("plc").hidden = false;
}
function ghostTo(e) { const g = $("plcGhost"); g.hidden = false; g.style.left = (e.clientX - g.offsetWidth / 2) + "px"; g.style.top = (e.clientY - g.offsetHeight / 2) + "px"; }
{
  const ov = $("plc");
  if (ov) {
    let down = false;
    ov.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; down = true; ghostTo(e); });
    ov.addEventListener("pointermove", e => { if (down) ghostTo(e); });
    ov.addEventListener("pointerup", e => {
      if (e.target.closest("button") || !placing) return; down = false;
      const r = layer.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, job = placing.job; stopPlacing();
      if (job.spec) { const p = add(job.spec, { at: { x, y } }); if (p && hooks.say) hooks.say("Voilà."); }
      else if (job.panel && panels.includes(job.panel)) { placeAt(job.panel, x, y); save(); if (hooks.say) hooks.say("Déplacé."); }
    });
    $("plcNo").onclick = () => { stopPlacing(); if (hooks.say) hooks.say("D'accord, j'annule."); };
    addEventListener("keydown", e => { if (e.key === "Escape" && placing) stopPlacing(); });
  }
}

/* ---------- Analyse des commandes en français ---------- */
const WORDS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
function numWords(s) {
  const tk = s.split(" "), out = [];
  for (let i = 0; i < tk.length;) {
    if (tk[i] in WORDS) {
      let j = i, tot = 0, prev = "";
      while (j < tk.length && (tk[j] in WORDS || (tk[j] === "et" && prev && tk[j + 1] in WORDS))) { if (tk[j] !== "et") { tot += (tk[j] === "vingt" || tk[j] === "vingts") && prev === "quatre" ? 76 : WORDS[tk[j]]; prev = tk[j]; } j++; }
      out.push(String(tot)); i = j;
    } else out.push(tk[i++]);
  }
  return out.join(" ");
}
function parseDuration(L) {
  let s = numWords(L.replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " "));
  s = s.replace(/(\d+) ?h ?(\d+)\b/g, "$1 heures $2 minutes").replace(/(\d+) heures? et demi[e]?\b/g, "$1 heures 30 minutes").replace(/\bdemi heure\b/g, "30 minutes").replace(/(\d+) quarts? d heure/g, (m, n) => (+n * 15) + " minutes");
  let ms = 0, m; const re = /(\d+(?:[.,]\d+)?)\s*(heures?|h|minutes?|mins?|secondes?|secs?|s)\b/g;
  while ((m = re.exec(s))) { const n = parseFloat(m[1].replace(",", ".")), u = m[2][0]; ms += u === "h" ? n * 36e5 : u === "m" ? n * 6e4 : n * 1e3; }
  if (!ms && (m = s.match(/\b(?:de|pour|a)\s+(\d+)\s*$/))) ms = +m[1] * 6e4;
  return Math.round(ms);
}
const KW = [
  ["timer", /\b(minuteur|minuterie|compte a rebours|decompte|timer)\b/], ["stopwatch", /\b(chronometre|chrono)\b/],
  ["weather", /\b(meteo|previsions?|temps qu il fait|quel temps)\b/], ["clock", /\b(heure|horloge|date du jour|la date|calendrier)\b/],
  ["reminders", /\b(rappels)\b/], ["protocols", /\b(protocoles?)\b/], ["status", /\b(batterie|statut|etat du systeme|systeme|etat de mnelia|reseau|wifi)\b/],
  ["list", /\b(liste|checklist|todo|to do|a faire|courses)\b/], ["note", /\b(notes?|memo|pense bete|post it|bloc notes|aide memoire)\b/],
  ["wiki", /\b(wikipedia|wiki)\b/], ["search", /\b(actualites?|actus?|news|nouvelles du|recherche|cherche)\b/], ["text", /\b(texte|message|phrase)\b/]
];
const MULTI_OK = new Set(["clock", "weather", "reminders", "protocols", "status"]);
function kindsIn(s) {
  let f = KW.filter(([, re]) => re.test(s)).map(k => k[0]);
  if (f.includes("timer")) f = f.filter(k => k !== "stopwatch" && k !== "clock");
  if (f.includes("protocols")) f = f.filter(k => k !== "list");
  if (f.includes("note")) f = f.filter(k => k !== "text");
  if (f.includes("wiki")) f = f.filter(k => k !== "search");
  if (/\brappels?\b/.test(s) && /\becrans?\b|\bfenetres?\b|\bwidgets?\b/.test(s) && !f.includes("reminders")) f.push("reminders");
  return f;
}
const SCR = /\b(ecrans?|widgets?|fenetres?|panneaux?|vignettes?)\b/;
const LEAD = /^\s*(?:(?:mnelia|mnlia|nelia|melia|hey|ok|dis|dites|alors|bon|et|puis|donc|s il te plait|stp|svp|peux tu|pourrais tu|tu peux|tu pourrais|est ce que tu peux|veux tu|j aimerais que tu|je voudrais que tu|je veux que tu|il faut que tu|il faudrait que tu|maintenant|encore|aussi)[ ,.!]+)+/;
const V_ADD = /^(?:affiche|afficher|affiches|affichez|montre|montrer|montres|montrez|ajoute|ajouter|ajoutes|rajoute|mets|met|mettre|mette|place|placer|places|pose|poser|ouvre|ouvrir|ouvres|cree|creer|installe|installer|fais apparaitre|fais moi voir|lance|lancer|demarre|demarrer|programme|programmer|regle|regler)\b\s*/;
const V_DEL = /^(?:enleve|enlever|supprime|supprimer|retire|retirer|ferme|fermer|efface|effacer|cache|cacher|masque|masquer|vire|elimine|eliminer|nettoie|nettoyer|vide|vider|annule|annuler)\b\s*/;
const V_MOVE = /^(?:deplace|deplacer|bouge|bouger|decale|decaler|glisse|glisser|replace|replacer|remets|remettre|pousse|pousser|transfere|transferer)\b\s*/;
const V_SIZE = /^(?:agrandis|agrandir|grossis|grossir|reduis|reduire|diminue|diminuer|rapetisse|rapetisser|minimise|minimiser|maximise|maximiser)\b\s*/;
const V_CTL = /^(?:(arrete|arreter|stoppe|stopper|stop|pause|mets en pause|met en pause|suspends|suspendre)|(reprends|reprendre|relance|relancer|redemarre|redemarrer|continue|continuer|reprise)|(remets a zero|remet a zero|reinitialise|reinitialiser|rejoue|recommence|recommencer))\b\s*/;
const MARK = /(?::|\bqui (?:dit|affiche|contient|indique|rappelle|note)\b|\bavec (?:le |comme )?(?:texte|ecrit|contenu)\b|\becrit dessus\b|\bdisant\b|\bcontenant\b|\bpour dire\b|\bou il est ecrit\b|\bavec\b)/;
const TAIL = /(?:[ ,.;:!]*(?:tout )?(?:en|au|a|vers|dans le coin|dans le)\s+(?:haut|bas|milieu|centre|gauche|droite)(?:\s+(?:a|au)\s+(?:gauche|droite|milieu|centre))?|[ ,.;:!]*\b(?:ici|la bas|la haut|par ici|par la)|[ ,.;:!]*(?:en|de|au)\s+(?:petit|petite|moyen|moyenne|grand|grande|gros|mini|plein ecran)|[ ,.;:!]*(?:sur|dans)\s+(?:l|mon|le)\s+ecran|[ ,.;:!]*(?:s il te plait|stp|svp|merci))[ .!]*$/;
const HEAD = /^(?:[ ,:;]|de la |de l |du |des |de |d |a la |a l |au |aux |a |en |pour |sur |dans |chez |a propos de |concernant |au sujet de |la |le |les |l |un |une |mon |ma |mes |ton |ta )+/;
/* Retire en fin de phrase les mots d'emplacement, de taille et de politesse ; renvoie le texte restant et ce qui a été retiré */
function cutTail(L, T) {
  let cut = "";
  for (let i = 0; i < 5; i++) { const m = TAIL.exec(L); if (!m || !m[0]) break; cut = L.slice(m.index) + " " + cut; L = L.slice(0, m.index); T = T.slice(0, m.index); }
  return { L, T, cut };
}
function cutHead(L, T) { const m = HEAD.exec(L); if (m && m[0]) { L = L.slice(m[0].length); T = T.slice(m[0].length); } return { L: L.trim(), T: T.trim() }; }

/* Analyse une phrase : renvoie une intention, ou null si ce n'est pas une commande d'écran (alors le cerveau s'en occupe) */
function parse(raw) {
  let text = String(raw || "").normalize("NFC").trim();
  if (!text || text.length > 500) return null;
  let L = low(text).replace(/[’'\-]/g, " ");
  const lead = (LEAD.exec(L) || [""])[0].length; L = L.slice(lead); text = text.slice(lead);
  const pol = L.search(/[ ,.!]*(?:s il te plait|stp|svp|merci)[ .!]*$/); if (pol > 0) { L = L.slice(0, pol); text = text.slice(0, pol); }
  if (!L.trim()) return null;
  const scr = SCR.test(L);
  let m;
  /* tout fermer */
  if (/\b(?:ferme|enleve|retire|supprime|efface|cache|masque|nettoie|vide|vire)\s+(?:tous?|toutes?)\s+(?:les\s+)?(?:ecrans?|widgets?|fenetres?|panneaux?|vignettes?)\b/.test(L) || /^(?:ferme|enleve|retire|supprime|efface|cache|masque|nettoie|vide|vire)\s+(?:tout|l ecran)(?:\s+ce qui (?:est|s) affiche)?[ .!]*$/.test(L) || /^(?:ecran propre|plus rien a l ecran)[ .!]*$/.test(L)) return { op: "clear" };
  /* « ajoute du pain à la liste », « écris … dans la note » */
  if ((m = L.match(/^(?:ajoute|ajouter|rajoute|rajouter|mets|mettre|met|note|noter|inscris|inscrire|ecris|ecrire)\s+(.+?)\s+(?:a|sur|dans|en haut de)\s+(?:ma|la|mon|le|cette|ta|notre)?\s*(liste|checklist|todo|to do|note|memo)\b(?:\s+(?:de|des) courses)?[ .!]*$/)) && !/^(?:ma|la|le|mon|cette)?\s*(?:liste|note)\b/.test(m[1])) {
    const i = L.indexOf(m[1]), t = text.slice(i, i + m[1].length).trim();
    return { op: "append", kind: /note|memo/.test(m[2]) ? "note" : "list", text: /courses/.test(L) ? t.replace(/\s+et\s+/g, ", ") : t.replace(/\s+et\s+/g, ", "), courses: /courses/.test(L) };
  }
  /* pause, reprise, remise à zéro d'un minuteur ou d'un chronomètre */
  if ((m = V_CTL.exec(L))) {
    const k = kindsIn(L.slice(m[0].length)).find(x => x === "timer" || x === "stopwatch");
    if (k) return { op: "ctl", act: m[1] ? "pause" : m[2] ? "resume" : "reset", kind: k };
    if (/^(?:remets a zero|remet a zero|reinitialise|reinitialiser|recommence|recommencer)/.test(m[0]) && /\b(chrono|chronometre|minuteur)\b/.test(L)) return { op: "ctl", act: "reset", kind: /minuteur/.test(L) ? "timer" : "stopwatch" };
  }
  let off = 0, verb = "";
  for (const [name, re] of [["del", V_DEL], ["move", V_MOVE], ["size", V_SIZE], ["add", V_ADD]]) { const x = re.exec(L); if (x) { verb = name; off = x[0].length; break; } }
  if (!verb && scr && /^(?:un|une|le|la|l|mon|ma)?\s*(?:nouvel |nouveau |nouvelle )?(?:ecran|widget|fenetre|panneau)\b/.test(L)) { verb = "add"; off = 0; }
  if (!verb) return null;
  const body = L.slice(off), bodyT = text.slice(off), def = /^(?:le|la|l|les|mon|ma|mes|ce|cet|cette|ca|celui ci|celle ci)\b/.test(body);
  const pron = /^(?:le|la|l|les|ca|celui ci|celle ci|cet ecran|cette fenetre)?\s*(?:en|a|au|ici|la bas|la haut|plus|tout|[a-z]*$)/.test(body) && !kindsIn(body).length;
  /* retirer */
  if (verb === "del") {
    const ks = kindsIn(body), all = /\b(tous|toutes|les)\b/.test(body);
    if (ks.length) return { op: "remove", kinds: ks, all };
    if (scr) return { op: "remove", kinds: [], all, front: true };
    return null;
  }
  /* agrandir, réduire */
  if (verb === "size") {
    const ks = kindsIn(body), grow = /^(?:agrandis|agrandir|grossis|grossir|maximise|maximiser)/.test(L);
    return { op: "resize", kinds: ks, dir: grow ? 1 : -1, size: parseSize(body) };
  }
  /* déplacer */
  if (verb === "move") {
    const ks = kindsIn(body), w = parseWhere(body);
    if (!w && !ks.length && !scr) return null;
    if (!w) return { op: "ask", say: "Où veux-tu le mettre ? Dis par exemple en haut à droite, ou ici." };
    return { op: "move", kinds: ks, where: w };
  }
  /* ajouter / afficher */
  let head = L, ct = null, k0;
  const mk = MARK.exec(L.slice(off));
  if (mk) { const kk = kindsIn(L.slice(0, off + mk.index)); k0 = kk.find(x => x === "note" || x === "list" || x === "text"); if (k0) { head = L.slice(0, off + mk.index); ct = { L: L.slice(off + mk.index + mk[0].length), T: text.slice(off + mk.index + mk[0].length) }; } }
  let ks = k0 ? [k0] : kindsIn(head);
  if (!ks.length && ct == null) {
    /* « mets-la en bas à gauche », « mets-le ici » : on déplace l'écran touché en dernier */
    const w = parseWhere(body);
    if (w && pron && verb === "add" && /^(?:mets|met|mettre|mette|place|placer|places|pose|poser)\b/.test(L)) return { op: "move", kinds: [], where: w };
    if (scr && !body.replace(SCR, "").replace(/\b(un|une|le|la|l|des|mon|ma|nouvel|nouveau|nouvelle|ici|la bas|la haut|en|au|a|haut|bas|gauche|droite|milieu|centre|petit|petite|moyen|moyenne|grand|grande|sur|mon|l|de|du)\b/g, "").replace(/[^a-z]/g, "").length)
      return { op: "ask", say: "Quel écran veux-tu ? L'heure, la météo, une note, une liste, un minuteur, un chronomètre, tes rappels ou les protocoles." };
    return null;
  }
  if (ks.length > 1 && !ks.every(k => MULTI_OK.has(k))) ks = [ks[0]];
  if (ks[0] === "stopwatch" && parseDuration(L)) ks = ["timer"];
  const k = ks[0], kw = KW.find(x => x[0] === k)[1].exec(head);
  const kwEnd = kw ? kw.index + kw[0].length : head.length;
  let rem = ct || { L: L.slice(kwEnd), T: text.slice(kwEnd) };
  const t = cutTail(rem.L, rem.T);
  const pre = (ct ? head : L.slice(0, kwEnd)) + " " + t.cut;
  const where = parseWhere(pre), size = parseSize(pre);
  const base = { kind: k, where: where || null, size: size || undefined };
  const specs = ks.map(x => ({ ...base, kind: x }));
  const arg = cutHead(t.L, t.T);
  const STOP = /^(?:maintenant|actuelle|actuel|locale|local|du jour|aujourd hui|demain|ici|ce soir|en ce moment|svp|stp)$/;
  const s0 = specs[0], single = specs.length === 1;
  if (single && (k === "weather" || k === "clock") && arg.L && !STOP.test(arg.L.trim()) && arg.L.split(" ").length <= 4 && !/\d/.test(arg.L)) s0.place = caps(arg.T.replace(/[.,!?]+$/g, ""));
  if (single && k === "timer") {
    const ms = parseDuration(L); s0.minutes = ms ? ms / 6e4 : 5;
    const lb = /\bpour (?:le |la |les |l |mon |ma |mes )?([a-z][a-z ]{1,30})$/.exec(t.L) ; if (lb && !/^(?:\d|minute|heure|seconde)/.test(lb[1])) s0.title = caps(t.T.slice(t.L.length - lb[1].length, t.L.length).trim());
  }
  if (single && (k === "note" || k === "text" || k === "list")) {
    let c = ct ? t.T : (k === "text" || k === "note") ? arg.T : "";
    c = c.replace(/^["«“]\s*|\s*["»”]$/g, "").trim();
    if (k === "text" && !c) return { op: "ask", say: "Quel texte veux-tu afficher ?" };
    if (c) s0.text = k === "list" ? c.replace(/\s+et\s+/gi, ", ") : c;
    if (k === "list" && /courses/.test(L)) s0.title = "Courses";
  }
  if (single && (k === "search" || k === "wiki")) {
    const q = arg.T.replace(/[.,!?]+$/g, "").trim();
    if (q && !/^(?:du jour|d aujourd hui)$/i.test(q)) s0.query = q; else if (k === "wiki") return { op: "ask", say: "Quel sujet veux-tu voir sur Wikipédia ?" }; else if (/recherche|cherche/.test(head) && !/actualit|actus|news|nouvelles/.test(head)) return { op: "ask", say: "Que veux-tu que je cherche ?" };
    if (k === "search" && !s0.query) s0.query = "actualités du jour" + (M.settings.get().city ? " " + M.settings.get().city : "");
  }
  return { op: "add", specs, def, where: where || null };
}

/* ---------- Exécution ---------- */
const lastOf = k => panels.filter(p => !k || p.kind === k).sort((a, b) => b.z - a.z)[0];
const ofKinds = ks => ks.length ? panels.filter(p => ks.includes(p.kind)) : panels.slice();
function nounOf(spec) { return spec.kind === "timer" ? "un minuteur de " + fmtSpoken((spec.minutes || 5) * 6e4) : spec.kind === "weather" && spec.place ? "la météo de " + spec.place : spec.kind === "clock" && spec.place ? "l'heure de " + spec.place : NOUN[spec.kind]; }
function run(c) {
  if (!c) return null;
  switch (c.op) {
    case "ask": return { say: c.say };
    case "clear": { const n = panels.length; stopPlacing(); closeAll(); return { say: n ? "C'est fait, l'écran est propre." : "Aucun écran n'est ouvert." }; }
    case "append": {
      let p = lastOf(c.kind);
      if (!p) { p = add({ kind: c.kind, text: c.text, title: c.courses ? "Courses" : "", where: null }); return p ? { say: "C'est noté, j'ai ouvert " + (c.kind === "list" ? "une liste" : "une note") + ".", emo: "joie" } : { say: "Il y a trop d'écrans : ferme-en un." }; }
      p.update(c.text, true); front(p); return { say: "C'est ajouté.", emo: "joie" };
    }
    case "remove": {
      let t = c.front ? [lastOf()].filter(Boolean) : ofKinds(c.kinds);
      if (!t.length) return { say: c.front ? "Aucun écran n'est ouvert." : "Je n'ai pas cet écran à fermer." };
      if (!c.all && c.kinds.length === 1 && t.length > 1) t = [lastOf(c.kinds[0])];
      if (c.front && panels.length > 1) return { say: "Lequel veux-tu fermer ? " + panels.map(p => titleOf(p)).join(", ") + "." };
      t.forEach(remove); return { say: t.length > 1 ? "J'ai fermé " + t.length + " écrans." : "C'est fermé." };
    }
    case "move": {
      const t = c.kinds.length ? lastOf(c.kinds[0]) : lastOf();
      if (!t) return { say: "Je n'ai pas cet écran." };
      if (c.where === "here") { startPlacing({ panel: t }, "Touche le nouvel endroit de l'écran « " + titleOf(t) + " »."); return { say: "Touche l'endroit où tu veux le mettre." }; }
      placeZone(t, c.where); front(t); return { say: "J'ai déplacé " + (NOUN[t.kind] || "l'écran") + " " + ZONE_FR[c.where] + "." };
    }
    case "resize": {
      const t = c.kinds.length ? lastOf(c.kinds[0]) : lastOf();
      if (!t) return { say: "Je n'ai pas cet écran." };
      const order = ["s", "m", "l"], ns = c.size || order[clamp(order.indexOf(t.size) + c.dir, 0, 2)];
      if (ns === t.size) return { say: "Il est déjà " + (c.dir > 0 || c.size === "l" ? "au maximum." : "au minimum.") };
      setSize(t, ns); return { say: "C'est fait." };
    }
    case "ctl": {
      const t = lastOf(c.kind); if (!t || !t.ctl) return { say: "Je n'ai pas de " + (c.kind === "timer" ? "minuteur" : "chronomètre") + " affiché." };
      t.ctl(c.act); return { say: c.act === "pause" ? "En pause." : c.act === "resume" ? "C'est reparti." : "Remis à zéro." };
    }
    case "add": return addFrom(c.specs, c.where, c.def);
  }
  return null;
}
function addFrom(specs, where, def) {
  const done = [], moved = []; let resized = false;
  if (where === "here") {
    const s = specs[0], dup = panels.find(q => same(s, q));
    startPlacing(dup ? { panel: dup } : { spec: { ...s, where: null } }, "Touche l'endroit où tu veux " + nounOf(s) + ".");
    return { say: "D'accord. Touche l'endroit de l'écran où tu veux " + nounOf(s) + "." };
  }
  for (const s of specs) {
    const dup = panels.find(q => same(s, q)) || (def && !KINDS[s.kind].single && where && !s.text && !s.minutes ? lastOf(s.kind) : null);
    if (dup) { if (where) { placeZone(dup, where); moved.push(s); } if (s.size && s.size !== dup.size) { setSize(dup, s.size); resized = true; } front(dup); if (!where) moved.push(s); continue; }
    const p = add({ ...s, where }); if (!p) return { say: "Il y a déjà trop d'écrans : ferme-en un d'abord." };
    done.push(s);
  }
  const zone = where ? " " + ZONE_FR[where] : "";
  if (!done.length && resized && !where) return { say: "C'est fait, je l'ai changé de taille.", emo: "joie" };
  if (!done.length && moved.length) return { say: where ? "Il était déjà là, je l'ai déplacé " + ZONE_FR[where] + "." : "Il est déjà affiché.", emo: "joie" };
  return { say: "C'est affiché : " + done.map(nounOf).join(" et ") + zone + ".", emo: "joie" };
}

/* ---------- Outil du cerveau : screen ---------- */
const KIND_NAMES = Object.fromEntries(Object.keys(KINDS).map(k => [k, k]));
const kindOfWord = w => { w = low(String(w || "")); if (KIND_NAMES[w]) return w; const f = kindsIn(w); return f[0] || ""; };
function findTargets(a) {
  const id = String(a.target || a.id || "").trim(), k = kindOfWord(a.kind || a.target), tl = low(id);
  let t = id ? panels.filter(p => p.id === id) : [];
  if (!t.length && (k || tl)) t = panels.filter(p => (k && p.kind === k) || (tl && low(titleOf(p)).includes(tl)));
  return t;
}
async function tool(a) {
  const act = low(a.action || "add");
  if (act === "list") return panels.length ? "Écrans ouverts : " + panels.map(p => titleOf(p) + " (" + p.kind + ", id " + p.id + ", " + (ZONE_FR[ZONE_BY[(p.cx < .4 ? -1 : p.cx > .6 ? 1 : 0) + "," + (p.cy < .4 ? -1 : p.cy > .6 ? 1 : 0)]] || "") + ")").join(" ; ") + "." : "Aucun écran n'est ouvert.";
  if (act === "clear") { const n = panels.length; stopPlacing(); closeAll(); return n ? "Tous les écrans sont fermés." : "Aucun écran n'était ouvert."; }
  const where = a.where ? parseWhere(a.where) : null, size = a.size ? parseSize(a.size) : null;
  if (act === "add") {
    const kind = kindOfWord(a.kind); if (!kind) return "Type d'écran inconnu. Choisis parmi : " + Object.keys(KINDS).join(", ") + ".";
    const spec = { kind, where: where === "here" ? null : where, size: size || undefined, title: a.title, text: a.text, place: a.place, query: a.query || (kind === "wiki" || kind === "search" ? a.text : ""), minutes: a.minutes };
    if (kind === "timer" && !spec.title && a.text) spec.title = a.text;
    if ((kind === "search" || kind === "wiki") && !spec.query) return "Il manque la requête (query).";
    if (where === "here") { startPlacing({ spec }, "Touche l'endroit où tu veux cet écran."); return "L'utilisateur va toucher l'écran pour choisir l'emplacement : dis-lui de toucher l'endroit voulu."; }
    const dup = panels.find(q => same(spec, q));
    if (dup) { if (spec.where) placeZone(dup, spec.where); front(dup); return "Cet écran existe déjà" + (spec.where ? ", je l'ai déplacé " + ZONE_FR[spec.where] : "") + "."; }
    const p = add(spec); if (!p) return "Trop d'écrans ouverts (maximum " + MAX + ") : propose d'en fermer un.";
    return "Écran « " + titleOf(p) + " » affiché" + (p.zone ? " " + ZONE_FR[p.zone] : "") + ".";
  }
  const t = findTargets(a);
  if (!t.length) return "Aucun écran ne correspond. " + (panels.length ? "Écrans ouverts : " + panels.map(p => titleOf(p) + " (" + p.kind + ")").join(", ") + "." : "Aucun écran n'est ouvert.");
  if (act === "remove") { t.forEach(remove); return t.length + " écran(s) fermé(s)."; }
  const p = t.sort((x, y) => y.z - x.z)[0];
  if (act === "move") {
    if (!where) return "Il manque l'emplacement (where).";
    if (where === "here") { startPlacing({ panel: p }, "Touche le nouvel endroit de l'écran « " + titleOf(p) + " »."); return "L'utilisateur va toucher l'écran pour choisir l'emplacement : dis-lui de toucher l'endroit voulu."; }
    placeZone(p, where); front(p); return "Écran « " + titleOf(p) + " » déplacé " + ZONE_FR[where] + ".";
  }
  if (act === "resize") { const ns = size || p.size; setSize(p, ns); return "Écran « " + titleOf(p) + " » en taille " + SIZE_FR[ns] + "."; }
  if (act === "update") {
    if (a.title) { p.title = String(a.title).slice(0, 40); p.tt.textContent = p.title.toUpperCase(); }
    if (a.text != null && p.update) p.update(String(a.text), a.append == null ? (p.kind === "list") : !!a.append);
    else if (a.query && (p.kind === "search" || p.kind === "wiki")) { p.data.q = a.query; p.data.last = null; if (p.inst.refresh) p.inst.refresh(); }
    else if (a.place && p.kind === "weather") { p.data.place = a.place; p.data.last = null; if (p.inst.refresh) p.inst.refresh(); }
    else if (a.minutes && p.ctl) { p.data.total = a.minutes * 6e4; p.ctl("reset"); }
    save(); return "Écran « " + titleOf(p) + " » mis à jour.";
  }
  return "Action inconnue : " + act + ".";
}

/* Le cerveau sait quels écrans sont ouverts */
M.extras.push(o => !o.tools ? "" : "Tu peux afficher des écrans flottants n'importe où sur l'écran du téléphone avec l'outil screen (heure, météo, note, liste, minuteur, chronomètre, texte que tu rédiges, recherche, Wikipédia, rappels, protocoles, état). Si l'utilisateur dit « ici » ou « là-bas », utilise where « ici » : il touchera l'endroit. " + (panels.length ? "Écrans ouverts : " + panels.map(p => titleOf(p) + " [" + p.kind + "]").join(", ") + "." : "Aucun écran ouvert."));

/* Protocoles qui affichent des écrans (Tableau de bord) */
function protoOn(pr) {
  for (const s of ((pr.fx && pr.fx.panels) || [])) {
    const spec = { ...s, size: parseSize(s.size) || undefined, where: parseWhere(s.where), by: pr.id };
    if (!panels.some(q => same(spec, q))) add(spec);
  }
}
const protoOff = pr => closeAll(pr.id);

/* ---------- Démarrage : on retrouve les écrans de la dernière fois ---------- */
function restore() {
  let list = []; try { list = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch {}
  if (!Array.isArray(list)) list = [];
  for (const s of list.slice(0, MAX)) {
    if (!s || !KINDS[s.kind]) continue;
    const p = { id: String(s.id || uid()), kind: s.kind, title: String(s.title || "").slice(0, 40), size: ["s", "m", "l"].includes(s.size) ? s.size : KINDS[s.kind].size, z: +s.z || ++zTop, by: s.by || "", cx: clamp(+s.cx || .5, 0, 1), cy: clamp(+s.cy || .5, 0, 1), data: s.data && typeof s.data === "object" ? s.data : {} };
    zTop = Math.max(zTop, p.z); panels.push(p);
    try { mount(p); applyPos(p); } catch (e) { console.warn("écran", s.kind, e); panels = panels.filter(q => q !== p); if (p.el) p.el.remove(); }
  }
}
restore();
if (window.ResizeObserver) new ResizeObserver(() => { for (const p of panels) { if (p.el) { applyPos(p); } } }).observe(layer);
else addEventListener("resize", () => panels.forEach(p => applyPos(p)));

window.Panels = {
  hooks, parse, run, tool, add, remove, closeAll, protoOn, protoOff, startPlacing, stopPlacing,
  command: raw => parse(raw), kinds: () => Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label })), zones: () => Object.keys(ZONES).map(z => ({ id: z, label: ZONE_FR[z] })),
  list: () => panels.map(p => ({ id: p.id, kind: p.kind, title: titleOf(p), size: p.size, zone: ZONE_FR[ZONE_BY[(p.cx < .4 ? -1 : p.cx > .6 ? 1 : 0) + "," + (p.cy < .4 ? -1 : p.cy > .6 ? 1 : 0)]] || "" })),
  removeById: id => { const p = panels.find(q => q.id === id); if (p) remove(p); },
  onChange: f => listeners.push(f), count: () => panels.length, placing: () => !!placing,
  addFromUI(kind, where, arg) {
    const K = KINDS[kind]; if (!K) return "";
    arg = String(arg || "").trim();
    const spec = { kind, where: ZONES[where] ? where : null };
    if (kind === "weather" || kind === "clock") spec.place = arg ? caps(arg) : undefined;
    if (kind === "wiki") { if (!arg) return "query"; spec.query = arg; }
    if (kind === "search") spec.query = arg || "actualités du jour" + (M.settings.get().city ? " " + M.settings.get().city : "");
    if (kind === "text") { if (!arg) return "text"; spec.text = arg; }
    if (kind === "note" || kind === "list") spec.text = arg;
    if (kind === "timer") spec.minutes = parseFloat(arg.replace(",", ".")) || 5;
    if (where === "here") { startPlacing({ spec: { ...spec, where: null } }); return "here"; }
    const dup = panels.find(q => same(spec, q)); if (dup) { if (spec.where) placeZone(dup, spec.where); front(dup); return "dup"; }
    return add(spec) ? "ok" : "max";
  }
};
})();
