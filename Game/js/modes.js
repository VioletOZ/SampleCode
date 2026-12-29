'use strict';
// ============================================================
//  게임 모드: 생존 모드 / 협동 모드(수호전)
//  - 공용: 동료(아군) 유닛, 적 타겟 선택
// ============================================================

// ---------------- 추가 아이콘 ----------------
ICONS.crystal = [
  '.....LL.....',
  '....LWLC....',
  '...LWLLCC...',
  '...LWLCCC...',
  '..LLWLCCCc..',
  '..LWLLCCCc..',
  '..LWLCCCcc..',
  '..LLLCCCcc..',
  '...LLCCcc...',
  '...LCCCcc...',
  '....CCcc....',
  '.....Cc.....',
  '..eeeeeeee..',
  '.eEEEEEEEEe.',
  'eEEEEEEEEEEe',
  'eeeeeeeeeeee',
];
ICONS.barricade = [
  'n..........n',
  'NNNNNNNNNNNN',
  'NnNNNnNNNNnN',
  'nnnnnnnnnnnn',
  '.N.N....N.N.',
  'NNNNNNNNNNNN',
  'NNnNNNNnNNNN',
  'nnnnnnnnnnnn',
  '.N.N....N.N.',
  '.n.n....n.n.',
];
ICONS.stoneblock = [
  'eEEEEeEEEEEe',
  'EEWEEeEEWEEE',
  'EEEEEeEEEEEe',
  'eeeeeeeeeeee',
  'EEeEEEEEeEEE',
  'EWeEEEEWeEEE',
  'EEeEEEEEeEEe',
  'eeeeeeeeeeee',
  'EEEEeEEEEeEE',
  'eeeeeeeeeeee',
];
ICONS.irongate = [
  'pPPPPPPPPPPp',
  'PeEeEeEeEeEP',
  'PeEeEeEeEeEP',
  'PeEeYYYYeeEP',
  'PeEeYPPYeeEP',
  'PeEeYYYYeeEP',
  'PeEeEeEeEeEP',
  'PeEeEeEeEeEP',
  'pPPPPPPPPPPp',
  'pppppppppppp',
];

// ---------------- 데이터 ----------------
const ALLY_DEFS = {
  swordsman: { name: '검사', spr: 'player', pal: [[195, 250, 0.3, 130, 0.9, 0.9], [18, 55, 0.5, 24, 0.6, 0.55]], hp: 70, dmg: 11, rate: 0.6, range: 60, melee: true, speed: 160, def: 2 },
  ranger:    { name: '궁수', spr: 'archer', pal: [[70, 170, 0.15, 212, 1, 1.1]], hp: 50, dmg: 8, rate: 0.75, range: 260, proj: 'bolt', speed: 160, def: 0 },
  mage:      { name: '마법사', spr: 'wizard', hp: 45, dmg: 13, rate: 1.1, range: 240, proj: 'magic', speed: 150, def: 0 },
  paladin:   { name: '성기사', spr: 'player', pal: [[195, 250, 0.3, 45, 1.3, 1.2], [18, 55, 0.5, 8, 0.8, 0.6]], hp: 140, dmg: 15, rate: 0.7, range: 66, melee: true, speed: 150, def: 5 },
  sniper:    { name: '저격수', spr: 'archer', pal: [[70, 170, 0.15, 250, 0.35, 0.8]], hp: 40, dmg: 34, rate: 2.0, range: 420, proj: 'spark', bspeed: 900, pierce: true, spread: 0.01, speed: 150, def: 0 },
  gunner:    { name: '연발 사수', spr: 'player', pal: [[195, 250, 0.3, 24, 1.5, 1.1], [18, 55, 0.5, 30, 0.3, 0.35]], hp: 55, dmg: 4.5, rate: 0.16, range: 230, proj: 'bolt', spread: 0.13, speed: 155, def: 1 },
  berserker: { name: '광전사', spr: 'knight', pal: [[230, 345, 0.2, 172, 1, 1]], hp: 115, dmg: 12, rate: 0.95, range: 81, melee: true, aoe: true, speed: 150, def: 3 },
};
const ALLY_KEYS = Object.keys(ALLY_DEFS);
// 동료 등급 7단계: 하급 < 일반 < 고급 < 희귀 < 영웅 < 전설 < 유물
const GRADE_NAME = ['하급', '일반', '고급', '희귀', '영웅', '전설', '유물'];
const GRADE_MUL = [0.75, 1, 1.35, 1.8, 2.5, 3.4, 4.6];
const GRADE_COLOR = ['#8a8494', '#d8d8e0', '#62dc62', '#4aa8ff', '#c86cff', '#ffb030', '#ff4060'];
const MAX_ALLIES = 10;

const BARRIER_TIERS = [
  { name: '나무 바리케이드', icon: 'barricade', hp: 60, grade: [1, 2], col: '#c08a50', debris: ['#9a6230', '#5e3818'] },
  { name: '석재 벽', icon: 'stoneblock', hp: 220, grade: [2, 4], col: '#b4bcc8', debris: ['#b4bcc8', '#6c7484'] },
  { name: '봉인된 철문', icon: 'irongate', hp: 550, grade: [4, 5], col: '#c86cff', debris: ['#9a48d8', '#f0d890', '#6c7484'] },
  { name: '고대 결계', icon: 'irongate', pal: { p: '#a01e2a', P: '#e8403c', Y: '#ffffff', E: '#ffb030', e: '#c0561a' }, hp: 1200, grade: [5, 6], col: '#ff4060', debris: ['#e8403c', '#ffb030', '#ffffff'] },
];

const SURV = { ...RAID_DATA.survival, mapW: 194, mapH: 146 }; // 이전(112x84)의 약 3배 면적
// 협동(혼자 하기): 웨이브마다 count + (w-1)×countPer 마리를 전부 쓰러뜨리면 클리어, bossEvery 웨이브마다 보스
const COOP = RAID_DATA.coop, BOSS_BY_ORDER = ['boss1', 'boss2', 'boss3'];
// 수호석 방어: 범위 안 가장 가까운 적에게 주기마다 광선
const CRYSTAL_GUARD = { range: 200, rate: 1, dmg: w => 6 + w * 2 };

const AUG_TIER_NAME = ['일반', '희귀', '전설'];
const AUG_TIER_COLOR = ['#d8d8e0', '#4aa8ff', '#ffb030'];
const AUGMENTS = [
  { id: 'dmg', name: '예리한 칼날', tiers: [10, 18, 30], desc: v => `공격력 +${v}%` },
  { id: 'rate', name: '신속한 손놀림', tiers: [10, 18, 28], desc: v => `공격 속도 +${v}%` },
  { id: 'hp', name: '강인한 육체', tiers: [20, 35, 60], desc: v => `최대 체력 +${v} (즉시 회복)` },
  { id: 'spd', name: '바람의 발걸음', tiers: [12, 20, 32], desc: v => `이동 속도 +${v}` },
  { id: 'def', name: '철벽', tiers: [2, 4, 7], desc: v => `방어력 +${v}` },
  { id: 'multi', name: '다중 사격', tiers: [1, 1, 2], desc: v => `원거리 투사체 +${v}개` },
  { id: 'regen', name: '재생', tiers: [0.5, 1, 2], desc: v => `초당 체력 +${v} 회복` },
  { id: 'steal', name: '흡혈', tiers: [1, 2, 4], desc: v => `적 처치 시 체력 +${v}` },
  { id: 'range', name: '매의 눈', tiers: [40, 70, 110], desc: v => `공격 사거리 +${v}` },
  { id: 'magnet', name: '황금 자석', tiers: [40, 80, 140], desc: v => `재화 획득 범위 +${v}` },
  { id: 'dash', name: '순간 이동술', tiers: [12, 20, 32], desc: v => `대쉬 쿨타임 -${v}%` },
  { id: 'repair', name: '수호석 수리', tiers: [30, 50, 100], desc: v => `수호석 내구도 ${v}% 회복` },
  { id: 'crystal', name: '수호석 강화', tiers: [100, 200, 350], desc: v => `수호석 최대 내구도 +${v}` },
  { id: 'ally', name: '용병 고용', tiers: [1, 2, 3], desc: v => `${GRADE_NAME[v]} 동료 1명 합류` },
  { id: 'allyup', name: '동료 훈련', tiers: [15, 25, 40], desc: v => `모든 동료 공격력·체력 +${v}%` },
];

