'use strict';
// ============================================================
//  월드: 맵 생성, 타일 렌더링, 충돌, 시야, 경로(플로우필드)
// ============================================================
// 타일: 0 바닥, 1 벽, 2 장애물(나무/기둥), 3 액체(물/구덩이/용암: 이동 불가, 탄 통과)

function generateMap() {
  const T = new Uint8Array(MAP_W * MAP_H).fill(1);
  const rooms = [];
  const carve = (x, y, w, h) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++)
      if (i > 0 && j > 0 && i < MAP_W - 1 && j < MAP_H - 1) T[j * MAP_W + i] = 0;
  };
  const overlaps = r => rooms.some(o => r.x - 2 < o.x + o.w && r.x + r.w + 2 > o.x && r.y - 2 < o.y + o.h && r.y + r.h + 2 > o.y);

  const spawn = { w: 9, h: 8, kind: 'spawn' };
  spawn.x = randi(2, 4); spawn.y = randi(3, MAP_H - spawn.h - 3);
  rooms.push(spawn);
  const boss = { w: 15, h: 12, kind: 'boss' };
  boss.x = MAP_W - boss.w - randi(2, 3); boss.y = randi(2, MAP_H - boss.h - 2);
  rooms.push(boss);
  for (let i = 0; i < 400 && rooms.length < 13; i++) {
    const r = { w: randi(6, 11), h: randi(5, 9), kind: 'normal' };
    r.x = randi(2, MAP_W - r.w - 2); r.y = randi(2, MAP_H - r.h - 2);
    if (!overlaps(r)) rooms.push(r);
  }
  rooms.forEach(r => carve(r.x, r.y, r.w, r.h));

  const center = r => ({ x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) });
  const corridor = (a, b) => {
    const horizFirst = Math.random() < 0.5;
    const hline = (x0, x1, y) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) carve(x, y, 1, 2); };
    const vline = (y0, y1, x) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) carve(x, y, 2, 1); };
    if (horizFirst) { hline(a.x, b.x + 1, a.y); vline(a.y, b.y, b.x); }
    else { vline(a.y, b.y + 1, a.x); hline(a.x, b.x, b.y); }
  };
  // 최소 신장 트리로 방 연결
  const connected = [0], rest = rooms.map((_, i) => i).slice(1);
  while (rest.length) {
    let best = null;
    for (const ci of connected) for (const ri of rest) {
      const a = center(rooms[ci]), b = center(rooms[ri]);
      const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      if (!best || d < best.d) best = { ci, ri, d };
    }
    corridor(center(rooms[best.ci]), center(rooms[best.ri]));
    connected.push(best.ri);
    rest.splice(rest.indexOf(best.ri), 1);
  }
  // 순환 통로 몇 개 추가
  for (let k = 0; k < 3; k++) {
    const a = pick(rooms), b = pick(rooms);
    if (a !== b) corridor(center(a), center(b));
  }

  const floodCount = () => {
    const c = center(spawn), seen = new Uint8Array(MAP_W * MAP_H), q = [c.y * MAP_W + c.x];
    seen[q[0]] = 1; let n = 0;
    while (q.length) {
      const i = q.pop(); n++;
      const x = i % MAP_W, y = (i / MAP_W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (y + dy) * MAP_W + x + dx;
        if (!seen[j] && T[j] === 0) { seen[j] = 1; q.push(j); }
      }
    }
    return n;
  };
  const floorTotal = () => T.reduce((a, v) => a + (v === 0 ? 1 : 0), 0);
  const tryPlace = cells => {
    const prev = cells.map(([x, y]) => T[y * MAP_W + x]);
    if (prev.some(v => v !== 0)) return;
    const before = floorTotal();
    cells.forEach(([x, y, t]) => (T[y * MAP_W + x] = t));
    if (floodCount() !== before - cells.length) cells.forEach(([x, y], i) => (T[y * MAP_W + x] = prev[i]));
  };
  // 방 안 장애물/액체
  for (const r of rooms) {
    if (r.kind === 'spawn') continue;
    if (r.kind === 'boss') {
      const px = [r.x + 3, r.x + r.w - 4], py = [r.y + 3, r.y + r.h - 4];
      for (const x of px) for (const y of py) tryPlace([[x, y, 2]]);
      continue;
    }
    if (r.w >= 8 && r.h >= 6 && Math.random() < 0.55) {
      const lw = randi(2, 3), lh = randi(2, 3);
      const lx = randi(r.x + 2, r.x + r.w - lw - 2), ly = randi(r.y + 2, r.y + r.h - lh - 2);
      const cells = [];
      for (let y = ly; y < ly + lh; y++) for (let x = lx; x < lx + lw; x++) cells.push([x, y, 3]);
      tryPlace(cells);
    }
    const n = randi(0, 3);
    for (let k = 0; k < n; k++) tryPlace([[randi(r.x + 1, r.x + r.w - 2), randi(r.y + 1, r.y + r.h - 2), 2]]);
  }
  return { T, rooms, spawn, boss };
}

