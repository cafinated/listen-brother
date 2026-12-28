// Draws the pictures of a lesson from Claude's data. Everything Claude sends is put in as text, never as HTML.
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs, parent, text) => { const e = document.createElementNS(SVG, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; parent?.append(e); return e };
const box = (cls, parent, at) => { const e = el('div', null, parent); e.className = cls; if (at != null) e.dataset.at = at; return e };
const line = (cls, text, parent) => { if (text) el('div', text, parent).className = cls };

function icon(name, parent) {
  const s = svgEl('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, parent);
  for (const [tag, attrs] of Object.hasOwn(ICONS, name) ? ICONS[name] : ICONS.lightbulb) svgEl(tag, attrs, s);
}

const KINDS = {
  steps(v, root) {
    v.items.forEach((x, i) => {
      if (i) box('arrow', root, x.at).textContent = '→';
      const b = box('part', root, x.at); line('num', String(i + 1), b); line('head', x.title, b); line('text', x.text, b);
    });
    if (v.loop) { const last = v.items.at(-1); box('loop', root, last.at).textContent = '↺ and back to ' + v.items[0].title }
  },
  cards(v, root) { v.items.forEach(x => { const b = box('part', root, x.at); icon(x.icon, b); line('head', x.title, b); line('text', x.text, b); line('eg', x.example, b) }) },
  quad(v, root) {
    line('axis top', v.y?.[1] && '↑ ' + v.y[1], root); const g = box('grid', root);
    v.items.slice(0, 4).forEach(x => { const b = box('part', g, x.at); line('head', x.title, b); line('text', x.text, b) });
    const foot = box('axis foot', root); el('span', v.x?.[0] ? '← ' + v.x[0] : '', foot); el('span', v.y?.[0] ? '↓ ' + v.y[0] : '', foot); el('span', v.x?.[1] ? v.x[1] + ' →' : '', foot);
  },
  table(v, root) {
    const t = el('table', null, root), row = (cells, tag, parent) => { const r = el('tr', null, parent); cells.forEach(c => el(tag, String(c), r)); return r };
    row(v.columns, 'th', t);
    v.rows.forEach(x => { const r = row(x.cells, 'td', t); r.dataset.at = x.at; if (x.best) r.className = 'best' });
  },
  bars(v, root) {
    const most = Math.max(...v.items.map(x => Math.abs(x.value))) || 1;
    v.items.forEach(x => {
      const r = box('bar', root, x.at); line('lab', x.label, r); const track = box('track', r), b = box(x.value < 0 ? 'fillbar neg' : 'fillbar', track); b.style.width = Math.abs(x.value) / most * 100 + '%';
      line('val', x.value.toLocaleString('en') + (v.unit ? (/^\w/.test(v.unit) ? ' ' : '') + v.unit : ''), r);
    });
  },
  line(v, root) {
    const all = v.series.flatMap(s => s.points), xs = ticks(all.map(p => p[0])), ys = ticks([0, ...all.map(p => p[1])]);
    const X = n => 110 + (n - xs[0]) / (xs.at(-1) - xs[0]) * 640, Y = n => 400 - (n - ys[0]) / (ys.at(-1) - ys[0]) * 340;
    const s = svgEl('svg', { viewBox: '0 0 960 480' }, root), num = (n, group) => n.toLocaleString('en', { maximumFractionDigits: 6, useGrouping: group });
    ys.forEach(n => { svgEl('line', { class: 'line faint grid', x1: 110, x2: 750, y1: Y(n), y2: Y(n) }, s); svgEl('text', { class: 't muted', x: 98, y: Y(n) + 8, 'text-anchor': 'end' }, s, num(n, true)) });
    xs.forEach(n => svgEl('text', { class: 't muted', x: X(n), y: 432, 'text-anchor': 'middle' }, s, num(n, Math.abs(n) >= 1e4)));   // no comma in years
    svgEl('text', { class: 't muted', x: 110, y: 34 }, s, v.y); svgEl('text', { class: 't muted', x: 430, y: 470, 'text-anchor': 'middle' }, s, v.x);
    let used = [];
    v.series.forEach((q, i) => {
      const tone = ['hot', 'cool', 'sun', ''][i % 4], g = svgEl('g', { 'data-at': q.at }, s), pts = q.points, end = pts.at(-1);
      svgEl('polyline', { class: 'line ' + tone, points: pts.map(p => X(p[0]) + ',' + Y(p[1])).join(' ') }, g);
      if (pts.length < 12) pts.forEach(p => svgEl('circle', { class: 'fill ' + tone, cx: X(p[0]), cy: Y(p[1]), r: 6 }, g));
      let y = Y(end[1]) + 8; while (used.some(u => Math.abs(u - y) < 30)) y += 10; used.push(y);
      svgEl('text', { class: 't ' + tone, x: X(end[0]) + 14, y }, g, q.name);
    });
  },
  // Claude's own drawings: keep only plain drawing elements and attributes.
  svg(v, root) {
    const d = new DOMParser().parseFromString(String(v.svg).replace(/^\s*<svg(?![^>]*xmlns)/, "<svg xmlns='" + SVG + "'"), 'image/svg+xml').documentElement;
    if (d.localName !== 'svg') throw new Error('Not a drawing');
    for (const e of [d, ...d.querySelectorAll('*')]) {
      if (!/^(svg|g|path|line|rect|circle|ellipse|polyline|polygon|text|tspan)$/.test(e.localName)) { e.remove(); continue }
      for (const a of [...e.attributes]) if (/^on|^id$|href|style/i.test(a.name) || /url\(/i.test(a.value)) e.removeAttribute(a.name);
    }
    d.removeAttribute('width'); d.removeAttribute('height'); root.append(document.importNode(d, true));
  },
  page(v, root, docs) {
    const doc = docs[(v.doc || 1) - 1], m = el('img', null, root), [a, z] = cropRange(v.top, v.bottom); m.alt = v.alt || '';
    if (!doc || !(v.page >= 1 && v.page <= doc.pages)) throw new Error('No such page');
    call('page', { doc: doc.id, i: v.page - 1 }).then(async b => {
      const full = new Image(); full.src = 'data:image/jpeg;base64,' + b; await full.decode();
      const c = el('canvas'), h = full.height; c.width = full.width; c.height = Math.round(h * (z - a));
      c.getContext('2d').drawImage(full, 0, -Math.round(h * a)); m.src = c.toDataURL('image/jpeg', .9);
    }).catch(() => m.remove());
  },
};

/// One picture. If Claude's data can't be drawn, the scene title fills the screen instead of a gap.
function picture(scene, docs) {
  const v = scene.visual || {}, root = document.createElement('div');
  root.className = 'vis ' + v.kind; root.setAttribute('role', 'group'); root.setAttribute('aria-label', v.alt || scene.title || '');
  try { KINDS[v.kind](v, root, docs) } catch { root.className = 'vis plain'; root.replaceChildren(); line('head', scene.title, root) }
  root.style.setProperty('--n', v.items?.length || 1);
  root.querySelectorAll('[data-at]').forEach(e => e.dataset.at = Math.max(0, Math.min(+e.dataset.at || 0, (scene.beats?.length || 1) - 1)));
  return root;
}