// 중간 보스 (생존 모드 3일차~, 근접 패턴)
ENEMY_DEFS.mid_goblin = { ...RAID_DATA.enemies.mid_goblin, name: '고블린 대장', spr: 'goblin', pal: [[60, 170, 0.15, 4, 1.1, 0.9]], scale: 3, blood: '#e8403c' };
ENEMY_DEFS.mid_demon = { ...RAID_DATA.enemies.mid_demon, name: '그림자 군주', spr: 'demon', pal: [[230, 330, 0.1, 245, 0.5, 0.6]], scale: 3, blood: '#9a48d8' };
ENEMY_DEFS.mid_knight = { ...RAID_DATA.enemies.mid_knight, name: '흑철 기사', spr: 'knight', pal: [[230, 345, 0.2, 2, 1.3, 0.9]], scale: 3, blood: '#b4bcc8' };
ENEMY_DESC.mid_goblin = '생존 모드 중간 보스. 돌진하며 고블린 무리를 불러낸다.';
ENEMY_DESC.mid_demon = '생존 모드 중간 보스. 매우 빠르게 연속 돌진한다.';
ENEMY_DESC.mid_knight = '생존 모드 중간 보스. 단단한 갑옷과 강력한 돌진.';

// ---------------- 기록 저장 ----------------
const RECORD_KEY = 'pixelraiders_records_v1';
const RECORDS = (() => {
  const r = { survivalDays: 0, coopWave: 0 };
  try { Object.assign(r, JSON.parse(localStorage.getItem(RECORD_KEY) || '{}')); } catch (e) { /* 무시 */ }
  return r;
})();
function saveRecord(k, v) {
  Net.submitRecord(k, v);   // 온라인이면 서버 최고 기록에도(브라우저 기록과 무관 — 계정마다 따로)
  if (v <= RECORDS[k]) return false;
  RECORDS[k] = v;
  try { localStorage.setItem(RECORD_KEY, JSON.stringify(RECORDS)); } catch (e) { /* 무시 */ }
  return true;
}

// ---------------- 공용 G 생성 ----------------
function baseG(mode, def, map, theme) {
  return {
    mode, idx: 0, def, map, theme,
    enemies: [], bullets: [], ebullets: [], pickups: [], objects: [], particles: [], texts: [], slashes: [], booms: [], ghosts: [], banners: [],
    missions: [], allies: [], cam: { x: 0, y: 0 }, shake: 0, time: 0, kills: 0, goldStart: 0, exitOpen: false, boss: null,
    flow: null, flowT: 0, spawnT: 2, notice: null, dying: 0, occupied: new Set(), portal: null, sparks: [], chain: { n: 0, t: 0 }, dark: 0, allyBuff: 0, introT: 0,
  };
}
function finishSetup() {
  G.tiles = renderTiles(G.map, G.theme, randi(1, 99999));
  G.mmS = MAP_W > 150 ? 0.6 : MAP_W > 60 ? 1 : 2;
  G.minimap = renderMinimap(G.map, G.mmS);
  G.seen = new Uint8Array(MAP_W * MAP_H); // 미니맵 탐색 기록 (오브젝트 표시용)
  G.seenT = 0; markSeen();
  G.cam.x = clamp(PLAYER.x - VIEW_W / 2, 0, MAP_W * TILE - VIEW_W);
  G.cam.y = clamp(PLAYER.y - VIEW_H / 2, 0, MAP_H * TILE - VIEW_H);
  computeFlow(...flowTarget());
  STATE = 'intro';
}
function flowTarget() {
  if (G.mode === 'coop' && G.crystal) return [G.crystal.x, G.crystal.y];
  return [PLAYER.x, PLAYER.y];
}
function randomFloorNear(x, y, minD, maxD, tries = 40) {
  for (let t = 0; t < tries; t++) {
    const a = rand(0, Math.PI * 2), d = rand(minD, maxD);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
    if (tileAt(tx, ty) !== 0) continue;
    if (G.flow && G.flow[ty * MAP_W + tx] < 0) continue;
    return { x: tx * TILE + 16, y: ty * TILE + 16 };
  }
  return null;
}

// ============================================================
//  생존 모드
// ============================================================
function generateSurvivalMap() {
  MAP_W = SURV.mapW; MAP_H = SURV.mapH;
  const T = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++)
    if (x < 2 || y < 2 || x >= MAP_W - 2 || y >= MAP_H - 2) T[y * MAP_W + x] = 1;
  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  const reserved = new Uint8Array(MAP_W * MAP_H); // 장애물 금지 영역
  const reserve = (x0, y0, x1, y1) => { for (let y = Math.max(0, y0); y <= Math.min(MAP_H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(MAP_W - 1, x1); x++) reserved[y * MAP_W + x] = 1; };
  reserve(cx - 7, cy - 6, cx + 7, cy + 6);

  // 작은 방(금고) 배치
  const vaults = [];
  for (let i = 0; i < 3000 && vaults.length < 78; i++) {
    const vx = randi(4, MAP_W - 12), vy = randi(4, MAP_H - 12);
    if (Math.abs(vx + 3 - cx) < 12 && Math.abs(vy + 3 - cy) < 10) continue;
    if (vaults.some(v => Math.abs(v.x - vx) < 11 && Math.abs(v.y - vy) < 11)) continue;
    const side = randi(0, 3); // 0 위, 1 아래, 2 왼쪽, 3 오른쪽
    const ent = side === 0 ? [[vx + 3, vy], [vx + 4, vy]] : side === 1 ? [[vx + 3, vy + 7], [vx + 4, vy + 7]]
      : side === 2 ? [[vx, vy + 3], [vx, vy + 4]] : [[vx + 7, vy + 3], [vx + 7, vy + 4]];
    const r = Math.random();
    const tier = r < 0.18 ? -1 : r < 0.54 ? 0 : r < 0.80 ? 1 : r < 0.94 ? 2 : 3; // -1: 열린 방
    vaults.push({ x: vx, y: vy, side, ent, tier });
    for (let y = vy; y < vy + 8; y++) for (let x = vx; x < vx + 8; x++) {
      const edge = x === vx || y === vy || x === vx + 7 || y === vy + 7;
      T[y * MAP_W + x] = edge ? 1 : 0;
    }
    for (const [x, y] of ent) T[y * MAP_W + x] = tier < 0 ? 0 : 4;
    reserve(vx - 2, vy - 2, vx + 9, vy + 9);
  }

  const floodCount = () => {
    const seen = new Uint8Array(MAP_W * MAP_H), q = [cy * MAP_W + cx];
    seen[q[0]] = 1; let n = 0;
    while (q.length) {
      const i = q.pop(); n++;
      for (const j of [i + 1, i - 1, i + MAP_W, i - MAP_W]) if (!seen[j] && T[j] === 0) { seen[j] = 1; q.push(j); }
    }
    return n;
  };
  let reach = floodCount();
  const tryPlace = cells => {
    if (cells.some(([x, y]) => x < 2 || y < 2 || x >= MAP_W - 2 || y >= MAP_H - 2 || T[y * MAP_W + x] !== 0 || reserved[y * MAP_W + x])) return;
    cells.forEach(([x, y, t]) => (T[y * MAP_W + x] = t));
    const n = floodCount();
    if (n !== reach - cells.length) cells.forEach(([x, y]) => (T[y * MAP_W + x] = 0));
    else reach = n;
  };
  // 나무 군락
  for (let k = 0; k < 210; k++) {
    const x = randi(3, MAP_W - 4), y = randi(3, MAP_H - 4), cells = [[x, y, 2]];
    for (let j = 0, n = randi(0, 4); j < n; j++) { const c = pick(cells); cells.push([c[0] + randi(-1, 1), c[1] + randi(-1, 1), 2]); }
    const uniq = [...new Map(cells.map(c => [c[0] + ',' + c[1], c])).values()];
    tryPlace(uniq);
  }
  // 연못
  for (let k = 0; k < 48; k++) {
    const w = randi(2, 5), h = randi(2, 4), x = randi(3, MAP_W - w - 3), y = randi(3, MAP_H - h - 3), cells = [];
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) cells.push([i, j, 3]);
    tryPlace(cells);
  }
  // 바위 벽
  for (let k = 0; k < 78; k++) {
    const len = randi(3, 6), hor = Math.random() < 0.5, x = randi(3, MAP_W - 9), y = randi(3, MAP_H - 9), cells = [];
    for (let j = 0; j < len; j++) cells.push(hor ? [x + j, y, 1] : [x, y + j, 1]);
    tryPlace(cells);
  }
  return { T, rooms: [], vaults, spawn: { x: cx - 2, y: cy - 2, w: 5, h: 5 }, boss: { x: 0, y: 0, w: 0, h: 0 } };
}

