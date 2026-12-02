
/* T1 Raking light. Raw WebGL1, one quad, one atlas texture (3 plates stacked), 3 fetches per pixel. */
(function () {
'use strict';
var PLATE_DIR = '../shared/plates/';
var PLATE_NAMES = ['fl03-c', 'fl01-a', 'fl02-a'];
function plateSrc(name, ext) { return PLATE_DIR + name + ext; }
function loadPlate(name) {
  return new Promise(function (res, rej) {
    var im = new Image();
    im.onload = function () { res(im); };
    im.onerror = function () {
      var j = new Image();
      j.onload = function () { res(j); };
      j.onerror = rej;
      j.src = plateSrc(name, '.jpg');
    };
    im.src = plateSrc(name, '.webp');
  });
}
var AX_PHONE = [0.30, 0.15, 0.35];          // per-plate horizontal anchor at <=759px: dark top band, subject below
var Q = new URLSearchParams(location.search), STILL = Q.has('still');
var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
var cv = document.getElementById('gl'), fb = document.getElementById('fb');
var secs = [].slice.call(document.querySelectorAll('.ch'));
var W = 0, H = 0, DPR = 1, mob = false, rect = [0, 0, 0.52, 1], tops = [0, 0, 0], maxY = 1;
var gl = null, prog = null, U = {}, ready = false, running = false, held = false;
var vis = true, onscreen = true, tAcc = 0, lastNow = 0, lastDraw = 0, texPx = [1440, 960];
window.__ready = false;

var cl = function (x) { return Math.max(0, Math.min(1, x)); };
var ease = function (x) { x = cl(x); return x * x * (3 - 2 * x); };          // ease-in-out, no overshoot
var ss = function (a, b, x) { return ease((x - a) / (b - a)); };
var lerp = function (a, b, x) { return a + (b - a) * x; };

var VS = 'attribute vec2 aP;void main(){gl_Position=vec4(aP,0.,1.);}';
var FS = [
'#ifdef GL_FRAGMENT_PRECISION_HIGH',
'precision highp float;',
'#else',
'precision mediump float;',
'#endif',
'uniform sampler2D uTex;uniform vec2 uRes,uTexPx;uniform float uDpr,uA,uB,uWipe,uLx,uLs,uBw;',
'uniform vec4 uRect;uniform vec3 uAx;',
'const vec3 LC=vec3(0.882,0.827,0.686);',                        // #E1D3AF warm champagne light
'vec2 cover(vec2 px,float i){',                                  // object-fit:cover, 3:2 plate, per-plate x anchor
'  float s=max(uRes.x/1.5,uRes.y);vec2 d=vec2(1.5*s,s);',
'  float ax=i<0.5?uAx.x:(i<1.5?uAx.y:uAx.z);',
'  return (px+vec2((d.x-uRes.x)*ax,(d.y-uRes.y)*0.5))/d;}',
'vec3 tex(vec2 uv,float i){uv=clamp(uv,vec2(0.0005),vec2(0.9995));return texture2D(uTex,vec2(uv.x,(i+uv.y)/3.)).rgb;}',
'float lum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}',
'void main(){',
'  vec2 px=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;vec2 n=px/uRes;',
'  float pi=mix(uA,uB,step(uWipe,n.x));',                           // hard-edged wipe, 0 blur
'  vec2 uv=cover(px,pi);vec3 c=tex(uv,pi);',                        // fetch 1
'  bool txt=n.x>=uRect.x&&n.x<=uRect.z&&n.y>=uRect.y&&n.y<=uRect.w;',
'  float band=step(uLx,n.x)*step(n.x,uLx+uBw);',                    // crisp band edges (step, <=1px)
'  float m=band*uLs;',
'  if(txt||m<=0.){gl_FragColor=vec4(c,1.);return;}',                 // text zone: unmodified plate pixel
'  vec2 e=1./uTexPx;float h0=lum(c);',
'  vec2 g=vec2(lum(tex(uv+vec2(e.x,0.),pi))-h0,lum(tex(uv+vec2(0.,e.y),pi))-h0);', // fetches 2,3: forward-difference normal
'  vec3 N=normalize(vec3(-g*6.,1.));',
'  vec3 L=normalize(vec3(1.,-0.18,0.22));',                          // grazing light from the right
'  float ndl=min(max(dot(N,L),0.)/L.z,1.6);',                       // normalised so flat surface = plate
'  float face=max(dot(normalize(N.xy+1e-5),normalize(L.xy)),0.);',
'  float rim=smoothstep(0.55,0.95,face)*smoothstep(0.03,0.12,length(g));', // specular rim on edges facing the light
'  vec3 o=c*mix(1.,0.55+0.45*ndl,m)+c*LC*(0.7*rim*m);',             // multiplicative: black stays black, no glow
'  gl_FragColor=vec4(min(o,vec3(1.)),1.);}'
].join('\n');

function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }

function fallback() {                                   // no WebGL (or tainted file:// texture): plain plate <img>, same crop
  gl = null; cv.hidden = true; fb.hidden = false; stop();
  var sync = function () { var i = Math.round(sOf(scrollY)); var name = PLATE_NAMES[i]; var src = plateSrc(name, '.jpg'); var webp = document.getElementById('fb-webp'); if (webp) webp.srcset = plateSrc(name, '.webp');
    if (fb.getAttribute('src') !== src) fb.setAttribute('src', src);
    fb.style.objectPosition = (mob ? AX_PHONE[i] * 100 : 0) + '% 50%'; };
  addEventListener('scroll', sync, { passive: true }); addEventListener('resize', sync); sync();
  if (fb.complete) window.__ready = true; else fb.addEventListener('load', function () { window.__ready = true; }, { once: true });
  window.__seek = function (t, p) { scrollTo(0, p * maxY); sync(); };
}

function measure() {
  W = innerWidth; H = innerHeight; mob = W <= 759;
  DPR = Math.min(devicePixelRatio || 1, mob ? 1.25 : 1.5);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  maxY = Math.max(1, document.documentElement.scrollHeight - H);
  tops = secs.map(function (s) { return s.offsetTop; });
  if (mob) {                                           // top 46%, grown to always contain the settled copy
    var b = 0; secs.forEach(function (s) { var c = s.querySelector('.copy'); b = Math.max(b, c.offsetTop + c.offsetHeight); });
    rect = [0, 0, 1, Math.min(0.62, Math.max(0.46, (b + 24) / H))];
  } else rect = [0, 0, 0.52, 1];
  fb.style.objectPosition = (mob ? AX_PHONE[0] * 100 : 0) + '% 50%';
  if (gl) gl.viewport(0, 0, cv.width, cv.height);
}
function sOf(y) {                                       // scroll position -> chapter float 0..2
  if (y <= tops[1]) return cl((y - tops[0]) / Math.max(1, tops[1] - tops[0]));
  return 1 + cl((y - tops[1]) / Math.max(1, Math.min(tops[2], maxY) - tops[1]));
}

function draw(t, s) {
  if (!gl || !ready) return;
  var k = Math.min(Math.floor(s), 1), f = s - k;
  var tr = RM ? (f < 0.5 ? 0 : 1) : cl((f - 0.3) / 0.4);
  var amb = ss(0.2, 0.3, Math.abs(f - 0.5));            // ambient light only when a chapter is settled: one moving thing
  var set = mob ? (Math.min(136, Math.max(24, 0.08 * W)) / W) : rect[2] + 0.04, bw = mob ? 0.16 : 0.08;
  var c = t % 18, lx, ls = 1, wipe = tr >= 1 ? -0.001 : 1.001;
  if (c < 12) lx = lerp(1.02, set, ease(c / 12));       // enters from the right, travels left, settles
  else { lx = set; if (c > 16) ls = 1 - (c - 16) / 2; }  // holds, then an opacity-only release
  ls *= amb;
  if (tr > 0 && tr < 1) {                               // chapter carry
    if (tr < 0.3) { lx = lerp(set, -bw, ease(tr / 0.3)); ls = ss(0, 0.08, tr); }   // light exits left on plate A
    else { var u = (tr - 0.3) / 0.7; wipe = lerp(1, 0, ease(u)); lx = wipe; ls = 1 - ss(0.85, 1, u); } // B wipes in R to L, light rides the edge
  }
  gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uDpr, DPR); gl.uniform2f(U.uTexPx, texPx[0], texPx[1]);
  gl.uniform4f(U.uRect, rect[0], rect[1], rect[2], rect[3]);
  gl.uniform3f(U.uAx, mob ? AX_PHONE[0] : 0, mob ? AX_PHONE[1] : 0, mob ? AX_PHONE[2] : 0);
  gl.uniform1f(U.uA, k); gl.uniform1f(U.uB, k + 1); gl.uniform1f(U.uWipe, wipe);
  gl.uniform1f(U.uLx, lx); gl.uniform1f(U.uLs, ls); gl.uniform1f(U.uBw, bw);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function loop(now) {
  if (!running) return;
  requestAnimationFrame(loop);
  var dt = Math.min(0.1, (now - lastNow) / 1000); lastNow = now; tAcc += dt;   // no jump after a pause
  if (mob && now - lastDraw < 33) return;               // 30fps cap on phones
  lastDraw = now; draw(tAcc, sOf(scrollY));
}
function start() { if (running || held || STILL || RM || !ready || !gl || !vis || !onscreen) return; running = true; lastNow = performance.now(); requestAnimationFrame(loop); }
function stop() { running = false; }
var pend = false;
function still() { if (pend || held) return; pend = true; requestAnimationFrame(function () { pend = false; draw(6, sOf(scrollY)); }); }

try {
  gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw 0;
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw 0;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // one full-screen triangle
  var loc = gl.getAttribLocation(prog, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  ['uTex', 'uRes', 'uTexPx', 'uDpr', 'uA', 'uB', 'uWipe', 'uLx', 'uLs', 'uBw', 'uRect', 'uAx'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
} catch (e) { gl = null; }

measure();
addEventListener('resize', function () { measure(); if (!running) still(); });
addEventListener('scroll', function () { if (!running) still(); }, { passive: true });
document.addEventListener('visibilitychange', function () { vis = !document.hidden; vis ? start() : stop(); });
new IntersectionObserver(function (en) { onscreen = en[0].isIntersecting; onscreen ? start() : stop(); }).observe(document.getElementById('top'));

if (!gl) { fallback(); return; }
Promise.all(PLATE_NAMES.map(loadPlate))
.then(function (ims) {
  var max = gl.getParameter(gl.MAX_TEXTURE_SIZE), pw = mob ? 960 : 1440;
  while (pw / 1.5 * 3 > max) pw /= 2;
  var ph = pw / 1.5, a = document.createElement('canvas'); a.width = pw; a.height = ph * 3;   // atlas: 3 plates stacked = ONE texture
  var x = a.getContext('2d'); ims.forEach(function (im, i) { x.drawImage(im, 0, i * ph, pw, ph); });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, a);   // throws on a tainted (file://) canvas -> fallback
  gl.uniform1i(U.uTex, 0); texPx = [pw, ph];
  ready = true; draw(6, sOf(scrollY)); fb.hidden = true; window.__ready = true;
  window.__seek = function (t, p) { held = true; stop(); draw(t, sOf(cl(p) * maxY)); };
  STILL || RM ? still() : start();
}).catch(fallback);
window.__seek = function () {};                          // replaced once textures are in
})();
