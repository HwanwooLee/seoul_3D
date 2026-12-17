// WebGL 이 없는 곳(Tableau Desktop 웹 칸 등)에서 deck.gl 대신 2D 캔버스로 같은 그림을 그린다.
// index.html 이 만든 deck.gl 레이어 객체의 props 를 그대로 읽어서 그린다.
function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }
  catch (e) { return false; }
}

class Flat2D {
  constructor(parent, view) {
    this.parent = parent; this.view = view; this.layers = [];
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    window.addEventListener('resize', () => this.draw());
  }
  setProps(p) { if (p.layers) { this.layers = p.layers; this.draw(); } }

  // 경위도 → 회전·기울인 평면 좌표 (정사영)
  plane(lon, lat) {
    const v = this.view, R = 111320, c = Math.cos(v.latitude * Math.PI / 180);
    const x = (lon - v.longitude) * R * c, y = (lat - v.latitude) * R;
    const b = v.bearing * Math.PI / 180;
    return [x * Math.cos(b) + y * Math.sin(b), -x * Math.sin(b) + y * Math.cos(b)];
  }
  proj(lon, lat, z = 0) {
    const [x, y] = this.plane(lon, lat), p = this.view.pitch * Math.PI / 180;
    return [this.cx + x * this.s, this.cy - (y * Math.cos(p) + z * Math.sin(p)) * this.s, y];
  }
  fit(w, h) {
    const gu = this.layers.find(l => l.id === 'gu');
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const p = this.view.pitch * Math.PI / 180;
    eachCoord(gu ? gu.props.data : null, (lon, lat) => {
      const [x, y] = this.plane(lon, lat), yy = y * Math.cos(p);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy);
    });
    if (!isFinite(x0)) { x0 = -20000; x1 = 20000; y0 = -12000; y1 = 12000; }
    const top = 150, pad = 30;   // 위: 제목·기둥 자리
    this.s = Math.min((w - 2 * pad) / (x1 - x0), (h - top - pad) / (y1 - y0));
    this.cx = w / 2 - (x0 + x1) / 2 * this.s;
    this.cy = top + (y1 * this.s);
  }

  draw() {
    const dpr = window.devicePixelRatio || 1, w = this.parent.clientWidth, h = this.parent.clientHeight;
    if (!w || !h) return;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr;
    const ctx = this.ctx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    this.fit(w, h);
    for (const l of this.layers) {
      const t = l.constructor.layerName || l.constructor.name;
      if (/Column/.test(t)) l.props.extruded ? this.prisms(l) : this.cells(l);
      else if (/GeoJson/.test(t)) this.geo(l);
      else if (/Text/.test(t)) this.text(l);
    }
  }

  cells(l) {
    const P = l.props, ctx = this.ctx, half = 120;
    const dLat = half / 111320;
    for (const d of P.data) {
      const [lon, lat] = acc(P.getPosition, d), dLon = half / (111320 * Math.cos(lat * Math.PI / 180));
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.proj(lon + a * dLon, lat + b * dLat));
      ctx.fillStyle = rgba(acc(P.getFillColor, d));
      ctx.beginPath(); q.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.fill();
    }
  }

  prisms(l) {
    const P = l.props, ctx = this.ctx;
    const r = P.radius || 125;
    const list = P.data.map(d => ({d, pos: acc(P.getPosition, d)}))
      .map(o => ({...o, depth: this.plane(o.pos[0], o.pos[1])[1]})).sort((a, b) => b.depth - a.depth);
    for (const {d, pos} of list) {
      const [lon, lat] = pos, z = acc(P.getElevation, d) || 0, col = acc(P.getFillColor, d);
      const dLat = r / Math.SQRT2 / 111320, dLon = r / Math.SQRT2 / (111320 * Math.cos(lat * Math.PI / 180));
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [lon + a * dLon, lat + b * dLat]);
      const bot = corners.map(c => this.proj(c[0], c[1], 0)), top = corners.map(c => this.proj(c[0], c[1], z));
      const faces = [0, 1, 2, 3].map(i => ({i, j: (i + 1) % 4, depth: (bot[i][2] + bot[(i + 1) % 4][2]) / 2}))
        .sort((a, b) => b.depth - a.depth);
      for (const f of faces) {
        const shade = f.i % 2 ? 0.78 : 0.9;
        ctx.fillStyle = rgba(col, shade);
        ctx.beginPath(); ctx.moveTo(...xy(bot[f.i])); ctx.lineTo(...xy(bot[f.j]));
        ctx.lineTo(...xy(top[f.j])); ctx.lineTo(...xy(top[f.i])); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = rgba(col, 1.12);
      ctx.beginPath(); top.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.fill();
    }
  }

  geo(l) {
    const P = l.props, ctx = this.ctx, feats = P.data && P.data.features ? P.data.features : (P.data || []);
    for (const f of feats) {
      const g = f.geometry; if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      ctx.beginPath();
      for (const poly of polys) for (const ring of poly)
        ring.forEach(([lon, lat], i) => { const [x, y] = this.proj(lon, lat); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      if (P.filled) { ctx.fillStyle = rgba(acc(P.getFillColor, f)); ctx.fill(); }
      if (P.stroked !== false) {
        ctx.strokeStyle = rgba(acc(P.getLineColor, f)); ctx.lineWidth = P.lineWidthMinPixels || 1; ctx.stroke();
      }
    }
  }

  text(l) {
    const P = l.props, ctx = this.ctx;
    for (const d of P.data) {
      const pos = acc(P.getPosition, d), [x0, y0] = this.proj(pos[0], pos[1], pos[2] || 0);
      const off = acc(P.getPixelOffset, d) || [0, 0], x = x0 + off[0], y = y0 + off[1];
      const size = acc(P.getSize, d) || 12, txt = acc(P.getText, d);
      ctx.font = `${P.fontWeight || 400} ${size}px ${P.fontFamily || 'sans-serif'}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (P.background) {
        const [px, py] = P.backgroundPadding || [2, 2], tw = ctx.measureText(txt).width;
        ctx.fillStyle = rgba(acc(P.getBackgroundColor, d) || [255, 255, 255, 220]);
        ctx.fillRect(x - tw / 2 - px, y - size / 2 - py, tw + 2 * px, size + 2 * py);
        const bw = acc(P.getBorderWidth, d);
        if (bw) { ctx.strokeStyle = rgba(acc(P.getBorderColor, d)); ctx.lineWidth = bw;
          ctx.strokeRect(x - tw / 2 - px, y - size / 2 - py, tw + 2 * px, size + 2 * py); }
      }
      ctx.fillStyle = rgba(acc(P.getColor, d) || [0, 0, 0]); ctx.fillText(txt, x, y);
    }
  }
}

function acc(a, d) { return typeof a === 'function' ? a(d) : a; }
function xy(p) { return [p[0], p[1]]; }
function rgba(c, k = 1) {
  if (!c) return 'rgba(0,0,0,0)';
  const f = v => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgba(${f(c[0])},${f(c[1])},${f(c[2])},${(c[3] ?? 255) / 255})`;
}
function eachCoord(fc, fn) {
  if (!fc || !fc.features) return;
  for (const f of fc.features) {
    const g = f.geometry; if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) for (const ring of poly) for (const [lon, lat] of ring) fn(lon, lat);
  }
}