function startSurvival(job) {
  const map = generateSurvivalMap();
  PLAYER = newPlayer(job);
  PLAYER.aug = {}; recalc(PLAYER);
  const def = { name: '생존 모드', hpMul: 1, enemies: ['goblin', 'goblin', 'archer'], cap: 30, rescuePal: null };
  G = baseG('survival', def, map, THEMES.forest);
  G.sv = { day: 1, phase: 'day', t: SURV.dayLen, spawnT: 1 };
  PLAYER.x = (MAP_W >> 1) * TILE + 16; PLAYER.y = (MAP_H >> 1) * TILE + 16;
  G.flow = null; computeFlow(PLAYER.x, PLAYER.y);

  const freeSpot = (minD = 260) => {
    for (let t = 0; t < 200; t++) {
      const tx = randi(3, MAP_W - 4), ty = randi(3, MAP_H - 4), k = tx + ',' + ty;
      if (G.map.T[ty * MAP_W + tx] !== 0 || G.occupied.has(k) || G.flow[ty * MAP_W + tx] < 0) continue;
      const x = tx * TILE + 16, y = ty * TILE + 16;
      if (Math.hypot(x - PLAYER.x, y - PLAYER.y) < minD) continue;
      G.occupied.add(k);
      return { x, y };
    }
    return null;
  };
  // 금고 내용물
  for (const v of map.vaults) {
    const ix = (v.x + 4) * TILE, iy = (v.y + 4) * TILE;
    const tier = v.tier, g = tier < 0 ? randi(0, 1) : randi(...BARRIER_TIERS[tier].grade);
    if (Math.random() < 0.5) G.allies.push(makeAlly(pick(ALLY_KEYS), g, ix, iy, false));
    else G.objects.push({ type: 'chest', x: ix, y: iy, r: 12, solid: true, rarity: clamp(g - 1, 0, MAX_RARITY) });
    if (tier >= 1) for (let i = 0; i < tier; i++) G.pickups.push({ kind: 'item', item: Math.random() < 0.5 ? createItem('potion') : randomEquipment(Math.min(3, tier), clamp(g - 3, 0, 3)), x: ix + rand(-40, 40), y: iy + rand(-40, 40), z: 0, vz: 0, vx: 0, vy: 0, t: 0 });
    if (tier >= 0) {
      const bt = BARRIER_TIERS[tier];
      for (const [x, y] of v.ent) G.objects.push({ type: 'barrier', tier, label: x === v.ent[0][0] && y === v.ent[0][1], x: x * TILE + 16, y: y * TILE + 16, tx: x, ty: y, r: 16, hp: bt.hp, maxHp: bt.hp, solid: true, flash: 0 });
    }
  }
  // 들판의 동료 / 아이템 / 상자
  for (let i = 0; i < 20; i++) { const p = freeSpot(200); if (p) G.allies.push(makeAlly(pick(ALLY_KEYS), Math.random() < 0.3 ? 1 : 0, p.x, p.y, false)); }
  for (let i = 0; i < 15; i++) { const p = freeSpot(); if (p) G.pickups.push({ kind: 'item', item: randomEquipment(0, Math.random() < 0.3 ? 1 : 0), x: p.x, y: p.y, z: 0, vz: 0, vx: 0, vy: 0, t: rand(0, 6) }); }
  for (let i = 0; i < 15; i++) { const p = freeSpot(); if (p) G.pickups.push({ kind: 'item', item: createItem('potion'), x: p.x, y: p.y, z: 0, vz: 0, vx: 0, vy: 0, t: 0 }); }
  for (let i = 0; i < 90; i++) { const p = freeSpot(120); if (p) G.objects.push({ type: 'crate', x: p.x, y: p.y, r: 12, hp: 18, solid: true, flash: 0 }); }
  for (let i = 0; i < 40; i++) { const p = freeSpot(200); if (p) G.objects.push({ type: 'barrel', x: p.x, y: p.y, r: 11, hp: 8, solid: true, flash: 0 }); }
  for (let i = 0; i < 10; i++) { const p = freeSpot(400); if (p) G.objects.push({ type: 'chest', x: p.x, y: p.y, r: 12, solid: true, rarity: 0 }); }
  if (SURV_STALLS) placeStalls(freeSpot);
  finishSetup();
}
// 생존 모드의 적은 모두 근접 유닛
function survivalPool(day) {
  const pool = ['goblin', 'goblin', 'goblin'];
  if (day >= 2) pool.push('demon', 'goblin');
  if (day >= 3) pool.push('demon', 'knight');
  if (day >= 5) pool.push('knight', 'demon');
  return pool;
}
function updateSurvival(dt) {
  const s = G.sv, p = PLAYER;
  s.t -= dt;
  if (s.phase === 'day' && s.t <= 0) startNight();
  else if (s.phase === 'night' && s.t <= 0) startDay();
  const target = s.phase === 'night' ? 1 : s.t < 10 ? (10 - s.t) / 10 * 0.55 : 0;
  G.dark = lerp(G.dark, target, Math.min(1, dt * 1.5));
  // 낮에는 체력 천천히 회복
  if (s.phase === 'day' && G.dying <= 0) {
    p.hp = Math.min(p.maxHp, p.hp + dt * 1.5);
    for (const a of G.allies) if (a.recruited) a.hp = Math.min(a.maxHp, a.hp + dt * 2);
  }
  // 3일차부터는 낮에도 가끔 적 출현
  if (s.phase === 'day' && s.day >= 3) {
    s.spawnT -= dt;
    if (s.spawnT <= 0) {
      s.spawnT = rand(7, 11) / SURV.spawnMul;
      G.def.enemies = survivalPool(s.day - 1);
      if (G.enemies.length < 8 * SURV.spawnMul) for (let i = 0, n = randi(1, 2); i < n; i++) {
        const q = randomFloorNear(p.x, p.y, 430, 600);
        if (q) { const e = makeEnemy(pick(G.def.enemies), q.x, q.y); e.alert = true; G.enemies.push(e); }
      }
    }
  }
  if (s.winT > 0 && G.dying <= 0) { s.winT -= dt; if (s.winT <= 0) { survivalWin('boss'); return; } }
  if (G.rescue && G.dying <= 0 && Math.hypot(p.x - G.rescue.x, p.y - G.rescue.y) < 40) { survivalWin('rescue'); return; }
  if (s.phase === 'night') {
    s.spawnT -= dt;
    const alive = G.enemies.length;
    if (s.spawnT <= 0) {
      s.spawnT = Math.max(0.45, 1.9 - s.day * 0.18) * DIFF.spawnMul / SURV.spawnMul; // 적 출현 빈도 2배
      if (alive < (22 + s.day * 5) * 2 * SURV.spawnMul) {
        const n = randi(1, Math.min(4, 1 + Math.floor(s.day / 2))) * 2; // 밤 몬스터 수 2배
        for (let i = 0; i < n; i++) {
          const q = randomFloorNear(p.x, p.y, 430, 600);
          if (!q) continue;
          const e = makeEnemy(pick(G.def.enemies), q.x, q.y); e.alert = true; G.enemies.push(e);
        }
      }
    }
  }
}
function startNight() {
  const s = G.sv;
  s.phase = 'night'; s.t = SURV.nightLen; s.spawnT = 2;
  G.def.enemies = survivalPool(s.day);
  applySurvivalScale();
  G.idx = Math.min(2, Math.floor((s.day - 1) / 2));
  banner(`${s.day}일차 밤`, '적이 몰려옵니다! 살아남으세요', '#ff6060');
  SFX.play('roar');
  // 4일마다 보스, 3일차부터 그 외의 밤에는 중간 보스
  const q = randomFloorNear(PLAYER.x, PLAYER.y, 450, 600);
  if (q && s.day === SURV.finalDay && !G.rescue) {
    const b = makeEnemy('boss3', q.x, q.y);
    b.maxHp = b.hp = Math.round(b.hp * 0.85 * G.def.hpMul);
    b.patterns = ['charge', 'summon', 'charge'];
    b.finalBoss = true;
    G.enemies.push(b); G.boss = b; alertEnemy(b);
    banner(`${s.day}일차 밤 · 최종 보스`, '보스를 쓰러뜨리거나 밤을 버티면 구조됩니다!', '#ff4060');
  } else if (q && s.day % 4 === 0) {
    const key = ['boss1', 'boss2', 'boss3'][Math.min(2, s.day / 4 - 1)];
    const b = makeEnemy(key, q.x, q.y);
    b.maxHp = b.hp = Math.round(b.hp * 0.7 * (1 + (s.day - 4) * 0.15));
    b.patterns = ['charge', 'summon', 'charge']; // 근접 패턴만 사용
    G.enemies.push(b); G.boss = b; alertEnemy(b);
  } else if (q && s.day >= 3) {
    const key = pick(['mid_goblin', 'mid_demon', 'mid_knight'].slice(0, s.day >= 5 ? 3 : 2));
    const b = makeEnemy(key, q.x, q.y);
    b.maxHp = b.hp = Math.round(b.hp * G.def.hpMul);
    G.enemies.push(b); G.boss = b; alertEnemy(b);
  }
}
function startDay() {
  const s = G.sv;
  for (const e of G.enemies) {
    e.dead = true;
    burst(e.x, e.y - 12, 8, ['#f0d890', '#f58a28', '#4a4050'], 90, 0.6, 3, -60);
  }
  G.enemies = []; G.ebullets = [];
  if (G.boss && G.boss.dead) G.boss = null;
  saveRecord('survivalDays', s.day);
  s.day++; s.phase = 'day'; s.t = SURV.dayLen;
  applySurvivalScale();
  for (const a of G.allies) if (a.recruited) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.3);
  for (const o of G.objects) if (o.type === 'stall') o.stock = rollStall();
  if (s.day - 1 >= SURV.finalDay && !G.rescue) spawnRescue();
  else banner(`${s.day}일차 아침`, '낮에는 안전합니다. 탐험하고 동료를 모으세요', '#f0d890');
  SFX.play('portal');
}
// 5일째 밤을 버티면 맵 어딘가에 구출 지점이 나타남
function spawnRescue() {
  const p = PLAYER;
  let q = null;
  for (const [a, b] of [[1400, 2600], [900, 1600], [500, 1000]]) { q = randomFloorNear(p.x, p.y, a, b, 120); if (q) break; }
  if (!q) q = { x: p.x, y: p.y };
  G.rescue = { type: 'rescue', x: q.x, y: q.y, r: 14, solid: false, t: 0 };
  G.objects.push(G.rescue);
  // 미니맵에 위치 공개
  const tx = Math.floor(q.x / TILE), ty = Math.floor(q.y / TILE);
  for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) G.seen[y * MAP_W + x] = 1;
  banner('구조 신호 포착!', '지도에 표시된 구출 지점으로 이동하세요', '#62dc62');
}
function survivalWin(how) {
  G.sv.won = how;
  saveRecord('survivalDays', G.sv.day);
  saveRecord('survivalClears', (RECORDS.survivalClears || 0) + 1);
  SFX.play('portal');
  STATE = 'victory';
}

