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

/* ---------- Oreilles : deux feuilles en relief, face et dos, avec une bordure enroulée ---------- */
const EAR = { zc: -.31, yc: .03, az: .21, ay: .34, lean: .22 };
function skullX(y, z) {
  const c = clamp(z < 0 ? z / Bc(y) : Math.pow(z / Fc(y), 1 / .78), -1, 1);
  return Wc(y) * Math.pow(Math.sqrt(1 - c * c), .9);
}
function earSurf(side, r, ph) {
  const ca = Math.cos(ph), sa = Math.sin(ph);
  const a = r * EAR.az * ca, b = r * EAR.ay * sa;
  const y = EAR.yc + b, z = EAR.zc + a - b * EAR.lean;
  const rim = Math.exp(-(((r - .93) / .075) ** 2));
  const out = .03 + .29 * r * r * sm(.85, -.7, ca) + .03 * rim * sm(.6, -.6, ca);
  return [side * (skullX(y, z) - .015 + out), y, z];
}
function addEar(side) {
  const NR = 8, NP = 40, base = verts.length / 9, e = .004;
  const P = (i, j) => earSurf(side, .06 + .94 * i / NR, j / NP * 6.2832);
  const Q = (i, j, di, dj) => earSurf(side, .06 + .94 * (i + di) / NR, (j + dj) / NP * 6.2832);
  for (let k = 0; k < 2; k++) {
    const b0 = verts.length / 9;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NP; j++) {
      const p = P(i, j), a = Q(i, j, e * NR, 0), c = Q(i, j, -e * NR, 0), d = Q(i, j, 0, e * NP), f = Q(i, j, 0, -e * NP);
      const u = [a[0]-c[0], a[1]-c[1], a[2]-c[2]], w = [d[0]-f[0], d[1]-f[1], d[2]-f[2]];
      let n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
      const l = Math.hypot(...n) || 1; n = n.map(q => q / l * (k ? -1 : 1));
      verts.push(...p, ...n, 1, -1, 9);
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) {
      const a = b0 + i * (NP + 1) + j, b = a + NP + 1, c = a + 1, d = b + 1;
      if (k) idx.push(a, c, b, c, d, b); else idx.push(a, b, c, b, d, c);
    }
  }
}
addEar(-1); addEar(1);
const hairStart = idx.length;
const hairW = curve([[1.40,.02],[1.34,.30],[1.22,.54],[1.05,.78],[.8,.95],[.5,1.06],[.2,1.12],[-.1,1.13],[-.5,1.04],[-.9,.86],[-1.3,.80],[-1.7,.86],[-2.0,.86]]);
const hairF = curve([[1.40,.02],[1.32,.28],[1.2,.52],[1.05,.76],[.8,.92],[.4,.97],[0,.94],[-.5,.90],[-.9,.84],[-1.2,.50],[-1.6,.38],[-2.0,.34]]);
const hairB = curve([[1.40,.02],[1.3,.40],[1.15,.78],[.9,1.1],[.5,1.18],[0,1.2],[-.5,1.12],[-.9,1.0],[-1.3,.86],[-1.7,.70],[-2.0,.56]]);
const openX = curve([[1.40,.90],[1.0,.88],[.7,.86],[.46,1.0],[.34,1.10],[-.34,1.10],[-.5,.88],[-.7,.60],[-.9,.42],[-1.05,.34],[-1.25,.46],[-1.5,.62],[-2.0,.86]]);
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
uniform mat3 uRot; uniform vec3 uMouth; uniform vec2 uScale; uniform float uOffY, uGlitch, uTime, uHair, uSmile;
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
    float cs=min(abs(x0)/0.235,1.4); p.y+=uSmile*0.045*cs*cs*g;
    p.x*=1.0+(uMouth.y*0.13-uMouth.z*0.26+uSmile*0.07)*g;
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
    if(!gl_FrontFacing) c*=mix(0.55,0.30,smoothstep(0.55,0.95,abs(x)));
    c*=(0.92+0.08*sin(gl_FragCoord.y*1.6-uTime*7.0))*(1.0+uEnergy*0.15)*tf*hA;
    o=vec4(c,clamp(max(c.g,max(c.b,c.r))*1.1,0.0,1.0));
    return;
  }
  float ear=step(8.0,vOpen);
  float fres=pow(1.0-clamp(abs(n.z),0.0,1.0),2.2)*mix(1.0,0.5,ear);
  float lit=max(dot(n,normalize(vec3(-0.45,0.35,0.82))),0.0);
  float c=lines(vObj.y*19.0,1.4);
  float m=lines(atan(vObj.x,vObj.z+0.15)*9.549,1.0)*0.35;
  vec3 teal=vec3(0.26,0.93,0.84), deep=vec3(0.07,0.40,0.66);
  vec3 col=mix(deep,teal,lit)*(0.07+0.40*lit*lit)+teal*fres*0.80+teal*(c*(0.10+0.34*lit)+m*(0.05+0.2*lit));
  col=mix(col,col*vec3(1.25,0.9,1.05)+vec3(0.10,0.04,0.08),ear*0.55)+teal*0.14*ear;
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
  for (const n of ["uRot","uMouth","uScale","uOffY","uGlitch","uTime","uEnergy","uHair","uNoRed","uSmile"]) loc["h" + n] = gl.getUniformLocation(headProg, n);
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
/* ---------- Émotions du visage ---------- */
const EMO = {
  neutre:    { smile: .14,  asym: 0,   lid: 0,    brow: 0,   tilt: 0,   cheek: 0,   blush: .12, roll: 0,    pitch: 0,    gx: 0,   gy: 0,     pupil: 0,   glow: .75, mo: 0,   mr: 0,  mp: 0,   mw: 0,   col: [1, .82, .45] },
  joie:      { smile: .85,  asym: 0,   lid: -.08, brow: .3,  tilt: 0,   cheek: .75, blush: .5,  roll: .03,  pitch: -.02, gx: 0,   gy: .004,  pupil: .3,  glow: 1.4, mo: .05, mr: 0,  mp: 0,   mw: .15, col: [1, .9, .42] },
  surprise:  { smile: .05,  asym: 0,   lid: .6,   brow: .95, tilt: .15, cheek: 0,   blush: .2,  roll: 0,    pitch: -.05, gx: 0,   gy: .006,  pupil: .45, glow: 1.6, mo: .3,  mr: .5, mp: 0,   mw: 0,   col: [.8, .95, 1] },
  souci:     { smile: -.3,  asym: 0,   lid: .1,   brow: .25, tilt: .9,  cheek: 0,   blush: .08, roll: .07,  pitch: .04,  gx: 0,   gy: -.004, pupil: .1,  glow: .6,  mo: 0,   mr: 0,  mp: .15, mw: 0,   col: [.75, .9, 1] },
  tendresse: { smile: .5,   asym: 0,   lid: -.2,  brow: .12, tilt: .45, cheek: .4,  blush: .75, roll: .08,  pitch: .06,  gx: 0,   gy: -.004, pupil: .35, glow: 1.2, mo: 0,   mr: 0,  mp: 0,   mw: 0,   col: [1, .62, .82] },
  reflexion: { smile: .05,  asym: .35, lid: -.05, brow: .2,  tilt: -.1, cheek: 0,   blush: .1,  roll: -.05, pitch: -.01, gx: .02, gy: .012,  pupil: 0,   glow: .9,  mo: 0,   mr: 0,  mp: .35, mw: 0,   col: [.7, .85, 1] },
  malice:    { smile: .55,  asym: .55, lid: -.2,  brow: .12, tilt: -.5, cheek: .35, blush: .3,  roll: -.05, pitch: -.01, gx: .01, gy: 0,     pupil: .15, glow: 1.2, mo: 0,   mr: 0,  mp: 0,   mw: 0,   col: [.82, .6, 1] },
  tristesse: { smile: -.55, asym: 0,   lid: -.15, brow: .1,  tilt: 1,   cheek: 0,   blush: .04, roll: .06,  pitch: .09,  gx: 0,   gy: -.012, pupil: .2,  glow: .45, mo: 0,   mr: 0,  mp: .1,  mw: 0,   col: [.6, .75, 1] },
  fermete:   { smile: -.15, asym: 0,   lid: -.25, brow: -.4, tilt: -.9, cheek: 0,   blush: .05, roll: 0,    pitch: .03,  gx: 0,   gy: 0,     pupil: -.1, glow: 1,   mo: 0,   mr: 0,  mp: .3,  mw: 0,   col: [1, .7, .4] },
  curiosite: { smile: .18,  asym: .2,  lid: .25,  brow: .5,  tilt: .3,  cheek: 0,   blush: .2,  roll: .1,   pitch: -.02, gx: .01, gy: .006,  pupil: .3,  glow: 1.1, mo: 0,   mr: 0,  mp: 0,   mw: 0,   col: [.7, 1, .95] }
};
const EMO_ALIAS = { content: "joie", contente: "joie", heureux: "joie", heureuse: "joie", joyeux: "joie", joyeuse: "joie", rire: "joie", sourire: "joie", etonne: "surprise", etonnee: "surprise", choc: "surprise", inquiet: "souci", inquiete: "souci", preoccupe: "souci", alerte: "souci", triste: "tristesse", desole: "tristesse", desolee: "tristesse", doux: "tendresse", douce: "tendresse", affection: "tendresse", pensif: "reflexion", pensive: "reflexion", doute: "reflexion", espiegle: "malice", taquin: "malice", taquine: "malice", ferme: "fermete", serieux: "fermete", serieuse: "fermete", determine: "fermete", determinee: "fermete", curieux: "curiosite", curieuse: "curiosite", interesse: "curiosite", calme: "neutre", normal: "neutre" };
const normEmo = n => { n = String(n || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, ""); return EMO[n] ? n : (EMO_ALIAS[n] || ""); };
const E = JSON.parse(JSON.stringify(EMO.neutre));
let emoName = "neutre", emoTarget = EMO.neutre, emoUntil = 0;
function setEmotion(name, k = 1, hold = 4500) {
  const n = normEmo(name); if (!n) return "";
  const a = EMO.neutre, b = EMO[n], t = {};
  for (const key in a) t[key] = Array.isArray(a[key]) ? b[key].map((x, i) => a[key][i] + (x - a[key][i]) * k) : a[key] + (b[key] - a[key]) * k;
  emoName = n; emoTarget = t; emoUntil = performance.now() + hold;
  return n;
}
/* Quand le cerveau n'indique pas d'émotion, on la devine d'après le texte prononcé */
function inferEmotion(text) {
  const t = " " + text.toLowerCase() + " ";
  if (/(désolé|desolé|malheureusement|hélas|je regrette|pardon|dommage|navré)/.test(t)) return ["tristesse", .7];
  if (/(attention|danger|prudence|urgent|alerte|problème|erreur|impossible|je n'ai pas réussi|je n'arrive pas)/.test(t)) return ["souci", .8];
  if (/(haha|hihi|blague|taquine|malin|coquin|ironie|évidemment)/.test(t)) return ["malice", .8];
  if (/(merci|bravo|félicitations|super|génial|excellent|magnifique|ravie|content|bonne nouvelle|avec plaisir|bienvenue|bonjour|bonsoir)/.test(t)) return ["joie", .8];
  if (/(courage|je suis là|prends soin|doucement|respire|ne t'inquiète|tout va bien|repose)/.test(t)) return ["tendresse", .8];
  if (/(waouh|oh |incroyable|vraiment|sérieux\?|étonnant|surprenant)/.test(t)) return ["surprise", .7];
  if (/(voyons|hmm|peut-être|il se pourrait|cela dépend|je pense que|à mon avis|réfléchissons)/.test(t)) return ["reflexion", .7];
  if (/\?\s*$/.test(text)) return ["curiosite", .7];
  if (/!\s*$/.test(text)) return ["joie", .5];
  return null;
}

function deform(x, y, z, low, m) {
  const front = sm(-.1, .55, z), g = Math.exp(-(((y - MY) / .15) ** 2)) * front;
  let ny = y;
  if (low) { const d = Math.max(MY - y, 0); ny -= m.open * DROP * Math.max(0, 1 - (x / (LW + d * 1.5)) ** 2) * front; }
  else ny += m.open * .018 * g * Math.max(0, 1 - (x / LW) ** 2);
  const sl = m.smile || 0, cs = Math.min(Math.abs(x) / LW, 1.4);
  ny += sl * .045 * cs * cs * g + (m.asym || 0) * .03 * Math.max(0, x / LW) ** 2 * g;
  return [x * (1 + (m.wide * .13 - m.round * .26 + sl * .07) * g), ny, z + m.round * .08 * g * Math.exp(-((x / .2) ** 2))];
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
  /* Les lèvres sont remplies en plusieurs bandes : le maillage du visage a des reliefs fins, une seule bande plate disparaissait derrière lui */
  const fU = u => MY + thick * (.078 * k(u) ** .8 - .022 * Math.exp(-((u / .17) ** 2))), fUi = u => MY + .003 * k(u);
  const fLi = u => MY - .003 * k(u), fLo = u => MY - thick * .1 * k(u) ** .85;
  const band = (fa, fb, low, col) => { let prev = line(fa, low, .036); for (let r = 1; r <= 5; r++) { const cur = line(u => fa(u) + (fb(u) - fa(u)) * r / 5, low, .036 + .008 * (low ? Math.sin(Math.PI * r / 5) : 0)); strip(prev, cur, col); prev = cur; } };
  band(fU, fUi, 0, [.92, .36, .66, .80]); band(fLi, fLo, 1, [1, .48, .76, .82]);
  stroke(uo, t => .009 * Math.sin(Math.PI * t) + .002, [1, .70, .88, .9]);
  stroke(ui, () => .007, [1, .82, .93, .92]);
  stroke(li, () => .007, [1, .82, .93, .85]);
  stroke(lo, t => .008 * Math.sin(Math.PI * t) + .001, [1, .62, .84, .7]);
}
function ribbon(pts, w, col) {
  const n = pts.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = w(i / (n - 1)) / 2;
    L.push([pts[i][0] - dy / l * h, pts[i][1] + dx / l * h, pts[i][2]]); R.push([pts[i][0] + dy / l * h, pts[i][1] - dx / l * h, pts[i][2]]);
  }
  strip(L, R, col);
}
function fade(top, bot, c0, c1) {
  for (let i = 0; i < top.length - 1; i++) { v(top[i], c0); v(bot[i], c1); v(top[i+1], c0); v(top[i+1], c0); v(bot[i], c1); v(bot[i+1], c1); }
}
function eyes(blink, gx, gy, brow) {
  for (const side of [-1, 1]) {
    const cx = side * .34, cy = .135, hw = .155;
    const k = u => Math.max(0, 1 - u * u);
    const up = u => cy + (.082 * (1 + E.lid * .5) * (1 - blink) - .032 * blink) * k(u) ** .8 + (.012 - E.tilt * .013) * side * u;
    const dn = u => cy - .042 * k(u) ** .9 * (1 - blink * .3 - E.cheek * .4) + (.012 - E.tilt * .013) * side * u;
    const P = (x, y, dz) => [x, y, faceZ(x, y) + dz];
    const top = US.map(u => P(cx + u * hw, up(u), .035)), bot = US.map(u => P(cx + u * hw, dn(u), .035));
    const open = US.map(u => up(u) > dn(u));
    const crease = US.map(u => P(cx + u * hw * .94, up(u) + .03 + .022 * k(u), .034));
    fade(top, crease, [.62, .46, 1, .30], [.62, .46, 1, 0]);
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
      disc(.063, 0, 0, [.04, .22, .38, .95], .042);
      disc(.056, 0, 0, [.16, .52, .96, .95], .044);
      disc(.044, 0, 0, [.30, .84, 1, .95], .046);
      disc(.031, 0, 0, [.55, 1, .86, .92], .048);
      for (let q = 0; q < 16; q++) {
        const a = q / 16 * 6.2832, X = cx + gx, Y = cy + .008 + gy;
        const f = (rr, ang) => { const px = X + rr * Math.cos(ang), py = Y + rr * Math.sin(ang), u = clamp((px - cx) / hw, -1, 1); return P(px, clamp(py, dn(u), Math.max(dn(u), up(u))), .049); };
        const c2 = [.85, 1, .95, .55];
        v(f(.020, a), c2); v(f(.050, a - .05), c2); v(f(.050, a + .05), c2);
      }
      disc(.021 * (1 + E.pupil), 0, 0, [0, .04, .07, .98], .052);
      disc(.0105, -.018, .019, [.96, 1, 1, .96], .056);
      disc(.0055, .02, -.016, [.9, 1, 1, .8], .056);
    }
    stroke(top, t => .009 + .016 * Math.sin(Math.PI * t), [.80, 1, .97, .95]);
    stroke(crease, t => .0045 * Math.sin(Math.PI * t), [.5, .9, .88, .5]);
    for (let q = 0; q < 12; q++) {
      const uu = -.9 + q * (1.8 / 11), p0 = top[Math.round((uu + 1) / 2 * 32)], ow = sm(-.3, 1, uu * side), L = .026 + .038 * ow;
      const tp = P(p0[0] + side * (.004 + .024 * ow), p0[1] + L, .04), lc = [.86, 1, .98, .92];
      v([p0[0] - .0048, p0[1] - .003, p0[2]], lc); v([p0[0] + .0048, p0[1] - .003, p0[2]], lc); v(tp, lc);
    }
    const oi = side > 0 ? 32 : 0, fl = [top[oi], P(cx + side * (hw + .03), up(side) + .014, .04), P(cx + side * (hw + .07), up(side) + .04, .04)];
    stroke(fl, t => .010 * (1 - t * .85) + .0012, [.86, 1, .98, .95]);
    stroke(bot, t => .006 * Math.sin(Math.PI * t), [.55, .95, .9, .6]);
    const b = [], n = 18;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = side * (.165 + t * .40);
      const y = .30 + .064 * Math.sin(t * Math.PI * .78) + brow * (1 - .5 * t) + E.brow * .07 * (1 - .35 * t) + E.tilt * (.055 * (1 - t) - .02 * t) + E.asym * .03 * side;
      b.push(P(x, y, .03));
    }
    if (side < 0) b.reverse();
    stroke(b, t => { const q = side < 0 ? 1 - t : t; return .02 * (1 - q * .8) + .002; }, [.55, .98, .90, .6]);
    const nl = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, x = side * (.045 + t * .085), y = -.298 + .022 * Math.sin(t * Math.PI) + .018 * t; nl.push(P(x, y, .015)); }
    stroke(nl, t => .01 * Math.sin(Math.PI * t), [.6, .98, .92, .55]);
    {
      const bx = side * .45, by = -.12, N = 22, mid = P(bx, by, .02), ba = .08 + .6 * E.blush;
      for (let q = 0; q < N; q++) {
        const a = q / N * 6.2832, a2 = (q + 1) / N * 6.2832;
        v(mid, [1, .5, .78, ba]);
        v(P(bx + .2 * Math.cos(a), by + .13 * Math.sin(a), .02), [1, .5, .78, 0]);
        v(P(bx + .2 * Math.cos(a2), by + .13 * Math.sin(a2), .02), [1, .5, .78, 0]);
      }
      /* reflet sur la pommette */
      const hx = side * .50, hy = -.015, hm = P(hx, hy, .024), ha = .10 + .22 * E.cheek;
      for (let q = 0; q < 14; q++) {
        const a = q / 14 * 6.2832, a2 = (q + 1) / 14 * 6.2832;
        v(hm, [.9, 1, 1, ha]); v(P(hx + .075 * Math.cos(a), hy + .03 * Math.sin(a), .024), [.9, 1, 1, 0]); v(P(hx + .075 * Math.cos(a2), hy + .03 * Math.sin(a2), .024), [.9, 1, 1, 0]);
      }
    }
  }
  /* grain de beauté */
  { const x = -.215, y = -.43, c = [.05, .12, .16, .85], P2 = (a, b) => [x + a, y + b, faceZ(x + a, y + b) + .022]; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, a2 = (i + 1) / 8 * 6.2832; v(P2(0, 0), c); v(P2(.009 * Math.cos(a), .009 * Math.sin(a)), c); v(P2(.009 * Math.cos(a2), .009 * Math.sin(a2)), c); } }
}
function jewel(t) {
  const y0 = .70, P = (x, y, dz) => [x, y, faceZ(x, y) + dz], g = clamp((.65 + .35 * Math.sin(t * 2.2)) * E.glow, 0, 1);
  const [r, gg, b] = E.col, gold = [1, .82, .45, .95], amber = [1, .62, .3, .95], hi = [r, gg, b, g];
  /* diadème fin qui suit le front */
  const band = []; for (let i = 0; i <= 36; i++) { const u = i / 36 * 2 - 1, x = u * .78, y = y0 - .15 * u * u; band.push(P(x, y, .03)); }
  stroke(band, () => .012, [1, .84, .5, .8]); stroke(band, () => .004, [1, .97, .85, .9]);
  for (const u of [-.55, -.3, .3, .55]) { const x = u * .78, y = y0 - .15 * u * u, q = P(x, y, .036); v([q[0], q[1] + .016, q[2]], hi); v([q[0] - .011, q[1], q[2]], hi); v([q[0] + .011, q[1], q[2]], hi); v([q[0], q[1] - .016, q[2]], hi); v([q[0] - .011, q[1], q[2]], hi); v([q[0] + .011, q[1], q[2]], hi); }
  const tp = P(0, y0 + .06, .036), bt = P(0, y0 - .075, .036), l = P(-.04, y0, .036), rr = P(.04, y0, .036);
  v(tp, gold); v(l, gold); v(rr, gold); v(bt, amber); v(l, amber); v(rr, amber);
  v(P(0, y0 + .028, .04), hi); v(P(-.015, y0 + .004, .04), hi); v(P(.015, y0 + .004, .04), hi);
}
/* Oreilles : bordure lumineuse, creux rosé, manchette dorée et boucle pendante qui se balance */
const EP = (side, r, ph) => { const p = earSurf(side, r, ph); return [p[0] + side * .005, p[1], p[2] + .016]; };
function ears(t, lvl, swing) {
  const [cr, cg, cb] = E.col;
  for (const side of [-1, 1]) {
    const arc = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => EP(side, r, a0 + (a1 - a0) * i / n));
    const full = (r) => arc(r, 0, 6.2832, 40);
    strip(full(1.0), full(.9), [.45, 1, .92, .85]);
    ribbon(arc(.66, 1.6, 4.5, 20).map(p => p), () => .007, [.5, .98, .9, .5]);
    const mid = EP(side, .05, 0), conchaN = 20;
    for (let q = 0; q < conchaN; q++) { const a = q / conchaN * 6.2832, a2 = (q + 1) / conchaN * 6.2832; v(mid, [1, .5, .78, .28]); v(EP(side, .5, a), [1, .5, .78, 0]); v(EP(side, .5, a2), [1, .5, .78, 0]); }
    const cuff = arc(1.0, 1.05, 2.3, 14), cuff2 = arc(.9, 1.05, 2.3, 14);
    strip(cuff, cuff2, [1, .84, .48, .95]);
    const dot = EP(side, .96, 1.68), da = clamp(.4 + .6 * lvl + .25 * Math.sin(t * 4), 0, 1), dz = .02 + .012 * lvl;
    for (let q = 0; q < 10; q++) { const a = q / 10 * 6.2832, a2 = (q + 1) / 10 * 6.2832; v(dot, [cr, cg, cb, da]); v([dot[0] + dz * Math.cos(a), dot[1] + dz * Math.sin(a), dot[2]], [cr, cg, cb, 0]); v([dot[0] + dz * Math.cos(a2), dot[1] + dz * Math.sin(a2), dot[2]], [cr, cg, cb, 0]); }
    /* boucle d'oreille : puce dorée, fine chaîne, gemme */
    const an = EP(side, .9, -1.5), sw = swing * .05, tail = [an, [an[0] + sw * .4, an[1] - .06, an[2]], [an[0] + sw, an[1] - .13, an[2]]];
    ribbon(tail, () => .006, [1, .84, .5, .95]);
    const e = tail[2], gem = [1, .62, .3, .97], hl = [cr, cg, cb, .95], sz = .028;
    v([e[0], e[1] - sz * 1.5, e[2]], gem); v([e[0] - sz, e[1] - sz * .3, e[2]], gem); v([e[0] + sz, e[1] - sz * .3, e[2]], gem);
    v([e[0], e[1] + sz * .3, e[2]], hl); v([e[0] - sz, e[1] - sz * .3, e[2]], hl); v([e[0] + sz, e[1] - sz * .3, e[2]], hl);
    for (let q = 0; q < 8; q++) { const a = q / 8 * 6.2832, a2 = (q + 1) / 8 * 6.2832; v(an, [1, .84, .5, .98]); v([an[0] + .012 * Math.cos(a), an[1] + .012 * Math.sin(a), an[2]], [1, .84, .5, .98]); v([an[0] + .012 * Math.cos(a2), an[1] + .012 * Math.sin(a2), an[2]], [1, .84, .5, .98]); }
  }
}
/* Collier ras du cou avec pendentif */
function choker(t, lvl) {
  const y = -1.27, pts = [];
  for (let i = 0; i <= 30; i++) { const th = (i / 30 * 2 - 1) * 1.3, p = neckSurf(th, y - .035 * Math.cos(th) ** 2); pts.push([p[0], p[1], p[2] + .014]); }
  stroke(pts, () => .016, [1, .84, .5, .9]); stroke(pts, () => .005, [1, .97, .85, .9]);
  const q = neckSurf(0, y - .035), cx = q[0], cy = q[1] - .02, cz = q[2] + .02, g = clamp(.6 + .3 * Math.sin(t * 2) + .5 * lvl, 0, 1), [r, gg, b] = E.col;
  v([cx, cy - .1, cz], [1, .62, .3, .97]); v([cx - .035, cy - .03, cz], [1, .62, .3, .97]); v([cx + .035, cy - .03, cz], [1, .62, .3, .97]);
  v([cx, cy + .005, cz], [r, gg, b, g]); v([cx - .035, cy - .03, cz], [r, gg, b, g]); v([cx + .035, cy - .03, cz], [r, gg, b, g]);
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
/* Anneau d'égaliseur au pied de l'hologramme : suit le son réel, ou un souffle simulé avec la voix du navigateur */
function eqRing(r, y, t, active) {
  const N = 72, sp = Voice && Voice.playing ? Voice.spectrum() : null, c0 = [.34, .96, .86, .0];
  const amp = i => {
    const a = Math.abs(i / N * 2 - 1);
    const base = sp ? sp[Math.min(40, Math.floor(a * 36) + 1)] / 255 : (active ? m.open * (.5 + .5 * Math.sin(t * 9 + i * 1.7)) : 0);
    return (.01 + .17 * base * base) * (.6 + .4 * Math.sin(t * 3 + i));
  };
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, ai = amp(i), bi = amp((i + 1) % N);
    const pt = (an, rr) => { const x = Math.cos(an) * rr, z = Math.sin(an) * rr; return [x, y + z * .16, z - .1]; };
    const c1 = [.34, .96, .86, .5], c2 = [.5, 1, .9, .05];
    v(pt(a, r), c1); v(pt(b, r), c1); v(pt(a, r + ai), c2); v(pt(b, r), c1); v(pt(b, r + bi), c2); v(pt(a, r + ai), c2);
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
const Voice = window.Voice;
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
function status(t) { stateEl.textContent = t; }
function show(text, cls) { caption.className = cls || ""; caption.textContent = text; caption.scrollTop = 0; }
const audioLevel = () => (Voice && Voice.playing ? Voice.level() : -1);
let onVoiceNotice = null;

/* Une phrase à dire. Les voix réseau sont demandées tout de suite, pour que la suite soit prête quand la phrase en cours se termine. */
function enqueue(text, o = {}) {
  text = text.trim(); if (!text) return;
  const lang = o.lang != null ? o.lang : langOverride;
  const eng = o.engine || (Voice ? Voice.route(lang) : "browser");
  const q = { text, lang, eng, emo: normEmo(o.emo) || null };
  if (eng !== "browser") q.p = Voice.synth(text, lang, eng, { emo: q.emo, rate });
  queue.push(q); pump();
}
/* Voix du navigateur de la langue demandée, sinon la voix française choisie */
function voiceFor(lang) {
  if (!lang || !synth) return { v: voice, tag: "fr-FR" };
  const re = new RegExp("^" + lang, "i"), list = synth.getVoices().filter(x => re.test(x.lang));
  const sc = x => (/en[-_](US|GB)/i.test(x.lang) ? 2 : 0) + (/female|samantha|zira|aria|google/i.test(x.name) ? 3 : 0) + (/natural|enhanced|premium/i.test(x.name) ? 2 : 0);
  list.sort((p, q) => sc(q) - sc(p));
  return { v: list[0] || null, tag: list[0] ? list[0].lang : (lang === "en" ? "en-US" : lang) };
}
function captionFor(item) {
  caption.className = "";
  const done = document.createElement("span"), rest = document.createElement("span");
  rest.className = "rest"; rest.textContent = item.text; caption.replaceChildren(done, rest);
  item.done = done; item.rest = rest;
}
function pump() {
  if (current || !queue.length) return;
  const q = queue.shift();
  const item = { text: q.text, tl: timeline(q.text), t0: null, start: null, said: -1, net: q.eng !== "browser", scale: 1 };
  current = item; setState("speak");
  const inf = q.emo ? [q.emo, 1] : inferEmotion(q.text);
  if (inf) setEmotion(inf[0], inf[1]);
  if (/\?\s*$/.test(q.text)) browTarget = .05;
  nodVel += .5;
  if (item.net) {
    q.p.then(res => { if (current === item) startNet(item, res, q); })
      .catch(e => {
        if (current !== item || (e && e.name === "AbortError")) return;
        if (onVoiceNotice) onVoiceNotice(Voice.explain(q.eng, e));
        speakBrowser(item, q);
      });
    return;
  }
  speakBrowser(item, q);
}
/* Cale les lèvres sur le son réel : durée du fichier, et horodatage des lettres si le moteur les donne */
function retime(tl, al) {
  const c = al.characters || [], st = al.character_start_times_seconds || [], en = al.character_end_times_seconds || [];
  if (!c.length || c.length !== st.length) return false;
  const at = i => (st[Math.min(i, st.length - 1)] || 0) * 1000;
  tl.segs.forEach((g, i) => { g.t = at(g.c); });
  tl.segs.forEach((g, i) => { const nx = tl.segs[i + 1]; g.d = Math.max(40, (nx ? nx.t : (en[en.length - 1] || 0) * 1000) - g.t); });
  tl.total = (en[en.length - 1] || 0) * 1000;
  return true;
}
function startNet(item, res, q) {
  captionFor(item);
  const dur = res.buf.duration * 1000 / (res.rate || 1);
  if (!(res.align && retime(item.tl, res.align))) { item.tl.total = Math.max(item.tl.total, 1); item.scale = dur / item.tl.total; }
  else item.scale = (res.rate || 1) === 1 ? 1 : 1 / res.rate;
  try {
    item.handle = Voice.play(res, { rate: res.rate || 1, onstart: () => { item.t0 = item.start = performance.now(); }, onend: () => finish(item, true) });
  } catch (e) { if (onVoiceNotice) onVoiceNotice(Voice.explain(q.eng, e)); speakBrowser(item, q); }
}
function speakBrowser(item, q) {
  item.net = false; item.scale = 1; captionFor(item);
  const text = q.text, lang = q.lang;
  const silent = () => {
    if (current !== item || item.t0 != null) return;
    item.t0 = performance.now();
    if (!voiceWarned) { voiceWarned = true; stateEl.textContent = "Pas de voix ici : ajoute une clé ElevenLabs dans Réglages > Voix"; }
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
  if (!item.net && ok && item.start != null && item.tl.total > 600) pace = pace * .5 + .5 * clamp((performance.now() - item.start) * rate / item.tl.total, .65, 1.7);
  if (item.done) { item.done.textContent = item.text; item.rest.textContent = ""; }
  current = null; browTarget = 0;
  if (queue.length) pump(); else if (uiState === "speak") setState("idle");
}
function stopSpeech() {
  queue = [];
  if (Voice) { Voice.abortAll(); Voice.stopPlaying(); }
  if (current) { clearTimeout(current.watch); current = null; }
  if (synth) synth.cancel();
}
function lipTarget(now) {
  const it = current;
  if (!it || it.t0 == null) return VIS.X;
  const e = it.net ? (now - it.t0) / it.scale + 35 : (now - it.t0) * rate / pace + 35;
  if (e > it.tl.total) {
    if (!it.net) { const limit = it.start == null ? it.tl.total + 250 : it.tl.total * 1.8 + 3500; if (e > limit) finish(it, false); }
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
const flags = { noRed: false, eco: false };
let glitchUntil = 0;
/* ---------- Animation ---------- */
const dbg = {};
const look = { x: 0, y: 0, until: 0 };
canvas.addEventListener("pointermove", point); canvas.addEventListener("pointerdown", point);
function point(e) {
  const r = canvas.getBoundingClientRect();
  look.x = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); look.y = clamp((e.clientY - r.top) / r.height * 2 - .85, -1, 1);
  look.until = performance.now() + 2500;
}
const m = { open: 0, wide: 0, round: 0, press: 0, level: 0 };
dbg.m = m;
const pose = { yaw: 0, pitch: 0, roll: 0 };
let swing = 0, swingV = 0, lastYaw = 0, browTarget = 0, brow = 0, nod = 0, nodVel = 0, blinkAt = 2200, last = performance.now(), gx = 0, gy = 0, gtx = 0, gty = 0, saccadeAt = 0;
let W = 0, H = 0, dpr = 1;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight, d = flags.eco ? 1 : Math.min(devicePixelRatio || 1, 2);
  if (w === W && h === H && d === dpr) return;
  W = w; H = h; dpr = d; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
}
function rotation(yaw, pitch, roll) {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  return new Float32Array([ cz*cy, sz*cy, -sy,  cz*sy*sx - sz*cx, sz*sy*sx + cz*cx, cy*sx,  cz*sy*cx + sz*sx, sz*sy*cx - cz*sx, cy*cx ]);
}
const IDENT = new Float32Array([1,0,0, 0,1,0, 0,0,1]);
let ecoLast = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (flags.eco && now - ecoLast < 38) return; ecoLast = now;
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const t = now / 1000, ease = tau => 1 - Math.exp(-dt / tau);
  resize();
  const [to0, tw, tr, tp] = lipTarget(now);
  const talking = current && current.t0 != null ? 1 : 0;
  if (talking && now > emoUntil - 800) emoUntil = now + 800;
  if (now > emoUntil && emoName !== "neutre") { emoName = "neutre"; emoTarget = EMO.neutre; }
  { const a = ease(.2); for (const key in E) { if (Array.isArray(E[key])) E[key] = E[key].map((x, i) => x + (emoTarget[key][i] - x) * a); else E[key] += (emoTarget[key] - E[key]) * a; } }
  const lvl = audioLevel(), live = lvl >= 0;
  const to = live ? to0 * (.25 + .95 * clamp(lvl * 5.5, 0, 1)) : to0;
  m.level += ((live ? lvl : m.open * .5) - m.level) * ease(.08);
  m.open += ((to + (talking ? 0 : E.mo)) * (live ? 1 : .9 + .1 * Math.sin(t * 7.3)) - m.open) * ease(to < m.open ? .035 : .045);
  m.wide += (tw + E.mw - m.wide) * ease(.06); m.round += (tr + E.mr - m.round) * ease(.06); m.press += (Math.max(tp, E.mp * (talking ? 0 : 1)) - m.press) * ease(.025);
  const idle = reduced ? .25 : 1;
  const follow = now < look.until;
  let yaw = idle * (.17 * Math.sin(t * .41) + .07 * Math.sin(t * .97 + 1)), pitch = idle * (.035 * Math.sin(t * .57)), roll = idle * .028 * Math.sin(t * .31);
  if (talking) { yaw = yaw * .6 + idle * .07 * Math.sin(t * 2.1) * Math.sin(t * .9); pitch += idle * .035 * Math.sin(t * 3.4); roll += idle * .02 * Math.sin(t * 1.7); }
  if (uiState === "listen") { roll += .09; pitch += .05; yaw *= .35; }
  if (uiState === "think") { yaw = -.22 + .04 * Math.sin(t * 1.3); pitch = -.11; }
  if (uiState === "see") { yaw = .06 * Math.sin(t * .8); pitch = .07; }
  roll += E.roll; pitch += E.pitch;
  if (dbg.yaw != null) { yaw = dbg.yaw; pitch = dbg.pitch || 0; }
  if (follow) { yaw = look.x * .42; pitch = look.y * .2; }
  pose.yaw += (yaw - pose.yaw) * ease(.28); pose.pitch += (pitch - pose.pitch) * ease(.25); pose.roll += (roll - pose.roll) * ease(.35);
  nodVel += (-90 * nod - 11 * nodVel) * dt; nod += nodVel * dt;
  if (now > blinkAt + 160) blinkAt = now + 2200 + Math.random() * 3200;
  const bp = (now - blinkAt) / 160, blink = bp > 0 && bp < 1 ? Math.sin(bp * Math.PI) : 0;
  if (now > saccadeAt) { saccadeAt = now + 700 + Math.random() * 1800; gtx = (Math.random() - .5) * .03; gty = (Math.random() - .5) * .014; }
  gx += (gtx + E.gx - pose.yaw * .09 - gx) * ease(.07); gy += (gty + E.gy + pose.pitch * .05 - gy) * ease(.07);
  swingV += (-60 * swing - 6 * swingV - (pose.yaw - lastYaw) / Math.max(dt, .001) * 5) * dt; swing += swingV * dt; lastYaw = pose.yaw;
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
  gl.uniform1f(loc.huSmile, E.smile); gl.uniform1f(loc.huTime, t % 1000); gl.uniform1f(loc.huEnergy, m.open); gl.uniform1f(loc.huNoRed, flags.noRed ? 1 : 0);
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
  eyes(blink, gx, gy, brow); mouth({ open: m.open * (1 - .9 * m.press), wide: m.wide, round: m.round, press: m.press, smile: E.smile, asym: E.asym }); jewel(t); ears(t, m.level, swing); choker(t, m.level);
  draw(rot, gl.TRIANGLES);
  const spin = reduced ? 0 : t;
  ring(1.30, .62, .12, spin * .35, .006, .38, 9);
  ring(1.17, -.98, -.07, -spin * .5, .004, .30, 5);
  ring(1.34, -1.98, 0, spin * .2, .012, .55, 12);
  ring(1.02, -2.00, 0, -spin * .3, .006, .40, 0);
  ring(.68, -2.02, 0, spin * .6, .018, .22 + m.open * .3, 6);
  eqRing(.80, -2.02, t, !!talking);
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
catch (e) { console.error(e); show("Ce navigateur ne peut pas afficher l'hologramme. Ouvrez la page dans Chrome ou Safari à jour. (Détail : " + String(e && e.message || e).split("\n")[0].slice(0, 140) + ")"); }
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); headProg = null; });
canvas.addEventListener("webglcontextrestored", () => initGL());
requestAnimationFrame(frame);
window.MNL = {
  enqueue, stopSpeech, setState, show, status, flags,
  dbg, emotion: setEmotion, inferEmotion, get emotionName() { return emoName; },
  onVoiceNotice(fn) { onVoiceNotice = fn; },
  glitch() { glitchUntil = performance.now() + 450; },
  get state() { return uiState; },
  get speaking() { return !!current || queue.length > 0; },
  voice: { get list() { return voices; }, set(name) { voice = voices.find(x => x.name === name) || null; store.set("nova-voice", name); }, rate(r) { rate = r; store.set("nova-rate", r); }, lang(code) { langOverride = code || ""; } }
};
})();
