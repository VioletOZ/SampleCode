'use strict';
// ============================================================
//  엔진: 유틸, 스프라이트 생성, 사운드, 입력, 텍스트
// ============================================================
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function weighted(ws) {
  const t = ws.reduce((a, b) => a + b, 0);
  let r = Math.random() * t;
  for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r < 0) return i; }
  return ws.length - 1;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function seededRng(seed) {
  let s = (seed % 2147483647) || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

// ---------------- 픽셀 스프라이트 ----------------
function parseRows(rows) {
  const w = Math.max(...rows.map(r => r.length));
  return rows.map(r => r.padEnd(w, '.').split(''));
}
function renderGrid(grid, scale, pal, white, outline = true) {
  const h = grid.length, w = grid[0].length;
  const [c, g] = makeCanvas((w + 2) * scale, (h + 2) * scale);
  const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && grid[y][x] !== '.';
  for (let y = 0; y < h + 2; y++) {
    for (let x = 0; x < w + 2; x++) {
      const gx = x - 1, gy = y - 1;
      let col = null;
      if (filled(gx, gy)) col = white ? '#ffffff' : (pal[grid[gy][gx]] || '#ff00ff');
      else if (outline && (filled(gx - 1, gy) || filled(gx + 1, gy) || filled(gx, gy - 1) || filled(gx, gy + 1))) col = white ? '#ffffff' : PAL.K;
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return c;
}
const ICON_CACHE = {};
function getIcon(key, scale = 3, palOver = null, white = false) {
  const ck = key + '|' + scale + '|' + (palOver ? JSON.stringify(palOver) : '') + (white ? 'w' : '');
  if (ICON_CACHE[ck]) return ICON_CACHE[ck];
  const pal = Object.assign({}, PAL, palOver || {});
  return (ICON_CACHE[ck] = renderGrid(parseRows(ICONS[key]), scale, pal, white));
}
// 아이템·증강 그림(icons.js)을 캔버스 해상도로 만듦 — artSize/drawArt로 그림. 크기 ≈ 13 × scale(게임 좌표)
// 그림(32×32)은 외곽선을 포함해서 그렸으므로 외곽선을 붙이지 않음
function itemIcon(it, scale = 3) {
  const a = ITEM_ART[it.key], n = a.rows.length, k = Math.max(1, Math.round(scale * 26 / (n + 2))), ck = 'art|' + it.key + '|' + k;
  if (ICON_CACHE[ck]) return ICON_CACHE[ck];
  const c = renderGrid(parseRows(a.rows), k, a.pal, false, false);
  c.res = RES;
  return (ICON_CACHE[ck] = c);
}

// ---------------- 아이템 ----------------
let ITEM_UID = 1;
function createItem(key, rarity = 0) {
  const b = ITEM_BASES[key];
  if (b.slot === 'use') rarity = 0;
  const it = { uid: ITEM_UID++, key, slot: b.slot, rarity, name: RARITY_PREFIX[rarity] + b.name };
  const mul = RARITY_MUL[rarity];
  if (b.w) {
    it.w = Object.assign({}, b.w);
    it.w.dmg = Math.round(b.w.dmg * mul * 10) / 10;
    if (rarity >= 2) it.w.rate = +(b.w.rate * 0.9).toFixed(3);
  }
  if (b.s) {
    it.s = {};
    for (const k in b.s) {
      const v = b.s[k];
      it.s[k] = v < 0 ? v : (k === 'dash' ? +(v * mul).toFixed(2) : Math.round(v * mul));
    }
  }
  if (b.heal) { it.heal = b.heal; it.qty = 1; }
  it.price = b.slot === 'use' ? b.price : Math.round(GEAR_PRICE_BASE * gearPriceFactor(b.price) * RARITY_PRICE[rarity]);
  return it;
}
// 장비 기본 price를 가장 싼 것~비싼 것 사이에서 0.8~1.2로
const GEAR_PRICES = Object.values(ITEM_BASES).filter(b => b.slot !== 'use').map(b => b.price);
const GEAR_PRICE_MIN = Math.min(...GEAR_PRICES), GEAR_PRICE_MAX = Math.max(...GEAR_PRICES);
function gearPriceFactor(price) { return 1 - GEAR_PRICE_SPREAD + 2 * GEAR_PRICE_SPREAD * (price - GEAR_PRICE_MIN) / (GEAR_PRICE_MAX - GEAR_PRICE_MIN); }
function sellPrice(it) { return Math.max(1, Math.floor(it.price * SELL_RATE)); }
// 직업(data/classes.js): 플레이어의 job, 없으면 검사. 무기는 그 직업 계열만 나오고 장착됨(스테이지는 검사만)
const JOB_KEYS = Object.keys(CLASS_DATA);   // 순서 = proto RoomJob
const jobOf = p => CLASS_DATA[(p && p.job) || 'swordsman'];
const weaponJob = key => Object.values(CLASS_DATA).find(c => c.weapons.includes(key));
const jobWeapon = (p, it) => !it || it.slot !== 'weapon' || jobOf(p).weapons.includes(it.key);
function randomEquipment(level, minRarity = 0) {
  const keys = Object.keys(ITEM_BASES).filter(k => ITEM_BASES[k].slot !== 'use' && ITEM_BASES[k].slot !== 'relic' && ITEM_BASES[k].tier <= level && jobWeapon(PLAYER, { slot: ITEM_BASES[k].slot, key: k }));
  const rar = Math.max(minRarity, weighted(RARITY_WEIGHTS[Math.min(level, RARITY_WEIGHTS.length - 1)]));
  return createItem(pick(keys), rar);
}
function itemLines(it) {
  const L = [];
  if (it.w) {
    const w = it.w;
    L.push(['공격력', Math.round(w.dmg) + (w.count > 1 ? ' x' + w.count : '')]);
    L.push(['공격속도', (1 / w.rate).toFixed(1) + '회/초']);
  }
  if (it.s) {
    const s = it.s;
    if (s.def) L.push(['방어력', '+' + s.def]);
    if (s.hp) L.push(['최대 체력', '+' + s.hp]);
    if (s.spd) L.push(['이동 속도', (s.spd > 0 ? '+' : '') + s.spd]);
    if (s.dash) L.push(['대쉬 쿨타임', '-' + s.dash + '초']);
    if (s.dmg) L.push(['공격력', '+' + s.dmg + '%']);
    if (s.rate) L.push(['공격 속도', '+' + s.rate + '%']);
  }
  if (it.heal) L.push(['회복', '체력 +' + it.heal]);
  return L;
}

// ---------------- 사운드 (WebAudio 합성) ----------------
const SFX = {
  ctx: null, muted: false, noise: null, last: {},
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.loadSamples();
    } catch (e) { this.ctx = null; }
  },
  // 녹음 효과음(assets/sfx, Kenney CC0 + Pixabay blade*): 이름별 여러 개 중 무작위. 못 받거나 못 푸는 브라우저면 합성음 그대로
  samples: {}, SAMPLE_COUNTS: { hit: 5, heavy: 5, kill: 5, wall: 5, blade: 1, bladehit: 1 }, SAMPLE_EXT: { blade: 'mp3', bladehit: 'mp3' },
  loadSamples() {
    for (const [name, n] of Object.entries(this.SAMPLE_COUNTS)) {
      this.samples[name] = [];
      for (let i = 0; i < n; i++) {
        fetch(`assets/sfx/${name}${i}.${this.SAMPLE_EXT[name] || 'ogg'}`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
          .then(b => this.ctx.decodeAudioData(b)).then(buf => this.samples[name].push(buf)).catch(() => { /* 합성음으로 */ });
      }
    }
  },
  // 재생했으면(또는 너무 잦아 건너뛰었으면) true, 샘플이 없으면 false
  sample(name, rate = 1, vol = 0.5) {
    const list = this.samples[name];
    if (this.muted || !this.ctx || !list || !list.length) return false;
    const now = performance.now(), key = 's:' + name;
    if (this.last[key] && now - this.last[key] < 35) return true;
    this.last[key] = now;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); g.connect(this.ctx.destination); s.start();
    return true;
  },
  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  noiseHit(dur, vol, freq, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(80, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); s.stop(t + dur + 0.02);
  },
  play(name) {
    if (this.muted || !this.ctx) return;
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 45) return;
    this.last[name] = now;
    switch (name) {
      case 'shoot': this.tone('square', 880, 320, 0.07, 0.05); break;
      case 'gun': this.noiseHit(0.09, 0.07, 1800); this.tone('square', 220, 70, 0.06, 0.05); break;   // 총: 짧은 폭음 + 낮은 울림
      case 'magic': this.tone('triangle', 1200, 500, 0.12, 0.07); break;
      case 'flame': this.noiseHit(0.08, 0.05, 2400); break;
      case 'spark': this.tone('sawtooth', 1800, 600, 0.09, 0.04); this.noiseHit(0.05, 0.04, 5000); break;
      case 'bomb': this.tone('square', 300, 120, 0.12, 0.06); break;
      case 'slash2': this.noiseHit(0.12, 0.11, 3200); this.tone('triangle', 480, 150, 0.1, 0.05); break;
      case 'slash': this.noiseHit(0.1, 0.09, 4000); this.tone('triangle', 600, 200, 0.08, 0.04); break;
      case 'hit': this.noiseHit(0.06, 0.1, 1800); this.tone('triangle', 220, 90, 0.07, 0.08); break;
      case 'hit2': this.noiseHit(0.07, 0.11, 1500); this.tone('triangle', 260, 80, 0.08, 0.1); break;
      case 'hit3': this.noiseHit(0.16, 0.2, 1000); this.tone('sine', 170, 45, 0.2, 0.22); break;
      case 'strong': this.noiseHit(0.18, 0.14, 2600); this.tone('sawtooth', 420, 110, 0.16, 0.07); break;
      case 'charged': this.tone('square', 880, 1320, 0.09, 0.05); break;
      case 'ehit': this.tone('square', 240, 120, 0.06, 0.04); break;
      case 'eshoot': this.tone('triangle', 500, 260, 0.1, 0.04); break;
      case 'explode': this.noiseHit(0.45, 0.25, 900); this.tone('sine', 120, 40, 0.4, 0.2); break;
      case 'coin': this.tone('square', 988, 988, 0.05, 0.04); this.tone('square', 1319, 1319, 0.12, 0.04, 0.05); break;
      case 'pickup': this.tone('triangle', 523, 523, 0.06, 0.08); this.tone('triangle', 784, 784, 0.06, 0.08, 0.06); this.tone('triangle', 1047, 1047, 0.1, 0.08, 0.12); break;
      case 'heal': this.tone('sine', 400, 900, 0.25, 0.1); break;
      case 'hurt': this.tone('sawtooth', 260, 70, 0.22, 0.12); break;
      case 'dash': this.noiseHit(0.16, 0.08, 3000); break;
      case 'click': this.tone('square', 660, 660, 0.04, 0.05); break;
      case 'buy': this.tone('square', 784, 784, 0.06, 0.05); this.tone('square', 1175, 1175, 0.12, 0.05, 0.06); break;
      case 'error': this.tone('square', 160, 120, 0.15, 0.06); break;
      case 'equip': this.noiseHit(0.05, 0.06, 6000); this.tone('triangle', 330, 660, 0.08, 0.06); break;
      case 'mission': [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.12, 0.05, i * 0.09)); break;
      case 'portal': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.07, i * 0.08)); break;
      case 'roar': this.tone('sawtooth', 120, 50, 0.9, 0.18); this.noiseHit(0.8, 0.12, 600); break;
      case 'die': [400, 300, 200, 100].forEach((f, i) => this.tone('square', f, f * 0.8, 0.2, 0.08, i * 0.15)); break;
      case 'clear': [523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.15, 0.06, i * 0.11)); break;
      case 'alert': this.tone('square', 900, 1200, 0.06, 0.03); break;
    }
  },
};