function tileAt(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 1;
  return G.map.T[ty * MAP_W + tx];
}
const tileAtPx = (x, y) => tileAt(Math.floor(x / TILE), Math.floor(y / TILE));
const blocksShot = t => t === 1 || t === 2 || (t === 4 && !!G.raid);   // 4 = 막힌 입구. 혼자 하기에서는 장벽 물체가 대신 막음

function blockedAt(x, y, r) {
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (tileAt(tx, ty) !== 0) return true;
  return false;
}
function moveEntity(e, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 3));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (!blockedAt(e.x + sx, e.y, e.r)) e.x += sx;
    if (!blockedAt(e.x, e.y + sy, e.r)) e.y += sy;
  }
  for (const o of G.objects) {
    if (!o.solid || o.dead) continue;
    const d = Math.hypot(e.x - o.x, e.y - o.y), m = e.r + o.r;
    if (d < m && d > 0.01) {
      const push = m - d, nx = (e.x - o.x) / d, ny = (e.y - o.y) / d;
      if (!blockedAt(e.x + nx * push, e.y, e.r)) e.x += nx * push;
      if (!blockedAt(e.x, e.y + ny * push, e.r)) e.y += ny * push;
    }
  }
}
function lineOfSight(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 10);
  for (let i = 1; i < n; i++) {
    if (blocksShot(tileAtPx(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n))) return false;
  }
  return true;
}

// 플레이어 위치 기준 BFS 거리장 → 적 추적용
function computeFlow(px, py) {
  const T = G.map.T, N = MAP_W * MAP_H;
  if (!G.flow) { G.flow = new Int16Array(N); G.flowQ = new Int32Array(N); }
  const f = G.flow, q = G.flowQ;
  f.fill(-1);
  const s = Math.floor(py / TILE) * MAP_W + Math.floor(px / TILE);
  if (s < 0 || s >= N) return;
  let h = 0, t = 0;
  f[s] = 0; q[t++] = s;
  while (h < t) {
    const c = q[h++], cx = c % MAP_W;
    const nb = [cx < MAP_W - 1 ? c + 1 : -1, cx > 0 ? c - 1 : -1, c + MAP_W, c - MAP_W];
    for (const j of nb) {
      if (j < 0 || j >= N || f[j] !== -1 || T[j] !== 0) continue;
      f[j] = f[c] + 1; q[t++] = j;
    }
  }
}
function flowDir(e) {
  if (!G.flow) return null;
  const f = G.flow, tx = Math.floor(e.x / TILE), ty = Math.floor(e.y / TILE);
  const at = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) ? -1 : f[y * MAP_W + x];
  let best = at(tx, ty);
  if (best < 0) best = 9999;
  let bx = 0, by = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const v = at(tx + dx, ty + dy);
    if (v < 0) continue;
    if (dx && dy && (at(tx + dx, ty) < 0 || at(tx, ty + dy) < 0)) continue;
    if (v < best) { best = v; bx = dx; by = dy; }
  }
  if (!bx && !by) return null;
  const gx = (tx + bx) * TILE + TILE / 2 - e.x, gy = (ty + by) * TILE + TILE / 2 - e.y;
  const l = Math.hypot(gx, gy) || 1;
  return { x: gx / l, y: gy / l };
}

