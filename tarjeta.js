/* Tarjetas de entrenador: se dibujan en un canvas con la foto y el fondo de
   entrenadores.json y los Pokémon del equipo entregado (o del draft si aún no hay equipo). */
const Tarjeta = (() => {
  const W = 1760, H = 880;
  const idOf = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '');
  const json = u => fetch(u, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  let base = null, datos = null, reglas = null, fuentes = null;
  const imgs = new Map();
  const img = src => {
    if (!imgs.has(src)) imgs.set(src, new Promise((ok, ko) => {
      const i = new Image();
      i.decoding = 'async';
      i.onload = () => ok(i);
      i.onerror = () => { imgs.delete(src); ko(new Error('No se puede cargar ' + src)); };
      i.src = src;
    }));
    return imgs.get(src);
  };
  const cargarFuentes = () => fuentes || (fuentes = Promise.all([
    new FontFace('UebTitulo', 'url(tarjeta-titulo.woff) format("woff")').load(),
    new FontFace('UebTexto', 'url(tarjeta-texto.woff) format("woff")', {weight: '700'}).load(),
  ]).then(fs => fs.forEach(f => document.fonts.add(f))));
  const cargarBase = () => base || (base = Promise.all([json('entrenadores.json'), json('tarjetas-datos.json'), json('datos.json')])
    .then(([cfg, td, D]) => {
      datos = D;
      const sp = {};
      for (const k of Object.keys(D.sp)) sp[idOf(k)] = k;
      const megas = [];
      for (const [piedra, l] of Object.entries(td.megas)) for (const [especie, id, suf] of l) megas.push({piedra: idOf(piedra), especie, id, suf: suf || ''});
      return {cfg, td, sp, megas};
    }).catch(e => { base = null; throw e; }));
  const cargarReglas = () => reglas || (reglas = json('validacion.json').then(v => v.rosters || {}).catch(e => { reglas = null; throw e; }));

  // Nombre en castellano de una especie (con su forma) y nombre de la especie sola
  function nombres(b, especie) {
    const k = b.sp[idOf(especie)] || especie;
    const solo = b.td.especies[k] || k.split('-')[0];
    return {k, nombre: b.td.nombres[k] || solo, solo};
  }
  function monDeSet(b, s) {
    const n = nombres(b, s.species);
    let mega = b.megas.find(m => s.item && m.piedra === idOf(s.item) && idOf(m.especie) === idOf(n.k));
    const forzada = /-mega(-[xy])?$/i.exec(s.species);
    if (!mega && forzada) {
      const raiz = idOf(s.species.slice(0, forzada.index)), suf = forzada[1] ? ' ' + forzada[1].slice(1).toUpperCase() : '';
      mega = b.megas.find(m => idOf(m.especie).startsWith(raiz) && m.suf === suf);
    }
    if (mega) return {nombre: 'M-' + nombres(b, mega.especie).solo + mega.suf, src: `img/p/${s.shiny ? 's' : 'n'}${mega.id}.webp`};
    const keys = datos.sp[n.k] && datos.sp[n.k][3];
    let src = '';
    if (keys) {
      const f = s.gender === 'F';
      src = 'img/p/' + ((s.shiny && f && keys.sf) || (s.shiny && keys.s) || (f && keys.f) || keys.n) + '.webp';
    }
    return {nombre: n.nombre, src};
  }
  function monDeDraft(b, etiqueta) {
    const m = /^Mega (.+?)( [XY])?$/.exec(etiqueta);
    if (m) {
      const mega = b.megas.find(x => idOf(x.especie).startsWith(idOf(m[1])) && x.suf === (m[2] || ''));
      if (mega) return {nombre: 'M-' + nombres(b, mega.especie).solo + mega.suf, src: `img/p/n${mega.id}.webp`};
    }
    return monDeSet(b, {species: etiqueta, item: '', gender: '', shiny: false});
  }

  /* ---------- Dibujo (mismo diseño que el generador de tarjetas) ---------- */
  function cover(x, im, dx, dy, dw, dh, z = 1, px = 0, py = 0) {
    const w = im.naturalWidth, h = im.naturalHeight;
    const s = Math.max(dw / w, dh / h) * z, sx = w * s - dw, sy = h * s - dh;
    x.drawImage(im, dx - sx / 2 + px * sx / 2, dy - sy / 2 + py * sy / 2, w * s, h * s);
  }
  function contain(x, im, cx, cy, size) {
    const w = im.naturalWidth, h = im.naturalHeight, s = size / Math.max(w, h);
    x.drawImage(im, cx - w * s / 2, cy - h * s / 2, w * s, h * s);
  }
  function pill(x, px, py, w, h) {
    const r = h / 2;
    x.beginPath();
    x.moveTo(px + r, py); x.lineTo(px + w - r, py); x.arc(px + w - r, py + r, r, -Math.PI / 2, Math.PI / 2);
    x.lineTo(px + r, py + h); x.arc(px + r, py + r, r, Math.PI / 2, Math.PI * 1.5); x.closePath();
  }
  const rgba = (c, a) => `rgba(${c.map(Math.round).join(',')},${a})`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const fit = (x, txt, font, size, max) => { x.font = font(size); const w = x.measureText(txt).width; return w > max ? Math.floor(size * max / w) : size; };

  // Etiqueta del Pokémon: si el nombre es largo, en dos líneas antes que en letra diminuta
  function etiqueta(x, txt, cx, ly, lw, lab) {
    const font = s => `700 ${s}px UebTexto, Inter, system-ui, sans-serif`;
    const max = lw - 26;
    let size = fit(x, txt, font, 28, max), lines = [txt];
    const palabras = txt.split(' ');
    if (size < 21 && palabras.length > 1) {
      let best = null;
      for (let i = 1; i < palabras.length; i++) {
        const l = [palabras.slice(0, i).join(' '), palabras.slice(i).join(' ')];
        const s = Math.min(...l.map(t => fit(x, t, font, 24, max)));
        if (!best || s > best.s) best = {s, l};
      }
      if (best.s > size) { size = best.s; lines = best.l; }
    }
    const lh = Math.round(size * 1.12), h = lines.length > 1 ? Math.max(lab, lines.length * lh + 14) : lab;
    const top = lines.length > 1 ? ly - (h - lab) / 2 - 4 : ly;
    x.fillStyle = 'rgba(255,255,255,.94)';
    pill(x, cx - lw / 2, top, lw, h);
    x.fill();
    x.fillStyle = '#161a1f';
    x.font = font(size);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    lines.forEach((t, i) => x.fillText(t, cx, top + h / 2 + 1 + (i - (lines.length - 1) / 2) * lh));
  }

  function pintar(cv, nombre, e, aro, fillA, fondo, foto, mons) {
    const x = cv.getContext('2d');
    cv.width = W; cv.height = H;
    x.fillStyle = '#16191d';
    x.fillRect(0, 0, W, H);
    if (fondo) cover(x, fondo, 0, 0, W, H);
    x.fillStyle = `rgba(0,0,0,${e.oscurecer == null ? 0.15 : e.oscurecer})`;
    x.fillRect(0, 0, W, H);

    // Foto
    const fcx = 1440, fcy = H / 2 + 8, fr = 330;
    x.save();
    x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 40;
    x.fillStyle = '#fff';
    x.beginPath(); x.arc(fcx, fcy, fr + 16, 0, Math.PI * 2); x.fill();
    x.restore();
    if (foto) {
      x.save();
      x.beginPath(); x.arc(fcx, fcy, fr, 0, Math.PI * 2); x.clip();
      cover(x, foto, fcx - fr, fcy - fr, fr * 2, fr * 2, e.zoom || 1, e.x || 0, e.y || 0);
      x.restore();
    }

    // Nombre del entrenador
    const right = fcx - fr - 16;
    const tf = s => `${s}px UebTitulo, "Lilita One", Impact, sans-serif`;
    const ts = fit(x, nombre, tf, 104, right - 72 - 64);
    x.font = tf(ts);
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.lineJoin = 'round'; x.lineWidth = 14; x.strokeStyle = 'rgba(10,12,16,.88)';
    x.strokeText(nombre, 64, 128);
    x.fillStyle = '#fff';
    x.fillText(nombre, 64, 128);

    // Pokémon
    const n = mons.length;
    if (!n) return;
    const cols = n <= 3 ? n : n <= 6 ? 3 : n <= 8 ? 4 : 5, rows = Math.ceil(n / cols);
    const x0 = 56, x1 = 1120, y0 = 176, y1 = H - 34;
    const cw = (x1 - x0) / cols, ch = (y1 - y0) / rows, lab = 46;
    const r = Math.min(cw * 0.4, (ch - lab - 26) / 2, 128);
    const col = [22, 25, 29], hi = mix(col, [70, 76, 84], 0.5), lo = col;
    mons.forEach((m, i) => {
      const row = Math.floor(i / cols), c = i % cols;
      const enFila = row === rows - 1 ? n - cols * (rows - 1) : cols;
      const off = (cols - enFila) * cw / 2;
      const cx = x0 + off + cw * (c + 0.5), cy = y0 + ch * row + (ch - lab - 14) / 2;
      const g = x.createRadialGradient(cx, cy - r * 0.35, r * 0.1, cx, cy, r);
      g.addColorStop(0, rgba(hi, fillA));
      g.addColorStop(1, rgba(lo, fillA));
      x.fillStyle = g;
      x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
      x.lineWidth = 6; x.strokeStyle = aro;
      x.stroke();
      if (m.im) {
        x.save();
        x.shadowColor = 'rgba(255,255,255,.3)'; x.shadowBlur = 16; x.shadowOffsetY = 0;
        contain(x, m.im, cx, cy, r * 1.95);
        x.restore();
      }
      etiqueta(x, m.nombre, cx, cy + r + 14, Math.min(cw - 16, 300), lab);
    });
  }

  // Pokémon de la tarjeta: los del equipo si se pasa su texto; si no, los del draft
  async function pokemon(jugador, sets) {
    const b = await cargarBase();
    if (sets && sets.length) return sets.slice(0, 12).map(s => monDeSet(b, s));
    const rosters = await cargarReglas();
    return (rosters[jugador] || []).map(l => monDeDraft(b, l));
  }

  async function dibujar(cv, jugador, sets) {
    const [b] = await Promise.all([cargarBase(), cargarFuentes().catch(() => null)]);
    const e = b.cfg.entrenadores[jugador];
    if (!e) throw new Error('Sin foto ni fondo para ' + jugador);
    const mons = await pokemon(jugador, sets);
    const [fondo, foto] = await Promise.all([img(e.fondo).catch(() => null), img(e.foto).catch(() => null)]);
    await Promise.all(mons.map(async m => { m.im = m.src ? await img(m.src).catch(() => null) : null; }));
    pintar(cv, jugador, e, e.aro || b.cfg.aro || '#ffffff', b.cfg.opacidad_circulos == null ? 0.85 : b.cfg.opacidad_circulos, fondo, foto, mons);
    return cv;
  }

  async function tiene(jugador) {
    try { return !!(await cargarBase()).cfg.entrenadores[jugador]; } catch (e) { return false; }
  }

  return {dibujar, tiene, W, H};
})();