// ============================================================
//  협동 모드 (수호전)
// ============================================================
function generateArenaMap() {
  MAP_W = 50; MAP_H = 38;
  const T = new Uint8Array(MAP_W * MAP_H);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++)
    if (x < 2 || y < 2 || x >= MAP_W - 2 || y >= MAP_H - 2) T[y * MAP_W + x] = 1;
  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  // 대칭 장애물
  const put = (x, y, t) => { for (const [a, b] of [[x, y], [MAP_W - 1 - x, y], [x, MAP_H - 1 - y], [MAP_W - 1 - x, MAP_H - 1 - y]]) T[b * MAP_W + a] = t; };
  for (let k = 0; k < 10; k++) {
    const x = randi(4, cx - 6), y = randi(4, cy - 5);
    if (Math.abs(x - cx) < 7 && Math.abs(y - cy) < 6) continue;
    put(x, y, Math.random() < 0.7 ? 2 : 1);
  }
  put(cx - 9, cy - 7, 3); put(cx - 8, cy - 7, 3); put(cx - 9, cy - 6, 3);
  return { T, rooms: [], spawn: { x: cx - 2, y: cy - 2, w: 5, h: 5 }, boss: { x: 0, y: 0, w: 0, h: 0 } };
}
function startCoop(job) {
  const map = generateArenaMap();
  PLAYER = newPlayer(job);
  PLAYER.gold = 0; PLAYER.aug = {}; recalc(PLAYER); PLAYER.hp = PLAYER.maxHp;
  const def = { name: '협동 모드', hpMul: 1, enemies: ['goblin', 'goblin', 'archer'], cap: 24, rescuePal: null };
  G = baseG('coop', def, map, THEMES.dungeon);
  const cx = (MAP_W >> 1) * TILE + 16, cy = (MAP_H >> 1) * TILE + 16;
  G.crystal = { type: 'crystal', x: cx, y: cy, r: 20, solid: true, noShot: true, isCrystal: true, chp: 800, cmax: 800, flash: 0 };
  G.objects.push(G.crystal);
  PLAYER.x = cx; PLAYER.y = cy + 70;
  G.cp = { wave: 1, spawnT: 1.5, reroll: 10 };
  G.allies.push(makeAlly('swordsman', 1, cx - 50, cy + 60, true));
  G.allies.push(makeAlly('ranger', 1, cx + 50, cy + 60, true));
  placeCoopBarrels(cx, cy);
  setupWave();
  finishSetup();
}
// 협동 모드 일반 적은 모두 근접 유닛 (원거리 공격은 10웨이브 보스만)
function coopPool(w) {
  const pool = ['goblin', 'goblin', 'goblin'];
  if (w >= 2) pool.push('demon');
  if (w >= 4) pool.push('knight', 'goblin');
  if (w >= 6) pool.push('demon', 'knight');
  if (w >= 8) pool.push('knight', 'demon');
  return pool;
}
// 폭탄 통: 시작할 때 한 번, 수호석에서 멀리 떨어진 바깥 빈 칸에 무작위
const COOP_BARRELS = 12, BARREL_MIN_DIST = 400;
function placeCoopBarrels(cx, cy) {
  for (let t = 0, n = 0; t < 400 && n < COOP_BARRELS; t++) {
    const x = randi(2, MAP_W - 3) * TILE + 16, y = randi(2, MAP_H - 3) * TILE + 16;
    if (tileAt(x / TILE | 0, y / TILE | 0) !== 0 || Math.hypot(x - cx, y - cy) < BARREL_MIN_DIST || G.objects.some(o => Math.hypot(o.x - x, o.y - y) < 40)) continue;
    G.objects.push({ type: 'barrel', x, y, r: 11, hp: 8, solid: true, flash: 0 }); n++;
  }
}
function setupWave() {
  const c = G.cp, k = c.wave - 1;
  c.spawnT = 1.5; c.left = COOP.count + k * COOP.countPer; c.total = c.left;
  G.def.enemies = coopPool(c.wave);
  G.def.hpMul = 1 + k * COOP.hpUp; G.def.dmgMul = 1 + k * COOP.dmgUp;
  G.idx = Math.min(2, Math.floor(k / 5));
  c.needBoss = c.wave % COOP.bossEvery === 0;
  c.bossSpawned = false;
}
// 보스: 웨이브 배율 × bossMul(체력·공격력), 모든 기술, 체력 절반 아래 격노(기술 간격은 updateBoss, 이동은 rageSpeed)
function spawnCoopBoss() {
  const c = G.cp, q = edgeSpawnPoint();
  if (!q) return;
  c.bossSpawned = true;
  const key = BOSS_BY_ORDER[Math.min(BOSS_BY_ORDER.length - 1, c.wave / COOP.bossEvery - 1)], b = makeEnemy(key, q.x, q.y);
  b.maxHp = b.hp = Math.round(b.hp * G.def.hpMul * COOP.bossMul);
  b.d = { ...b.d, dmg: b.d.dmg * COOP.bossMul };
  b.rageSpeed = COOP.rageSpeed;
  G.enemies.push(b); G.boss = b; alertEnemy(b);
}
function edgeSpawnPoint() {
  for (let t = 0; t < 40; t++) {
    const side = randi(0, 3);
    const tx = side < 2 ? randi(3, MAP_W - 4) : side === 2 ? 3 : MAP_W - 4;
    const ty = side >= 2 ? randi(3, MAP_H - 4) : side === 0 ? 3 : MAP_H - 4;
    if (tileAt(tx, ty) === 0) return { x: tx * TILE + 16, y: ty * TILE + 16 };
  }
  return null;
}
function updateCoop(dt) {
  const c = G.cp;
  if (G.dying > 0) return;
  if (c.needBoss && !c.bossSpawned && c.total - c.left >= 10) spawnCoopBoss();   // 적이 조금 나온 뒤 등장
  c.spawnT -= dt;
  if (c.left > 0 && c.spawnT <= 0) {
    c.spawnT = Math.max(0.3, 1.2 - c.wave * 0.03) * DIFF.spawnMul;
    for (let i = 0, n = Math.min(c.left, randi(2, 3 + Math.floor(c.wave / 5)), COOP.maxAlive - G.enemies.length); i < n; i++) {
      const q = edgeSpawnPoint();
      if (q) { const e = makeEnemy(pick(G.def.enemies), q.x, q.y); e.alert = true; G.enemies.push(e); c.left--; }
    }
  }
  if (c.left <= 0 && (!c.needBoss || c.bossSpawned) && !G.enemies.some(e => !e.dead)) endWave();
}
function coopRemaining() { const c = G.cp; return c.left + G.enemies.filter(e => !e.dead).length + (c.needBoss && !c.bossSpawned ? 1 : 0); }
function endWave() {
  const c = G.cp;
  for (const e of G.enemies) { e.dead = true; burst(e.x, e.y - 12, 8, ['#c86cff', '#ffffff'], 90, 0.5, 3, -40); }
  G.enemies = []; G.ebullets = [];
  let got = 0;
  for (const k of G.pickups) if (k.kind === 'coin') { got += k.value; k.dead = true; }
  if (c.needBoss) got += COOP.bossGold * (c.wave / COOP.bossEvery);   // 보스 보상 골드
  G.pickups = G.pickups.filter(k => !k.dead);
  PLAYER.gold += got; PLAYER.totalGold += got;
  saveRecord('coopWave', c.wave);
  for (const a of G.allies) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.5);
  G.crystal.chp = Math.min(G.crystal.cmax, G.crystal.chp + G.crystal.cmax * 0.2); // 웨이브 사이 자동 수리 20%
  SFX.play('clear');
  if (c.wave >= COOP.maxWave) { STATE = 'victory'; return; }
  G.cp.shop = makeShop(G.idx + 1);   // 웨이브마다 새 물건
  UI.aug = rollAugments(); UI.augSel = -1; UI.augT = AUG_TIME; UI.augWarn = 0;
  STATE = 'augment';
}
// 증강 3장(협동 웨이브 보상·생존 노점 공용). level이 오를수록 높은 등급·비싼 값
function rollAugCards(pool, level, priceUp) {
  const w = [Math.max(30, 70 - level * 4), 25 + level * 2, 5 + level * 2];
  return shuffle(pool.slice()).slice(0, 3).map(a => {
    const tier = weighted(w);
    return { a, tier, v: a.tiers[tier], cost: Math.round([30, 60, 110][tier] * (1 + level * priceUp)), sold: false };
  });
}
function rollAugments() { return rollAugCards(AUGMENTS, G.cp.wave, 0.12); }
function applyAugment(card) {
  const p = PLAYER, id = card.a.id, v = card.v;
  if (id === 'repair') G.crystal.chp = Math.min(G.crystal.cmax, G.crystal.chp + G.crystal.cmax * v / 100);
  else if (id === 'crystal') { G.crystal.cmax += v; G.crystal.chp += v; }
  else if (id === 'ally') G.allies.push(makeAlly(pick(ALLY_KEYS), v, p.x + rand(-30, 30), p.y + rand(20, 40), true));
  else if (id === 'allyup') {
    G.allyBuff += v;
    for (const a of G.allies) { a.maxHp = Math.round(a.maxHp * (1 + v / 100)); a.hp = a.maxHp; }
  } else {
    p.aug[id] = (p.aug[id] || 0) + v;
    recalc(p);
    if (id === 'hp') p.hp = Math.min(p.maxHp, p.hp + v);
  }
}
// ---------------- 유닛 강화 (골드 사용) ----------------
const UNIT_UPS = [
  { k: 'atk', name: '공격력', desc: '+12%' },
  { k: 'hp', name: '체력', desc: '+15%' },
  { k: 'rate', name: '공격 속도', desc: '+8%' },
  { k: 'def', name: '방어력', desc: '+2' },
];
const UNIT_UP_MAX = 10;
function allyRate(a) { return a.d.rate / (1 + 0.08 * a.ups.rate); }
function allyDamage(a) { return a.dmg * (1 + G.allyBuff / 100) * (1 + 0.12 * a.ups.atk); }
function upgradeCost(a, k) { return Math.round((20 + a.ups[k] * 18) * (1 + a.grade * 0.25)); }
function upgradeAlly(a, k) {
  const cost = upgradeCost(a, k), p = PLAYER;
  if (a.ups[k] >= UNIT_UP_MAX || p.gold < cost) { SFX.play('error'); return false; }
  p.gold -= cost; a.ups[k]++;
  if (k === 'hp') { const inc = Math.round(a.baseHp * 0.15); a.maxHp += inc; a.hp += inc; }
  if (k === 'def') a.def += 2;
  SFX.play('buy');
  return true;
}
function discardAlly(a) {
  G.allies = G.allies.filter(o => o !== a);
  burst(a.x, a.y - 10, 14, ['#b4bcc8', '#ffffff', '#4a4050'], 110, 0.6, 3, -40);
  SFX.play('click');
}
function openUnits(from) { UI.unitsFrom = from; UI.usel = 0; STATE = 'units'; }