// ---------------- 타일 렌더링 ----------------
// 16x16칸 구역 단위로, 화면에 보일 때 그려 두고 오래 안 쓴 구역은 버림(큰 맵도 메모리 일정)
const CHUNK = 16, CHUNK_KEEP = 14;
const TORCH_EVERY = COL_EVERY * 2;
const FACE_NONE = 0, FACE_SHORT = 1, FACE_LOWER = 2, FACE_UPPER = 3;
function renderTiles(map, th, seed) {
  const w = MAP_W, h = MAP_H, T = map.T, set = getTileSet(th);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 1 : T[y * w + x];
  // 벽 정면: 남쪽이 트인 벽. 뒤로 벽이 한 칸 더 있으면 두 칸 높이
  const face = (x, y) => at(x, y) !== 1 ? FACE_NONE : at(x, y + 1) !== 1 ? (at(x, y - 1) === 1 ? FACE_LOWER : FACE_SHORT) : y + 2 < h && at(x, y + 2) !== 1 ? FACE_UPPER : FACE_NONE;
  const tiles = { w, h, at, face, th, set, seed, cache: new Map(), torches: [], obstacles: [] };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) {
    const t = at(x, y);
    if (t === 2) tiles.obstacles.push({ x: x * TILE + TILE / 2, y: (y + 1) * TILE - 4, img: set.obstacle[Math.floor(hash2(x, y, seed) * set.obstacle.length)] });
    else if (t === 1 && x % TORCH_EVERY === 0 && at(x, y + 1) === 0 && face(x - 1, y) !== FACE_NONE && face(x - 1, y) !== FACE_UPPER) addTorch(tiles, x, y);
  }
  return tiles;
}
function addTorch(tiles, x, y) {
  const tall = tiles.face(x, y) === FACE_LOWER && tiles.face(x - 1, y) === FACE_LOWER;
  tiles.torches.push({ x: x * TILE, y: y * TILE + (tall ? 0 : 18) });
}
function drawFloorTile(g, tl, x, y, X, Y) {
  const { at, set, seed } = tl, t = at(x, y);
  if (t === 3) {
    g.drawImage(set.liquid, X, Y, TPX, TPX, X, Y, TPX, TPX);
    if (at(x, y - 1) !== 3) { g.drawImage(set.face, X, FACE_H - 18, TPX, 18, X, Y, TPX, 18); g.fillStyle = 'rgba(2,3,10,0.45)'; g.fillRect(X, Y + 4, TPX, 14); g.fillStyle = 'rgba(2,3,10,0.4)'; g.fillRect(X, Y + 18, TPX, 8); }
    if (at(x - 1, y) !== 3) { g.fillStyle = 'rgba(2,3,10,0.55)'; g.fillRect(X, Y, 6, TPX); }
    if (at(x + 1, y) !== 3) { g.fillStyle = 'rgba(2,3,10,0.4)'; g.fillRect(X + TPX - 4, Y, 4, TPX); }
    return;
  }
  const wallN = at(x, y - 1) === 1, wallW = at(x - 1, y) === 1, wallE = at(x + 1, y) === 1;
  for (let k = 0; k < 5; k++) {   // 벽 옆 그늘
    g.fillStyle = 'rgba(2,3,10,0.13)';
    if (wallN) g.fillRect(X, Y, TPX, 8 + k * 8);
    if (wallW) g.fillRect(X, Y, 3 + k * 4, TPX);
    if (wallE) g.fillRect(X + TPX - 2 - k * 3, Y, 2 + k * 3, TPX);
  }
  const near = wallN || wallW || wallE || at(x, y + 1) === 1, props = PROPS[tl.th.ground];
  if (t === 0 && hash2(x, y, seed + 1) < (near ? 0.17 : 0.02)) g.drawImage(set.prop[props[Math.floor(hash2(x, y, seed + 2) * props.length)]], X, Y);
}
function drawWallTile(g, tl, x, y, X, Y) {
  const { at, set, face } = tl, f = face(x, y);
  g.drawImage(set.top, X, Y, TPX, TPX, X, Y, TPX, TPX);
  const line = (a, b, w, h) => { g.fillStyle = tl.th.rim; g.fillRect(X + a, Y + b, w, h); };
  if (at(x, y - 1) !== 1) line(0, 0, TPX, 3);
  if (at(x - 1, y) !== 1) line(0, 0, 3, TPX);
  if (at(x + 1, y) !== 1) line(TPX - 3, 0, 3, TPX);
  if (f === FACE_UPPER) g.drawImage(set.face, X, 0, TPX, TPX - 14, X, Y + 14, TPX, TPX - 14);
  else if (f === FACE_LOWER) g.drawImage(set.face, X, TPX - 14, TPX, TPX, X, Y, TPX, TPX);
  else if (f === FACE_SHORT) { g.drawImage(set.face, X, FACE_H - FACE_LOW, TPX, FACE_LOW, X, Y + TPX - FACE_LOW, TPX, FACE_LOW); line(0, TPX - FACE_LOW - 2, TPX, 3); }
}
// 벽 정면 장식: 기둥(칸 경계마다), 벽감·깃발(기둥 사이), 덩굴. (x, y) = 벽 아래 칸
function drawWallDecor(g, tl, x, y, X, Y) {
  const { set, seed, th } = tl, tall = i => tl.face(i, y) === FACE_LOWER, top = Y - TPX + 14, r = hash2(x, y, seed + 3);
  if (!tall(x)) return;
  if (x % COL_EVERY === 1 && tall(x - 1) && tall(x + 1)) {
    if (set.banner && r < 0.4) g.drawImage(set.banner, X + (TPX - set.banner.width) / 2, top + 16);
    else if (set.niche.length && r < 0.8) g.drawImage(set.niche[Math.floor(hash2(x, y, seed + 4) * set.niche.length)], X + (TPX - NICHE_W) / 2, Y + TPX - NICHE_H);
  }
  if (th.columns && x % COL_EVERY === 0 && tall(x - 1)) g.drawImage(set.column, X - 24, top);
  if (hash2(x, y, seed + 5) < th.vineRate && tall(x + 1)) g.drawImage(set.vine[Math.floor(hash2(x, y, seed + 6) * set.vine.length)], X, top);
}
function renderChunk(tl, i, j) {
  const [c, g] = makeCanvas(CHUNK * TPX, CHUNK * TPX), x0 = i * CHUNK, y0 = j * CHUNK;
  g.drawImage(tl.set.floor, 0, 0);
  const each = (m, fn) => { for (let y = -m; y < CHUNK + m; y++) for (let x = -m; x < CHUNK + m; x++) if (x0 + x >= 0 && y0 + y >= 0 && x0 + x < tl.w && y0 + y < tl.h) fn(x0 + x, y0 + y, x * TPX, y * TPX); };
  each(0, (x, y, X, Y) => (tl.at(x, y) === 1 ? drawWallTile : drawFloorTile)(g, tl, x, y, X, Y));
  each(2, (x, y, X, Y) => drawWallDecor(g, tl, x, y, X, Y));   // 옆 구역에서 넘어온 장식까지
  return c;
}
function drawTileLayer(ctx, tl, cx, cy) {
  const cs = CHUNK * TILE, x1 = Math.min(Math.ceil(tl.w / CHUNK), Math.ceil((cx + VIEW_W) / cs)), y1 = Math.min(Math.ceil(tl.h / CHUNK), Math.ceil((cy + VIEW_H) / cs));
  for (let j = Math.max(0, Math.floor(cy / cs)); j < y1; j++) for (let i = Math.max(0, Math.floor(cx / cs)); i < x1; i++) {
    const key = j * 1000 + i, c = tl.cache.get(key) || renderChunk(tl, i, j);
    tl.cache.delete(key); tl.cache.set(key, c);   // 최근에 쓴 순서 유지
    ctx.drawImage(c, i * cs, j * cs, cs, cs);
  }
  for (const key of tl.cache.keys()) { if (tl.cache.size <= CHUNK_KEEP) break; tl.cache.delete(key); }
}
const OB_GW = OB_W / RES, OB_GH = OB_H / RES;
const visibleObstacles = (tl, cx, cy) => tl.obstacles.filter(o => o.x > cx - OB_GW && o.x < cx + VIEW_W + OB_GW && o.y > cy && o.y < cy + VIEW_H + OB_GH);
// hero가 그림 뒤에 가려지면 반투명
function drawObstacle(o, hero) {
  if (hero && hero.y < o.y && hero.y > o.y - OB_GH + 10 && Math.abs(hero.x - o.x) < OB_GW * 0.45) ctx.globalAlpha = 0.5;
  ctx.drawImage(o.img, o.x - OB_GW / 2, o.y - OB_GH + 4, OB_GW, OB_GH);
  ctx.globalAlpha = 1;
}

