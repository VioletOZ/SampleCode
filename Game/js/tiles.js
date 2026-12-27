'use strict';
// ============================================================
//  배경 그림(캔버스 해상도 = 게임 좌표 × RES): 높이 지도에 빛을 비춰 색 단계로 칠함
//  큰 무늬(바닥·벽)는 이어지게 만들어 맵(world.js)이 잘라 붙이고, 기둥·벽감·소품은 따로 그려 얹음
// ============================================================
const TPX = TILE * RES;           // 타일 1칸의 픽셀 수
const TEX = TPX * 16;             // 바닥 무늬 한 변(16칸마다 반복)
const FACE_H = TPX * 2 - 14;      // 두꺼운 벽의 정면 높이(벽 2칸 중 위쪽 14px는 윗면)
const FACE_LOW = 42;              // 한 칸짜리 벽의 정면 높이
const COL_EVERY = 3;              // 벽 기둥 간격(칸)

const hash2 = (x, y, s) => { let n = (x * 374761393 + y * 668265263 + s * 982451653) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
// 이어지는 구름 무늬 512x512(0~1). 좌표에 정수를 곱해 결의 굵기를 바꿔도 이음매가 없음
const NOISE = (() => {
  const N = 512, a = new Float32Array(N * N), sm = t => t * t * (3 - 2 * t);
  let k = 0.4;
  for (let cell = 64, s = 1; cell >= 4; cell /= 2, s++, k *= 0.62) {
    const m = N / cell;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = (x / cell) | 0, cy = (y / cell) | 0, u = sm(x / cell - cx), v = sm(y / cell - cy), nx = (cx + 1) % m, ny = (cy + 1) % m;
      a[y * N + x] += k * ((hash2(cx, cy, s) * (1 - u) + hash2(nx, cy, s) * u) * (1 - v) + (hash2(cx, ny, s) * (1 - u) + hash2(nx, ny, s) * u) * v);
    }
  }
  let lo = 9, hi = 0;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return a.map(v => (v - lo) / (hi - lo));
})();
const fbm = (x, y) => NOISE[((y & 511) << 9) | (x & 511)];
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

class Relief {
  constructor(w, h, wrap) { this.w = w; this.h = h; this.wrap = wrap; this.z = new Float32Array(w * h); this.tone = new Float32Array(w * h); this.mat = new Int8Array(w * h).fill(-1); }
  set(x, y, z, tone, mat = 0) {
    x |= 0; y |= 0;
    if (this.wrap) { x = (x + this.w) % this.w; y = (y + this.h) % this.h; } else if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = y * this.w + x;
    this.z[k] = z; this.tone[k] = tone; this.mat[k] = mat;
  }
  at(x, y, own) {
    if (this.wrap) { x = (x + this.w) % this.w; y = (y + this.h) % this.h; } else if (x < 0 || y < 0 || x >= this.w || y >= this.h) return own;
    const k = y * this.w + x;
    return this.mat[k] < 0 ? own : this.z[k];
  }
  // ramps: 재질별 색 단계(어두움 → 밝음). 빛은 왼쪽 위에서
  bake(ramps, outline) {
    const { w, h } = this, [c, g] = makeCanvas(w, h), id = g.createImageData(w, h), d = id.data, rgb = ramps.map(r => r.map(hexRgb)), edge = outline && hexRgb(outline);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, m = this.mat[k];
      let col = null;
      if (m >= 0) {
        const z = this.z[k], nx = this.at(x - 1, y, z) - this.at(x + 1, y, z), ny = this.at(x, y - 1, z) - this.at(x, y + 1, z);
        const l = 0.44 + this.tone[k] - clamp(nx * 0.08 + ny * 0.13, -0.3, 0.28), r = rgb[m];
        col = r[clamp(Math.round(l * (r.length - 1) + (hash2(x, y, 9) - 0.5) * 0.3), 0, r.length - 1)];
      } else if (edge && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < w && y + b >= 0 && y + b < h && this.mat[(y + b) * w + x + a] >= 0)) col = edge;
      if (col) { d[k * 4] = col[0]; d[k * 4 + 1] = col[1]; d[k * 4 + 2] = col[2]; d[k * 4 + 3] = 255; }
    }
    g.putImageData(id, 0, 0);
    return c;
  }
}