// 증강은 고르기만 하고 웨이브를 시작할 때 적용. 30초가 지나면 고른 것(없으면 무작위)으로 시작
const AUG_TIME = 30;
function tickAugment(dt) {
  UI.augWarn = Math.max(0, UI.augWarn - dt);
  UI.augT -= dt;
  if (UI.augT > 0) return;
  if (UI.augSel < 0) UI.augSel = randi(0, UI.aug.length - 1);
  nextWave();
}
function nextWave() {
  if (UI.augSel < 0) { UI.augWarn = 1.5; SFX.play('error'); return; }
  applyAugment(UI.aug[UI.augSel]); SFX.play('mission');
  openShop('wave');
}
function startNextWave() {
  G.cp.wave++;
  setupWave();
  banner(`웨이브 ${G.cp.wave} 시작!`, G.cp.needBoss ? '보스가 나타납니다!' : '수호석을 지켜내세요', '#ff7070');
  STATE = 'play';
}

// ============================================================
//  동료 유닛
// ============================================================
// 생존(호위): 동료는 플레이어 기준으로 적을 찾음. 근접 = 플레이어에서 이 거리 안, 원거리 = (사거리 + 40) × RANGED_SIGHT 안
const MELEE_GUARD = 152, RANGED_SIGHT = 1.3;
function makeAlly(type, grade, x, y, recruited) {
  const d = ALLY_DEFS[type], m = GRADE_MUL[grade];
  const a = {
    isAlly: true, type, d, grade, exp: 0, x, y, r: 9, hp: Math.round(d.hp * m), maxHp: Math.round(d.hp * m), dmg: d.dmg * m, baseHp: Math.round(d.hp * m), ups: { atk: 0, hp: 0, rate: 0, def: 0 },
    cd: rand(0, 0.5), recruited, slot: 0, anim: rand(0, 4), flip: false, up: false, face: 0, moving: false, flash: 0, tgt: null, tgtT: 0, t: rand(0, 6),
    spr: getChar(d.spr, 2, d.pal || null), name: GRADE_NAME[grade] + ' ' + d.name, def: d.def + grade * 2,
  };
  if (recruited) a.slot = G.allies.filter(o => o.recruited).length;
  return a;
}
// C: 데리고 있는 용병이 지금 선 자리를 지킴 ↔ 다시 따라옴
function toggleHold() {
  const list = G.allies.filter(a => a.recruited && !a.dead);
  if (!list.length) { notify('데리고 있는 용병이 없습니다', '#f0d890'); SFX.play('error'); return; }
  const hold = !isHolding();   // 하나라도 지키는 중이면 모두 따라오게
  for (const a of list) a.hold = hold ? { x: a.x, y: a.y } : null;
  notify(hold ? '용병이 자리를 지킵니다' : '용병이 따라옵니다', '#7cc4ff'); SFX.play('click');
}
function isHolding() { return G.allies.some(a => a.recruited && !a.dead && a.hold); }
// ---------------- 생존: 용병 경험치 ----------------
const ALLY_EXP = { kill: 10, boss: 150, near: 3, nearRange: 250, eat: 50 };
const MAX_GRADE = GRADE_NAME.length - 1;
function expNeed(a) { return 100 * (a.grade + 1); }
function gainExp(a, n) {
  if (a.grade >= MAX_GRADE) return;
  a.exp += n;
  while (a.grade < MAX_GRADE && a.exp >= expNeed(a)) { a.exp -= expNeed(a); promoteAlly(a); }
  if (a.grade >= MAX_GRADE) a.exp = 0;
}
// 한 등급 위로: 체력·공격력은 등급 배수 비율로(강화·훈련 효과 유지)
function promoteAlly(a) {
  const k = GRADE_MUL[a.grade + 1] / GRADE_MUL[a.grade];
  a.grade++; a.baseHp = Math.round(a.baseHp * k); a.maxHp = Math.round(a.maxHp * k); a.hp = a.maxHp; a.dmg *= k; a.def += 2;
  a.name = GRADE_NAME[a.grade] + ' ' + a.d.name;
  G.texts.push({ x: a.x, y: a.y - 40, s: a.name + '!', color: GRADE_COLOR[a.grade], size: 13, t: 1.6 });
  burst(a.x, a.y - 12, 22, [GRADE_COLOR[a.grade], '#ffffff', '#f0d890'], 140, 0.8, 3, -60);
  SFX.play('mission');
}
function allyKill(by, e) {
  if (G.mode !== 'survival') return;
  gainExp(by, e.boss ? ALLY_EXP.boss : ALLY_EXP.kill);
  for (const a of G.allies) if (a !== by && a.recruited && !a.dead && dist2(a.x, a.y, e.x, e.y) < ALLY_EXP.nearRange ** 2) gainExp(a, ALLY_EXP.near);
}
// 같은 종류를 같거나 높은 등급으로 데리고 있으면 합류 대신 흡수(가장 높은 등급이 경험치)
function absorbAlly(a) {
  if (G.mode !== 'survival') return false;
  const same = G.allies.filter(o => o.recruited && !o.dead && o.type === a.type && o.grade >= a.grade).sort((x, y) => y.grade - x.grade)[0];
  if (!same) return false;
  a.dead = true;
  gainExp(same, ALLY_EXP.eat * (a.grade + 1));
  G.texts.push({ x: same.x, y: same.y - 36, s: `+${ALLY_EXP.eat * (a.grade + 1)} EXP`, color: '#ffe496', size: 12, t: 1.2 });
  burst(a.x, a.y - 12, 14, ['#ffe496', '#ffffff'], 100, 0.5, 3, -40);
  SFX.play('pickup');
  return true;
}

