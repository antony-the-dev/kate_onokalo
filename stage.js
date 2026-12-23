/* The moving parts of the site below the first screen (used by the component in index.html). No dependencies; the clock,
   the wind and the WebGL helper come from scene.js. Every mover here is a scene of KoScene: it runs only on screen.
   Knife — a camera over thick paint, the light goes round it (the commission section).
   Flag  — the flag over Kyiv flies in the same wind as the meadow (contacts).
   Band  — a thick stroke laid across a border of two sections by the scroll; also the colour sample in the order form.
   Walk  — the halls as one wall: vertical scroll = walking past the paintings.
   Dolly — pull-back from a painting to the room it hangs in.
   Drift — an endless strip of photos that drifts by itself and can be dragged.
   hang  — shows a painting without the flat backdrop of its product photo.
   Header — tells the page what lies under the header, so it takes the colours it can be read on. */
(function () {
  'use strict';
  const S = window.KoScene; if (!S) return;
  const clamp = S.clamp, still = S.reduce;
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const docTop = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  const lean = () => { const c = navigator.connection; return !!(c && (c.saveData || /2g/.test(c.effectiveType || ''))); };

  /* ---------- Knife ---------- */
  // Relief of the paint from the photo: band-passed luminance (ridges catch the light), its gradient = the normal.
  const RELIEF = `#version 300 es
precision highp float;
uniform sampler2D T; uniform vec2 px; in vec2 p; out vec4 o;
float L(vec2 q, float l) { return dot(textureLod(T, q, l).rgb, vec3(.3, .56, .14)); }
float H(vec2 q) { float a = L(q, 1.), b = L(q, 3.), c = L(q, 5.5); return clamp(.5 + (a - b) * .8 + (b - c) * .85, 0., 1.); }
void main() {
  vec2 v = vec2(p.x, 1. - p.y), e = px * 1.6;
  float x = H(v + vec2(e.x, 0.)) - H(v - vec2(e.x, 0.)), y = H(v + vec2(0., e.y)) - H(v - vec2(0., e.y));
  o = vec4(.5 + x * 1.6, .5 + y * 1.6, H(v), 1.);
}`;
  const KNIFE = `#version 300 es
precision highp float;
uniform vec2 res; uniform vec3 cp; uniform mat3 cm; uniform float tanF, focus, time, dof;
uniform vec3 lp; uniform float pool, th; uniform sampler2D T, R; uniform vec2 hs;
out vec4 o;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 lin(vec3 c) { return c * c; }
void main() {
  vec2 s = (gl_FragCoord.xy * 2. - res) / res.y;
  vec3 rd = normalize(cm * vec3(s * tanF, -1.));
  float t = cp.z / max(-rd.z, .05); vec2 P = cp.xy + rd.xy * t, sz = 2. * hs;
  float wpp = t * tanF * 2. / res.y, coc = dof * res.y * max(0., abs(t - focus) / focus - .015);
  vec2 uv = vec2(P.x / sz.x + .5, .5 - P.y / sz.y);
  float tpp = wpp * th / sz.y, rl = clamp(log2(max(1., coc) * tpp) - 1., 0., 7.);
  // the relief has real depth: the view ray meets a ridge before the canvas
  vec2 pv = vec2(-rd.x, rd.y) / -rd.z / sz, u = uv;
  for (int i = 0; i < 3; i++) u = uv + pv * (textureLod(R, u, rl).b - .5) * .02;
  vec4 r = textureLod(R, u, rl);
  vec2 g = (r.rg - .5) * 2.;
  vec3 N = normalize(vec3(vec2(-g.x, g.y) * 1.55, 1.)), L = normalize(lp - vec3(P, 0.)), V = -rd;
  float flatL = max(L.z, .22), d = clamp(max(dot(N, L), 0.) / flatL, 0., 2.4);
  // ridges throw short shadows away from the light
  vec2 dir = normalize(vec2(L.x, -L.y) + 1e-5) * min(length(L.xy) / flatL, 2.5) * .006 / sz * max(1., coc * .2);
  float sh = 0.;
  for (int i = 1; i <= 4; i++) sh = max(sh, (textureLod(R, u + dir * float(i), rl).b - r.b) - .035 * float(i));
  d *= 1. - clamp(sh * 3.6, 0., .5);
  vec3 c = vec3(0.);
  if (coc > 1.6) {
    float rr = coc * .55 * wpp, a = hash(gl_FragCoord.xy) * 6.283, l2 = max(log2(coc * tpp) - 1.3, 0.);
    for (int i = 0; i < 6; i++) { float k = a + float(i) * 1.0472; c += lin(textureLod(T, u + vec2(cos(k), sin(k)) * rr * (i % 2 == 0 ? 1. : .5) / sz, l2).rgb); }
    c /= 6.;
  } else c = lin(textureLod(T, u, max(log2(tpp), 0.)).rgb);
  float dist = length(P - lp.xy) / pool, fall = 1. / (1. + dist * dist);
  float sp = pow(max(dot(N, normalize(L + V)), 0.), 42.) * fall * (1. - clamp(sh * 6., 0., 1.));
  vec3 warm = vec3(1.06, 1., .9);
  c = c * (.4 + .98 * fall * mix(1., d, .86) * warm) + warm * sp * .29 * (.35 + .65 * dot(c, vec3(.4)));
  vec2 vg = gl_FragCoord.xy / res - .5;
  c = sqrt(max(c * (1. - dot(vg, vg) * .5), 0.));
  o = vec4(c + (hash(gl_FragCoord.xy + fract(time) * 91.) - .5) * .022, 1.);
}`;

  /* o: { src, hi, wide / tall: camera way-points [x, y, visible height, yaw, pitch] (x, y from the painting's top left) } */
  function Knife(box, o) {
    if (still) return null;
    const TAN = 0.3, STEP = 7; // fov ≈ 33°, seconds between two way-points
    let cv = box.querySelector('canvas'), g = null, tex = null, P = null, cam = null, t = 0, hand = null, hw = 0, up = false;
    const fail = () => { g = null; tex = null; box.setAttribute('data-film', 'css'); };
    const open = () => {
      const me = g = S.Gpu(cv, fail); if (!me) return fail();
      Promise.all([me.program(KNIFE, { T: 0, R: 1 }), me.program(RELIEF, { T: 0 }), S.bitmap(lean() ? o.src : o.hi).catch(() => S.bitmap(o.src))]).then((r) => {
        if (g !== me || me.dead) return;
        const gl = me.gl, T2 = gl.TEXTURE_2D, im = r[2], w = im.width, h = im.height, a = me.texture(im, 0, true);
        // photo → its relief, once
        const rw = Math.min(1400, w), rh = Math.round(rw * h / w), b = gl.createTexture(), f = gl.createFramebuffer();
        gl.bindTexture(T2, b); gl.texImage2D(T2, 0, gl.RGBA, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T2, b, 0);
        gl.viewport(0, 0, rw, rh); gl.useProgram(r[1].o); me.bind([a]); gl.uniform2f(r[1].u.px, 1 / rw, 1 / rh); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f);
        gl.bindTexture(T2, b); gl.generateMipmap(T2); gl.texParameteri(T2, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(T2, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T2, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        P = r[0]; tex = [a, b]; tex.th = h; tex.k = h / w; gl.useProgram(P.o); S.wake();
      }).catch((e) => { if (g === me) { console.warn('knife:', e.message); fail(); } });
    };
    const key = (i) => { const m = (box.clientWidth / box.clientHeight < 0.9 ? o.tall : o.wide), q = m[i % m.length]; 
      // whatever the screen's shape, the frame stays inside the picture (a tilted camera sees a little further on one side)
      const A = box.clientWidth / box.clientHeight, far = (t, a) => { const w = Math.atan(t); return Math.sin(w) / Math.cos(w + Math.abs(a)) / t; };
      const mx = A * far(TAN * A, q[3]) * 1.04, my = far(TAN, q[4]) * 1.04, v = Math.min(q[2] * tex.k, 1 / mx, tex.k / my);
      const X = 0.5 - v * mx / 2, Y = (tex.k - v * my) / 2;
      return [clamp(q[0] - 0.5, -X, X), clamp((0.5 - q[1]) * tex.k, -Y, Y), v, q[3], q[4]]; };
    const move = (e) => { const r = box.getBoundingClientRect(); hand = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, performance.now()]; };
    box.addEventListener('pointermove', move, { passive: true }); box.addEventListener('pointerdown', move, { passive: true });
    return S.add(box, {
      gpu: true, margin: '80% 0px',
      near: (v) => { if (v && !g && box.getAttribute('data-film') !== 'css') open(); else if (!v && g) { g.free(); g = null; tex = null; up = false; box.removeAttribute('data-film'); cv = S.fresh(cv); } },
      tick: (now, dt) => {
        if (!tex || !g || g.dead) return false;
        t += dt;
        const u0 = t / STEP, i = Math.floor(u0), f = smooth(0, 1, u0 - i), a = key(i), b = key(i + 1), to = a.map((v, j) => (j === 2 ? Math.exp(mix(Math.log(v), Math.log(b[j]), f)) : mix(v, b[j], f)));
        cam = cam ? cam.map((v, j) => mix(v, to[j], 1 - Math.exp(-dt * 3.4))) : to;
        S.size(cv, box.clientWidth, box.clientHeight, 2, box.clientWidth < 700 ? 1.35e6 : 2.4e6);
        const [x, y, v, yaw, pit] = cam, d = v / (2 * TAN), cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
        const n = [-sy * cp, -sp, -cy * cp], r = [cy, 0, -sy], q = [r[1] * n[2] - r[2] * n[1], r[2] * n[0] - r[0] * n[2], r[0] * n[1] - r[1] * n[0]];
        const gl = g.gl, u = P.u, A = cv.width / cv.height, ang = t * 0.62;
        // a lamp carried round close to the canvas; a finger or the mouse takes it
        let lx = x + Math.cos(ang) * 0.42 * v * Math.max(A, 0.7), ly = y + (0.1 + Math.sin(ang * 1.3) * 0.34) * v, lz = 0.3 * v;
        hw += ((hand && now - hand[2] < 1400 ? 1 : 0) - hw) * (1 - Math.exp(-dt * 4));
        if (hand && hw > 0.01) { lx = mix(lx, x + (hand[0] - 0.5) * v * A, hw); ly = mix(ly, y + (0.5 - hand[1]) * v, hw); lz = mix(lz, 0.24 * v, hw * 0.8); }
        gl.viewport(0, 0, cv.width, cv.height); g.bind(tex);
        gl.uniform2f(u.res, cv.width, cv.height); gl.uniform3f(u.cp, x + d * sy * cp, y + d * sp, d * cy * cp);
        gl.uniformMatrix3fv(u.cm, false, [r[0], r[1], r[2], q[0], q[1], q[2], -n[0], -n[1], -n[2]]);
        gl.uniform1f(u.tanF, TAN); gl.uniform1f(u.focus, d); gl.uniform1f(u.time, t); gl.uniform1f(u.dof, 0.055);
        gl.uniform3f(u.lp, lx, ly, lz); gl.uniform1f(u.pool, 0.52 * v * Math.max(0.8, Math.sqrt(A))); gl.uniform1f(u.th, tex.th); gl.uniform2f(u.hs, 0.5, tex.k / 2);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!up) { up = true; box.setAttribute('data-film', 'on'); }
        return true;
      }
    });
  }

  /* ---------- one more context, shared: strokes and the flag are drawn off screen and copied to 2D canvases ---------- */
  let pool = null, noise = null; const sharers = new Set(), texs = {};
  function shared() {
    if (pool !== null) return pool;
    const c = document.createElement('canvas'); c.width = c.height = 16;
    pool = S.Gpu(c, () => { pool = false; sharers.forEach((f) => f()); }) || false;
    if (pool) {
      const n = 256, d = new Uint8Array(n * n * 4); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s & 255; }
      const x = document.createElement('canvas'); x.width = x.height = n; const q = x.getContext('2d'), im = q.createImageData(n, n); for (let i = 0; i < d.length; i++) im.data[i] = i % 4 === 3 ? 255 : d[i]; q.putImageData(im, 0, 0);
      noise = pool.texture(x, pool.gl.REPEAT);
      pool.programs = {};
    }
    return pool;
  }
  const programOf = (name, src, samplers) => pool.programs[name] || (pool.programs[name] = pool.program(src, samplers));
  const texOf = (src) => texs[src] || (texs[src] = S.bitmap(src).then((b) => { if (!pool) throw new Error('context lost'); return pool.texture(b, 0, true); }));
  function copy(cv, ctx, draw) {
    const c = pool.canvas, w = cv.width, h = cv.height, gl = pool.gl;
    if (c.width < w) c.width = w; if (c.height < h) c.height = h;
    gl.viewport(0, 0, w, h); draw(gl); gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.globalCompositeOperation = 'copy'; ctx.drawImage(c, 0, c.height - h, w, h, 0, 0, w, h);
  }

  /* ---------- Flag ---------- */
  // Cloth waves run away from the statue, the sky behind drifts a little, the city lights below breathe.
  const FLAG = '#version 300 es\nprecision highp float;in vec2 p;out vec4 o;uniform vec4 uView;uniform sampler2D uI,uB,uM;uniform float uT,uG;' + S.NOISE +
    'vec3 im(vec2 q){return texture(uI,q).rgb;}' +
    'void main(){vec2 q=uView.xy+p*uView.zw;vec3 mm=texture(uM,q).rgb;float s=clamp((q.x-.60)/.37,0.,1.);float s2=clamp((.53-q.x)/.14,0.,1.);' +
    'float amp=(.0035+.03*s*s+.006*s2)*(.62+.55*uG);float ph=q.x*15.-uT*3.3+q.y*4.;' +
    'float w=sin(ph)+.42*sin(ph*1.83+1.3-uT*.9);vec2 z=q-vec2(.4*cos(ph)*amp,w*amp);' +
    'float a=smoothstep(.2,.8,texture(uM,z).r);vec3 f=im(z);float sl=cos(ph)+.6*cos(ph*1.83+1.3-uT*.9);f*=1.+.2*sl*(.25+s);' +
    'vec2 k=(vec2(vn(q*vec2(3.,6.)+vec2(-uT*.2,0.)),vn(q*vec2(3.,6.)+vec2(4.-uT*.16,3.)))-.5)*vec2(.03,.012)*smoothstep(.52,.36,q.y)*(1.-mm.g);' +
    'vec2 b=(q+k-vec2(.2727,0.))/vec2(.7273,.6381);' +
    'float ins=smoothstep(0.,.03,b.x)*smoothstep(1.,.96,b.y)*step(b.x,1.);vec3 col=mix(im(q+k*step(q.x,.36)),texture(uB,clamp(b,0.,1.)).rgb,ins*smoothstep(.60,.55,q.y));' +
    'col=mix(mix(col,f,a),im(q),mm.g);' +
    'vec2 ce=floor(q*46.);float tw=.5+.5*sin(uT*(1.1+2.6*hs(ce))+hs(ce+3.)*6.28);col+=mm.b*vec3(1.,.72,.32)*(tw-.35)*.75;' +
    'float rv=smoothstep(.62,.7,q.y)*smoothstep(.30,.52,col.b)*step(col.r,col.b);col+=rv*(vn(vec2(q.x*30.+uT*.5,q.y*150.-uT*1.3))-.45)*.16;' +
    'o=vec4(col,1.);}';
  function Flag(box) {
    if (still) return null;
    const img = box.querySelector('img'), cv = box.querySelector('canvas'), ctx = cv.getContext('2d'), ASP = 1100 / 1097;
    let P = null, tex = null, want = false, t = 0, view = null, up = false;
    const fail = () => { tex = null; P = null; box.setAttribute('data-live', 'css'); };
    sharers.add(fail);
    const open = () => {
      if (!shared()) return fail();
      const pic = img.complete && img.naturalWidth ? Promise.resolve() : new Promise((ok) => { img.loading = 'eager'; img.addEventListener('load', ok, { once: true }); });
      Promise.all([programOf('flag', FLAG, { uI: 0, uB: 1, uM: 2 }), pic.then(() => S.bitmap(img.currentSrc || img.src)), S.bitmap('img/live/flag-sky.webp'), S.bitmap('img/live/flag-map.webp')]).then((r) => {
        if (!want || !pool) { want = false; return; }
        P = r[0]; tex = [pool.texture(r[1], 0, true), pool.texture(r[2]), pool.texture(r[3])]; S.wake();
      }).catch((e) => { console.warn('flag:', e.message); fail(); });
    };
    return S.add(box, {
      gpu: true, margin: '90% 0px',
      near: (v) => { if (v && !want && box.getAttribute('data-live') !== 'css') { want = true; open(); } else if (!v && want) { want = false; if (tex && pool) tex.forEach((x) => pool.gl.deleteTexture(x)); tex = null; up = false; box.removeAttribute('data-live'); } },
      tick: (now, dt) => {
        if (!tex || !pool) return false;
        S.blow(now); t += dt;
        const w = box.clientWidth, h = box.clientHeight;
        if (!view || view.w !== w || view.h !== h) { const b = w / h, o = getComputedStyle(img).objectPosition.split(' ').map((x) => parseFloat(x) / 100), vw = Math.min(1, b / ASP), vh = Math.min(1, ASP / b); view = [o[0] * (1 - vw), o[1] * (1 - vh), vw, vh]; view.w = w; view.h = h; }
        S.size(cv, w, h, 1.75, 1.6e6);
        copy(cv, ctx, (gl) => { gl.useProgram(P.o); pool.bind(tex); gl.uniform4fv(P.u.uView, view.slice(0, 4)); gl.uniform1f(P.u.uT, t); gl.uniform1f(P.u.uG, S.wind.strength); });
        if (!up) { up = true; box.setAttribute('data-live', 'on'); }
        return true;
      }
    });
  }

  /* ---------- Band ---------- */
  // A long stroke across the page. Its body is a painting dragged sideways; grooves, ridges and torn edges are relief lit
  // by one lamp that stays with the window, so the highlights run over the paint as the page scrolls.
  // uZ: css w, h, half width, flow; uL: light x, y (px), height, radius; uW: amp, slope, phase, direction; uQ: progress,
  // seed, seam y (px), row of the picture; uG: ground under the seam rgb, on; uU: column, span, dryness, gloss
  const BAND = '#version 300 es\nprecision highp float;precision highp sampler2D;in vec2 p;out vec4 o;uniform sampler2D uP,uN;uniform vec4 uZ,uL,uW,uQ,uG,uU;' +
    'float n(vec2 q){q+=.5;vec2 i=floor(q),f=fract(q);f=f*f*f*(f*(f*6.-15.)+10.);return textureLod(uN,(i+f-.5)/256.,0.).r;}' +
    'vec3 tone(vec3 c){return mix(c,.72+.28*(1.-exp(-(c-.72)/.28)),step(.72,c));}' +
    'vec3 lit(vec3 c,vec3 N,vec3 L,float gloss){float d=dot(N,L)/max(L.z,.2);c*=mix(1.,clamp(d,.5,1.5),.95);' +
    'float s=max(dot(N,normalize(L+vec3(0.,0.,1.))),0.);vec2 r=N.xy*2.6-L.xy*.9;float win=smoothstep(.34,.1,abs(r.x))*smoothstep(.5,.16,abs(r.y));' +
    'return c+vec3(1.,.96,.88)*gloss*(pow(s,90.)*.34+win*.2*smoothstep(.02,.12,length(N.xy)));}' +
    'float hw(float x){return uZ.z*(1.+.13*sin(x/uZ.x*4.1+uW.z*2.)+.06*sin(x/uZ.x*11.+uW.z));}' +
    'float yc(float x){float u=x/uZ.x-.5;return uZ.y*.5+uW.y*u*uZ.y+uW.x*sin(u*3.6+uW.z)*uZ.y;}' +
    'vec4 st(vec2 c){float sl=(yc(c.x+2.)-yc(c.x-2.))/4.;float w=hw(c.x);float s=(uW.w>0.?c.x:uZ.x-c.x)/uZ.z;float t=(c.y-yc(c.x))/w/sqrt(1.+sl*sl);return vec4(s,t,w,sl);}' +
    'float edge(float s,float t){float sg=step(0.,t),sd=uQ.y;return 1.+.16*(n(vec2(s*.9+sd,sg*9.+sd))-.5)+.10*(n(vec2(s*3.1,sg*5.+sd))-.5)+.035*(n(vec2(s*7.3+t*2.,sg*3.+sd))-.5)+.03*(n(vec2(s*15.7,sg*5.+sd*2.))-.5);}' +
    'float front(float s,float t){float S=uZ.x/uZ.z;return uQ.x*(S+1.9)-.7+.55*(n(vec2(t*1.9+uQ.y,uQ.y))-.5)-s;}' +
    // height, coverage, streak value, warped t
    'vec4 body(vec2 c){vec4 k=st(c);float s=k.x,t=k.y,sd=uQ.y,fl=uZ.w;' +
    'float w1=n(vec2(s*.42+sd-fl*.6,t*1.3+sd*2.));float w2=n(vec2(s*1.3+sd*5.-fl,t*3.+sd));float tw=t+.20*(w1-.5)+.05*(w2-.5);' +
    'float sf=s-fl;float ln=n(vec2(sf*.35+sd*1.7,tw*2.2+sd));float g=.62*n(vec2(sf*.25+sd,tw*3.4+sd*7.))+.24*n(vec2(sf*.45+sd,tw*10.+sd*3.))+(.14*n(vec2(sf*.8,tw*27.+sd))+.08*n(vec2(sf*1.4,tw*58.+sd)))*smoothstep(.3,.75,ln)*1.3;' +
    'float e=edge(s,t),ed=e-abs(t);float a=smoothstep(-.012,.02,ed);' +
    // dry places: the blade lifts and the ground shows through between the grooves
    'float gg=.55*n(vec2(sf*.30+sd*3.,tw*9.+sd))+.45*n(vec2(sf*.55+sd,tw*24.+sd*2.));' +
    'float dr=uU.z*smoothstep(.40,.86,n(vec2(s*.36+sd*2.,t*1.2+sd*4.)))+.55*smoothstep(.62,1.05,abs(t)/e)*n(vec2(s*.7+sd,step(0.,t)*7.));' +
    'a*=smoothstep(dr-.05,dr+.03,gg+.10);' +
    'float fr=front(s,t)+.30*(g-.5);float lift=smoothstep(1.7,.0,fr)*(1.-step(.999,uQ.x));a*=smoothstep(0.,.05,fr)*smoothstep(lift*.60-.10,lift*.60,gg+.04);' +
    'float bead=.62*exp(-pow((ed-.035)/.055,2.))+.30*exp(-pow((ed-.17)/.06,2.))*n(vec2(s*2.,t+sd));' +
    'float ch=.16*n(vec2(sf*2.3+sd,tw*2.6))*smoothstep(.4,.8,n(vec2(s*.6-fl*.3,t*.8+sd*3.)));' +
    'float h=(.30+.95*g+bead+ch+.5*exp(-pow(fr/.22,2.)))*a;return vec4(h,a,g,tw);}' +
    'void main(){vec2 c=p*uZ.xy;vec4 k=st(c);vec2 d=uL.xy-c;' +
    // the ground of the next section, spread under the stroke with its own soft lip; it ends inside that section
    'vec4 g=vec4(0.);if(uG.a>.5){float y=c.y-(uQ.z+10.*(n(vec2(c.x*.013,3.+uQ.y))-.5)+6.*(n(vec2(c.x*.05,7.))-.5)+3.*(n(vec2(c.x*.21,17.))-.5));' +
    'float ga=smoothstep(-.6,.6,y);float lip=exp(-pow((y-2.5)/2.4,2.));float gs=exp(-pow(min(y,0.)/7.,2.))*(1.-ga)*.34;g=vec4(uG.rgb*(1.+lip*.10)*ga,ga+gs*(1.-ga))*(1.-smoothstep(uZ.y*.80,uZ.y*.99,c.y));}' +
    'if(abs(k.y)>1.7){o=g;return;}' +
    'vec4 b=body(c);vec3 q=vec3(0.);' +
    'if(b.y>.003){vec4 bx=body(c+vec2(1.,0.)),by=body(c+vec2(0.,1.));vec2 G=vec2(bx.x-b.x,by.x-b.x)*uZ.z*.075;' +
    'float s=k.x-uZ.w,tw=b.w;vec2 uv=vec2(uU.x+(.5-.5*cos(s*uU.y))*.8,.5+uQ.w+tw*.40+(b.z-.5)*.20);' +
    'uv.x+=(b.z-.5)*.22+(n(vec2(s*.7,tw*31.))-.5)*.16;uv=1.-abs(1.-mod(uv,2.));' +
    'q=textureLod(uP,uv,1.2).rgb;vec3 q2=textureLod(uP,uv+vec2(.02,(n(vec2(s*.5,tw*52.))-.5)*.10),0.).rgb;q=mix(q,q2,.55);q*=.70+.52*b.z;' +
    'q=lit(q,normalize(vec3(-G,1.)),normalize(vec3(d/uL.w,uL.z)),uU.w);q*=.84+.32*exp(-dot(d,d)/(uL.w*uL.w*1.6));}' +
    // the soft shadow of thick paint on the wall, away from the light
    'float sk=min(1.,uZ.z/64.);vec2 so=(normalize(-d+vec2(0.,1e-3))*5.+vec2(0.,6.))*sk;vec4 z=st(c-so);float sh=smoothstep(-.10,.13,edge(z.x,z.y)-abs(z.y))*smoothstep(-.1,.2,front(z.x,z.y))*.40*sk;' +
    'float ins=smoothstep(-.02,.10,edge(k.x,k.y)-abs(k.y))*smoothstep(0.,.2,front(k.x,k.y));sh*=mix(1.,.22,ins);' +
    'g=vec4(g.rgb*(1.-sh),g.a+sh*(1.-g.a));' +
    'o=vec4(tone(max(q,0.))*b.y+g.rgb*(1.-b.y),b.y+g.a*(1.-b.y));}';

  const lamp = { x: 0.3, y: 0.24, t: 0 };
  if (!still) window.addEventListener('pointermove', (e) => { lamp.px = e.clientX; lamp.py = e.clientY; lamp.t = performance.now(); S.wake(); }, { passive: true });
  let pace = 0, seenY = 0; // how fast the page moves, 0..1: the paint is dragged along with it
  S.scrolled(() => { pace = Math.min(1, Math.abs(window.scrollY - seenY) / 60) * 0.5 + pace * 0.5; seenY = window.scrollY; });

  /* o: { src, seam: the lower section (its background is spread under the stroke), dir, slope, amp, phase, seed, col, span, row, dry, half;
     wait: nothing is painted until repaint() — the colour sample } */
  function Band(cv, o) {
    const ctx = cv.getContext('2d'); let P = null, tex = null, asked = false, p = 0, goal = 0, auto = 0, flow = 0, lx = 0, ly = 0, ground = null, key = '';
    const fail = () => { P = null; ctx.clearRect(0, 0, cv.width, cv.height); cv.setAttribute('data-off', ''); };
    sharers.add(fail);
    const paint = (src) => texOf(src).then((t) => { tex = t; key = ''; S.wake(); });
    const open = () => { if (asked) return; asked = true; if (!shared()) return fail(); Promise.all([programOf('band', BAND, { uN: 0, uP: 1 }), paint(o.src)]).then((r) => { P = r[0]; S.wake(); }).catch((e) => { console.warn('band:', e.message); fail(); }); };
    const tint = () => { if (!o.seam) return; let m = [0, 0, 0]; for (let e = o.seam; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g); if (c && c[3] !== '0') { m = c; break; } } ground = [m[0] / 255, m[1] / 255, m[2] / 255]; };
    const it = S.add(cv, {
      gpu: true, view: '40px 0px', margin: '70% 0px', near: (v) => { if (v && !o.wait) open(); },
      tick: (now, dt) => {
        const w = cv.offsetWidth, h = cv.offsetHeight; if (!P || !tex || !pool || !w || !h) return false;
        const r = cv.getBoundingClientRect(), H = window.innerHeight;
        if (auto) goal = still ? (auto > 0 ? 1 : 0) : clamp(goal + auto * dt / 1.1, 0, 1);
        else if (still) goal = o.wait ? 0 : 1;
        else if (!o.wait) goal = Math.max(goal, clamp((H * 0.96 - r.top - r.height * 0.4) / (H * 0.52), 0, 1));
        if (still) p = goal; const d = goal - p; p += d * (1 - Math.exp(-dt * 6)); if (goal === 1 && d < 0.004) p = 1;
        const hot = now - lamp.t < 1500 && lamp.py > r.top - 200 && lamp.py < r.bottom + 200, tx = hot ? lamp.px : innerWidth * lamp.x, ty = hot ? lamp.py : H * lamp.y, k = lx ? 1 - Math.exp(-dt * 5) : 1;
        lx += (tx - lx) * k; ly += (ty - ly) * k; flow += dt * pace * 0.55;
        S.size(cv, w, h, 1.6, 9e5);
        // nothing new to paint: the canvas keeps the last picture
        const state = [cv.width, cv.height, p.toFixed(4), flow.toFixed(3), (lx - r.left).toFixed(0), (ly - r.top).toFixed(0), ground && ground.join()].join();
        if (state !== key) {
          key = state; const R = clamp(innerWidth * 0.42, 260, 560), G = ground || [0, 0, 0];
          copy(cv, ctx, (gl) => {
            const u = P.u; gl.useProgram(P.o); pool.bind([noise, tex]);
            gl.uniform4f(u.uZ, w, h, o.half || h * 0.29, flow); gl.uniform4f(u.uL, lx - r.left, ly - r.top, 0.5, R); gl.uniform4f(u.uW, o.amp, o.slope, o.phase, o.dir); gl.uniform4f(u.uQ, p, o.seed, h * 0.38, o.row || 0);
            gl.uniform4f(u.uG, G[0], G[1], G[2], ground ? 1 : 0); gl.uniform4f(u.uU, o.col, o.span, o.dry == null ? 0.5 : o.dry, 0.9);
          });
        }
        pace *= Math.exp(-dt * 6);
        return !still && (Math.abs(goal - p) > 0.0005 || auto > 0 && goal < 1 || auto < 0 && goal > 0 || pace > 0.01 || Math.abs(tx - lx) + Math.abs(ty - ly) > 1);
      }
    });
    tint();
    return { tint: () => { tint(); it.wake(); }, repaint: (src, x) => { Object.assign(o, x); o.src = src; if (!asked) open(); paint(src).then(() => { p = goal = 0; auto = 1; S.wake(); }).catch(() => {}); }, wipe: () => { auto = -1; S.wake(); } };
  }

  /* ---------- hang: the painting without its photo's flat backdrop ----------
     Product photos are a canvas lying on a plain navy sheet. If the four corners of the photo are one such plain
     colour, the canvas is found by how much of every row / column differs from it; the photo is then shown so that
     exactly the canvas fills the frame. Anything else (interior, gift box, full-bleed) stays the whole photo. */
  const cutMem = {};
  let cutSaved = null;
  const cutStore = () => { if (!cutSaved) { try { cutSaved = JSON.parse(localStorage.getItem('ko_cuts') || '{}'); } catch (e) {} if (!cutSaved || typeof cutSaved !== 'object') cutSaved = {}; } return cutSaved; };
  function cutout(url, ratio) {
    if (cutMem[url]) return cutMem[url];
    const s = cutStore()[url];
    if (s !== undefined) return (cutMem[url] = Promise.resolve(s));
    return (cutMem[url] = fetch(url, { mode: 'cors' }).then((r) => (r.ok ? r.blob() : Promise.reject())).then((b) => createImageBitmap(b)).then((im) => {
      const W = 280, H = Math.round(W * im.height / im.width), c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, W, H); if (im.close) im.close();
      const r = findCanvas(x.getImageData(0, 0, W, H).data, W, H, ratio);
      const st = cutStore(); st[url] = r; const ks = Object.keys(st); if (ks.length > 120) delete st[ks[0]];
      try { localStorage.setItem('ko_cuts', JSON.stringify(st)); } catch (e) {}
      return r;
    }).catch(() => null));
  }
  // ratio — the painting's long side to its short one, from the catalogue: a find that does not match it is not the whole
  // canvas (dark paint in the middle can look like the sheet behind), so it is looked for again, else the photo stays whole.
  function findCanvas(d, W, H, ratio) {
    const n = Math.round(W * 0.05), at = (x, y) => (y * W + x) * 4;
    const corner = (x0, y0) => {
      const m = [0, 0, 0]; let q = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = at(x0 + x, y0 + y); for (let k = 0; k < 3; k++) { m[k] += d[i + k]; q += d[i + k] * d[i + k]; } }
      const N = n * n, a = m.map((v) => v / N); return { a, s: Math.sqrt(Math.max(0, q / N - a[0] * a[0] - a[1] * a[1] - a[2] * a[2])) };
    };
    const o = Math.round(W * 0.025), c = [corner(o, o), corner(W - n - o, o), corner(o, H - n - o), corner(W - n - o, H - n - o)]; // a little inside: some photos have a thin light line along the edge
    if (c.some((k) => k.s > 20 || k.a[2] < k.a[0] + 12 || k.a[0] > 90)) return null; // plain dark blue sheet only
    const bg = (x, y, k) => mix(mix(c[0].a[k], c[1].a[k], x / W), mix(c[2].a[k], c[3].a[k], x / W), y / H);
    const on = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = at(x, y); if (d[i] > bg(x, y, 0) + 22 || d[i + 1] > bg(x, y, 1) + 24 || d[i + 2] > bg(x, y, 2) + 34) on[y * W + x] = 1; }
    // the longest stretch above `min`: small gaps are nothing, a wide one (up to `hole`: dark paint) is crossed only
    // between two broad stretches, so the caption printed under the canvas stays out
    const run = (len, share, min, hole) => {
      const s = [];
      for (let i = 0; i < len; i++) if (share(i) >= min) { const q = s[s.length - 1]; if (q && i - q[1] <= len * 0.1) q[1] = i; else s.push([i, i]); }
      const wide = (q) => q[1] - q[0] > len * 0.1;
      return s.reduce((o, q) => { const l = o[o.length - 1]; if (l && wide(l) && wide(q) && q[0] - l[1] <= len * hole) l[1] = q[1]; else o.push(q); return o; }, [])
        .reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m), [0, -1]);
    };
    const rows = (x0, x1) => (y) => { let s = 0; for (let x = x0; x <= x1; x++) s += on[y * W + x]; return s / (x1 - x0 + 1); };
    const cols = (y0, y1) => (x) => { let s = 0; for (let y = y0; y <= y1; y++) s += on[y * W + x]; return s / (y1 - y0 + 1); };
    const f = (v) => Math.round(v * 1e4) / 1e4;
    for (const hole of [0.1, 0.25, 0.4]) {
      let r = run(H, rows(0, W - 1), 0.2, hole), k = run(W, cols(r[0], r[1]), 0.3, hole);
      r = run(H, rows(k[0], k[1]), 0.42, hole); k = run(W, cols(r[0], r[1]), 0.36, hole);
      const w = k[1] - k[0] + 1, h = r[1] - r[0] + 1;
      if (w < W * 0.3 || h < H * 0.3 || (w > W * 0.97 && h > H * 0.97)) continue;
      if (ratio && Math.abs(Math.log(Math.max(w / h, h / w) / ratio)) > 0.16) continue;
      return [f(k[0] / W), f(r[0] / H), f(w / W), f(h / H), f(w / h)];
    }
    return null;
  }
  function hang(el) {
    const im = el.querySelector('img'); const url = im && im.getAttribute('src');
    if (!url || el._hung === url) return;
    el._hung = url; im.loading = 'eager';
    cutout(url, Number(el.dataset.ratio) || 0).then((c) => {
      if (el._hung !== url) return;
      const s = el.style, set = (k, v) => (v === null ? s.removeProperty(k) : s.setProperty(k, v));
      if (c) { set('--cx', c[0]); set('--cy', c[1]); set('--cw', c[2]); set('--ch', c[3]); set('--ar', c[4]); }
      const done = () => { el.setAttribute('data-cut', c ? '1' : '0'); if (!c && im.naturalWidth) set('--ar', im.naturalWidth / im.naturalHeight); el.dispatchEvent(new CustomEvent('hung', { bubbles: true })); };
      if (im.complete && im.naturalWidth) done(); else im.addEventListener('load', done, { once: true });
    });
  }

  /* ---------- Walk ---------- */
  function Walk(el, o) {
    const pin = el.querySelector('.s-pin'), rig = el.querySelector('.s-rig'), track = el.querySelector('.s-track');
    if (!pin || !track) return null;
    const st = { cur: -1, dead: false, total: 0, len: 1, top: 0, items: [], rooms: [], room: -1 };
    if (still) el.setAttribute('data-flat', '');
    const measure = () => {
      if (st.dead) return;
      const vw = pin.clientWidth;
      st.vw = vw; st.items = [...track.querySelectorAll('.s-work, .s-plate')].map((n) => ({ n, x: n.offsetLeft + (n.offsetParent && n.offsetParent !== track ? n.offsetParent.offsetLeft : 0) + n.offsetWidth / 2, v: -1 }));
      st.rooms = [...track.children].map((n) => ({ n, x: n.offsetLeft, w: n.offsetWidth }));
      if (still) { mark(0); return; }
      const end = st.rooms[st.rooms.length - 1];
      st.total = Math.max(0, (end ? end.x + end.w : 0) - vw);
      st.len = Math.max(1, st.total / (vw < 700 ? 1.9 : 1.5));
      const h = Math.round(pin.offsetHeight + st.len), was = el.offsetHeight, past = el.getBoundingClientRect().bottom < 40;
      if (was !== h) { el.style.height = h + 'px'; if (past) window.scrollTo({ top: window.scrollY + h - was, behavior: 'instant' }); } // already below: what is being read stays put
      st.top = docTop(el); st.cur = -1; tick(0, 0.016);
    };
    const mark = (x) => {
      let r = 0; st.rooms.forEach((q, i) => { if (q.x < x + st.vw * 0.5) r = i; });
      if (r !== st.room) { st.room = r; if (o.onRoom) o.onRoom(r); }
    };
    const tick = (now, dt) => {
      if (still || !st.vw) return false;
      const p = clamp((window.scrollY - st.top) / st.len, 0, 1), goal = p * st.total;
      if (st.cur < 0) st.cur = goal; else st.cur += (goal - st.cur) * (1 - Math.exp(-dt * 8));
      if (Math.abs(goal - st.cur) < 0.3) st.cur = goal;
      const lag = clamp((goal - st.cur) / st.vw, -1, 1);
      rig.style.transform = 'rotateY(' + (lag * 11).toFixed(3) + 'deg)';
      track.style.transform = 'translate3d(' + (-st.cur).toFixed(2) + 'px,0,0)';
      const mid = st.cur + st.vw / 2, reach = Math.max(st.vw * 0.62, 420);
      st.items.forEach((q) => {
        const v = 1 - smooth(0.3, 1, Math.abs(q.x - mid) / reach);
        if (Math.abs(v - q.v) > 0.004) { q.v = v; q.n.style.setProperty('--on', v.toFixed(3)); }
      });
      mark(st.cur);
      if (o.bar) o.bar.style.transform = 'scaleX(' + (st.total ? st.cur / st.total : 0).toFixed(4) + ')';
      return st.cur !== goal;
    };
    const to = (x) => window.scrollTo({ top: st.top + clamp(x, 0, st.total) / st.total * st.len, behavior: 'smooth' });
    // a finger moving sideways walks along the wall too
    let g = null;
    const ts = (e) => { g = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, s: window.scrollY, l: 0, v: 0, t: e.timeStamp } : null; };
    const tm = (e) => {
      if (!g || still) return; const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.l) { if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) g.l = 1; else if (Math.abs(dy) > 8) g = null; if (!g || !g.l) return; }
      if (e.cancelable) e.preventDefault();
      const y = clamp(g.s - dx / (st.total / st.len), st.top, st.top + st.len); g.v = (y - (g.p || g.s)) / Math.max(1, e.timeStamp - g.t); g.p = y; g.t = e.timeStamp; window.scrollTo(0, y);
    };
    const te = () => { if (g && g.l && Math.abs(g.v) > 0.1) window.scrollTo({ top: clamp(window.scrollY + g.v * 260, st.top, st.top + st.len), behavior: 'smooth' }); g = null; };
    // keyboard: a focused card is brought in front of the camera
    const fi = (e) => { if (still) return; pin.scrollLeft = 0; const q = st.items.find((i) => i.n.contains(e.target)); if (q && e.target.matches(':focus-visible')) to(q.x - st.vw / 2); };
    pin.addEventListener('touchstart', ts, { passive: true }); pin.addEventListener('touchmove', tm, { passive: false }); pin.addEventListener('touchend', te); pin.addEventListener('focusin', fi);
    const ro = new ResizeObserver(measure); ro.observe(pin); ro.observe(track);
    // photos come in as the camera gets to them
    let armed = false;
    const lazy = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { lazy.unobserve(e.target); hang(e.target); } }), { root: pin, rootMargin: '0px 130% 0px 130%' });
    const cuts = () => track.querySelectorAll('.s-cut').forEach((c) => { if (!c._seen) { c._seen = 1; if (still) hang(c); else lazy.observe(c); } else if (c._hung) hang(c); });
    const it = S.add(el, { view: '30% 0px', margin: '80% 0px', near: (v) => { if (v && !armed) { armed = true; cuts(); } }, tick });
    measure();
    return {
      update: () => { st.top = docTop(el); if (armed) cuts(); },
      destroy: () => { st.dead = true; it.remove(); ro.disconnect(); lazy.disconnect(); }
    };
  }

  /* ---------- Dolly ---------- */
  function Dolly(el) {
    const pin = el.querySelector('.s-pin'), img = el.querySelector('.s-dolly-cam');
    if (!pin || !img || still) { el.setAttribute('data-flat', ''); return null; }
    let cur = -1;
    return S.add(el, {
      view: '20% 0px', margin: '150% 0px',
      near: (v) => { if (v) img.querySelector('img').loading = 'eager'; }, // it fills the screen at once: Safari would start it too late
      tick: (now, dt) => {
        const len = Math.max(1, el.offsetHeight - pin.offsetHeight), goal = clamp((window.scrollY - docTop(el)) / len, 0, 1);
        cur = cur < 0 ? goal : cur + (goal - cur) * (1 - Math.exp(-dt * 7)); if (Math.abs(goal - cur) < 0.0006) cur = goal;
        const e = inOut(clamp(cur / 0.68, 0, 1)), k = Number(getComputedStyle(el).getPropertyValue('--k')) || 2.7;
        img.style.transform = 'scale(' + Math.exp(mix(Math.log(k), 0, e)).toFixed(4) + ')';
        el.toggleAttribute('data-room', cur > 0.8);
        return cur !== goal;
      }
    });
  }

  /* ---------- Drift ---------- */
  function Drift(el) {
    const row = el.firstElementChild, dir = Number(el.getAttribute('data-dir')) || -1;
    if (!row) return null;
    if (still) { el.setAttribute('data-flat', ''); return null; }
    const st = { x: 0, v: 0, drag: null, moved: 0, stop: false };
    const dn = (e) => { if (e.button) return; st.drag = { x: e.clientX, x0: st.x, t: e.timeStamp, l: e.clientX }; st.moved = 0; };
    const mv = (e) => {
      const g = st.drag; if (!g) return; const dx = e.clientX - g.x; st.moved = Math.max(st.moved, Math.abs(dx));
      if (st.moved > 6 && !g.cap) { g.cap = 1; try { el.setPointerCapture(e.pointerId); } catch (x) {} }
      st.v = clamp((e.clientX - g.l) / Math.max(1, e.timeStamp - g.t) * 1000, -1600, 1600); g.l = e.clientX; g.t = e.timeStamp; st.x = g.x0 + dx;
    };
    const up = () => { st.drag = null; };
    const ck = (e) => { if (st.moved > 6) { e.preventDefault(); e.stopPropagation(); st.moved = 0; } };
    el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('click', ck, true);
    el.addEventListener('focusin', () => { st.stop = true; }); el.addEventListener('focusout', () => { st.stop = false; });
    return S.add(el, {
      view: '10% 0px',
      tick: (now, dt) => {
        if (!st.drag) { st.v += (dir * (window.innerWidth < 700 ? 26 : 38) - st.v) * (1 - Math.exp(-dt * 1.6)); if (!st.stop) st.x += st.v * dt; }
        const h = row.scrollWidth / 2; if (h > 0) { st.x %= h; if (st.x > 0) st.x -= h; }
        row.style.transform = 'translate3d(' + st.x.toFixed(2) + 'px,0,0)';
        return true;
      }
    });
  }

  /* ---------- Header ---------- */
  // [data-tone] on sections and on the full-screen scenes inside them = what lies there: sky | scene | wall<N> | night | day | base.
  // The innermost one under the header goes to html[data-head]; the colours are in the styles.
  function Header(root) {
    let was = null;
    const run = () => {
      const vh = window.innerHeight; let k = 'base';
      root.querySelectorAll('[data-tone]').forEach((n) => {
        const r = n.getBoundingClientRect(), t = n.getAttribute('data-tone');
        // a scene that is leaving is no longer a picture under the header: its text runs there
        if (r.height && r.top <= 34 && r.bottom > (t === 'scene' ? vh * 0.78 : t === 'wall' ? vh - 24 : 34)) k = t;
      });
      if (k === 'sky' && window.scrollY > 24) k = 'sky2';
      if (k !== was) { was = k; document.documentElement.setAttribute('data-head', k); }
    };
    S.scrolled(run); run();
    if (window.ResizeObserver) new ResizeObserver(run).observe(root); // pictures that load above move the page without a scroll
    return { update: run };
  }

  window.KoStage = { Knife, Flag, Band, Walk, Dolly, Drift, hang, Header };
})();