// 길이 total을 [a, b] 크기 조각으로 나눔
function cuts(rng, total, [a, b]) {
  const out = [];
  for (let left = total; left > 0;) { let n = Math.floor(a + rng() * (b - a)); if (left - n < a) n = left; out.push(n); left -= n; }
  return out;
}
// 크기가 다른 돌판/벽돌/마루 줄. 모서리는 구름 무늬로 깨짐
function courses(R, rng, y0, y1, hs, ws, o) {
  let y = y0;
  for (const h of cuts(rng, y1 - y0, hs)) {
    let x = Math.floor(rng() * ws[1]);
    for (const w of cuts(rng, R.w, ws)) {
      const t = (rng() - 0.5) * o.vary, cracked = rng() < o.crack, ox = Math.floor(rng() * 512), oy = Math.floor(rng() * 512);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const X = x + i, Y = y + j, d = Math.min(i, w - 1 - i, j, h - 1 - j) + (fbm(X * 3, Y * 3) - 0.5) * o.chip;
        const n = o.grain ? fbm(i * 2 + ox, j * 14 + oy) : fbm(X * 2 + 90, Y * 2), cr = cracked && Math.abs(fbm(i + ox, j + oy) - 0.5) < 0.008;
        R.set(X % R.w, Y, (d < 1.3 ? 0 : Math.min(1, d / 4)) * o.amp + n * o.rough - (cr ? 1.5 : 0),
          t + (fbm(X, Y + 200) - 0.5) * 0.3 + (o.grain ? (n - 0.5) * 0.22 : 0) - (d < 1.3 ? 0.26 : 0) - (cr ? 0.14 : 0));
      }
      x += w;
    }
    y += h;
  }
}
// 잎 뭉치: 공 모양 음영을 작은 잎으로 찍음. blobs = [x, y, 반지름]
function leaves(g, rng, blobs, ramp, n, wrap) {
  const dab = (x, y, c) => { for (const ox of wrap ? [-wrap, 0, wrap] : [0]) for (const oy of wrap ? [-wrap, 0, wrap] : [0]) { g.fillStyle = c; g.fillRect(x + ox, y + oy, 4, 2); g.fillRect(x + ox + 1, y + oy - 1, 2, 4); } };
  for (const [bx, by, r] of blobs) {
    g.fillStyle = ramp[0];
    for (const ox of wrap ? [-wrap, 0, wrap] : [0]) for (const oy of wrap ? [-wrap, 0, wrap] : [0]) { g.beginPath(); g.arc(bx + ox, by + oy, r, 0, 7); g.fill(); }
    for (let k = 0; k < n * r * r / 400; k++) {
      const a = rng() * 6.283, d = Math.sqrt(rng()) * r, x = Math.cos(a) * d, y = Math.sin(a) * d, l = 0.42 - (x * 0.35 + y * 0.6) / r + (rng() - 0.5) * 0.42;
      dab(Math.floor(bx + x), Math.floor(by + y), ramp[clamp(Math.floor(l * ramp.length), 0, ramp.length - 1)]);
    }
  }
}