// ---------------- 입력 ----------------
const Input = { down: {}, pressed: {}, mouse: { x: -1, y: -1, clicked: false, rclicked: false } };
const BLOCK_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];
window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement) return;   // 채팅 입력 중에는 게임 키 아님
  if (BLOCK_KEYS.includes(e.code)) e.preventDefault();
  if (!Input.down[e.code]) Input.pressed[e.code] = true;
  Input.down[e.code] = true;
  SFX.init();
});
window.addEventListener('keyup', e => { Input.down[e.code] = false; });
window.addEventListener('blur', () => { Input.down = {}; });
const kd = (...c) => c.some(k => Input.down[k]);
const kp = (...c) => c.some(k => Input.pressed[k]);
const KEYS = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  attack: ['KeyZ', 'Space', 'KeyJ'], dash: ['KeyX', 'ShiftLeft', 'ShiftRight', 'KeyK'], swap: ['KeyQ', 'KeyL'],
  skillWin: ['KeyO'], talk: ['KeyE'], inv: ['KeyI', 'Tab'], pause: ['Escape', 'KeyP'], ok: ['Enter', 'KeyZ', 'Space', 'NumpadEnter'],
};
// 바꿀 수 있는 키(설정 > 키 설정, 브라우저에 저장): 이름 → [화면 이름, 기본 키]. 영문자만, 고정 키(KEY_FIXED)와 서로 겹치지 않게
const KEY_BINDS = { skill1: ['스킬 1', 'KeyC'], skill2: ['스킬 2', 'KeyV'], ult: ['필살기', 'KeyF'], potion: ['물약', 'KeyA'], hold: ['용병 지시', 'KeyS'] };
const KEY_BIND_SAVE = 'pixelraiders_keys_v1';
const KEY_FIXED = new Set(['KeyZ', 'KeyJ', 'KeyX', 'KeyK', 'KeyQ', 'KeyL', 'KeyE', 'KeyI', 'KeyP', 'KeyO', 'KeyU', 'KeyM']);
const keyBindable = code => typeof code === 'string' && /^Key[A-Z]$/.test(code) && !KEY_FIXED.has(code);
const KEY_NAMES = { ArrowUp: '▲', ArrowDown: '▼', ArrowLeft: '◀', ArrowRight: '▶', Escape: 'Esc', ShiftLeft: 'Shift', ShiftRight: 'Shift', NumpadEnter: 'Enter' };
const keyLabel = code => KEY_NAMES[code] || code.replace(/^Key|^Digit/, '');
function applyKeyBinds(binds) { for (const k in KEY_BINDS) KEYS[k] = [binds[k]]; }
function defaultKeyBinds() { return Object.fromEntries(Object.entries(KEY_BINDS).map(([k, [, def]]) => [k, def])); }
// 저장값이 하나라도 잘못되었거나 겹치면 전부 기본값
function loadKeyBinds() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY_BIND_SAVE)); } catch (e) { /* 무시 */ }
  const vals = saved && typeof saved === 'object' ? Object.keys(KEY_BINDS).map(k => saved[k]) : [];
  const ok = vals.length && vals.every(keyBindable) && new Set(vals).size === vals.length;
  applyKeyBinds(ok ? saved : defaultKeyBinds());
}
// 키 바꾸기. 실패하면 이유 문자열
function setKeyBind(name, code) {
  if (!keyBindable(code)) return '이 키는 쓸 수 없습니다';
  const other = Object.keys(KEY_BINDS).find(k => k !== name && KEYS[k][0] === code);
  if (other) return T('이미 {0}에 쓰는 키입니다', T(KEY_BINDS[other][0]));
  KEYS[name] = [code];
  saveKeyBinds();
  return null;
}
function resetKeyBinds() { applyKeyBinds(defaultKeyBinds()); saveKeyBinds(); }
function saveKeyBinds() {
  try { localStorage.setItem(KEY_BIND_SAVE, JSON.stringify(Object.fromEntries(Object.keys(KEY_BINDS).map(k => [k, KEYS[k][0]])))); } catch (e) { /* 무시 */ }
}
loadKeyBinds();