// ---------------- 생존: 상인 노점 ----------------
const STALL_COUNT = 3, STALL_GAP = 600, STALL_REACH = 48;
const STALL_POOL = AUGMENTS.filter(a => a.id !== 'repair' && a.id !== 'crystal');   // 수호석은 협동 전용
function rollStall() { return rollAugCards(STALL_POOL, G.sv.day, 0.15); }
function placeStalls(freeSpot) {
  for (let t = 0, n = 0; t < 60 && n < STALL_COUNT; t++) {
    const q = freeSpot(400);
    if (!q || G.objects.some(o => o.type === 'stall' && Math.hypot(o.x - q.x, o.y - q.y) < STALL_GAP)) continue;
    G.objects.push({ type: 'stall', x: q.x, y: q.y, r: 14, solid: true, stock: rollStall() }); n++;
  }
}
function updateCrystalGuard(dt) {
  const c = G.crystal;
  c.beam = Math.max(0, (c.beam || 0) - dt);
  c.guardT = (c.guardT || 0) - dt;
  if (c.guardT > 0 || G.dying > 0) return;
  let t = null, bd = CRYSTAL_GUARD.range ** 2;
  for (const e of G.enemies) { const d = dist2(e.x, e.y, c.x, c.y); if (!e.dead && d < bd) { bd = d; t = e; } }
  if (!t) return;
  c.guardT = CRYSTAL_GUARD.rate; c.beam = 0.15; c.bx = t.x; c.by = t.y - 12;
  damageEnemy(t, CRYSTAL_GUARD.dmg(G.cp.wave), t.x - c.x, t.y - c.y, OTHER_HIT);
  SFX.play('alert');
}
function nearStall() { return G.objects.find(o => o.type === 'stall' && Math.hypot(o.x - PLAYER.x, o.y - PLAYER.y) < STALL_REACH + o.r); }
function openStall() {
  const s = nearStall();
  if (s) { UI.stall = s; STATE = 'stall'; SFX.play('click'); }
}
function buyStall(i) {
  const card = UI.stall.stock[i], p = PLAYER;
  if (card.sold || p.gold < card.cost) { SFX.play('error'); return; }
  p.gold -= card.cost; card.sold = true;
  applyAugment(card); SFX.play('buy');
}
function followerCount() { return G.allies.filter(a => a.recruited && !a.dead).length; }
function updateAllies(dt) {
  const p = PLAYER;
  const fo = G.focus && !G.focus.o.dead && G.time - G.focus.t < FOCUS_TIME ? G.focus.o : null;
  let mi = 0, ri = 0;
  const nMelee = G.allies.filter(a => a.recruited && !a.dead && a.d.melee).length;
  const nRanged = G.allies.filter(a => a.recruited && !a.dead && !a.d.melee).length;
  for (const a of G.allies) {
    if (a.dead) continue;
    a.cd -= dt; a.flash -= dt; a.t += dt;
    const dp = Math.hypot(p.x - a.x, p.y - a.y);
    if (!a.recruited) {
      a.moving = false;
      if (dp < 38 && G.dying <= 0) {
        if (absorbAlly(a)) continue;
        if (followerCount() < MAX_ALLIES) {
          a.recruited = true;
          SFX.play('pickup');
          G.texts.push({ x: a.x, y: a.y - 36, s: a.name + ' 합류!', color: GRADE_COLOR[a.grade], size: 12, t: 1.4 });
          for (let k = 0; k < 14; k++) addParticle(a.x + rand(-10, 10), a.y - rand(0, 26), rand(-10, 10), rand(-80, -30), pick(['#62dc62', '#ffffff', '#f0d890']), 0.8, 3);
        } else if (!a.warned || G.time - a.warned > 3) { a.warned = G.time; notify(`동료가 가득 찼습니다 (최대 ${MAX_ALLIES}명)`, '#ff6060'); }
      }
      continue;
    }
    a.slot = a.d.melee ? mi++ : ri++;
    const escort = G.mode === 'survival', hold = a.hold, c = hold || p;   // c = 적을 찾는 기준(지키는 자리 또는 플레이어)
    const dmg = a.dmg * (1 + G.allyBuff / 100) * (1 + 0.12 * a.ups.atk), ah = { ...OTHER_HIT, by: a };   // ah: 처치 경험치용

    // ---- 타겟 선택 ----
    a.tgtT -= dt;
    if (a.tgtT <= 0 || (a.tgt && a.tgt.dead)) {
      a.tgtT = 0.25; a.tgt = null;
      let bd = 1e12;
      for (const e of G.enemies) {
        if (e.dead) continue;
        const dE = dist2(a.x, a.y, e.x, e.y), dPE = dist2(c.x, c.y, e.x, e.y);
        let ok;
        if (escort || hold) {
          const sight = a.d.melee ? MELEE_GUARD : (a.d.range + 40) * RANGED_SIGHT;
          ok = dPE < sight * sight;
        } else {
          const reach = a.d.melee ? 220 : a.d.range + 60;
          ok = dE < reach * reach && dPE < 420 * 420;
        }
        if (ok && dE < bd) { bd = dE; a.tgt = e; }
      }
      // 적이 없으면 플레이어가 공격 중인 오브젝트를 함께 공격
      if (!a.tgt && fo && (!a.d.melee || Math.hypot(fo.x - p.x, fo.y - p.y) < FOCUS_MELEE_RANGE)) a.tgt = fo;
    }
    const t = a.tgt && !a.tgt.dead ? a.tgt : null;
    const isObj = t && !t.d; // 오브젝트(장애물/상자 등)

    // ---- 이동 목표 ----
    let gx, gy, stop = 8, spd = a.d.speed;
    const slotPos = () => {
      if (hold) return [hold.x, hold.y];
      if (escort) {
        const n = a.d.melee ? Math.max(1, nMelee) : Math.max(1, nRanged);
        const ang = (a.d.melee ? 0 : Math.PI / Math.max(2, n)) + a.slot * (Math.PI * 2 / n) + Math.PI / 2;
        const rad = a.d.melee ? 30 : 58;
        return [p.x + Math.cos(ang) * rad, p.y + Math.sin(ang) * rad];
      }
      const ring = Math.floor((a.slot + (a.d.melee ? 0 : 3)) / 6), ang = (a.slot + (a.d.melee ? 0 : 3)) * (Math.PI * 2 / 6) + ring * 0.5 + Math.PI / 2;
      const rad = 44 + ring * 26;
      return [p.x + Math.cos(ang) * rad, p.y + Math.sin(ang) * rad];
    };
    [gx, gy] = slotPos();
    if (t) {
      const dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1;
      setFacing(a, dx, dy);
      const tr = t.r || 12;
      if (a.d.melee) {
        if (!(escort || hold) || isObj) { gx = t.x; gy = t.y; stop = a.d.range * 0.5 + tr; }
        else {
          // 호위·지키기: 인식 범위(기준점) 안에서만 적에게 다가감
          const ex = t.x - c.x, ey = t.y - c.y, el = Math.hypot(ex, ey) || 1, lim = Math.min(MELEE_GUARD, el);
          gx = c.x + ex / el * lim; gy = c.y + ey / el * lim; stop = 4;
        }
        if (d < a.d.range + tr && a.cd <= 0) {
          a.cd = allyRate(a);
          const ang = Math.atan2(dy, dx);
          if (a.d.aoe) {
            allySlash(a, ang, Math.PI * 2, 'spin');
            for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - a.x, e.y - a.y) < a.d.range + e.r) damageEnemy(e, dmg, e.x - a.x, e.y - a.y, ah);
            if (isObj) damageObject(t, dmg);
          } else {
            allySlash(a, ang, 1.7, 'slash');
            if (isObj) damageObject(t, dmg); else damageEnemy(t, dmg, dx, dy, ah);
          }
          SFX.play('slash');
        }
      } else {
        if (d > a.d.range) { gx = t.x; gy = t.y; stop = a.d.range * 0.7; }   // 대상은 인식 범위 안이라 플레이어에게서 멀리 가지 않음
        if (d < a.d.range + 20 && a.cd <= 0 && lineOfSight(a.x, a.y, t.x, t.y)) {
          a.cd = allyRate(a);
          const base = Math.atan2(dy, dx), n = a.d.count || 1;
          for (let k = 0; k < n; k++) {
            const ang = base + rand(-(a.d.spread || 0.04), a.d.spread || 0.04), sp = a.d.bspeed || (a.d.proj === 'magic' ? 420 : 520);
            G.bullets.push({ size: 1, x: a.x + Math.cos(ang) * 10, y: a.y + Math.sin(ang) * 10, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
              dmg, life: (a.d.range + 40) / sp, max: (a.d.range + 40) / sp, proj: a.d.proj, pierce: !!a.d.pierce, explode: 0, hit: [], ang, how: ah });
          }
          SFX.play(a.d.proj === 'magic' ? 'magic' : a.d.proj === 'spark' ? 'spark' : 'shoot');
        }
      }
    }
    if (!hold && !t && dp > 160) spd *= 1.5;
    if (!hold && escort && dp > 90) spd *= 1.4;
    if (!hold && dp > (escort ? 340 : 650) && G.dying <= 0) { const q = randomFloorNear(p.x, p.y, 30, 60, 10); if (q) { a.x = q.x; a.y = q.y; } }
    const vx = gx - a.x, vy = gy - a.y, dl = Math.hypot(vx, vy);
    if (dl > stop) {
      let mx = vx / dl, my = vy / dl;
      if (dl > 40 && !hold && (!t || escort) && G.mode === 'survival' && !lineOfSight(a.x, a.y, gx, gy)) { const f = flowDir(a); if (f) { mx = f.x; my = f.y; } }
      const step = Math.min(dl - stop, spd * dt);
      moveEntity(a, mx * step, my * step);
      a.moving = true; a.anim += dt * 8;
      if (!t) { setFacing(a, mx, my); }
    } else a.moving = false;
  }
  // 동료끼리 밀어내기
  const al = G.allies;
  for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
    const a = al[i], b = al[j];
    if (a.dead || b.dead) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
    if (d < m && d > 0.01) { const push = (m - d) / 2; moveEntity(a, -dx / d * push, -dy / d * push); moveEntity(b, dx / d * push, dy / d * push); }
  }
  G.allies = G.allies.filter(a => !a.dead);
}
// 플레이어가 친 오브젝트를 용병이 기억하는 시간, 근접 용병이 가서 칠 최대 거리(플레이어 기준)
const FOCUS_TIME = 4, FOCUS_MELEE_RANGE = 300;
function setFocus(o) {
  if (!G || G.mode === 'stage' || !o || o.hp === undefined || o.dead) return;
  G.focus = { o, t: G.time };
}
// 생존 모드 드랍 확률: 장비 1%, 골드 2%, 체력 회복 물약 2% (각각 독립 판정)
const SURV_DROP = { item: 0.005, gold: 0.02, heal: 0.02 };
const SURV_STALLS = false;   // 생존 노점: 보류(코드는 유지)
function survivalDrop(e) {
  if (e.boss) return; // 보스는 아래 공통 처리에서 장비/물약 드랍
  if (Math.random() < SURV_DROP.item * lootMul(PLAYER)) dropPickup({ kind: 'item', item: randomEquipment(G.idx) }, e.x, e.y);
  if (Math.random() < SURV_DROP.gold) dropCoin(e.x, e.y, randi(3, 8) + G.sv.day * 2);
  if (Math.random() < SURV_DROP.heal) dropPickup({ kind: 'item', item: createItem(Math.random() < 0.8 ? 'potion' : 'bigpotion') }, e.x, e.y);
}
// 하루가 지날 때마다 몬스터 체력·공격력 +10% (1일차 100%, 2일차 110%, ...)
function applySurvivalScale() {
  const m = 1 + (G.sv.day - 1) * 0.1;
  G.def.hpMul = m; G.def.dmgMul = m;
}
function damageAlly(a, dmg) {
  if (a.dead) return;
  const real = Math.max(1, Math.round(dmg * DIFF.enemyDmg * 20 / (20 + a.def)));
  a.hp -= real; a.flash = 0.1;
  G.texts.push({ x: a.x, y: a.y - 30, s: '-' + real, color: '#ffa0a0', size: 10, t: 0.5 });
  if (a.hp <= 0) {
    a.dead = true;
    burst(a.x, a.y - 12, 20, ['#62dc62', '#ffffff', '#e8403c'], 150, 0.6, 3, 300);
    notify(`${a.name} 쓰러짐...`, '#ff8080');
  }
}
function damageCrystal(dmg) {
  const c = G.crystal;
  if (!c || G.dying > 0) return;
  c.chp -= dmg * DIFF.enemyDmg; c.flash = 0.08;
  if (Math.random() < 0.3) burst(c.x, c.y - 30, 3, ['#7cc4ff', '#ffffff'], 80, 0.3, 2, 200);
  if (c.chp <= 0) {
    c.chp = 0; G.dying = 1.8; G.crystalBroken = true;
    explosionFx(c.x, c.y - 20, 90);
    banner('수호석이 파괴되었습니다!', '', '#ff5050');
    SFX.play('die');
  }
}