const FLOOR_TEX = {
  flag(th, rng) {
    const R = new Relief(TEX, TEX, true);
    courses(R, rng, 0, TEX, [50, 84], [74, 170], { amp: 2.2, rough: 3.4, chip: 7, vary: 0.13, crack: 0.3 });
    return R.bake([th.floor]);
  },
  plank(th, rng) {
    const R = new Relief(TEX, TEX, true);
    courses(R, rng, 0, TEX, [26, 34], [130, 290], { amp: 1.7, rough: 1.6, chip: 3, vary: 0.2, crack: 0, grain: true });
    return R.bake([th.floor]);
  },
  grass(th, rng) {
    const R = new Relief(TEX, TEX, true);
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
      const p = fbm(x, y), dirt = p + (fbm(x * 4, y * 4) - 0.5) * 0.16 > 0.68;
      R.set(x, y, fbm(x * 3, y * 3) * 3 + (dirt ? 0 : 1.5), (p - 0.5) * (dirt ? 0.2 : 0.45) - 0.06, dirt ? 1 : 0);
    }
    const c = R.bake([th.floor, th.dirt]), g = c.getContext('2d');
    for (let k = 0; k < 5200; k++) {   // 풀잎 다발
      const x = Math.floor(rng() * TEX), y = Math.floor(rng() * TEX), p = fbm(x, y);
      if (p > 0.64) continue;
      const n = 2 + Math.floor(rng() * 4), lit = clamp(Math.floor((0.35 + (p - 0.5) * 0.5 + rng() * 0.4) * th.leaf.length), 1, th.leaf.length - 1);
      for (let i = 0; i < n; i++) { const h = 4 + Math.floor(rng() * 7), bx = x + i * 3; g.fillStyle = th.leaf[lit - 1]; g.fillRect(bx, y - h + 2, 2, h); g.fillStyle = th.leaf[lit]; g.fillRect(bx + (i < n / 2 ? -1 : 1), y - h, 2, Math.ceil(h / 2)); }
    }
    for (let k = 0; k < 70; k++) { const x = Math.floor(rng() * TEX), y = Math.floor(rng() * TEX), col = ['#8a86a8', '#a89a6c', '#8c5a5a'][k % 3]; g.fillStyle = col; g.fillRect(x, y, 3, 3); g.fillStyle = '#d8ccb4'; g.fillRect(x + 1, y + 1, 1, 1); }
    return c;
  },
};
function paintFace(th, rng) {
  const R = new Relief(TEX, FACE_H, false);
  courses(R, rng, 0, FACE_H, [18, 26], [32, 66], { amp: 2, rough: 3, chip: 6, vary: 0.16, crack: 0.12 });
  for (let x = 0; x < TEX; x++) {   // 위 몰딩, 아래 굽
    for (let y = 0; y < 14; y++) R.set(x, y, (y < 8 ? 6 : 3) + fbm(x * 3, y * 3) * 2, y === 7 || y === 13 ? -0.22 : 0.08);
    for (let y = FACE_H - 10; y < FACE_H; y++) R.set(x, y, 5 + fbm(x * 3, y * 3) * 2, y === FACE_H - 10 ? 0.16 : y > FACE_H - 3 ? -0.2 : 0);
  }
  return R.bake([th.wall]);
}
function paintTop(th, rng) {
  if (th.ground === 'grass') {
    const [c, g] = makeCanvas(TEX, TEX), blobs = [];
    g.fillStyle = th.canopy[0]; g.fillRect(0, 0, TEX, TEX);
    for (let y = 0; y < TEX; y += 44) for (let x = 0; x < TEX; x += 50) blobs.push([x + rng() * 26, y + rng() * 22, 26 + rng() * 14]);
    leaves(g, rng, blobs, th.canopy, 110, TEX);
    return c;
  }
  const R = new Relief(TEX, TEX, true);
  courses(R, rng, 0, TEX, [40, 70], [60, 130], { amp: 1, rough: 2.4, chip: 6, vary: 0.1, crack: 0 });
  return R.bake([th.top]);
}
function paintLiquid(th) {
  const R = new Relief(TEX, TEX, true), lava = th.liquidName === 'lava', water = th.liquidName === 'water';
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const n = fbm(x, y * (water ? 3 : 1)), ridge = Math.abs(fbm(x * 2 + 70, y * 2) - 0.5);
    R.set(x, y, lava ? Math.min(ridge, 0.12) * 26 : n, lava ? (ridge < 0.035 ? 0.5 : ridge < 0.07 ? 0.1 : -0.3) + (n - 0.5) * 0.2 : (n - 0.5) * (water ? 0.9 : 0.4) - 0.1);
  }
  return R.bake([th.liquidRamp]);
}

