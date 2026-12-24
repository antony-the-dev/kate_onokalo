/* The clock of the site and the living painting of the first screen. No dependencies.
   KoScene.add(el, scene) — one supervisor for everything that moves: a single requestAnimationFrame loop asks only the
   scenes that are on screen; it sleeps in a hidden tab, under an open dialog and when nothing asks for the next frame.
   A scene that needs the GPU gets near(true) shortly before it is seen and near(false) once it is far, so its WebGL
   context is freed again: at most three are alive (first screen, commission film, one shared by the strokes and the flag).
   This file is small on purpose and runs before the rest of the page: the wind starts as soon as the picture is there.
   The picture itself is a plain <img> that drifts by CSS from the first paint; the canvas lies in the same drifting box
   and starts from the same still picture, so the change of hands is not seen. */
(function () {
  'use strict';
  if (window.KoScene) return;
  const W = window, D = document;
  const reduce = W.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hq = /[?&]stage=hq/.test(location.search);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------------------------------------ supervisor */
  const items = new Set(), onScroll = [];
  let raf = 0, last = 0, moved = true, quality = 1, slow = 0, odd = 0;
  const locked = () => D.hidden || (D.body && D.body.style.overflow === 'hidden');
  function wake() { if (!raf && !locked()) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0;
    if (locked()) { last = 0; return; }
    if (moved) { moved = false; onScroll.forEach((f) => f()); }
    const on = []; items.forEach((i) => { if (i.on) on.push(i); });
    const gpu = on.filter((i) => i.o.gpu);
    // two canvases in view at once: the one that shows less of itself is drawn every second frame
    if (gpu.length > 1) gpu.forEach((i) => { const r = i.el.getBoundingClientRect(); i.share = Math.max(0, Math.min(r.bottom, W.innerHeight) - Math.max(r.top, 0)); });
    const main = gpu.length > 1 ? gpu.reduce((a, b) => (b.share > a.share ? b : a)) : gpu[0];
    odd ^= 1;
    let more = false;
    on.forEach((i) => {
      if (i.o.gpu && i !== main && odd) { more = true; return; }
      const dt = i.last ? Math.min(0.1, (now - i.last) / 1000) : 0.016;
      let go = false;
      try { go = i.o.tick(now, dt); } catch (e) { i.on = false; console.warn('scene:', e.message); }
      i.last = go ? now : 0; more = more || !!go;
    });
    // a slow device gets fewer pixels, not fewer frames
    if (gpu.length && last && !hq) {
      slow = now - last > 28 ? slow + 1 : Math.max(0, slow - 2);
      if (slow > 40 && quality > 0.55) { quality *= 0.85; slow = 0; }
    }
    if (more) { last = now; raf = requestAnimationFrame(tick); } else last = 0;
  }
  // the first screen goes first: the others may touch the network and the GPU only when it runs (or cannot)
  let calm = false; const queue = [];
  function settle() { if (calm) return; calm = true; queue.splice(0).forEach((f) => f()); }
  const whenCalm = (f) => { if (calm) f(); else queue.push(f); };
  W.addEventListener('load', () => setTimeout(settle, 2500), { once: true });

  /* o: { tick(now, dt) → true for one more frame; near(bool), margin; view; gpu } */
  function add(el, o) {
    const it = { el, o, on: false, last: 0, share: 0 }, ios = [];
    const look = (margin, f) => { const io = new IntersectionObserver((es) => f(es[es.length - 1].isIntersecting), { rootMargin: margin }); ios.push(io); io.observe(el); };
    items.add(it);
    look(o.view || '0px', (v) => { it.on = v; if (v) wake(); });
    if (o.near) { const go = () => { if (items.has(it)) look(o.margin || '80% 0px', (v) => { o.near(v); wake(); }); }; if (o.first) go(); else whenCalm(go); }
    return { wake, remove: () => { items.delete(it); ios.forEach((x) => x.disconnect()); } };
  }
  W.addEventListener('scroll', () => { moved = true; if (W.scrollY > 40) settle(); wake(); }, { passive: true });
  W.addEventListener('resize', () => { moved = true; wake(); });
  D.addEventListener('visibilitychange', wake);

  /* ----------------------------------------------------------------- webgl */
  const VS = '#version 300 es\nin vec2 a;out vec2 p;void main(){p=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  function Gpu(canvas, lost) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const par = gl.getExtension('KHR_parallel_shader_compile'), T = gl.TEXTURE_2D;
    const g = { gl, canvas, dead: false };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!g.dead) { g.dead = true; if (lost) lost(); } });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // compiled off the main thread where the browser can; samplers: { name: unit }
    g.program = (fs, samplers) => new Promise((ok, no) => {
      const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const o = gl.createProgram(), f = mk(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(o, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(o, f); gl.bindAttribLocation(o, 0, 'a'); gl.linkProgram(o);
      const poll = () => {
        if (g.dead) return no(new Error('context lost'));
        if (par && !gl.getProgramParameter(o, par.COMPLETION_STATUS_KHR)) return setTimeout(poll, 12);
        if (!gl.getProgramParameter(o, gl.LINK_STATUS)) return no(new Error(gl.getShaderInfoLog(f) || gl.getProgramInfoLog(o)));
        const u = {}, n = gl.getProgramParameter(o, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(o, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(o, a.name); }
        gl.useProgram(o); Object.keys(samplers || {}).forEach((k) => { if (u[k]) gl.uniform1i(u[k], samplers[k]); });
        ok({ o, u });
      };
      poll();
    });
    g.texture = (src, wrap, mips) => {
      const t = gl.createTexture(); gl.bindTexture(T, t); gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrap === gl.REPEAT ? wrap : gl.CLAMP_TO_EDGE);
      gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (mips) gl.generateMipmap(T);
      if (src.close) src.close();
      return t;
    };
    g.bind = (list) => list.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(T, t); });
    g.free = () => { g.dead = true; const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
    return g;
  }
  // decoded off the main thread; the <img> path is the fallback
  const bitmap = (url, opt) => fetch(url, Object.assign({ mode: 'cors' }, opt)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(url)))).then((b) => createImageBitmap(b))
    .catch(() => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = url; }));
  // canvas pixels for a CSS box: device pixels up to a cap, fewer on a slow device
  function size(cv, w, h, dpr, cap) {
    const k = Math.min(W.devicePixelRatio || 1, dpr, Math.sqrt(cap / Math.max(1, w * h))) * quality, cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  }
  // a lost or freed context cannot be used again: put a clean canvas in its place
  const fresh = (cv) => { const n = cv.cloneNode(false); cv.replaceWith(n); return n; };

  /* ------------------------------------------------------------------ wind */
  // One wind for the whole page, uneven as a real one: it blows in phrases, and between them the air is almost still.
  // A phrase is a list of [pause before the gust, its force]; a force below zero comes from the other side. The first
  // round goes in this order (a puff, two more, a strong one and a very strong one, back and forth), then at random.
  const PACE = 0.75; // the tempo of the wind and of the plants: 1 = as fast as the springs would go
  const PHRASES = [
    [[0.25, 0.6]],
    [[2.5, 0.56], [2, 0.54]],
    [[2.7, 0.9], [1.9, 1.12]],
    [[3.4, 0.64], [1.1, -0.6], [1.15, 0.6]]
  ];
  const wind = { t: 0, at: 0, air: 1, gusts: [], plan: [], round: 0, last: 0, strength: 0, stir: 0 };
  const bump = (u) => Math.exp(-u * u * (u > 0 ? 2.6 : 1.5)); // a steep front, a longer tail
  const press = (g, x) => g.a * bump((x - g.x) / g.w * Math.sign(g.v));
  function blow(now) {
    const dt = clamp((now - wind.at) / 1000, 0, 0.06) * PACE; if (!dt) return; wind.at = now;
    wind.t += dt; wind.stir *= Math.exp(-dt * 2.2);
    if (!wind.plan.length) {
      const n = PHRASES.length, i = wind.round < n ? wind.round : (wind.last + 1 + Math.floor(Math.random() * (n - 1))) % n; // never the same twice in a row
      wind.plan = PHRASES[i].map(([pause, f]) => [pause * (0.9 + Math.random() * 0.35), f * (0.92 + Math.random() * 0.16)]); wind.last = i; wind.round++;
    }
    if ((wind.plan[0][0] -= dt) <= 0) { const f = wind.plan.shift()[1], side = Math.sign(f); wind.gusts.push({ x: 0.5 - side * 0.85, a: f, v: side * (0.38 + Math.abs(f) * 0.42 + Math.random() * 0.1), w: 0.34 + Math.random() * 0.12 }); }
    let s = 0;
    wind.gusts = wind.gusts.filter((g) => { g.x += g.v * dt; s = Math.max(s, Math.abs(press(g, 0.5))); return Math.abs(g.x - 0.5) < 1.7; });
    wind.air += ((s > 0.12 ? 1 : 0.3) - wind.air) * Math.min(1, dt * 1.4); // the breeze dies down with the gusts
    wind.strength += (clamp(s + Math.abs(wind.stir), 0, 1.4) - wind.strength) * Math.min(1, dt * 3);
  }
  const windAt = (x) => {
    const t = wind.t; let b = (0.2 + 0.13 * Math.sin(x * 5.1 - t * 1.15) + 0.09 * Math.sin(x * 11.7 - t * 2.1 + 1.3)) * wind.air;
    wind.gusts.forEach((g) => { b += press(g, x); });
    return (b + wind.stir) * Math.min(1, t / 1.8); // it rises from a calm: the first frame is the painting as it is
  };
  let sy = W.scrollY, st = 0;
  W.addEventListener('scroll', () => {
    const y = W.scrollY, n = performance.now(), dt = Math.max(8, n - st);
    if (dt < 160) wind.stir = clamp(wind.stir + clamp((y - sy) / dt, -4, 4) * 0.035, -0.55, 0.9);
    sy = y; st = n;
  }, { passive: true });

  /* ---------------------------------------------------------------- meadow */
  // «Грайливі барви» in three layers: the painting, the same canvas without its plants, and a mask of the plants. The
  // stems are a row of springs rooted at the bottom edge; behind them the ground of the painting stays where it is.
  const N = 48;
  const NOISE = 'float hs(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}' +
    'float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}';
  const MEADOW = '#version 300 es\nprecision highp float;in vec2 p;out vec4 o;uniform vec4 uView,uImg;uniform sampler2D uI,uB,uM;uniform float uT,uIn;uniform float uA[' + N + '];' + NOISE +
    'float fbm(vec2 q){return vn(q)*.55+vn(q*2.03+7.)*.3+vn(q*4.1+3.)*.15;}' +
    'float spring(float x){x=clamp(x,0.,1.)*' + (N - 1) + '.;int i=int(x);float f=fract(x);f=f*f*(3.-2.*f);return mix(uA[i],uA[min(i+1,' + (N - 1) + ')],f);}' +
    'vec2 iu(vec2 q){return (q-uImg.xy)/uImg.zw;}' +
    'void main(){vec2 q=uView.xy+p*uView.zw;float h=max(0.,.985-q.y);' +
    'float a=spring(q.x)*(.25+.75*smoothstep(0.,.2,q.x)*smoothstep(1.,.8,q.x));float dx=a*h*sqrt(h)*.0975;' +
    'vec2 s=q-vec2(dx,dx*dx*.6/(h+.1));' +
    'float fl=vn(q*vec2(44.,38.)+uT*vec2(-3.4,1.6))-.5;s+=vec2(fl,fl*.7)*.006*smoothstep(.1,1.1,abs(a))*min(1.,h*3.);' +
    // the ground breathes a little; away from the plants it is the painting itself, only behind them the retouched copy
    'vec2 bq=q+(vec2(vn(q*2.6+vec2(-uT*.22,1.)),vn(q*2.6+vec2(5.-uT*.18,uT*.05)))-.5)*.034*min(1.,q.y*12.)*uIn;' +
    'vec3 sky=mix(texture(uI,iu(bq)).rgb,texture(uB,bq).rgb,smoothstep(.0,.05,textureLod(uM,bq,4.).r));' +
    'sky*=1.-.2*textureLod(uM,s+vec2(-.007,-.009),2.4).r*uIn;' +
    'float m=smoothstep(.3,.85,texture(uM,s).r);vec3 c=texture(uI,iu(s)).rgb;c+=(c-textureLod(uI,iu(s),2.).rgb)*.2*uIn;' +
    // sun through moving clouds, and a brighter wave running with the gust
    'float sun=.86+.3*smoothstep(.25,.78,fbm(q*vec2(1.5,1.9)+vec2(-uT*.13,uT*.02)));sun*=1.+.05*clamp(a-.2,-.5,1.2);' +
    'o=vec4(mix(sky,c,m)*mix(1.,sun,uIn),1.);}';

  const lean = (x) => (x > 1.25 ? 1.25 + 0.45 * Math.tanh((x - 1.25) / 0.45) : x < -0.45 ? -0.45 + 0.28 * Math.tanh((x + 0.45) / 0.28) : x); // the further a stem leans, the more it resists
  function Grass() {
    const a = new Float32Array(N), v = new Float32Array(N), k = new Float32Array(N), c = new Float32Array(N), o = new Float32Array(N);
    for (let i = 0; i < N; i++) { const f = 0.62 + 0.3 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1); k[i] = Math.pow(6.2832 * f, 2); c[i] = 0.24 * 6.2832 * f; }
    return {
      out: o,
      step: (dt) => {
        const n = Math.max(1, Math.ceil(dt / 0.0065)), h = dt / n; // short steps: the stems move the same on a 30, 60 or 120 Hz screen
        for (let s = 0; s < n; s++) {
          for (let i = 0; i < N; i++) {
            const link = (a[i ? i - 1 : 0] + a[i < N - 1 ? i + 1 : i] - 2 * a[i]) * 620; // neighbours lean together: no petal is torn between two stems
            v[i] += (k[i] * (windAt(i / (N - 1)) - a[i]) + link - c[i] * v[i]) * h;
          }
          for (let i = 0; i < N; i++) a[i] = clamp(a[i] + v[i] * h, -1.2, 2.4); // after all the pushes, never in one pass: a neighbour that has already moved feeds the swing, and the stems never calm down
        }
        // the shader gets the same bend with a limited slope: any steeper and the picture would fold over itself
        for (let i = 0; i < N; i++) o[i] = lean(a[i]);
        for (let j = 1; j < N; j++) o[j] = clamp(o[j], o[j - 1] - 0.1, o[j - 1] + 0.1);
        for (let j = N - 2; j >= 0; j--) o[j] = clamp(o[j], o[j + 1] - 0.1, o[j + 1] + 0.1);
      },
      push: (x, f) => { for (let i = 0; i < N; i++) { const d = (i / (N - 1) - x) / 0.1; v[i] += f * Math.exp(-d * d); } }, // a hand moves through
      part: (x, f) => { for (let i = 0; i < N; i++) { const d = (i / (N - 1) - x) / 0.2; v[i] += f * d * Math.exp(-d * d) * 2.3; } } // a tap: stems part to both sides
    };
  }

  function Meadow(box) {
    const img = box.querySelector('img'), move = box.querySelector('.art'), ASP = 1100 / 1094, dir = 'img/live/';
    const grass = Grass(); let cv = box.querySelector('canvas'), g = null, P = null, tx = null, rect, view, t = 0, shown = false;
    const fail = () => { box.setAttribute('data-live', 'css'); g = null; tx = null; settle(); };
    // the painting is taken as a file, out of the cache: an <img> that WebKit is decoding at that moment is handed over empty, and the plants turn black
    const pic = () => new Promise((ok) => { if (img.complete) return ok(); img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); }).then(() => bitmap(img.currentSrc || img.src));
    const open = () => {
      const me = g = Gpu(cv, fail); if (!me) return fail();
      Promise.all([me.program(MEADOW, { uI: 0, uB: 1, uM: 2 }), pic(), bitmap(dir + 'meadow-sky.webp'), bitmap(dir + 'meadow-map.webp')]).then((r) => {
        if (g !== me || me.dead) return;
        rect = /-phone\./.test(img.currentSrc || '') ? [0.22, 0, 0.78, 1] : [0, 0, 1, 1];
        P = r[0]; tx = [me.texture(r[1], me.gl.MIRRORED_REPEAT, true), me.texture(r[2]), me.texture(r[3], me.gl.MIRRORED_REPEAT, true)]; wake();
      }).catch((e) => { if (g === me) { console.warn('meadow:', e.message); fail(); } });
    };
    // the same framing as object-fit: cover + object-position (and the scale() of wide screens) of the <img>
    const frame = () => {
      const w = move.clientWidth, h = move.clientHeight, b = w / h, cs = getComputedStyle(img), o = cs.objectPosition.split(' ').map((x) => parseFloat(x) / 100), z = parseFloat(cs.getPropertyValue('--z')) || 1;
      let vw = Math.min(1, b / ASP), vh = Math.min(1, ASP / b); if (vw > rect[2]) { vh *= rect[2] / vw; vw = rect[2]; }
      view = [rect[0] + o[0] * (rect[2] - vw) + vw * (1 - 1 / z) / 2, rect[1] + o[1] * (rect[3] - vh) + vh * (1 - 1 / z) / 2, vw / z, vh / z]; view.w = w; view.h = h; view.a = b;
    };
    add(box, {
      gpu: true, first: true, margin: '150% 0px',
      near: (v) => {
        if (v && !g && box.getAttribute('data-live') !== 'css') open();
        else if (!v) { if (g) { g.free(); g = null; tx = null; shown = false; box.removeAttribute('data-live'); cv = fresh(cv); } settle(); }
      },
      tick: (now, dt) => {
        if (!tx || !g || g.dead) return false;
        if (!wind.at) wind.at = now;
        blow(now); t += dt * PACE; grass.step(dt * PACE);
        if (!view || view.w !== move.clientWidth || view.h !== move.clientHeight) frame();
        size(cv, view.w, view.h, view.w < 700 ? 1.75 : 1.5, 2.2e6);
        const gl = g.gl, u = P.u;
        gl.viewport(0, 0, cv.width, cv.height); g.bind(tx);
        gl.uniform4fv(u.uView, view.slice(0, 4)); gl.uniform4fv(u.uImg, rect); gl.uniform1f(u.uT, t); gl.uniform1f(u.uIn, Math.min(1, t / 1.2)); gl.uniform1fv(u.uA, grass.out);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (!shown) { shown = true; box.setAttribute('data-live', 'on'); setTimeout(settle, 300); }
        return true;
      }
    });
    // a hand in the grass. The text of the first screen lies over the picture, so the page is listened to, not the box
    let x0 = null, t0 = 0, down = null;
    const at = (e) => { if (!view || (e.target.closest && e.target.closest('header, [aria-modal]'))) return null; const r = box.getBoundingClientRect(); return e.clientY < r.bottom ? view[0] + (e.clientX - r.left) / r.width * view[2] : null; };
    W.addEventListener('pointermove', (e) => { const x = at(e), n = performance.now(); if (x !== null && x0 !== null && n - t0 < 120) grass.push(x, clamp(x - x0, -0.08, 0.08) * 150); x0 = x; t0 = n; }, { passive: true });
    W.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; x0 = null; }, { passive: true });
    W.addEventListener('pointerup', (e) => { const x = at(e); if (x !== null && down && performance.now() - down[2] < 400 && Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) < 14) grass.part(x, 7); down = null; x0 = null; }, { passive: true });
  }

  W.KoScene = { add, wake, whenCalm, scrolled: (f) => { onScroll.push(f); moved = true; wake(); }, Gpu, bitmap, size, fresh, wind, blow, NOISE, reduce, clamp };

  const hero = D.getElementById('top');
  if (hero && !reduce && W.IntersectionObserver) Meadow(hero); else settle();
})();