// ---------------- 적 타겟 / 공격 ----------------
function enemyTarget(e) {
  if (G.mode === 'stage') return PLAYER;
  if (!e.tgt || e.tgt.dead || G.time > (e.tgtUntil || 0)) {
    e.tgtUntil = G.time + rand(0.35, 0.6);
    let best = PLAYER, bd = G.dying > 0 ? 1e12 : dist2(e.x, e.y, PLAYER.x, PLAYER.y);
    for (const a of G.allies) {
      if (!a.recruited || a.dead) continue;
      const d = dist2(e.x, e.y, a.x, a.y);
      if (d < bd) { bd = d; best = a; }
    }
    if (G.crystal && !e.boss) {
      // 수호석을 우선 노림 (근처에 다른 대상이 없으면)
      const dc = Math.max(0, Math.hypot(e.x - G.crystal.x, e.y - G.crystal.y) - 170);
      if (dc * dc < bd) best = G.crystal;
    }
    e.tgt = best;
  }
  return e.tgt;
}
function hitTarget(t, dmg) {
  if (t === PLAYER) damagePlayer(dmg);
  else if (t.isAlly) damageAlly(t, dmg);
  else if (t.isCrystal) damageCrystal(dmg);
}
function ebulletHitOthers(b) {
  for (const a of G.allies) {
    if (!a.recruited || a.dead) continue;
    if (dist2(b.x, b.y, a.x, a.y) < (a.r + 4) * (a.r + 4)) { damageAlly(a, b.dmg); return true; }
  }
  const c = G.crystal;
  if (c && dist2(b.x, b.y, c.x, c.y) < (c.r + 4) * (c.r + 4)) { damageCrystal(b.dmg); return true; }
  return false;
}
function onEnemyKilled(e) {
  const p = PLAYER;
  if (e.finalBoss && G.mode === 'survival') { G.boss = null; G.sv.winT = 1.5; banner('최종 보스 격파!', '구조대가 도착합니다', '#f0d890'); }
  if (p.lifesteal && G.dying <= 0) p.hp = Math.min(p.maxHp, p.hp + p.lifesteal);
}
function onBarrierBroken(o) {
  const bt = BARRIER_TIERS[o.tier];
  G.map.T[o.ty * MAP_W + o.tx] = 0;
  G.flowT = 0;
  // 미니맵 갱신
  G.minimap.getContext('2d').fillStyle = 'rgba(150,150,170,0.75)';
  G.minimap.getContext('2d').fillRect(o.tx * G.mmS, o.ty * G.mmS, G.mmS, G.mmS);
  burst(o.x, o.y - 10, 24, bt.debris, 170, 0.7, 4, 400);
  G.shake = Math.max(G.shake, 5);
  SFX.play('explode');
  G.texts.push({ x: o.x, y: o.y - 30, s: bt.name + ' 파괴!', color: bt.col, size: 12, t: 1 });
}