// 홈 파인 원기둥(받침·머리 포함). broken이면 위가 부러짐
function column(R, cx, y0, y1, r, broken) {
  for (let y = y0; y < y1; y++) {
    const top = !broken && y - y0 < 14, bot = y1 - y < 16, rr = r + (top ? 5 - ((y - y0) >> 2) * 1.5 : bot ? ((16 - (y1 - y)) >> 2) * 2 : 0);
    for (let x = Math.ceil(cx - rr); x <= cx + rr; x++) {
      if (broken && y < y0 + fbm(x * 6, y0 * 5) * 26) continue;
      const u = (x - cx) / rr, step = (top || bot) && (top ? y - y0 : y1 - y) % 4 === 3 ? -2 : 0;
      R.set(x, y, Math.sqrt(Math.max(0, 1 - u * u)) * r * 0.8 + (top || bot ? 0 : Math.abs(Math.sin(u * 7.5)) * 2.2) + step + fbm(x * 3, y * 3) * 2.5, 0.04 - u * 0.12 - (Math.abs(u) > 0.9 ? 0.2 : 0) + (step ? -0.12 : 0));
    }
  }
}
function rock(R, rng, cx, cy, r) {
  const n = 5 + Math.floor(rng() * 3), off = rng() * 6, rad = Array.from({ length: n }, () => r * (0.75 + rng() * 0.35));
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    const i = Math.floor(((Math.atan2(y - cy, x - cx) + 6.283 + off) % 6.283) / 6.283 * n), d = Math.hypot(x - cx, (y - cy) * 1.25) / rad[i % n];
    if (d < 1) R.set(x, y, (y < cy ? 8 : 8 - (y - cy) * 0.4) + fbm(x * 3, y * 3) * 3, (y < cy - r * 0.1 ? 0.18 : -0.08) + (i % 2) * 0.05 - (d > 0.86 ? 0.1 : 0));
  }
}
const NICHE_W = 112, NICHE_H = 98;
// 벽감: 0 문양, 1 계단 있는 어두운 통로, 2 달빛 창
function paintNiche(th, kind) {
  const R = new Relief(NICHE_W, NICHE_H, false), cx = NICHE_W / 2, w = 40, cy = w + 10;
  for (let y = 0; y < NICHE_H; y++) for (let x = 0; x < NICHE_W; x++) {
    const d = y < cy ? Math.hypot(x - cx, y - cy) - w : Math.abs(x - cx) - w, n = fbm(x * 3, y * 3) * 2;
    if (d > 9) continue;
    if (d > 0) { const a = y < cy ? Math.atan2(y - cy, x - cx) * 6 : y / 12, joint = Math.abs(a - Math.round(a)) < 0.08; R.set(x, y, 7 - Math.abs(d - 4) * 0.5 - (joint ? 3 : 0) + n, 0.1 - (joint ? 0.16 : 0)); continue; }
    const deep = d > -4 ? -0.26 : 0, st = NICHE_H - y;
    if (kind === 1) { const s = (st / 9) | 0; if (st < 36) R.set(x, y, 2, (st % 9 > 5 ? 0.02 : -0.2) - s * 0.08); else R.set(x, y, 0, -0.8); }
    else if (kind === 2) { const bar = Math.abs(x - cx) < 2 || Math.abs((y - 8) % 26) < 3 || st < 8; R.set(x, y, bar ? 5 : 0, bar ? -0.05 : deep + (fbm(x * 2, y) - 0.5) * 0.4 - (y - 30) * 0.003, bar ? 0 : 1); }
    else { const q = Math.hypot(x - cx, y - cy), orn = Math.abs(q - 22) < 2 || Math.abs(q - 12) < 1.5 || (Math.abs(x - cx) < 2 && y > cy - 12) || (y > cy && Math.abs((Math.abs(x - cx) + (y - cy) * 0.5) % 15 - 7) < 1.2); R.set(x, y, (orn ? 3 : 0) + n, deep - 0.16 + (orn ? 0.08 : 0)); }
  }
  return R.bake([th.wall, th.glass]);
}
function paintBanner(th) {
  const R = new Relief(44, 84, false);
  for (let y = 4; y < 84; y++) for (let x = 2; x < 42; x++) {
    if (y > 70 + Math.abs(x - 22) * -0.6 + 12) continue;
    const trim = x < 5 || x > 38 || y < 8, dx = Math.abs(x - 22), dy = y - 36, sign = Math.abs(dx + Math.abs(dy) * 0.7 - 11) < 2 || (dx < 2 && Math.abs(dy) < 22);
    R.set(x, y, Math.sin(x * 0.55) * 1.8 + fbm(x * 2, y) * 2, Math.sin(x * 0.55) * 0.07 - y * 0.002, trim || sign ? 1 : 0);
  }
  for (let x = 0; x < 44; x++) for (let y = 0; y < 4; y++) R.set(x, y, 4 - Math.abs(y - 1.5), 0.1, 1);
  return R.bake([th.cloth, ['#241a14', '#4e3822', '#7a5a34', '#a88450', '#d8b878']], '#0c080c');
}
// 덩굴: 아래로 자라는 가지 + 잎
function paintVines(th, rng) {
  const [c, g] = makeCanvas(TPX * 2, FACE_H);
  const grow = (x, y, a, len) => {
    for (let i = 0; i < len; i++) {
      a += (rng() - 0.5) * 0.5 + (Math.PI / 2 - a) * 0.04; x += Math.cos(a) * 1.5; y += Math.sin(a) * 1.5;
      g.fillStyle = th.vine[0]; g.fillRect(x | 0, y | 0, 2, 2);
      if (rng() < th.vineLeaf) { const k = 1 + Math.floor(rng() * (th.vine.length - 1)), s = rng() < 0.5 ? -4 : 2; g.fillStyle = th.vine[k]; g.fillRect((x | 0) + s, y | 0, 4, 2); g.fillRect((x | 0) + s + 1, (y | 0) - 1, 2, 4); }
      if (len > 20 && rng() < 0.05) grow(x, y, a + (rng() < 0.5 ? -0.9 : 0.9), len * 0.5);
    }
  };
  for (let k = 0; k < 6; k++) grow(12 + rng() * (TPX * 2 - 24), 0, Math.PI / 2, 18 + rng() * 44);
  return c;
}

