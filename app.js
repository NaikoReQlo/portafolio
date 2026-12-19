// Portafolio — motor de escenas y efectos pixel.
//
// Dos modos:
//  - "escenario" (pantalla amplia y sin "reducir movimiento"): la página no se
//    desplaza; rueda, teclado y gesto avanzan una escena a la vez con un
//    fundido de opacidad + desenfoque, como el sitio de referencia.
//  - "documento" (móvil, pantallas bajas o "reducir movimiento"): flujo normal;
//    las entradas se disparan al ver cada escena.
// Con "reducir movimiento" no hay tipeo, ni entradas escalonadas, ni lienzos
// animados: se dibuja un solo fotograma fijo y todo el texto está visible.
(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const stagedMQ = matchMedia('(min-width: 900px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)');
  const scenes = $$('.scene');
  const idx = id => scenes.findIndex(s => s.id === id);
  const hudN = $('.hud-n'), hudName = $('.hud-name'), hint = $('.hint'), hintT = $('.hint-t');
  let motion = !reduceMQ.matches;
  root.classList.toggle('motion', motion);

  /* ---------- Texto que se escribe solo ---------- */
  // El texto real queda en un span solo para lectores de pantalla; los
  // caracteres animados van aparte con aria-hidden.
  function splitType(el) {
    if (el.dataset.split) return;
    el.dataset.split = '1';
    const label = el.innerText.replace(/\s+/g, ' ').trim();
    const vis = document.createElement('span');
    vis.setAttribute('aria-hidden', 'true');
    const chars = [];
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) {
        for (const c of n.textContent) {
          const s = document.createElement('span');
          s.className = 'ch';
          s.textContent = c;
          vis.appendChild(s);
          chars.push(s);
        }
      } else vis.appendChild(n.cloneNode(true));
    }
    const sr = document.createElement('span');
    sr.className = 'vh';
    sr.textContent = label;
    el.replaceChildren(sr, vis);
    const rtl = el.dataset.type === 'rtl';
    chars.forEach((s, i) => s.style.setProperty('--i', rtl ? chars.length - 1 - i : i));
    el.style.setProperty('--d', (+el.dataset.typeDelay || 0) + 'ms');
  }

  /* ---------- Entradas escalonadas ---------- */
  scenes.forEach(s => $$('.st', s).forEach((el, k) => el.style.setProperty('--k', k)));
  $$('#cifras .stats').forEach(dl => $$('.st', dl).forEach((el, k) => el.style.setProperty('--k', k + 2)));

  /* ---------- Menú: letras que ruedan al pasar el mouse ---------- */
  $$('.nav nav a').forEach(a => {
    const t = a.textContent;
    a.setAttribute('aria-label', t);
    const w = document.createElement('span');
    w.className = 'roll';
    w.setAttribute('aria-hidden', 'true');
    [...t].forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'l';
      s.textContent = c === ' ' ? ' ' : c;
      s.style.setProperty('--i', i);
      w.appendChild(s);
    });
    a.replaceChildren(w);
  });

  /* ---------- Utilidades de trama (dither) y ruido ---------- */
  const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const dith = (v, x, y, L = 5) => clamp(Math.floor(v * (L - 1) + (B4[((y & 3) << 2) | (x & 3)] + .5) / 16), 0, L - 1) / (L - 1);
  function hash(x, y) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, o = 4) {
    let s = 0, a = .5, f = 1;
    for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); f *= 2; a *= .5; }
    return s / (1 - Math.pow(.5, o));
  }
  // Lienzo a baja resolución; CSS lo escala con image-rendering: pixelated.
  function fit(cv, div) {
    const w = Math.max(1, Math.ceil(cv.clientWidth / div)), h = Math.max(1, Math.ceil(cv.clientHeight / div));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; return true; }
    return false;
  }

  /* ---------- Portada: cabina con ventana circular y luna (procedural) ---------- */
  function drawHero() {
    const cv = $('.hero-art');
    fit(cv, 4);
    const W = cv.width, H = cv.height, ctx = cv.getContext('2d');
    const img = ctx.createImageData(W, H), d = img.data;
    const cx = W * .5, cy = H * .52, m = Math.min(W, H);
    const Rm = m * .13, Ri = m * .36, Ro = m * .5;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = hash(x, y) > .996 ? .5 * hash(y, x) : 0;
      const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
      // Ventanas laterales de la cabina, en espejo y con algo de sesgo.
      const lx = x < W / 2 ? x : W - 1 - x;
      if (lx < W * .22 && y > H * .16 && y < H * .72) {
        const px = lx / (W * .22), py = (y - H * .16) / (H * .56);
        const gx = (px * 3) % 1, gy = (py * 3 + px * .45) % 1;
        v = gx < .12 || gy < .12 ? .26 + .22 * (1 - px) : .06 + .12 * fbm(lx * .08, y * .08, 3);
      }
      // Consola inferior con luces.
      if (y > H * .84) {
        v = .1 + .08 * fbm(x * .1, y * .1, 3);
        if (y > H * .88 && hash(x >> 1, y >> 1) > .985) v = .9;
      }
      // Marco circular con paneles, juntas y pernos; luz desde arriba a la izquierda.
      if (r > Ri && r < Ro) {
        const t = (r - Ri) / (Ro - Ri), deg = (ang * 180 / Math.PI + 360) % 360;
        let s = (.22 + .55 * (.5 + .5 * Math.cos(ang + 2.3))) * (t < .08 || t > .92 ? 1.25 : .85 + .15 * Math.sin(t * Math.PI));
        if (Math.abs(deg % 30 - 15) > 14.2) s *= .35;
        if (Math.abs(t - .5) < .035 && Math.abs(deg % 15 - 7.5) > 6.6) s = 1;
        v = Math.max(v, s * (.8 + .2 * fbm(x * .2, y * .2, 2)));
      } else if (r >= Ro && r < Ro + 2) v *= .3;
      // Luna esférica con cráteres.
      if (r < Rm) {
        const nx = dx / Rm, ny = dy / Rm, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        let l = clamp(-.45 * nx - .5 * ny + .74 * nz, 0, 1);
        if (fbm(nx * 3 + 5, ny * 3 + 5, 4) < .42) l *= .55;
        v = l * (.82 + .18 * fbm(nx * 9, ny * 9, 2));
      } else if (r < Rm * 1.7) v = Math.max(v, (1 - (r - Rm) / (Rm * .7)) * .14);
      const q = dith(clamp(v, 0, 1), x, y) * 235, i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = q;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------- Estrellas que titilan (fondo global del escenario) ---------- */
  const stars = { cv: $('.stars'), list: [], alpha: 0 };
  function initStars() {
    fit(stars.cv, 2);
    const n = Math.round(stars.cv.width * stars.cv.height / 900);
    stars.list = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6.28, s: .4 + Math.random() * 1.6, b: Math.random() < .08 }));
  }
  function drawStars(t, p) {
    const cv = stars.cv, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    if (stars.alpha <= .01) return;
    ctx.fillStyle = '#fff';
    for (const s of stars.list) {
      const y = ((s.y * H - p * 18 * s.s) % H + H) % H;
      ctx.globalAlpha = stars.alpha * (.55 + .45 * Math.sin(t * .001 * s.s + s.p)) * (s.b ? 1 : .7);
      ctx.fillRect(Math.round(s.x * W), Math.round(y), s.b ? 2 : 1, s.b ? 2 : 1);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Túnel de hiperespacio (Trayectoria) ---------- */
  const tunnel = { cv: $('.tunnel'), p: [] };
  function tunnelStep(dt) {
    const cv = tunnel.cv;
    if (fit(cv, 4)) tunnel.p = [];
    const W = cv.width, H = cv.height, ctx = cv.getContext('2d'), cx = W / 2, cy = H / 2, R = Math.hypot(cx, cy);
    while (tunnel.p.length < 220) tunnel.p.push({ a: Math.random() * 6.2832, z: .1 + Math.random() });
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#fff';
    for (const q of tunnel.p) {
      q.z -= dt * .00045;
      const r = R * .05 / Math.max(q.z, .01);
      if (r > R * 1.2 || q.z <= .01) { q.z = 1 + Math.random() * .3; q.a = Math.random() * 6.2832; continue; }
      const len = r * .2, c = Math.cos(q.a), s = Math.sin(q.a);
      ctx.globalAlpha = clamp(1.15 - q.z, 0, 1);
      ctx.lineWidth = .6 + (1 - Math.min(q.z, 1)) * 1.8;
      ctx.beginPath();
      ctx.moveTo(cx + c * r, cy + s * r);
      ctx.lineTo(cx + c * (r + len), cy + s * (r + len));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Humo con trama (Contacto) ---------- */
  function smokeFrame(t) {
    const cv = $('.smoke');
    fit(cv, 6);
    const W = cv.width, H = cv.height, ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), d = img.data;
    const tt = t * .00006;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const nx = x / W * 3, ny = y / H * 2.2;
      const wx = fbm(nx + tt * 2, ny - tt, 3), wy = fbm(nx - tt, ny + tt * 1.5 + 3.1, 3);
      let v = Math.pow(clamp((fbm(nx + wx * 1.6 + tt, ny + wy * 1.6, 4) - .38) * 1.9, 0, 1), 1.6);
      v *= .3 + .7 * clamp(Math.hypot((x / W - .5) * 1.2, y / H - .42) * 1.6, 0, 1);
      v *= 1 - clamp((y / H - .68) * 2.6, 0, .92);
      const q = dith(v, x, y) * 200, i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = q;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------- Lluvia de píxeles (Cifras) ---------- */
  const rain = { cv: $('.rain'), t0: -1, drops: [] };
  const rainStart = () => { if (motion) { rain.t0 = performance.now(); rain.drops = []; } };
  function rainStep(t) {
    if (rain.t0 < 0) return;
    const cv = rain.cv;
    fit(cv, 4);
    const W = cv.width, H = cv.height, ctx = cv.getContext('2d'), e = t - rain.t0;
    ctx.clearRect(0, 0, W, H);
    if (e > 1500) { rain.t0 = -1; return; }
    if (e < 900) for (let i = 0; i < 8; i++) rain.drops.push({ x: Math.floor(Math.random() * W), y: -Math.random() * 20, v: 1.5 + Math.random() * 3, l: 3 + Math.floor(Math.random() * 10) });
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = (e > 1000 ? 1 - (e - 1000) / 500 : 1) * .8;
    for (const dr of rain.drops) { dr.y += dr.v * 2; ctx.fillRect(dr.x, Math.floor(dr.y), 1, dr.l); }
    ctx.globalAlpha = 1;
  }

  /* ---------- Candado que se arma con píxeles (Cifras) ---------- */
  const LOCK = ['...xxxxx...', '..x.....x..', '.x.......x.', '.x.......x.', '.x.......x.', 'xxxxxxxxxxx', 'xxxxxxxxxxx',
    'xxxxx.xxxxx', 'xxxx...xxxx', 'xxxxx.xxxxx', 'xxxxx.xxxxx', 'xxxxxxxxxxx', 'xxxxxxxxxxx'];
  const lock = { cv: $('.lock'), pts: [], t0: -1 };
  LOCK.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'x') lock.pts.push({ tx: x, ty: y, sx: 0, sy: 0, dl: 0 }); }));
  function lockStart() {
    lock.pts.forEach(p => { p.sx = Math.random() * 11; p.sy = Math.random() * 13 - 8; p.dl = Math.random() * 400; });
    lock.t0 = performance.now();
    if (!motion) { lock.t0 = -1e9; lockDraw(0); }
  }
  function lockDraw(t) {
    if (lock.t0 === -1) return;
    const ctx = lock.cv.getContext('2d'), S = 6, e = t - lock.t0;
    ctx.clearRect(0, 0, 66, 78);
    ctx.fillStyle = '#f2f2f2';
    let done = true;
    for (const p of lock.pts) {
      let k = clamp((e - p.dl) / 900, 0, 1);
      if (k < 1) done = false;
      k = 1 - Math.pow(1 - k, 3);
      ctx.globalAlpha = .3 + .7 * k;
      ctx.fillRect(Math.round((p.sx + (p.tx - p.sx) * k) * S), Math.round((p.sy + (p.ty - p.sy) * k) * S), S - 1, S - 1);
    }
    ctx.globalAlpha = 1;
    if (done) lock.t0 = -1;
  }

  /* ---------- Cifras que suben ---------- */
  function countUp(scope) {
    $$('dd[data-count]', scope).forEach(dd => {
      const n = +dd.dataset.count, suf = dd.dataset.suffix || '';
      const fmt = v => Math.round(v).toLocaleString('es-CL') + suf;
      if (!motion) { dd.textContent = fmt(n); return; }
      const t0 = performance.now();
      const step = t => {
        const k = clamp((t - t0) / 1200, 0, 1);
        dd.textContent = fmt(n * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- Carrusel de cifras ---------- */
  const sets = $$('#cifras .stats');
  let setI = 0;
  function showSet(i) {
    setI = (i + sets.length) % sets.length;
    sets.forEach((s, k) => { s.hidden = k !== setI; });
    const s = sets[setI];
    $('.car-t').textContent = s.dataset.set;
    s.classList.remove('swap');
    void s.offsetWidth;
    s.classList.add('swap');
    rainStart();
    countUp(s);
  }
  $('.car-prev').addEventListener('click', () => showSet(setI - 1));
  $('.car-next').addEventListener('click', () => showSet(setI + 1));

  /* ---------- Filtro de proyectos ---------- */
  $$('.tabs button').forEach(b => b.addEventListener('click', () => {
    $$('.tabs button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $$('.projects .card').forEach(c => { c.hidden = !(b.dataset.f === '*' || c.dataset.tag === b.dataset.f); });
  }));

  /* ---------- Rayos de la órbita al pasar el mouse o enfocar ---------- */
  const orbit = $('.orbit');
  $$('.stop').forEach(st => {
    const on = () => { orbit.dataset.on = st.dataset.stop; };
    const off = () => { if (orbit.dataset.on === st.dataset.stop) delete orbit.dataset.on; };
    st.addEventListener('mouseenter', on);
    st.addEventListener('focus', on);
    st.addEventListener('mouseleave', off);
    st.addEventListener('blur', off);
  });

  /* ---------- Aviso inferior que cambia por escena ---------- */
  function setHint(i) {
    const t = scenes[i].dataset.hint;
    hint.classList.toggle('up', i === scenes.length - 1);
    hint.setAttribute('aria-label', t);
    if (hintT.textContent === t && hintT.dataset.ok) return;
    hintT.dataset.ok = '1';
    hintT.textContent = t;
    hintT.style.setProperty('--n', t.length);
    hintT.classList.remove('typing');
    void hintT.offsetWidth;
    hintT.classList.add('typing');
  }

  /* ---------- Motor de escenas ---------- */
  let staged = false, cur = 0, pos = 0, anim = 0, lockUntil = 0, focusNext = false, io = null, preActive = false;
  const vis = new Array(scenes.length).fill(0);

  function onScene(s) {
    if (s.id === 'cifras') { countUp(sets[setI]); rainStart(); lockStart(); }
  }

  function paint(p) {
    scenes.forEach((s, i) => {
      const dd = p - i, ad = Math.abs(dd), o = clamp(1 - ad, 0, 1);
      vis[i] = o;
      // La portada hace zoom hacia la luna al avanzar; el resto se aleja un poco.
      const sc = i === 0 && dd > 0 ? 1 + dd * 1.6 : 1 - Math.min(ad, 1) * .04;
      s.style.opacity = o;
      s.style.filter = ad < .01 ? 'none' : `blur(${(Math.min(ad, 1) * 2.6).toFixed(2)}px)`;
      s.style.transform = `scale(${sc.toFixed(4)})`;
      s.style.visibility = o <= 0 ? 'hidden' : 'visible';
    });
    stars.alpha = scenes.reduce((a, s, i) => a + vis[i] * (+s.dataset.stars || 0), 0);
    const c = clamp(Math.round(p), 0, scenes.length - 1);
    hudN.textContent = String(c + 1).padStart(2, '0');
    hudName.textContent = scenes[c].dataset.name;
  }

  function enter(i) {
    scenes.forEach((s, k) => {
      s.toggleAttribute('inert', k !== i);
      if (k !== i) s.classList.remove('in');
    });
    const s = scenes[i];
    s.classList.remove('in');
    void s.offsetWidth;
    s.classList.add('in');
    onScene(s);
    setHint(i);
    if (focusNext) {
      const h = $('h1, h2', s);
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
      focusNext = false;
    }
    history.replaceState(null, '', '#' + s.id);
  }

  function goTo(i) {
    i = clamp(i, 0, scenes.length - 1);
    if (!staged) { scenes[i].scrollIntoView({ behavior: motion ? 'smooth' : 'auto' }); return; }
    if (i === cur && !anim) return;
    cur = i;
    cancelAnimationFrame(anim);
    const from = pos, t0 = performance.now(), dur = 950;
    lockUntil = t0 + dur + 250;
    const step = t => {
      const k = clamp((t - t0) / dur, 0, 1);
      pos = from + (i - from) * ease(k);
      paint(pos);
      if (k < 1) anim = requestAnimationFrame(step);
      else { anim = 0; enter(i); }
    };
    anim = requestAnimationFrame(step);
  }

  // Rueda: se acumula y avanza una escena por gesto; se ignora durante la transición.
  let acc = 0, accT = 0;
  addEventListener('wheel', e => {
    if (!staged || e.ctrlKey) return;
    e.preventDefault();
    const now = performance.now();
    if (now < lockUntil) { acc = 0; return; }
    if (now - accT > 200) acc = 0;
    accT = now;
    acc += e.deltaY;
    if (Math.abs(acc) > 30) { goTo(cur + Math.sign(acc)); acc = 0; }
  }, { passive: false });

  addEventListener('keydown', e => {
    if (!staged || e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = e.target.tagName, k = e.key;
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    let d = 0;
    if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !/BUTTON|^A$/.test(tag))) d = 1;
    else if (k === 'ArrowUp' || k === 'PageUp') d = -1;
    else if (k === 'Home' || k === 'End') { e.preventDefault(); goTo(k === 'Home' ? 0 : scenes.length - 1); return; }
    if (!d) return;
    e.preventDefault();
    if (performance.now() >= lockUntil) goTo(cur + d);
  });

  let ty = null;
  addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, { passive: true });
  addEventListener('touchend', e => {
    if (!staged || ty === null) return;
    const dy = ty - e.changedTouches[0].clientY;
    if (Math.abs(dy) > 50 && performance.now() >= lockUntil) goTo(cur + Math.sign(dy));
    ty = null;
  }, { passive: true });

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || !staged) return;
    const i = idx(a.getAttribute('href').slice(1));
    if (i < 0) return;
    e.preventDefault();
    focusNext = e.detail === 0; // activado con teclado: mover el foco al título de la escena
    goTo(i);
  });

  hint.addEventListener('click', e => {
    focusNext = e.detail === 0;
    goTo(cur === scenes.length - 1 ? 0 : cur + 1);
  });

  function setMode() {
    motion = !reduceMQ.matches;
    root.classList.toggle('motion', motion);
    staged = stagedMQ.matches;
    root.classList.toggle('staged', staged);
    if (staged) {
      if (io) { io.disconnect(); io = null; }
      cur = Math.max(idx(location.hash.slice(1)), 0);
      pos = cur;
      scrollTo(0, 0);
      paint(pos);
      if (!preActive) enter(cur);
    } else {
      scenes.forEach(s => { s.removeAttribute('style'); s.removeAttribute('inert'); });
      stars.alpha = 0;
      drawStars(0, 0);
      io = new IntersectionObserver(es => es.forEach(e => {
        const i = scenes.indexOf(e.target);
        vis[i] = e.isIntersecting ? 1 : 0;
        if (e.isIntersecting && !e.target.classList.contains('in')) { e.target.classList.add('in'); onScene(e.target); }
      }), { threshold: .2 });
      scenes.forEach(s => io.observe(s));
    }
  }

  /* ---------- Bucle de animación ---------- */
  const iTunnel = idx('experiencia'), iSmoke = idx('contacto');
  let lastT = 0, lastSmoke = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (document.hidden) return;
    const dt = Math.min(64, t - (lastT || t));
    lastT = t;
    if (staged) drawStars(t, pos);
    if (motion && vis[iTunnel] > 0) tunnelStep(dt);
    if (motion && vis[iSmoke] > 0 && t - lastSmoke > 66) { smokeFrame(t); lastSmoke = t; }
    rainStep(t);
    lockDraw(t);
  }

  /* ---------- Arranque ---------- */
  if (motion) $$('[data-type]').forEach(splitType);
  drawHero();
  initStars();
  for (let i = 0; i < 90; i++) tunnelStep(16); // fotograma inicial (o fijo, sin movimiento)
  smokeFrame(0);

  const pre = $('.pre');
  preActive = stagedMQ.matches && motion && !location.hash;
  if (preActive) {
    pre.classList.add('in');
    setTimeout(() => pre.classList.add('out'), 1300);
    setTimeout(() => { pre.remove(); preActive = false; if (staged) enter(cur); }, 1900);
  } else pre.remove();

  setMode();
  setHint(cur);
  stagedMQ.addEventListener('change', setMode);
  reduceMQ.addEventListener('change', setMode);
  let rz = 0;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { drawHero(); initStars(); if (staged) paint(pos); }, 150);
  });
  requestAnimationFrame(loop);
})();
