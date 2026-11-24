// Pixel office, isometric and drawn in code (no sprite assets).
// One room per table of 4, one character per terminal, a speech bubble with what each agent is doing.
const Office = (() => {
  const G = 6, TW = 20, TH = 10, WALL = 44, TOP = WALL + 6;
  const W = 128, H = TOP + G * TH + 8, SCALE = 2, SEATS = 4;
  const SPEED = 2.4; // tiles/s
  const SPAWN = { gx: 4.6, gy: 6.8 }, AISLE = 5.25;

  // seats: two on the back side facing the viewer, two on the front side facing away
  const SEAT = [
    { gx: 1.45, gy: 2.5, view: 'front' }, { gx: 1.45, gy: 3.5, view: 'front' },
    { gx: 4.55, gy: 2.5, view: 'back' }, { gx: 4.55, gy: 3.5, view: 'back' },
  ];
  const LOOKS = [
    ['#8a55b0', '#3b2416', '#f1c7a0', '#2e2a3a'], ['#3f8f4e', '#6b3e1f', '#d9a273', '#2d3340'],
    ['#d0702c', '#1c1410', '#8d5a3b', '#33302c'], ['#3f6fb0', '#c8742c', '#f5d0b0', '#2a2f3a'],
    ['#b23a48', '#2a1a10', '#b87a4b', '#2e2a3a'], ['#2f8f8f', '#8a5a2b', '#e8b48a', '#343434'],
    ['#c9a227', '#111111', '#6b4329', '#2d3340'], ['#6a5acd', '#d9b45a', '#f0c39a', '#33302c'],
  ];
  const BOOKS = ['#8c2f2f', '#2f5c8c', '#3d7a3d', '#b08a2e', '#6b3e7a', '#c4c0a8', '#5a3620'];

  let canvas, ctx, low, lc, wrap, onPick = () => {};
  let rooms = 1, dpr = 1;
  const people = new Map(); // key -> { gx, gy, room, seat, path[], look, active, status }
  let nextLook = 0;

  const iso = (r, gx, gy, z = 0) => [r * W + W / 2 + (gx - gy) * TW / 2, TOP + (gx + gy) * TH / 2 - z];
  function poly(pts, fill) {
    lc.fillStyle = fill; lc.beginPath();
    pts.forEach(([x, y], i) => (i ? lc.lineTo(x, y) : lc.moveTo(x, y)));
    lc.closePath(); lc.fill();
  }
  // box with its two visible sides: the +gy face ("left") and the +gx face ("right")
  function box(r, gx, gy, w, d, z0, h, top, left, right) {
    const P = (a, b, z) => iso(r, a, b, z), z1 = z0 + h;
    poly([P(gx, gy + d, z0), P(gx + w, gy + d, z0), P(gx + w, gy + d, z1), P(gx, gy + d, z1)], left);
    poly([P(gx + w, gy, z0), P(gx + w, gy + d, z0), P(gx + w, gy + d, z1), P(gx + w, gy, z1)], right);
    poly([P(gx, gy, z1), P(gx + w, gy, z1), P(gx + w, gy + d, z1), P(gx, gy + d, z1)], top);
  }
  const px = (x, y, w, h, c) => { lc.fillStyle = c; lc.fillRect(Math.round(x), Math.round(y), w, h); };
  function glow(x, y, rad, a) {
    const g = lc.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,196,110,${a})`); g.addColorStop(1, 'rgba(255,196,110,0)');
    lc.save(); lc.globalCompositeOperation = 'lighter'; lc.fillStyle = g;
    lc.fillRect(x - rad, y - rad, rad * 2, rad * 2); lc.restore();
  }
  // deterministic noise so books/floor don't flicker
  const rnd = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

  function mount(el, pick) {
    wrap = el; onPick = pick;
    canvas = document.createElement('canvas');
    ctx = canvas.getContext('2d');
    low = document.createElement('canvas');
    lc = low.getContext('2d');
    wrap.append(canvas);
    const hit = e => {
      const r = canvas.getBoundingClientRect();
      const mx = (e.clientX - r.left) / SCALE, my = (e.clientY - r.top) / SCALE;
      for (const [key, p] of people) {
        const [x, y] = iso(p.room, p.gx, p.gy);
        if (mx >= x - 5 && mx <= x + 5 && my >= y - 20 && my <= y + 1) return key;
      }
    };
    canvas.addEventListener('click', e => { const k = hit(e); if (k) onPick(k); });
    canvas.addEventListener('mousemove', e => { canvas.style.cursor = hit(e) ? 'pointer' : ''; });
    resize();
    requestAnimationFrame(loop);
  }

  function resize() {
    const d = window.devicePixelRatio || 1;
    if (low.width === rooms * W && d === dpr) return;
    dpr = d;
    low.width = rooms * W; low.height = H;
    canvas.width = low.width * SCALE * dpr; canvas.height = H * SCALE * dpr;
    canvas.style.width = low.width * SCALE + 'px'; canvas.style.height = H * SCALE + 'px';
  }

  // agents: [{ key, active, status: { text, wait } | null }] in seat order
  function sync(agents) {
    rooms = Math.max(1, Math.ceil(agents.length / SEATS));
    resize();
    const keep = new Set(agents.map(a => a.key));
    for (const k of people.keys()) if (!keep.has(k)) people.delete(k);
    agents.forEach((a, i) => {
      const room = Math.floor(i / SEATS), seat = SEAT[i % SEATS];
      let p = people.get(a.key);
      if (!p) { p = { ...SPAWN, room, seat: -1, path: [], look: nextLook++ % LOOKS.length }; people.set(a.key, p); }
      p.active = a.active; p.status = a.status;
      if (p.seat !== i) {
        if (p.room !== room) Object.assign(p, SPAWN, { room }); // ponytail: no walking between rooms, they just appear at the door
        p.seat = i;
        p.path = [{ gx: p.gx, gy: AISLE }, { gx: seat.gx, gy: AISLE }, { gx: seat.gx, gy: seat.gy }];
      }
    });
  }

  function showRoomOf(key) {
    const p = people.get(key);
    if (p && wrap) wrap.scrollTo({ left: p.room * W * SCALE, behavior: 'smooth' });
  }

  let last = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const p of people.values()) {
      const t = p.path[0];
      if (!t) continue;
      const dx = t.gx - p.gx, dy = t.gy - p.gy, dist = Math.hypot(dx, dy), step = SPEED * dt;
      if (dist <= step) { p.gx = t.gx; p.gy = t.gy; p.path.shift(); }
      else { p.gx += dx / dist * step; p.gy += dy / dist * step; p.dir = dx + dy > 0 ? 'front' : 'back'; }
    }
    resize();
    draw(now);
    requestAnimationFrame(loop);
  }

  /* ---------- the room ---------- */
  function drawRoom(r, now) {
    const P = (a, b, z) => iso(r, a, b, z);
    // floor slab edge + checker floor
    poly([P(0, G, 0), P(G, G, 0), P(G, G, -5), P(0, G, -5)], '#5e3a22');
    poly([P(G, 0, 0), P(G, G, 0), P(G, G, -5), P(G, 0, -5)], '#4a2c19');
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++)
      poly([P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)], (x + y) % 2 ? '#a8713f' : '#bd8550');

    // back walls
    poly([P(0, 0, 0), P(0, G, 0), P(0, G, WALL), P(0, 0, WALL)], '#2b2c4c');
    poly([P(0, 0, 0), P(G, 0, 0), P(G, 0, WALL), P(0, 0, WALL)], '#232441');
    poly([P(0, 0, 0), P(0, G, 0), P(0, G, 3), P(0, 0, 3)], '#6b4024');
    poly([P(0, 0, 0), P(G, 0, 0), P(G, 0, 3), P(0, 0, 3)], '#5a3620');
    poly([P(0, 0, WALL - 2), P(0, G, WALL - 2), P(0, G, WALL), P(0, 0, WALL)], '#3d2a26');
    poly([P(0, 0, WALL - 2), P(G, 0, WALL - 2), P(G, 0, WALL), P(0, 0, WALL)], '#33231f');

    // windows on the left wall with light falling in
    for (const [a, b] of [[0.7, 2.1], [3.9, 5.3]]) {
      poly([P(0, a, 11), P(0, b, 11), P(0, b, 33), P(0, a, 33)], '#5a3620');
      poly([P(0, a + .15, 13), P(0, b - .15, 13), P(0, b - .15, 31), P(0, a + .15, 31)], '#f6cf7e');
      for (let z = 15; z < 31; z += 3) poly([P(0, a + .15, z), P(0, b - .15, z), P(0, b - .15, z + 1), P(0, a + .15, z + 1)], '#e0a95a');
      lc.save(); lc.globalCompositeOperation = 'lighter';
      poly([P(0, a + .2, 31), P(0, b - .2, 31), P(3.4, b + 1, 0), P(3.4, a + 1, 0)], 'rgba(255,200,120,.07)');
      poly([P(1.1, a + .4, 0), P(1.1, b + .1, 0), P(3.4, b + 1, 0), P(3.4, a + 1, 0)], 'rgba(255,200,120,.16)');
      // dust motes
      for (let i = 0; i < 4; i++) {
        const f = (now / 4000 + rnd(i + a)) % 1, [x, y] = P(.8 + f * 2, a + .5 + rnd(i * 3 + a) * (b - a), 26 - f * 20);
        px(x, y, 1, 1, 'rgba(255,230,170,.7)');
      }
      lc.restore();
    }

    // bookshelves on the right wall, a chart between them
    for (const gx of [0.3, 4.3]) shelf(r, gx, 0, 1.4, 0.5, 'gy');
    poly([P(2, 0, 15), P(4, 0, 15), P(4, 0, 34), P(2, 0, 34)], '#5a3620');
    poly([P(2.1, 0, 16), P(3.9, 0, 16), P(3.9, 0, 33), P(2.1, 0, 33)], '#e9dfc4');
    [[2.35, 5, '#c0603a'], [2.65, 8, '#3f6fb0'], [2.95, 6, '#c9a227'], [3.25, 10, '#3f8f4e']].forEach(([x, h, c]) => {
      const [sx, sy] = P(x, 0, 18); px(sx, sy - h, 2, h, c);
    });
    { const [cx, cy] = P(3.6, 0, 27); lc.fillStyle = '#c0603a'; lc.beginPath(); lc.arc(cx, cy, 3, 0, 7); lc.fill(); }
    // shelf on the left wall between the windows
    shelf(r, 0, 2.35, 0.5, 1.3, 'gx');

    // plants in the corners
    plant(r, 5.5, 0.5); plant(r, 0.5, 5.5);
  }

  function shelf(r, gx, gy, w, d, face) {
    box(r, gx, gy, w, d, 0, 30, '#7a4a28', '#8a5530', '#6e4224');
    const P = (a, b, z) => iso(r, a, b, z);
    for (let z = 4; z <= 25; z += 7) {
      for (let i = 0.1; i < (face === 'gy' ? w : d) - 0.1; i += 0.16) {
        const h = 4 + Math.floor(rnd(gx * 31 + gy * 7 + i * 13 + z) * 3);
        const [x, y] = face === 'gy' ? P(gx + i, gy + d, z) : P(gx + w, gy + i, z);
        px(x, y - h, 1, h, BOOKS[Math.floor(rnd(i * 91 + z + gx) * BOOKS.length)]);
      }
    }
  }

  function plant(r, gx, gy) {
    box(r, gx - .3, gy - .3, .6, .6, 0, 6, '#9a4e2a', '#b35f33', '#8a4426');
    const [x, y] = iso(r, gx, gy, 6);
    [[0, -8, 6, '#2f5a2a'], [-3, -12, 5, '#3d7034'], [3, -13, 5, '#3d7034'], [0, -17, 5, '#4d8a3f'], [-1, -14, 3, '#5f9e4a']]
      .forEach(([ox, oy, rad, c]) => { lc.fillStyle = c; lc.beginPath(); lc.arc(x + ox, y + oy, rad, 0, 7); lc.fill(); });
  }

  /* ---------- desk, monitors, lamp ---------- */
  function drawDesk(r, now, typing) {
    box(r, 2, 2, 2, 2, 0, 9, '#c07a3e', '#94582c', '#7a4622');
    poly([iso(r, 2, 2, 9), iso(r, 4, 2, 9), iso(r, 4, 2.08, 9), iso(r, 2, 2.08, 9)], '#d68d4c');
    // monitors: back row (facing seats 0,1) show their backs, front row (seats 2,3) show screens
    for (let s = 0; s < SEATS; s++) {
      const gy = SEAT[s].gy - .35, back = s < 2, gx = back ? 2.2 : 3.3;
      box(r, gx, gy + .1, .5, .55, 9, 7, '#d8cfb4', '#bfb597', '#a69c80');
      // keyboard
      box(r, back ? 2.02 : 3.88, gy + .1, .1, .5, 9, 1, '#e6dfca', '#b3ab92', '#9c947c');
      if (!back) {
        const P = (a, b, z) => iso(r, a, b, z);
        poly([P(gx + .5, gy + .18, 10.5), P(gx + .5, gy + .58, 10.5), P(gx + .5, gy + .58, 15), P(gx + .5, gy + .18, 15)], '#14261a');
        const on = typing[s];
        for (let l = 0; l < 3; l++) {
          const [x, y] = P(gx + .5, gy + .22, 13.8 - l * 1.4);
          const len = on ? 1 + Math.floor(rnd(Math.floor(now / 180) + l * 7 + s) * 3) : 2;
          px(x, y + l * 0, len, 1, '#6cf08a');
        }
      }
    }
    // lamp in the middle
    const [lx, ly] = iso(r, 3, 3, 9);
    px(lx, ly - 7, 1, 7, '#3a2a1a');
    px(lx - 3, ly - 10, 7, 3, '#f2c14e'); px(lx - 2, ly - 11, 5, 1, '#f7d77a');
    px(lx - 2, ly - 1, 5, 1, '#3a2a1a');
    glow(lx, ly - 7, 26, .22 + .02 * Math.sin(now / 400));
  }

  /* ---------- people ---------- */
  function chair(x, y, view) {
    if (view === 'front') { px(x - 4, y - 14, 8, 9, '#33353c'); px(x - 3, y - 13, 6, 7, '#3f424a'); }
    px(x - 4, y - 6, 8, 2, '#2a2c32'); px(x - 1, y - 4, 2, 3, '#22242a'); px(x - 3, y - 1, 6, 1, '#1a1b20');
  }
  function chairBack(x, y) { px(x - 4, y - 13, 8, 8, '#33353c'); px(x - 3, y - 12, 6, 6, '#3f424a'); }

  function person(p, x, y, now) {
    const [shirt, hair, skin, pants] = LOOKS[p.look];
    const walking = p.path.length > 0, view = walking ? (p.dir || 'front') : SEAT[p.seat % SEATS].view;
    const tick = Math.floor(now / 140);
    lc.fillStyle = 'rgba(0,0,0,.28)'; lc.beginPath(); lc.ellipse(x, y, 5, 2, 0, 0, 7); lc.fill();
    let by = y; // body base
    if (walking) {
      const f = tick % 4, l = f === 1 ? 1 : 0, rr = f === 3 ? 1 : 0;
      by = y - 5 - (f % 2);
      px(x - 3, by, 3, 5 - l, pants); px(x, by, 3, 5 - rr, pants);
      px(x - 3, by + 5 - l - 1, 3, 1, '#1a1410'); px(x, by + 5 - rr - 1, 3, 1, '#1a1410');
    } else {
      if (view === 'front') chair(x, y, view);
      by = y - 5;
      if (view === 'front') px(x - 3, by, 6, 2, pants);
    }
    // torso + arms
    px(x - 4, by - 8, 8, 8, shirt);
    px(x - 4, by - 8, 8, 1, 'rgba(255,255,255,.15)');
    const typing = !walking && p.active;
    const a = typing ? tick % 2 : 0;
    if (view === 'front') {
      px(x - 5, by - 7, 1, 5 - a, shirt); px(x + 4, by - 7, 1, 4 + a, shirt);
      px(x - 5, by - 2 - a, 1, 1, skin); px(x + 4, by - 3 + a, 1, 1, skin);
    } else {
      px(x - 5, by - 7, 1, 4 + a, shirt); px(x + 4, by - 7, 1, 5 - a, shirt);
    }
    // head
    const hy = by - 14 - (typing && tick % 4 === 0 ? 1 : 0);
    px(x - 3, hy, 6, 6, skin);
    px(x - 3, hy - 1, 6, 2, hair); px(x - 4, hy, 1, 4, hair); px(x + 3, hy, 1, 4, hair);
    if (view === 'front') { px(x - 2, hy + 3, 1, 1, '#2a1a12'); px(x + 1, hy + 3, 1, 1, '#2a1a12'); }
    else px(x - 3, hy, 6, 5, hair);
    if (!walking && view === 'back') chairBack(x, y);
    p.head = [x, hy - 1];
  }

  /* ---------- speech bubbles (drawn at full resolution) ---------- */
  function bubbles() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'middle';
    const placed = [];
    const list = [...people.values()].filter(p => p.head && p.status && !p.path.length && (p.active || p.status.wait))
      .sort((a, b) => b.head[1] - a.head[1]);
    for (const p of list) {
      let text = p.status.text;
      const max = W * SCALE - 20;
      if (ctx.measureText(text).width > max - 12) {
        while (text.length > 1 && ctx.measureText(text + '…').width > max - 12) text = text.slice(0, -1);
        text += '…';
      }
      const w = Math.ceil(ctx.measureText(text).width) + 12, h = 17;
      const hx = p.head[0] * SCALE, hy = p.head[1] * SCALE;
      const roomL = p.room * W * SCALE;
      let x = Math.min(Math.max(hx - w / 2, roomL + 3), roomL + W * SCALE - w - 3), y = hy - h - 7;
      for (const q of placed) if (x < q.x + q.w && q.x < x + w && y < q.y + q.h + 2 && q.y < y + h + 2) y = q.y - h - 3;
      y = Math.max(2, y);
      placed.push({ x, y, w, h });
      const wait = p.status.wait;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 2, y + 2, w, h);
      ctx.fillStyle = wait ? '#e3a957' : '#f4f1ea'; ctx.strokeStyle = '#1a1612'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill(); ctx.stroke();
      // tail pointing at the head
      const tx = Math.min(Math.max(hx, x + 6), x + w - 6);
      ctx.beginPath(); ctx.moveTo(tx - 3, y + h - .5); ctx.lineTo(tx, y + h + 4); ctx.lineTo(tx + 3, y + h - .5); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx - 3, y + h); ctx.lineTo(tx, y + h + 4); ctx.lineTo(tx + 3, y + h); ctx.stroke();
      ctx.fillStyle = '#1a1612'; ctx.fillText(text, x + 6, y + h / 2 + .5);
    }
  }

  function draw(now) {
    lc.clearRect(0, 0, low.width, low.height);
    lc.fillStyle = '#0c0e10'; lc.fillRect(0, 0, low.width, low.height);
    for (let r = 0; r < rooms; r++) {
      drawRoom(r, now);
      const here = [...people.values()].filter(p => p.room === r).sort((a, b) => (a.gx + a.gy) - (b.gx + b.gy));
      const typing = [], seated = new Set();
      for (const p of here) if (!p.path.length) { typing[p.seat % SEATS] = p.active; seated.add(p.seat % SEATS); }
      // empty chairs
      SEAT.forEach((s, i) => {
        if (seated.has(i)) return;
        const [x, y] = iso(r, s.gx, s.gy);
        if (s.view === 'front') chair(x, y, 'front'); else { chair(x, y, 'back'); chairBack(x, y); }
      });
      const behind = p => p.gx + p.gy < 6;
      for (const p of here) if (behind(p)) person(p, ...iso(r, p.gx, p.gy).map(Math.round), now);
      drawDesk(r, now, typing);
      for (const p of here) if (!behind(p)) person(p, ...iso(r, p.gx, p.gy).map(Math.round), now);
      // warm vignette
      const [cx, cy] = iso(r, 3, 3);
      const v = lc.createRadialGradient(cx, cy, 20, cx, cy, 90);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(8,6,12,.45)');
      lc.fillStyle = v; lc.fillRect(r * W, 0, W, H);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, canvas.width, canvas.height);
    bubbles();
  }

  return { mount, sync, showRoomOf };
})();