// ---------------- 텍스트 ----------------
function txt(ctx, s, x, y, o = {}) {
  const size = o.size || 12;
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.base || 'top';
  s = tr(s);
  if (o.outline !== false) {
    ctx.fillStyle = o.oc || PAL.K;
    const d = o.od || Math.max(1, Math.round(size / 12));
    for (let dx = -d; dx <= d; dx += d) for (let dy = -d; dy <= d; dy += d) if (dx || dy) ctx.fillText(s, x + dx, y + dy);
  }
  if (o.shadow) { ctx.fillStyle = o.shadow; ctx.fillText(s, x, y + (o.sd || 3)); }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(s, x, y);
}
function textWidth(ctx, s, size = 12) { ctx.font = `${size}px ${FONT}`; return ctx.measureText(tr(s)).width; }

// ---------------- 도감 저장 ----------------
const CODEX_KEY = 'pixelraiders_codex_v1';
const CODEX = (() => {
  const d = { items: {}, enemies: {}, objects: {} };
  try { const s = localStorage.getItem(CODEX_KEY); if (s) { const p = JSON.parse(s); for (const k in d) Object.assign(d[k], p[k] || {}); } } catch (e) { /* 저장소 사용 불가 */ }
  return d;
})();
function discover(cat, key) {
  if (CODEX[cat][key]) return;
  CODEX[cat][key] = 1;
  try { localStorage.setItem(CODEX_KEY, JSON.stringify(CODEX)); } catch (e) { /* 무시 */ }
  if (typeof G !== 'undefined' && G && PLAYER && STATE === 'play') addText(PLAYER.x, PLAYER.y - 50, '도감 등록!', '#7cc4ff', 11);
}

// ---------------- 실루엣 / 줄바꿈 ----------------
const SIL_CACHE = new Map();
function silhouette(img, col = '#3e3456') {
  let c = SIL_CACHE.get(img);
  if (c) return c;
  const [cv, g] = makeCanvas(img.width, img.height);
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = col; g.fillRect(0, 0, img.width, img.height);
  cv.res = img.res;
  SIL_CACHE.set(img, cv);
  return cv;
}
function wrapText(ctx, s, maxW, size) {
  ctx.font = `${size}px ${FONT}`;
  const out = [];
  let line = '';
  for (const word of tr(s).split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
