/* MNLIA — hologramme : tête 3D WebGL, voix, synchronisation des lèvres.
   Expose window.MNL pour le reste de l'application. */
(() => {
"use strict";
const $ = id => document.getElementById(id);
const canvas = $("gl"), caption = $("caption"), stateEl = $("state"), input = $("msg");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------- Forme de la tête ---------- */
const MY = -0.555, DROP = 0.17, LW = 0.235;
function curve(tab) {
  const n = tab.length;
  const slope = k => { const a = tab[Math.max(k - 1, 0)], b = tab[Math.min(k + 1, n - 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  return y => {
    if (y >= tab[0][0]) return tab[0][1];
    if (y <= tab[n - 1][0]) return tab[n - 1][1];
    let i = 1; while (y < tab[i][0]) i++;
    const [y0, v0] = tab[i - 1], [y1, v1] = tab[i];
    const h = y1 - y0, t = (y - y0) / h, t2 = t * t, t3 = t2 * t;
    return (2*t3 - 3*t2 + 1) * v0 + (t3 - 2*t2 + t) * h * slope(i - 1) + (-2*t3 + 3*t2) * v1 + (t3 - t2) * h * slope(i);
  };
}
const Wc = curve([[1.26,.02],[1.22,.29],[1.13,.51],[.98,.68],[.74,.78],[.45,.81],[.15,.79],[-.15,.76],[-.45,.65],[-.7,.49],[-.9,.33],[-1.02,.19],[-1.1,.03]]);
const Fc = curve([[1.26,.02],[1.18,.4],[1.0,.7],[.68,.86],[.36,.90],[.15,.85],[-.1,.86],[-.35,.86],[-.55,.84],[-.75,.77],[-.92,.73],[-1.03,.59],[-1.1,.32]]);
const Bc = curve([[1.26,.02],[1.15,.58],[.9,.90],[.5,1.04],[.1,1.0],[-.3,.78],[-.6,.54],[-.9,.36],[-1.1,.16]]);
const noseH = curve([[.3,0],[.15,.04],[0,.085],[-.12,.15],[-.21,.225],[-.27,.19],[-.33,.03],[-.39,0]]);
const noseW = curve([[.3,.08],[0,.068],[-.15,.09],[-.23,.115],[-.39,.10]]);
const G = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
function features(x, y) {
  const a = Math.abs(x);
  return noseH(y) * Math.exp(-((x / noseW(y)) ** 2))
    + .06 * G(a,y,.10,-.255,.06,.045) - .13 * G(a,y,.34,.14,.19,.11) + .065 * G(a,y,.34,.125,.11,.065)
    + .055 * G(a,y,.33,.31,.28,.065) + .045 * G(a,y,.52,-.12,.2,.15) - .016 * G(x,y,0,-.40,.035,.06)
    + .065 * G(x,y,0,-.495,.18,.038) - .045 * G(x,y,0,MY,.23,.017) + .065 * G(x,y,0,-.62,.16,.045)
    - .045 * G(x,y,0,-.735,.2,.06) + .032 * G(x,y,0,-.91,.17,.1);
}
function headSurf(th, y) {
  const s = Math.sin(th), c = Math.cos(th);
  const x = Wc(y) * Math.sign(s) * Math.pow(Math.abs(s), .9);
  let z = c >= 0 ? Fc(y) * Math.pow(c, .78) : -Bc(y) * -c;
  if (c > 0) z += features(x, y) * sm(0, .55, c);
  return [x, y, z];
}
function faceZ(x, y) {
  const s = Math.pow(Math.min(1, Math.abs(x) / Wc(y)), 1 / .9), c = Math.sqrt(1 - s * s);
  return Fc(y) * Math.pow(c, .78) + features(x, y) * sm(0, .55, c);
}
const neckR = curve([[-.66,.34],[-1.2,.29],[-1.45,.35],[-1.65,.60],[-1.82,.94],[-1.96,1.10]]);
function neckSurf(th, y) {
  const r = neckR(y), flat = 1 - .45 * sm(-1.35, -1.85, y) ;
  return [r * Math.sin(th), y, -.2 + r * Math.cos(th) * (y > -1.35 ? 1 : flat)];
}

/* ---------- Maillage ---------- */
const verts = [], idx = [];
function addGrid(rows, surf, info, skip) {
  const J = 128, base = verts.length / 9;
  const ths = [];
  for (let j = 0; j <= J; j++) { const t = j / J * 2 - 1; ths.push(Math.PI * (.55 * t + .45 * t * t * t)); }
  rows.forEach((row, i) => ths.forEach(th => {
    const p = surf(th, row.y), e = .004;
    const a = surf(th + e, row.y), b = surf(th - e, row.y), c = surf(th, row.y + e), d = surf(th, row.y - e);
    const u = [a[0]-b[0], a[1]-b[1], a[2]-b[2]], v = [c[0]-d[0], c[1]-d[1], c[2]-d[2]];
    let n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]];
    const l = Math.hypot(...n); n = l > 1e-9 ? n.map(q => q / l) : [0, 1, 0];
    verts.push(...p, ...n, ...info(row, i));
  }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < J; j++) {
    const a = base + i * (J + 1) + j, b = a + 1, c = a + J + 1, d = c + 1;
    if (skip && skip(rows[i], rows[i + 1], a)) continue;
    idx.push(a, c, b, b, c, d);
  }
}
const rows = [];
for (let y = 1.26; y > .45; y -= .045) rows.push({ y, low: 0 });
for (let y = .45; y > MY + .012; y -= .021) rows.push({ y, low: 0 });
rows.push({ y: MY, low: 0 }, { y: MY, low: 1 });
for (let y = MY - .021; y > -1.1; y -= .021) rows.push({ y, low: 1 });
rows.push({ y: -1.1, low: 1 });
addGrid(rows, headSurf, r => [1, r.low, 0], (r0, r1, a) => r0.y === MY && r1.y === MY && Math.abs(verts[a * 9]) < .30 && verts[a * 9 + 2] > 0);
const neckRows = [];
for (let y = -.66; y > -1.97; y -= .043) neckRows.push({ y });
addGrid(neckRows, neckSurf, r => [sm(-1.7, -.9, r.y), -1, 0]);
const hairStart = idx.length;
const hairW = curve([[1.40,.02],[1.34,.30],[1.22,.54],[1.05,.76],[.8,.92],[.5,.99],[.2,1.02],[-.1,1.0],[-.5,.92],[-.9,.82],[-1.3,.80],[-1.7,.86],[-2.0,.86]]);
const hairF = curve([[1.40,.02],[1.32,.28],[1.2,.52],[1.05,.76],[.8,.92],[.4,.97],[0,.94],[-.5,.90],[-.9,.84],[-1.2,.50],[-1.6,.38],[-2.0,.34]]);
const hairB = curve([[1.40,.02],[1.3,.40],[1.15,.78],[.9,1.1],[.5,1.18],[0,1.2],[-.5,1.12],[-.9,1.0],[-1.3,.86],[-1.7,.70],[-2.0,.56]]);
const openX = curve([[1.40,.90],[1.0,.88],[.7,.84],[.2,.84],[-.3,.74],[-.6,.58],[-.9,.42],[-1.05,.34],[-1.25,.46],[-1.5,.62],[-2.0,.86]]);
function hairSurf(th, y) {
  const s = Math.sin(th), c = Math.cos(th);
  return [hairW(y) * Math.sign(s) * Math.pow(Math.abs(s), .9), y, c >= 0 ? hairF(y) * Math.pow(c, .78) : -hairB(y) * -c];
}
const hairRows = [];
for (let y = 1.40; y > -2.0; y -= .03) hairRows.push({ y, open: openX(y) });
addGrid(hairRows, hairSurf, r => [sm(-1.9, -.9, r.y) * .6 + .4, -1, r.open]);

/* ---------- WebGL ---------- */
const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
const HEAD_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aInfo;
uniform mat3 uRot; uniform vec3 uMouth; uniform vec2 uScale; uniform float uOffY, uGlitch, uTime, uHair;
out vec3 vN; out vec3 vObj; out float vOpen;
const float MY=-0.555, DROP=0.17;
void main(){
  vec3 p=aPos; float x0=p.x, y0=p.y;
  p.x+=uHair*0.018*sin(uTime*1.3+y0*3.2+x0*2.0)*(1.0-smoothstep(-1.9,-0.5,y0));
  vOpen=aInfo.z;
  if(aInfo.y>-0.5){
    float front=smoothstep(-0.1,0.55,p.z);
    float q=(y0-MY)/0.15; float g=exp(-q*q)*front;
    if(aInfo.y>0.5){ float d=max(MY-y0,0.0); float a=x0/(0.235+d*1.5); p.y-=uMouth.x*DROP*max(0.0,1.0-a*a)*front; }
    else { float a=x0/0.235; p.y+=uMouth.x*0.018*g*max(0.0,1.0-a*a); }
    p.x*=1.0+(uMouth.y*0.13-uMouth.z*0.26)*g;
    float b=x0/0.2; p.z+=uMouth.z*0.08*g*exp(-b*b);
  }
  vec3 piv=vec3(0.0,-0.95,-0.15);
  p=mix(p,uRot*(p-piv)+piv,aInfo.x);
  vN=normalize(mix(aNor,uRot*aNor,aInfo.x)); vObj=aPos;
  p.x+=uGlitch*0.14*step(0.9,fract(sin(floor(y0*13.0)+floor(uTime*17.0))*43758.5453));
  float k=6.0/(6.0-p.z);
  gl_Position=vec4(p.x*k*uScale.x,(p.y*k+uOffY)*uScale.y,-p.z*0.22,1.0);
}`;
const HEAD_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vObj; in float vOpen;
uniform float uTime, uEnergy, uHair, uNoRed;
out vec4 o;
float lines(float v,float w){ float d=abs(fract(v-0.5)-0.5)/max(fwidth(v),1e-4); return 1.0-clamp(d/w,0.0,1.0); }
void main(){
  vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n;
  if(uHair>0.5){
    float x=vObj.x, y=vObj.y, z=vObj.z;
    float th=atan(x,z+0.12)+0.07*sin(y*4.0+x*3.0);
    float fw=fwidth(th*26.0);
    float st=(lines(th*26.0,1.1)*0.6+lines(th*52.0,1.0)*0.25)*(1.0-smoothstep(0.4,0.9,fw));
    float hl=0.95-0.13*pow(abs(x)/0.8,2.0)+0.07*x;
    float e=min(vOpen-abs(x),hl-y);
    float hA=z>0.0?1.0-smoothstep(-0.05,0.0,e):1.0;
    float tip=-1.25-0.65*fract(sin(floor(th*26.0)*12.9898)*43758.5453);
    float tf=smoothstep(tip,tip+0.3,y);
    if(hA<0.5||tf<0.04) discard;
    float lit=max(dot(n,normalize(vec3(-0.45,0.35,0.82))),0.0);
    float fr=pow(1.0-clamp(abs(n.z),0.0,1.0),2.0);
    vec3 base=mix(vec3(mix(0.58,0.18,uNoRed),0.40,1.0),vec3(0.30,0.95,0.86),smoothstep(-1.7,0.5,y));
    float sheen=pow(max(0.0,sin(y*4.5-uTime*1.2+th*1.5)),10.0)*0.35;
    vec3 c=base*(0.06+0.30*lit)+base*fr*0.85+base*st*(0.12+0.5*lit)+base*sheen*(0.4+lit);
    if(!gl_FrontFacing) c*=0.55;
    c*=(0.92+0.08*sin(gl_FragCoord.y*1.6-uTime*7.0))*(1.0+uEnergy*0.15)*tf*hA;
    o=vec4(c,clamp(max(c.g,max(c.b,c.r))*1.1,0.0,1.0));
    return;
  }
  float fres=pow(1.0-clamp(abs(n.z),0.0,1.0),2.2);
  float lit=max(dot(n,normalize(vec3(-0.45,0.35,0.82))),0.0);
  float c=lines(vObj.y*19.0,1.4);
  float m=lines(atan(vObj.x,vObj.z+0.15)*9.549,1.0)*0.35;
  vec3 teal=vec3(0.26,0.93,0.84), deep=vec3(0.07,0.40,0.66);
  vec3 col=mix(deep,teal,lit)*(0.07+0.40*lit*lit)+teal*fres*0.80+teal*(c*(0.10+0.34*lit)+m*(0.05+0.2*lit));
  float band=(vObj.y-(mod(uTime*0.5,4.6)-2.4))*8.0;
  col+=teal*exp(-band*band)*0.30;
  col*=(0.90+0.10*sin(gl_FragCoord.y*1.6-uTime*7.0))*(0.97+0.03*sin(uTime*31.0))*(1.0+uEnergy*0.22);
  col*=smoothstep(-1.97,-1.35,vObj.y);
  o=vec4(col,clamp(max(col.g,col.b)*1.05,0.0,1.0));
}`;
const FLAT_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCol;
uniform mat3 uRot; uniform vec2 uScale; uniform float uOffY, uSize;
out vec4 vC;
void main(){
  vec3 piv=vec3(0.0,-0.95,-0.15); vec3 p=uRot*(aPos-piv)+piv;
  float k=6.0/(6.0-p.z);
  gl_Position=vec4(p.x*k*uScale.x,(p.y*k+uOffY)*uScale.y,-p.z*0.22,1.0);
  gl_PointSize=uSize*k; vC=aCol;
}`;
const FLAT_FS = `#version 300 es
precision mediump float;
in vec4 vC; uniform float uPoint; out vec4 o;
void main(){
  float a=vC.a;
  if(uPoint>0.5){ a*=1.0-smoothstep(0.2,0.5,length(gl_PointCoord-0.5)); }
  o=vec4(vC.rgb*a,a);
}`;
let headProg, flatProg, headVAO, flatVAO, flatBuf, idxCount = idx.length;
const loc = {};
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function initGL() {
  headProg = program(HEAD_VS, HEAD_FS); flatProg = program(FLAT_VS, FLAT_FS);
  for (const n of ["uRot","uMouth","uScale","uOffY","uGlitch","uTime","uEnergy","uHair","uNoRed"]) loc["h" + n] = gl.getUniformLocation(headProg, n);
  for (const n of ["uRot","uScale","uOffY","uSize","uPoint"]) loc["f" + n] = gl.getUniformLocation(flatProg, n);
  headVAO = gl.createVertexArray(); gl.bindVertexArray(headVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  flatVAO = gl.createVertexArray(); gl.bindVertexArray(flatVAO);
  flatBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, flatBuf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.bindVertexArray(null);
}

/* ---------- Traits mobiles : yeux, sourcils, lèvres, anneaux ---------- */
let tri = [];
const v = (p, c) => tri.push(p[0], p[1], p[2], flags.noRed ? c[0] * .22 : c[0], c[1], c[2], c[3]);
function strip(top, bot, col) {
  for (let i = 0; i < top.length - 1; i++) {
    v(top[i], col); v(bot[i], col); v(top[i+1], col);
    v(top[i+1], col); v(bot[i], col); v(bot[i+1], col);
  }
}
const stroke = (pts, w, col) => strip(pts.map((p, i) => [p[0], p[1] + w(i / (pts.length - 1)) / 2, p[2]]), pts.map((p, i) => [p[0], p[1] - w(i / (pts.length - 1)) / 2, p[2]]), col);
function deform(x, y, z, low, m) {
  const front = sm(-.1, .55, z), g = Math.exp(-(((y - MY) / .15) ** 2)) * front;
  let ny = y;
  if (low) { const d = Math.max(MY - y, 0); ny -= m.open * DROP * Math.max(0, 1 - (x / (LW + d * 1.5)) ** 2) * front; }
  else ny += m.open * .018 * g * Math.max(0, 1 - (x / LW) ** 2);
  return [x * (1 + (m.wide * .13 - m.round * .26) * g), ny, z + m.round * .08 * g * Math.exp(-((x / .2) ** 2))];
}
const US = Array.from({ length: 33 }, (_, i) => i / 16 - 1);
function mouth(m) {
  const thick = 1 - .4 * m.press;
  const line = (yf, low, dz) => US.map(u => { const x = u * LW, y = yf(u), k = Math.max(0, 1 - u * u);
    return deform(x, y, faceZ(x, low === 1 ? Math.min(y, MY) : Math.max(y, MY)) + dz, low, m); });
  const k = u => Math.max(0, 1 - u * u);
  const uo = line(u => MY + thick * (.078 * k(u) ** .8 - .022 * Math.exp(-((u / .17) ** 2))), 0, .028);
  const ui = line(u => MY + .003 * k(u), 0, .028);
  const li = line(u => MY - .003 * k(u), 1, .028);
  const lo = line(u => MY - thick * .1 * k(u) ** .85, 1, .028);
  const cu = ui.map(p => [p[0], p[1], p[2] - .02]), cl = li.map(p => [p[0], p[1], p[2] - .02]);
  strip(cu, cl, [.0, .045, .07, .94]);
  const ta = sm(.12, .4, m.open) * .55;
  if (ta > .01) {
    const t0 = cu.slice(5, 28), t1 = t0.map((p, i) => [p[0], Math.max(p[1] - .034 * Math.sin(Math.PI * (i + 1) / 24) ** .4, cl[i + 5][1]), p[2] + .006]);
    strip(t0, t1, [.75, 1, .95, ta]);
  }
  strip(uo, ui, [.92, .36, .66, .80]); strip(li, lo, [1, .48, .76, .82]);
  stroke(uo, t => .009 * Math.sin(Math.PI * t) + .002, [1, .70, .88, .9]);
  stroke(ui, () => .007, [1, .82, .93, .92]);
  stroke(li, () => .007, [1, .82, .93, .85]);
  stroke(lo, t => .008 * Math.sin(Math.PI * t) + .001, [1, .62, .84, .7]);
}
function eyes(blink, gx, gy, brow) {
  for (const side of [-1, 1]) {
    const cx = side * .34, cy = .135, hw = .15;
    const k = u => Math.max(0, 1 - u * u);
    const up = u => cy + (.078 * (1 - blink) - .032 * blink) * k(u) ** .8 + .012 * side * u;
    const dn = u => cy - .042 * k(u) ** .9 * (1 - blink * .3) + .012 * side * u;
    const P = (x, y, dz) => [x, y, faceZ(x, y) + dz];
    const top = US.map(u => P(cx + u * hw, up(u), .035)), bot = US.map(u => P(cx + u * hw, dn(u), .035));
    const open = US.map(u => up(u) > dn(u));
    if (open.some(Boolean) && blink < .92) {
      strip(top, bot, [.20, .55, .62, .34]);
      const disc = (r, ox, oy, col, dz) => {
        const at = (x, y) => { const u = clamp((x - cx) / hw, -1, 1); return P(x, clamp(y, dn(u), Math.max(dn(u), up(u))), dz); };
        const X = cx + gx + ox, Y = cy + .008 + gy + oy;
        for (let i = 0; i < 24; i++) {
          const a = i / 24 * 6.2832, b = (i + 1) / 24 * 6.2832;
          v(at(X, Y), col); v(at(X + r * Math.cos(a), Y + r * Math.sin(a)), col); v(at(X + r * Math.cos(b), Y + r * Math.sin(b)), col);
        }
      };
      disc(.058, 0, 0, [.40, .98, .88, .9], .042);
      disc(.045, 0, 0, [.20, .55, .95, .93], .045);
      for (let q = 0; q < 16; q++) {
        const a = q / 16 * 6.2832, X = cx + gx, Y = cy + .008 + gy;
        const f = (rr, ang) => { const px = X + rr * Math.cos(ang), py = Y + rr * Math.sin(ang), u = clamp((px - cx) / hw, -1, 1); return P(px, clamp(py, dn(u), Math.max(dn(u), up(u))), .047); };
        const c2 = [.75, 1, .95, .7];
        v(f(.022, a), c2); v(f(.046, a - .05), c2); v(f(.046, a + .05), c2);
      }
      disc(.021, 0, 0, [0, .05, .08, .97], .05);
      disc(.010, -.017, .017, [.95, 1, 1, .95], .054);
    }
    stroke(top, t => .008 + .014 * Math.sin(Math.PI * t), [.80, 1, .97, .95]);
    for (let q = 0; q < 10; q++) {
      const uu = -.9 + q * .2, p0 = top[Math.round((uu + 1) / 2 * 32)], ow = sm(-.3, 1, uu * side), L = .024 + .034 * ow;
      const tp = P(p0[0] + side * (.004 + .02 * ow), p0[1] + L, .04), lc = [.86, 1, .98, .92];
      v([p0[0] - .0045, p0[1] - .003, p0[2]], lc); v([p0[0] + .0045, p0[1] - .003, p0[2]], lc); v(tp, lc);
    }
    const oi = side > 0 ? 32 : 0, fl = [top[oi], P(cx + side * (hw + .03), up(side) + .012, .04), P(cx + side * (hw + .062), up(side) + .034, .04)];
    stroke(fl, t => .009 * (1 - t * .85) + .0012, [.86, 1, .98, .95]);
    stroke(bot, t => .006 * Math.sin(Math.PI * t), [.55, .95, .9, .6]);
    const b = [], n = 18;
    for (let i = 0; i <= n; i++) { const t = i / n, x = side * (.165 + t * .40), y = .30 + .064 * Math.sin(t * Math.PI * .78) + brow * (1 - .5 * t); b.push(P(x, y, .03)); }
    if (side < 0) b.reverse();
    stroke(b, t => { const q = side < 0 ? 1 - t : t; return .02 * (1 - q * .8) + .002; }, [.55, .98, .90, .6]);
    const nl = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, x = side * (.045 + t * .085), y = -.298 + .022 * Math.sin(t * Math.PI) + .018 * t; nl.push(P(x, y, .015)); }
    stroke(nl, t => .01 * Math.sin(Math.PI * t), [.6, .98, .92, .55]);
    {
      const bx = side * .45, by = -.12, N = 22, mid = P(bx, by, .02);
      for (let q = 0; q < N; q++) {
        const a = q / N * 6.2832, a2 = (q + 1) / N * 6.2832;
        v(mid, [1, .5, .78, .20]);
        v(P(bx + .2 * Math.cos(a), by + .13 * Math.sin(a), .02), [1, .5, .78, 0]);
        v(P(bx + .2 * Math.cos(a2), by + .13 * Math.sin(a2), .02), [1, .5, .78, 0]);
      }
    }
  }
}
function jewel(t) {
  const y0 = .70, P = (x, y, dz) => [x, y, faceZ(x, y) + dz], g = .65 + .35 * Math.sin(t * 2.2);
  const gold = [1, .82, .45, .95], amber = [1, .62, .3, .95], hi = [1, .97, .85, g];
  const tp = P(0, y0 + .06, .03), bt = P(0, y0 - .075, .03), l = P(-.04, y0, .03), rr = P(.04, y0, .03);
  v(tp, gold); v(l, gold); v(rr, gold); v(bt, amber); v(l, amber); v(rr, amber);
  v(P(0, y0 + .028, .034), hi); v(P(-.015, y0 + .004, .034), hi); v(P(.015, y0 + .004, .034), hi);
}
function ring(r, y, tilt, spin, w, alpha, dash) {
  const N = 150, pt = (a, rr, dy) => { const x = Math.cos(a) * rr, z = Math.sin(a) * rr; return [x, y + dy + z * .16 + x * tilt, z - .1]; };
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.2832 + spin, b = (i + 1) / N * 6.2832 + spin;
    if (dash && Math.floor(i / dash) % 4 === 3) continue;
    const c = [.34, .96, .86, alpha];
    v(pt(a, r, w), c); v(pt(a, r, -w), c); v(pt(b, r, w), c);
    v(pt(b, r, w), c); v(pt(a, r, -w), c); v(pt(b, r, -w), c);
  }
}
const parts = Array.from({ length: reduced ? 60 : 220 }, () => ({ a: Math.random() * 6.283, r: .25 + Math.random() * 1.35, y: Math.random() * 3.6, s: .05 + Math.random() * .22, p: Math.random() * 6.283 }));

/* ---------- Voix et synchronisation des lèvres ---------- */
const VIS = { /* ouverture, étirement, arrondi, lèvres pressées */
  A:[.88,.2,0,0], E:[.5,.7,0,0], I:[.24,.95,0,0], O:[.64,0,.72,0], U:[.27,0,1,0], EU:[.4,0,.62,0],
  M:[0,0,0,1], F:[.09,.25,0,.45], CH:[.22,0,.65,0], S:[.14,.6,0,0], L:[.28,.2,0,0], K:[.36,.05,0,0], X:[0,0,0,0] };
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
  const isL = j => j >= 0 && j < s.length && LETTER.test(s[j]);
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
    const rule = RULES.find(r => r[0].test(rest));
    if (rule) { rule[1].forEach(([n, d]) => push(n, d, i)); i += rest.match(rule[0])[0].length; continue; }
    if (ch === "e") { const closed = /^e([bcdfglmnprstvx])\1|^e[rs][bcdfgmnpt]|^e[lcrf]$|^est$/.test(rest); push(closed ? "E" : "EU", closed ? 105 : 80, i); }
    i++;
  }
  return { segs, total: t };
}

const synth = window.speechSynthesis;
let voices = [], voice = null, rate = 1, pace = 1, queue = [], current = null, voiceWarned = false, langOverride = "";
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, x) { try { localStorage.setItem(k, x); } catch {} } };
rate = clamp(+store.get("nova-rate") || 1, .75, 1.35); $("rate").value = rate;
function loadVoices() {
  if (!synth) return;
  const all = synth.getVoices();
  voices = all.filter(x => /^fr/i.test(x.lang));
  const score = x => (/fr[-_]FR/i.test(x.lang) ? 2 : 0) + (/amelie|amélie|audrey|marie|denise|hortense|julie|virginie|female|femme|google/i.test(x.name) ? 3 : 0) + (/natural|enhanced|premium/i.test(x.name) ? 2 : 0);
  voices.sort((p, q) => score(q) - score(p));
  const saved = store.get("nova-voice");
  voice = voices.find(x => x.name === saved) || voices[0] || null;
  const sel = $("voice");
  sel.replaceChildren(...(voices.length ? voices : [{ name: "Voix par défaut de l'appareil", lang: "" }]).map(x => new Option(x.lang ? `${x.name} (${x.lang})` : x.name, x.name)));
  if (voice) sel.value = voice.name;
}
loadVoices(); if (synth) synth.onvoiceschanged = loadVoices;

let uiState = "idle";
const LABEL = { idle: "En veille", listen: "Je vous écoute", think: "Je réfléchis…", speak: "Je parle", see: "J'observe…" };
function setState(s) { uiState = s; stateEl.textContent = LABEL[s]; }
function show(text, cls) { caption.className = cls || ""; caption.textContent = text; caption.scrollTop = 0; }

function enqueue(text) { text = text.trim(); if (text) { queue.push({ text, lang: langOverride }); pump(); } }
/* Voix de la langue demandée (protocole Interprète), sinon la voix française choisie */
function voiceFor(lang) {
  if (!lang || !synth) return { v: voice, tag: "fr-FR" };
  const re = new RegExp("^" + lang, "i"), list = synth.getVoices().filter(x => re.test(x.lang));
  const sc = x => (/en[-_](US|GB)/i.test(x.lang) ? 2 : 0) + (/female|samantha|zira|aria|google/i.test(x.name) ? 3 : 0) + (/natural|enhanced|premium/i.test(x.name) ? 2 : 0);
  list.sort((p, q) => sc(q) - sc(p));
  return { v: list[0] || null, tag: list[0] ? list[0].lang : (lang === "en" ? "en-US" : lang) };
}
function pump() {
  if (current || !queue.length) return;
  const { text, lang } = queue.shift();
  const item = { text, tl: timeline(text), t0: null, start: null, said: -1 };
  current = item; setState("speak");
  caption.className = "";
  const done = document.createElement("span"), rest = document.createElement("span");
  rest.className = "rest"; rest.textContent = text; caption.replaceChildren(done, rest);
  item.done = done; item.rest = rest;
  if (/\?\s*$/.test(text)) browTarget = .05;
  nodVel += .5;
  const silent = () => {
    if (current !== item || item.t0 != null) return;
    item.t0 = performance.now();
    if (!voiceWarned) { voiceWarned = true; stateEl.textContent = "Pas de voix ici : ouvrez la page dans Chrome ou Safari"; }
  };
  if (!synth || !window.SpeechSynthesisUtterance) { silent(); return; }
  const u = new SpeechSynthesisUtterance(text);
  const vf = voiceFor(lang); u.lang = vf.v ? vf.v.lang : vf.tag; if (vf.v) u.voice = vf.v;
  u.rate = rate; u.pitch = 1.08;
  u.onstart = () => { if (current === item) item.t0 = item.start = performance.now(); };
  u.onboundary = e => {
    if (current !== item || item.t0 == null || (e.name && e.name !== "word")) return;
    const seg = item.tl.segs.find(s => s.c >= e.charIndex);
    if (seg) item.t0 = performance.now() - seg.t * pace / rate;
    if (Math.random() < .3) nodVel += .35;
  };
  u.onend = () => finish(item, true);
  u.onerror = () => { if (current === item && item.start == null) silent(); else finish(item, false); };
  item.u = u;
  item.watch = setTimeout(silent, 2000);
  synth.speak(u);
}
function finish(item, ok) {
  if (current !== item) return;
  clearTimeout(item.watch);
  if (ok && item.start != null && item.tl.total > 600) pace = pace * .5 + .5 * clamp((performance.now() - item.start) * rate / item.tl.total, .65, 1.7);
  item.done.textContent = item.text; item.rest.textContent = "";
  current = null; browTarget = 0;
  if (queue.length) pump(); else if (uiState === "speak") setState("idle");
}
function stopSpeech() {
  queue = [];
  if (current) { clearTimeout(current.watch); current = null; }
  if (synth) synth.cancel();
}
function lipTarget(now) {
  const it = current;
  if (!it || it.t0 == null) return VIS.X;
  const e = (now - it.t0) * rate / pace + 35;
  if (e > it.tl.total) {
    const limit = it.start == null ? it.tl.total + 250 : it.tl.total * 1.8 + 3500;
    if (e > limit) finish(it, false);
    return VIS.X;
  }
  const seg = it.tl.segs.find(s => e < s.t + s.d) || it.tl.segs[it.tl.segs.length - 1];
  if (!seg) return VIS.X;
  if (seg.c > it.said) {
    it.said = seg.c;
    let c = seg.c; while (c < it.text.length && /\S/.test(it.text[c])) c++;
    it.done.textContent = it.text.slice(0, c); it.rest.textContent = it.text.slice(c);
    caption.scrollTop = Math.max(0, it.done.offsetHeight - caption.clientHeight / 2);
  }
  return seg.v;
}

/* ---------- Passerelle avec l'application ---------- */
const flags = { noRed: false };
let glitchUntil = 0;
/* ---------- Animation ---------- */
const look = { x: 0, y: 0, until: 0 };
canvas.addEventListener("pointermove", point); canvas.addEventListener("pointerdown", point);
function point(e) {
  const r = canvas.getBoundingClientRect();
  look.x = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); look.y = clamp((e.clientY - r.top) / r.height * 2 - .85, -1, 1);
  look.until = performance.now() + 2500;
}
const m = { open: 0, wide: 0, round: 0, press: 0 };
const pose = { yaw: 0, pitch: 0, roll: 0 };
let browTarget = 0, brow = 0, nod = 0, nodVel = 0, blinkAt = 2200, last = performance.now(), gx = 0, gy = 0, gtx = 0, gty = 0, saccadeAt = 0;
let W = 0, H = 0, dpr = 1;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (w === W && h === H && d === dpr) return;
  W = w; H = h; dpr = d; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
}
function rotation(yaw, pitch, roll) {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  return new Float32Array([ cz*cy, sz*cy, -sy,  cz*sy*sx - sz*cx, sz*sy*sx + cz*cx, cy*sx,  cz*sy*cx + sz*sx, sz*sy*cx - cz*sx, cy*cx ]);
}
const IDENT = new Float32Array([1,0,0, 0,1,0, 0,0,1]);
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const t = now / 1000, ease = tau => 1 - Math.exp(-dt / tau);
  resize();
  const [to, tw, tr, tp] = lipTarget(now);
  m.open += (to * (.9 + .1 * Math.sin(t * 7.3)) - m.open) * ease(to < m.open ? .035 : .045);
  m.wide += (tw - m.wide) * ease(.06); m.round += (tr - m.round) * ease(.06); m.press += (tp - m.press) * ease(.025);
  const talking = current && current.t0 != null ? 1 : 0;
  const idle = reduced ? .25 : 1;
  const follow = now < look.until;
  let yaw = idle * (.17 * Math.sin(t * .41) + .07 * Math.sin(t * .97 + 1)), pitch = idle * (.035 * Math.sin(t * .57)), roll = idle * .028 * Math.sin(t * .31);
  if (talking) { yaw = yaw * .6 + idle * .07 * Math.sin(t * 2.1) * Math.sin(t * .9); pitch += idle * .035 * Math.sin(t * 3.4); roll += idle * .02 * Math.sin(t * 1.7); }
  if (uiState === "listen") { roll += .09; pitch += .05; yaw *= .35; }
  if (uiState === "think") { yaw = -.22 + .04 * Math.sin(t * 1.3); pitch = -.11; }
  if (uiState === "see") { yaw = .06 * Math.sin(t * .8); pitch = .07; }
  if (follow) { yaw = look.x * .42; pitch = look.y * .2; }
  pose.yaw += (yaw - pose.yaw) * ease(.28); pose.pitch += (pitch - pose.pitch) * ease(.25); pose.roll += (roll - pose.roll) * ease(.35);
  nodVel += (-90 * nod - 11 * nodVel) * dt; nod += nodVel * dt;
  if (now > blinkAt + 160) blinkAt = now + 2200 + Math.random() * 3200;
  const bp = (now - blinkAt) / 160, blink = bp > 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
  if (now > saccadeAt) { saccadeAt = now + 700 + Math.random() * 1800; gtx = (Math.random() - .5) * .03; gty = (Math.random() - .5) * .014; }
  gx += (gtx - pose.yaw * .09 - gx) * ease(.07); gy += (gty + pose.pitch * .05 - gy) * ease(.07);
  brow += (browTarget + (uiState === "think" ? .025 : 0) + (talking ? m.open * .014 : 0) - brow) * ease(.18);
  if (!gl || !headProg) return;

  const s = Math.min(H * .56 / 2.5, W * .9 / 2.15) * .92;
  const sx = 2 * s / W, sy = 2 * s / H, offY = .16 / sy - .05 + (reduced ? 0 : .018 * Math.sin(t * 1.1));
  const rot = rotation(pose.yaw, pose.pitch + nod * .5, pose.roll);
  const glitch = !reduced && (now < glitchUntil || (t % 7.3) < .09) ? 1 : 0;

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
  gl.useProgram(headProg); gl.bindVertexArray(headVAO);
  gl.uniformMatrix3fv(loc.huRot, false, rot); gl.uniform3f(loc.huMouth, m.open, m.wide, m.round);
  gl.uniform2f(loc.huScale, sx, sy); gl.uniform1f(loc.huOffY, offY); gl.uniform1f(loc.huGlitch, glitch);
  gl.uniform1f(loc.huTime, t % 1000); gl.uniform1f(loc.huEnergy, m.open); gl.uniform1f(loc.huNoRed, flags.noRed ? 1 : 0);
  const solid = () => {
    gl.uniform1f(loc.huHair, 0); gl.enable(gl.CULL_FACE); gl.drawElements(gl.TRIANGLES, hairStart, gl.UNSIGNED_INT, 0);
    gl.uniform1f(loc.huHair, 1); gl.disable(gl.CULL_FACE); gl.drawElements(gl.TRIANGLES, idxCount - hairStart, gl.UNSIGNED_INT, hairStart * 4);
  };
  gl.disable(gl.BLEND); gl.colorMask(false, false, false, false); solid();
  gl.colorMask(true, true, true, true); gl.depthMask(false);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); solid();

  gl.disable(gl.CULL_FACE);
  gl.useProgram(flatProg); gl.bindVertexArray(flatVAO); gl.bindBuffer(gl.ARRAY_BUFFER, flatBuf);
  gl.uniform2f(loc.fuScale, sx, sy); gl.uniform1f(loc.fuOffY, offY); gl.uniform1f(loc.fuPoint, 0);
  const draw = (matrix, mode) => { gl.uniformMatrix3fv(loc.fuRot, false, matrix); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.DYNAMIC_DRAW); gl.drawArrays(mode, 0, tri.length / 7); tri = []; };
  eyes(blink, gx, gy, brow); mouth({ open: m.open * (1 - .9 * m.press), wide: m.wide, round: m.round, press: m.press }); jewel(t);
  draw(rot, gl.TRIANGLES);
  const spin = reduced ? 0 : t;
  ring(1.30, .62, .12, spin * .35, .006, .38, 9);
  ring(1.17, -.98, -.07, -spin * .5, .004, .30, 5);
  ring(1.34, -1.98, 0, spin * .2, .012, .55, 12);
  ring(1.02, -2.00, 0, -spin * .3, .006, .40, 0);
  ring(.68, -2.02, 0, spin * .6, .018, .22 + m.open * .3, 6);
  draw(IDENT, gl.TRIANGLES);
  for (const p of parts) {
    const y = -2.05 + (p.y + t * p.s * (reduced ? 0 : 1)) % 3.6, a = p.a + t * .06;
    v([Math.cos(a) * p.r, y, Math.sin(a) * p.r - .2], [.45, 1, .9, (.25 + .25 * Math.sin(t * 2 + p.p)) * sm(1.55, .6, y)]);
  }
  gl.uniform1f(loc.fuPoint, 1); gl.uniform1f(loc.fuSize, 3.2 * dpr);
  draw(IDENT, gl.POINTS);
  gl.bindVertexArray(null);
}
try { if (!gl) throw new Error("WebGL2 indisponible"); initGL(); }
catch (e) { console.error(e); show("Ce navigateur ne peut pas afficher l'hologramme. Ouvrez la page dans Chrome ou Safari à jour."); }
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); headProg = null; });
canvas.addEventListener("webglcontextrestored", () => initGL());
requestAnimationFrame(frame);
window.MNL = {
  enqueue, stopSpeech, setState, show, flags,
  glitch() { glitchUntil = performance.now() + 450; },
  get state() { return uiState; },
  get speaking() { return !!current || queue.length > 0; },
  voice: { get list() { return voices; }, set(name) { voice = voices.find(x => x.name === name) || null; store.set("nova-voice", name); }, rate(r) { rate = r; store.set("nova-rate", r); }, lang(code) { langOverride = code || ""; } }
};
})();