const OB_W = 128, OB_H = 152;   // 장애물 그림(아래 가운데가 타일 바닥)
function softShadow(g, x, y, rx, ry, a) {
  for (let k = 3; k > 0; k--) { g.fillStyle = `rgba(2,3,10,${a / 3})`; g.beginPath(); g.ellipse(x, y, rx * (0.55 + k * 0.15), ry * (0.55 + k * 0.15), 0, 0, 7); g.fill(); }
}
function paintTree(th, rng) {
  const [c, g] = makeCanvas(OB_W, OB_H), R = new Relief(OB_W, OB_H, false);
  softShadow(g, 64, 140, 46, 12, 0.6);
  for (let y = 84; y < 146; y++) {   // 줄기 + 뿌리
    const r = 9 + Math.max(0, y - 128) * 0.9 + Math.max(0, 96 - y) * 0.2;
    for (let x = Math.ceil(64 - r); x < 64 + r; x++) { const u = (x - 64) / r; if (y > 138 && fbm(x * 7, 40) < (y - 138) / 9) continue; R.set(x, y, Math.sqrt(1 - u * u) * 7 + fbm(x * 7, y) * 5, -u * 0.16); }
  }
  g.drawImage(R.bake([th.bark], th.bark[0]), 0, 0);
  const blobs = [[64, 34, 30], [36, 56, 27], [92, 54, 27], [64, 62, 31], [46, 80, 22], [84, 80, 22]].map(([x, y, r]) => [x + (rng() - 0.5) * 10, y + (rng() - 0.5) * 8, r]);
  g.fillStyle = '#06090c';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + 2, 0, 7); g.fill(); }
  leaves(g, rng, blobs, th.canopy.concat(th.canopyHi), 170);
  return c;
}
function paintPillar(th, rng, i) {
  const [c, g] = makeCanvas(OB_W, OB_H), R = new Relief(OB_W, OB_H, false), broken = i % 3 === 2;
  softShadow(g, 70, 140, 40, 12, 0.7);
  column(R, 64, broken ? 74 : 22, 146, 20, broken);
  if (broken) for (const [x, y, r] of [[34, 138, 10], [96, 140, 8], [46, 145, 5], [88, 130, 6]]) rock(R, rng, x, y, r);
  g.drawImage(R.bake([th.wall], '#07080f'), 0, 0);
  return c;
}
// 바닥 소품(충돌 없음): 0~2 돌무더기, 3 두개골·뼈, 4 깨진 항아리, 5 버섯
function paintProp(th, rng, i) {
  const [c, g] = makeCanvas(TPX, TPX), R = new Relief(TPX, TPX, false);
  const ell = (cx, cy, rx, ry, m, t = 0) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (d < 1) R.set(x, y, Math.sqrt(1 - d) * Math.min(rx, ry), t, m); } };
  if (i < 3) { softShadow(g, 34, 42, 20, 9, 0.6); for (let k = 0; k < 4 + i * 2; k++) rock(R, rng, 18 + rng() * 30, 30 + rng() * 16, 2.5 + rng() * (k ? 4 : 8)); }
  else if (i === 3) { softShadow(g, 32, 42, 18, 6, 0.5); for (let k = 0; k < 18; k++) ell(36 + k, 44 - k * 0.3, 1.8, 1.8, 1); ell(54, 37, 2.6, 2.6, 1); ell(54, 41, 2.6, 2.6, 1); ell(25, 34, 9, 8, 1, 0.1); ell(25, 41, 6, 4, 1); ell(21.5, 36, 2.5, 3, 1, -0.9); ell(28.5, 36, 2.5, 3, 1, -0.9); }
  else if (i === 4) { softShadow(g, 32, 44, 18, 7, 0.6); ell(28, 36, 11, 11, 2); ell(28, 26, 7, 3, 2, 0.1); ell(28, 26, 4.5, 1.6, 2, -0.7); ell(47, 45, 5, 2.6, 2); ell(42, 48, 3, 2, 2, -0.1); }
  else for (const [x, y, r] of [[22, 40, 7], [36, 34, 9], [46, 44, 6]]) { ell(x, y + r * 0.8, r * 0.3, r * 0.8, 1); ell(x, y, r, r * 0.6, 3); }
  g.drawImage(R.bake([th.wall, ['#2c2630', '#5a5054', '#8c8078', '#b8ac98', '#dcd2ba'], ['#1e1218', '#42262a', '#6e4038', '#96604a', '#bc8868'], ['#2a1018', '#5a1e28', '#8a343a', '#b4584e', '#dc9c84']], '#090a12'), 0, 0);
  return c;
}
const PROPS = { grass: [0, 1, 2, 5, 5], flag: [0, 1, 2, 2, 3, 4], plank: [0, 3, 4, 4] };

const TILE_SETS = {};
function getTileSet(th) {
  const key = th.ground;
  if (TILE_SETS[key]) return TILE_SETS[key];
  const rng = seededRng(4242 + key.length * 97), many = (n, paint) => Array.from({ length: n }, (_, i) => paint(th, rng, i));
  const col = new Relief(48, FACE_H + 8, false);
  column(col, 24, 0, FACE_H + 8, 15);
  return (TILE_SETS[key] = {
    floor: FLOOR_TEX[key](th, rng), face: paintFace(th, rng), top: paintTop(th, rng), liquid: paintLiquid(th),
    column: col.bake([th.wall], '#07080f'), niche: th.niches.map(k => paintNiche(th, k)), banner: th.cloth && paintBanner(th),
    vine: many(4, paintVines), prop: many(6, paintProp), obstacle: many(5, th.obstacle === 'tree' ? paintTree : paintPillar),
  });
}