// ---------------- 모드 갱신 진입점 ----------------
// 플레이어 주변 일정 반경의 타일을 '탐색됨'으로 표시
const SEEN_R = 9;
function markSeen() {
  const px = Math.floor(PLAYER.x / TILE), py = Math.floor(PLAYER.y / TILE);
  for (let y = py - SEEN_R; y <= py + SEEN_R; y++) for (let x = px - SEEN_R; x <= px + SEEN_R; x++) {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
    if ((x - px) * (x - px) + (y - py) * (y - py) <= SEEN_R * SEEN_R) G.seen[y * MAP_W + x] = 1;
  }
}
function isSeen(x, y) {
  if (!G.seen) return true;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  return tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && G.seen[ty * MAP_W + tx] === 1;
}
function modeUpdate(dt) {
  const p = PLAYER;
  G.seenT -= dt;
  if (G.seenT <= 0) { G.seenT = 0.15; markSeen(); }
  if (p.regen && G.dying <= 0) p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
  if (G.mode === 'survival') updateSurvival(dt);
  else if (G.mode === 'coop') { updateCoop(dt); updateCrystalGuard(dt); }
  updateAllies(dt);
  if (G.crystal) G.crystal.flash -= dt;
}
function restartMode() {
  if (Net.playing) { STATE = 'title'; return; }   // 방에서 시작한 게임은 대기방으로 돌아가 다시 시작
  if (G.mode === 'survival') startSurvival(PLAYER.job);
  else if (G.mode === 'coop') startCoop(PLAYER.job);
  else retryStage();
}