function renderMinimap(map, s = 2) {
  const W = Math.ceil(MAP_W * s), H = Math.ceil(MAP_H * s);
  const [c, g] = makeCanvas(W, H);
  const col = t => t === 1 ? 'rgba(10,8,16,0.85)' : t === 3 ? 'rgba(60,110,200,0.8)' : t === 2 ? 'rgba(80,80,90,0.9)' : t === 4 ? 'rgba(10,8,16,0.85)' : 'rgba(150,150,170,0.75)';
  if (s >= 1) {
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { g.fillStyle = col(map.T[y * MAP_W + x]); g.fillRect(x * s, y * s, s, s); }
  } else {
    // 축소 미니맵: 픽셀마다 타일 샘플링 (막힌 입구는 우선 표시)
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      let t = 0;
      const x0 = Math.floor(px / s), y0 = Math.floor(py / s), x1 = Math.floor((px + 1) / s), y1 = Math.floor((py + 1) / s);
      for (let y = y0; y < Math.min(MAP_H, Math.max(y1, y0 + 1)); y++) for (let x = x0; x < Math.min(MAP_W, Math.max(x1, x0 + 1)); x++) {
        const v = map.T[y * MAP_W + x];
        if (v === 4) t = 4; else if (t !== 4 && v === 1) t = 1; else if (t === 0) t = v;
      }
      g.fillStyle = col(t); g.fillRect(px, py, 1, 1);
    }
  }
  return c;
}
