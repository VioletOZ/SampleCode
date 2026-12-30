'use strict';
// ============================================================
//  게임플레이: 플레이어, 적, 탄, 오브젝트, 미션
// ============================================================
let G = null;          // 현재 스테이지 상태
let PLAYER = null;     // 스테이지 사이에 유지되는 플레이어
let STATE = 'title';
let SNAPSHOT = null;   // 스테이지 시작 시점 (재도전용)
const GHOST_LIFE = 0.25;
const MUZZLE_LIFE = 0.06;   // 총구 섬광
const PROJ_COLOR = { bullet: '#ffe08a', pellet: '#ffd070', bolt: '#f0d890', knife: '#dfe5ee', ice: '#a8e8ff', magic: '#7cc4ff', flame: '#f58a28', orb: '#c86cff', spark: '#ffffff' };
const DUST = ['#c8b898', '#9a8a70'];   // 대쉬 잔상이 흐려지는 시간
const FIST = { melee: true, dmg: 7, rate: 0.38, range: 54, arc: 1.6, combo: RAID_DATA.weapons.sword.combo };

// ---------------- 플레이어 ----------------
// job = 직업(data/classes.js). 스테이지는 검사만
function newPlayer(job = 'swordsman') {
  const start = CLASS_DATA[job].start;
  const p = {
    x: 0, y: 0, r: 9, hp: 100, maxHp: 100, gold: 120, job,
    equip: { weapon: createItem(start, 0), helmet: null, armor: null, gloves: null, boots: null, relic: null },
    bag: new Array(10).fill(null),
    totalKills: 0, totalGold: 0,
  };
  p.bag[0] = createItem('potion'); p.bag[0].qty = 2;
  [start, 'potion'].forEach(k => discover('items', k));
  resetPlayerRuntime(p);
  recalc(p); p.hp = p.maxHp;
  return p;
}
function resetPlayerRuntime(p) {
  Object.assign(p, { dir: { x: 0, y: 1 }, aim: Math.PI / 2, atk: newAttack(), atkAcc: 0, tap: false, aimT: 0, dashCd: 0, dashBuf: 0, dashT: 0, muzzle: 0, lean: 0, dashV: { x: 0, y: 0 },
    invuln: 0, flash: 0, anim: 0, moving: false, up: false, flip: false, face: 0, lastSwap: -1, swing: 0, recoil: 0, act: null, raised: false });
}
function recalc(p) {
  const st = { def: 0, hp: 0, spd: 0, dash: 0, dmg: 0, rate: 0 };
  for (const k of EQUIP_SLOTS) { const it = p.equip[k]; if (it && it.s) for (const s in it.s) st[s] += it.s[s]; }
  const a = p.aug || {}; // 협동 모드 증강
  p.def = st.def + (a.def || 0); p.maxHp = 100 + st.hp + (a.hp || 0); p.speed = 150 + st.spd + (a.spd || 0);
  p.dashMax = Math.max(0.2, (0.6 - st.dash) * (1 - (a.dash || 0) / 100));
  p.dmgMul = 1 + (st.dmg + (a.dmg || 0)) / 100; p.rateMul = 1 / (1 + (st.rate + (a.rate || 0)) / 100);
  p.multishot = a.multi || 0; p.regen = (a.regen || 0) + relicVal(p, 'relic_core'); p.lifesteal = a.steal || 0; p.rangeBonus = a.range || 0; p.magnet = 80 + (a.magnet || 0);
  if (p.hp > p.maxHp) p.hp = p.maxHp;
}
const MAX_STACK = 99;
function bagAdd(p, it) {
  if (it.slot === 'use') {
    const same = p.bag.find(b => b && b.key === it.key);   // 소모품은 종류마다 한 칸, 최대 MAX_STACK개(넘으면 줍지 않음)
    if (same) { if (same.qty + (it.qty || 1) > MAX_STACK) return false; same.qty += it.qty || 1; discover('items', it.key); return true; }
  }
  const i = p.bag.indexOf(null);
  if (i < 0) return false;
  p.bag[i] = it;
  discover('items', it.key);
  return true;
}
// 가방에 못 넣을 때 안내 문구
function bagFullMsg(p, it) { return it.slot === 'use' && p.bag.some(b => b && b.key === it.key) ? `${it.name}은(는) 최대 ${MAX_STACK}개까지 가질 수 있습니다` : '가방이 가득 찼습니다! (최대 10칸)'; }
function bagCount(p) { return p.bag.filter(Boolean).length; }
function useItem(p, i) {
  const it = p.bag[i];
  if (!it || it.slot !== 'use') return false;
  if (p.hp >= p.maxHp) { notify('체력이 이미 가득 찼습니다', '#f0d890'); SFX.play('error'); return false; }
  p.hp = Math.min(p.maxHp, p.hp + it.heal);
  it.qty--; if (it.qty <= 0) p.bag[i] = null;
  SFX.play('heal');
  if (G && STATE !== 'shop') {
    addText(p.x, p.y - 30, '+' + it.heal, '#62dc62');
    for (let k = 0; k < 12; k++) addParticle(p.x + rand(-10, 10), p.y - rand(0, 24), rand(-20, 20), rand(-60, -20), '#62dc62', 0.6, 3);
  }
  return true;
}
function equipFromBag(p, i) {
  const it = p.bag[i];
  if (!it) return;
  if (it.slot === 'use') { useItem(p, i); return; }
  if (!jobWeapon(p, it)) { notify(T('{0}은(는) 쓸 수 없는 무기입니다', T(jobOf(p).name)), '#ff6060'); SFX.play('error'); return; }
  const old = p.equip[it.slot];
  p.equip[it.slot] = it; p.bag[i] = old || null;
  recalc(p); SFX.play('equip');
}
function unequip(p, slot) {
  const it = p.equip[slot];
  if (!it) return;
  const i = p.bag.indexOf(null);
  if (i < 0) { notify('가방이 가득 찼습니다', '#ff6060'); SFX.play('error'); return; }
  p.bag[i] = it; p.equip[slot] = null; recalc(p); SFX.play('equip');
}
function swapWeapon(p) {
  const idx = p.bag.map((it, i) => (it && it.slot === 'weapon' && jobWeapon(p, it) ? i : -1)).filter(i => i >= 0);
  if (!idx.length) { notify('교체할 무기가 없습니다', '#f0d890'); SFX.play('error'); return; }
  const next = idx.find(i => i > p.lastSwap);
  const i = next !== undefined ? next : idx[0];
  const it = p.bag[i];
  p.bag[i] = p.equip.weapon || null;
  p.equip.weapon = it; p.lastSwap = i; p.swapAt = G.time;
  SFX.play('equip');
  addText(p.x, p.y - 36, it.name, RARITY_COLOR[it.rarity]);
}
function quickPotion(p) {
  let best = -1;
  p.bag.forEach((it, i) => { if (it && it.slot === 'use' && (best < 0 || (it.heal < p.bag[best].heal && p.maxHp - p.hp < 70))) best = i; });
  if (best < 0) { notify('물약이 없습니다', '#ff6060'); SFX.play('error'); return; }
  useItem(p, best);
}
function snapshotPlayer() { return JSON.stringify({ hp: PLAYER.hp, gold: PLAYER.gold, equip: PLAYER.equip, bag: PLAYER.bag, totalKills: PLAYER.totalKills, totalGold: PLAYER.totalGold }); }
function restorePlayer(s) {
  const d = JSON.parse(s);
  Object.assign(PLAYER, d);
  resetPlayerRuntime(PLAYER); recalc(PLAYER);
}

// ---------------- 이펙트 ----------------
function addParticle(x, y, vx, vy, color, life, size = 3, grav = 0) {
  if (G.particles.length > 600) return;
  G.particles.push({ x, y, vx, vy, color, life, max: life, size, grav });
}
function burst(x, y, n, colors, spd = 120, life = 0.5, size = 3, grav = 200) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(spd * 0.3, spd);
    addParticle(x, y, Math.cos(a) * s, Math.sin(a) * s - 40, pick(colors), rand(life * 0.5, life), size, grav);
  }
}
function addText(x, y, s, color = '#fff', size = 12) { G.texts.push({ x, y, s: String(s), color, size, t: 0.9 }); }
function notify(s, color = '#fff') {
  if (G) G.notice = { s, color, t: 1.6 };
  if (typeof UI !== 'undefined') UI.msg = { s, c: color, t: 2 };
}
function banner(text, sub, color = '#f0d890') { G.banners.push({ text, sub, color, t: 2.8 }); }

// ---------------- 스테이지 시작 ----------------
function startStage(idx) {
  const def = STAGES[idx];
  MAP_W = 50; MAP_H = 38;
  const map = generateMap();
  G = {
    mode: 'stage', allies: [], dark: 0, allyBuff: 0,
    idx, def, map, theme: THEMES[def.theme],
    enemies: [], bullets: [], ebullets: [], pickups: [], objects: [], particles: [], texts: [], slashes: [], booms: [], ghosts: [], banners: [], sparks: [], chain: { n: 0, t: 0 },
    missions: def.missions.map(m => Object.assign({ progress: 0, done: false }, m)),
    cam: { x: 0, y: 0 }, shake: 0, time: 0, kills: 0, goldStart: PLAYER.gold, exitOpen: false, boss: null,
    flow: null, flowT: 0, spawnT: 6, notice: null, dying: 0, occupied: new Set(),
  };
  G.tiles = renderTiles(map, G.theme, randi(1, 99999));
  G.minimap = renderMinimap(map);
  resetPlayerRuntime(PLAYER);
  recalc(PLAYER);
  SNAPSHOT = { idx, data: snapshotPlayer() };
  // 스테이지 시작 시 최대 체력의 50% 회복
  PLAYER.hp = Math.min(PLAYER.maxHp, Math.max(PLAYER.hp, 1) + Math.round(PLAYER.maxHp * 0.5));

  const sp = map.spawn;
  PLAYER.x = (sp.x + 2) * TILE + 16; PLAYER.y = (sp.y + sp.h / 2) * TILE;
  G.portal = { x: (sp.x + sp.w / 2) * TILE + 16, y: (sp.y + sp.h / 2) * TILE, open: false };
  for (let y = sp.y; y < sp.y + sp.h; y++) for (let x = sp.x; x < sp.x + sp.w; x++) G.occupied.add(x + ',' + y);
  G.cam.x = clamp(PLAYER.x - VIEW_W / 2, 0, MAP_W * TILE - VIEW_W);
  G.cam.y = clamp(PLAYER.y - VIEW_H / 2, 0, MAP_H * TILE - VIEW_H);
  populate();
  computeFlow(PLAYER.x, PLAYER.y);
  STATE = 'intro'; G.introT = 0;
}
function roomPoint(r) {
  for (let t = 0; t < 60; t++) {
    const tx = randi(r.x + 1, r.x + r.w - 2), ty = randi(r.y + 1, r.y + r.h - 2), k = tx + ',' + ty;
    if (G.map.T[ty * MAP_W + tx] === 0 && !G.occupied.has(k)) {
      G.occupied.add(k);
      return { x: tx * TILE + 16, y: ty * TILE + 16 };
    }
  }
  return null;
}
function populate() {
  const map = G.map, def = G.def;
  const normal = map.rooms.filter(r => r.kind === 'normal');
  const placeIn = (n, fn) => {
    const order = shuffle(normal.slice());
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < order.length; tries++) {
        const p = roomPoint(order[(i + tries) % order.length]);
        if (p) { fn(p.x, p.y); break; }
      }
    }
  };
  // 미션 오브젝트
  for (const m of G.missions) {
    if (m.type === 'collect') placeIn(m.count, (x, y) => G.pickups.push({ kind: 'mission', target: m.target, x, y, z: 0, vz: 0, vx: 0, vy: 0, t: rand(0, 6) }));
    if (m.type === 'destroy') placeIn(m.count, (x, y) => G.objects.push({ type: 'totem', x, y, r: 13, hp: Math.round(90 * def.hpMul), solid: true, cd: rand(1, 3), flash: 0 }));
    if (m.type === 'rescue') placeIn(m.count, (x, y) => {
      G.objects.push({ type: 'npc', x, y, r: 10, solid: false, spr: getChar('villager', 2, def.rescuePal), t: rand(0, 6) });
      // 감시병
      for (let k = 0; k < 2; k++) {
        const gx = x + rand(-48, 48), gy = y + rand(-48, 48);
        if (!blockedAt(gx, gy, 11)) G.enemies.push(makeEnemy(pick(def.enemies), gx, gy));
      }
    });
  }
  // 보스
  const br = map.boss;
  const boss = makeEnemy(def.boss, (br.x + br.w / 2) * TILE, (br.y + br.h / 2) * TILE);
  G.enemies.push(boss); G.boss = boss;
  for (let k = 0; k < 2; k++) { const p = roomPoint(br); if (p) G.enemies.push(makeEnemy(pick(def.enemies), p.x, p.y)); }
  const bc = roomPoint(br); if (bc) G.objects.push({ type: 'chest', x: bc.x, y: bc.y, r: 12, solid: true, rarity: 2 });
  // 일반 적
  placeIn(def.count, (x, y) => G.enemies.push(makeEnemy(pick(def.enemies), x, y)));
  // 상자, 통, 보물상자
  placeIn(12, (x, y) => G.objects.push({ type: 'crate', x, y, r: 12, hp: 18, solid: true, flash: 0 }));
  placeIn(7, (x, y) => G.objects.push({ type: 'barrel', x, y, r: 11, hp: 8, solid: true, flash: 0 }));
  placeIn(2, (x, y) => G.objects.push({ type: 'chest', x, y, r: 12, solid: true, rarity: 0 }));
}

// ---------------- 적 ----------------
const STAGE_HP_BOOST = 1.5;   // 스테이지 모드 일반·보스 몬스터 체력(사용자 결정 2026-12-30, 오브젝트는 그대로)
function makeEnemy(key, x, y) {
  let d = ENEMY_DEFS[key];
  const hm = G.def.hpMul;
  if (G.def.dmgMul && G.def.dmgMul !== 1) d = Object.assign({}, d, { dmg: d.dmg * G.def.dmgMul }); // 생존 모드 일차별 공격력
  const hp = Math.round(d.hp * (d.boss ? 1 : hm) * DIFF.enemyHp * (G.mode === 'stage' ? STAGE_HP_BOOST : 1));
  return {
    key, d, x, y, r: d.r, hp, maxHp: hp, speed: d.speed * (d.boss ? 1 : rand(0.9, 1.1)), alert: false,
    cd: rand(0.6, d.fire || 1.5), atkCd: 0, flash: 0, kx: 0, ky: 0, wander: { x: 0, y: 0, t: 0 }, anim: rand(0, 4),
    flip: false, up: false, face: 0, moving: false, spr: getChar(d.spr, d.scale || 2, d.pal || null), boss: !!d.boss,
    pi: 0, pt: 2, chargeT: 0, windup: 0, spiralT: 0, spiralA: 0, spiralCd: 0, los: false, losT: rand(0, 0.2), strafe: Math.random() < 0.5 ? 1 : -1, ...enemyFx(),
  };
}
function enemyShoot(x, y, a, speed, proj, dmg) {
  G.ebullets.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 3.5, proj, dmg, t: 0 });
}
function updateEnemy(e, dt) {
  const p = enemyTarget(e), dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
  tickEnemyFx(e, dt);
  if (e.stop > 0) return;   // 맞은 순간 잠깐 멈춤
  recoverPoise(e, dt);
  e.atkCd -= dt; e.cd -= dt;
  if (e.kx || e.ky) {
    const x0 = e.x, y0 = e.y;
    moveEntity(e, e.kx * dt, e.ky * dt);
    if (feelOn()) { feelWall(e, x0, y0, e.kx * dt, e.ky * dt); if (e.dead) return; }
    const f = Math.pow(0.0005, dt); e.kx *= f; e.ky *= f;
    if (Math.abs(e.kx) + Math.abs(e.ky) < 5) e.kx = e.ky = 0;
  }
  e.losT -= dt;
  if (e.losT <= 0) { e.los = d < 520 && lineOfSight(e.x, e.y, p.x, p.y); e.losT = rand(0.15, 0.3); }
  if (tickStatus(e, dt)) { e.moving = false; return; }   // 빙결·지속 피해로 쓰러짐
  if (e.stun > 0) { e.stun -= dt; e.moving = false; return; }
  if (G.dying > 0) { e.moving = false; return; }
  if (!e.alert) {
    if (d < (e.boss ? 300 : 320) && e.los) alertEnemy(e);
    e.wander.t -= dt;
    if (e.wander.t <= 0) {
      e.wander.t = rand(1, 2.5);
      const a = rand(0, Math.PI * 2), go = !e.boss && Math.random() < 0.6;
      e.wander.x = go ? Math.cos(a) : 0; e.wander.y = go ? Math.sin(a) : 0;
      if (go) setFacing(e, e.wander.x, e.wander.y);
    }
    moveEntity(e, e.wander.x * e.speed * 0.35 * dt, e.wander.y * e.speed * 0.35 * dt);
    e.moving = !!(e.wander.x || e.wander.y);
    if (e.moving) e.anim += dt * 5;
    return;
  }
  setFacing(e, dx, dy);
  if (e.atkT > 0) {   // 준비 동작: 멈춰 있다가 끝날 때 공격
    e.atkT -= dt; e.moving = false;
    if (e.atkT <= 0) enemyStrike(e, p, dx, dy, d);
    return;
  }
  if (e.boss) { updateBoss(e, dt, d, dx, dy); return; }
  let vx = 0, vy = 0;
  const speed = enemySpeed(e);
  const chase = () => {
    if (e.los || d < 40) return { x: dx / d, y: dy / d };
    return flowDir(e) || { x: dx / d, y: dy / d };
  };
  if (e.d.ai === 'melee') {
    const v = chase(); vx = v.x * speed; vy = v.y * speed;
    if (d < e.r + p.r + 6 && e.atkCd <= 0 && G.enemies.filter(o => o.atkT > 0 && o.tgt === e.tgt && o.d.ai === 'melee').length < COMBAT.attackers) e.atkT = COMBAT.windup;
  } else {
    if (e.los) {
      const keep = e.d.keep;
      if (d > keep + 50) { vx = dx / d * speed; vy = dy / d * speed; }
      else if (d < keep - 40) { vx = -dx / d * speed; vy = -dy / d * speed; }
      else { vx = -dy / d * speed * 0.6 * e.strafe; vy = dx / d * speed * 0.6 * e.strafe; if (Math.random() < dt * 0.5) e.strafe *= -1; }
      if (e.cd <= 0 && d < 420) e.atkT = COMBAT.windup;
    } else { const v = chase(); vx = v.x * speed; vy = v.y * speed; }
  }
  moveEntity(e, vx * dt, vy * dt);
  e.moving = !!(vx || vy);
  if (e.moving) e.anim += dt * 7;
}
function enemyStrike(e, p, dx, dy, d) {
  if (e.boss || e.d.ai === 'melee') {
    e.atkCd = e.boss ? 1 : 0.9;
    if (d < e.r + p.r + 16) hitTarget(p, e.d.dmg);   // 그 사이 벗어났으면 빗나감
    return;
  }
  e.cd = e.d.fire * rand(0.8, 1.25) * DIFF.enemyFire;
  const a = Math.atan2(dy, dx);
  if (e.d.ai === 'caster') for (let k = -1; k <= 1; k++) enemyShoot(e.x, e.y, a + k * 0.26, e.d.bspeed, 'fire', e.d.dmg);
  else enemyShoot(e.x, e.y, a + rand(-0.05, 0.05), e.d.bspeed, 'arrow', e.d.dmg);
  SFX.play('eshoot');
}
function alertEnemy(e) {
  if (e.alert) return;
  e.alert = true;
  if (e.boss) {
    SFX.play('roar'); G.shake = 10;
    banner('⚠ ' + e.d.name + ' 등장!', '보스를 처치하세요', '#ff5050');
  } else { G.texts.push({ x: e.x, y: e.y - e.spr.h, s: '!', color: '#f0d890', size: 16, t: 0.6 }); SFX.play('alert'); }
}
function updateBoss(e, dt, d, dx, dy) {
  const rage = e.hp / e.maxHp < 0.5, p = e.tgt || PLAYER;
  if (e.chargeT > 0) {
    e.chargeT -= dt;
    moveEntity(e, e.cvx * dt, e.cvy * dt);
    if (Math.random() < 0.6) addParticle(e.x + rand(-16, 16), e.y, rand(-20, 20), rand(-40, -10), '#a08a70', 0.4, 4);
    if (d < e.r + p.r + 4 && e.atkCd <= 0) { hitTarget(p, e.d.dmg * 1.3); e.atkCd = 0.6; }
    e.moving = true; e.anim += dt * 14;
    return;
  }
  if (e.windup > 0) {
    e.windup -= dt; e.moving = false;
    if (e.windup <= 0) { e.cvx = dx / d * 400; e.cvy = dy / d * 400; e.chargeT = 0.7; SFX.play('dash'); }
    return;
  }
  if (e.spiralT > 0) {
    e.spiralT -= dt; e.spiralCd -= dt;
    if (e.spiralCd <= 0) {
      e.spiralCd = rage ? 0.07 : 0.1; e.spiralA += 0.42;
      const arms = rage ? 4 : 3;
      for (let k = 0; k < arms; k++) enemyShoot(e.x, e.y, e.spiralA + k * Math.PI * 2 / arms, 150, 'orb', e.d.dmg * 0.5);
    }
  }
  const v = e.los ? { x: dx / d, y: dy / d } : (flowDir(e) || { x: dx / d, y: dy / d });
  if (d > 80) { moveEntity(e, v.x * enemySpeed(e) * dt, v.y * enemySpeed(e) * dt); e.moving = true; e.anim += dt * 5; } else e.moving = false;
  if (d < e.r + p.r + 4 && e.atkCd <= 0) e.atkT = COMBAT.windup;
  e.pt -= dt;
  if (e.pt <= 0) {
    const pats = e.patterns || e.d.patterns, pat = pats[e.pi++ % pats.length];
    e.pt = (rage ? 1.7 : 2.5) * DIFF.bossPattern;
    const a0 = Math.atan2(dy, dx);
    if (pat === 'radial') {
      const n = rage ? 22 : 15, off = rand(0, 1);
      for (let i = 0; i < n; i++) enemyShoot(e.x, e.y, off + i / n * Math.PI * 2, 140, 'orb', e.d.dmg * 0.5);
      if (rage) setTimeoutGame(0.35, () => { for (let i = 0; i < n; i++) enemyShoot(e.x, e.y, off + (i + 0.5) / n * Math.PI * 2, 120, 'orb', e.d.dmg * 0.5); });
      SFX.play('magic');
    } else if (pat === 'spread') {
      const n = rage ? 4 : 3;
      for (let i = -n; i <= n; i++) enemyShoot(e.x, e.y, a0 + i * 0.13, 230, 'fire', e.d.dmg * 0.55);
      SFX.play('eshoot');
    } else if (pat === 'charge') {
      e.windup = 0.65; G.texts.push({ x: e.x, y: e.y - e.spr.h, s: '!!', color: '#ff5050', size: 20, t: 0.7 });
    } else if (pat === 'spiral') {
      e.spiralT = 2; e.spiralCd = 0;
    } else if (pat === 'summon') {
      const n = Math.min(rage ? 3 : 2, 34 - G.enemies.length);
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), x = e.x + Math.cos(a) * 50, y = e.y + Math.sin(a) * 50;
        if (blockedAt(x, y, 10)) continue;
        const m = makeEnemy(e.d.summon, x, y); m.alert = true; G.enemies.push(m);
        burst(x, y - 10, 14, ['#9a48d8', '#3e4a66', '#ffffff'], 100, 0.5, 3, 0);
      }
      SFX.play('magic');
    }
  }
}
const TIMERS = [];
function setTimeoutGame(t, fn) { TIMERS.push({ t, fn, g: G }); }

function enemyDeathFx(e) {
  burst(e.x, e.y - e.spr.h / 2, e.boss ? 60 : 16, [e.d.blood, PAL.K, '#ffffff'], e.boss ? 260 : 150, 0.7, e.boss ? 5 : 3, 300);
}
function damageEnemy(e, dmg, kx, ky, hit = OTHER_HIT) {
  if (e.dead) return;
  hitFx(e, kx, hit);
  if (G.raid) { if (hit.own) Raid.predictHit(e, kx, ky, hit); return; }   // 온라인은 서버가 판정. 맞은 반응만 먼저 보임
  if (e.boss && e.stun > 0) dmg *= COMBAT.bossStunDmg;
  dmg = hitBonus(e, dmg, hit);
  const real = Math.max(1, Math.round(dmg - (e.d.def || 0)));
  e.hp -= real;
  alertEnemy(e);
  applyStatus(e, hit, real);
  e.hitDir = { x: kx, y: ky };
  if (!e.boss) pushEnemy(e, kx, ky, hit, real);
  hitReact(e, hit); hitText(e, real, hit);
  if (feelOn()) feelHit(e, kx, ky, hit, real);
  e.chill = Math.max(e.chill, hit.chill || 0);
  addPoise(e, hit.poise, hit.launch);
  if (e.hp <= 0) { killEnemy(e); if (hit.by) allyKill(hit.by, e); }
}
function pushEnemy(e, kx, ky, hit, real = 0) {
  const on = feelOn(), l = Math.hypot(kx, ky), push = on ? feelPush(e, hit) : hit.launch ? 240 : 140;
  e.slamDmg = on ? real * FEEL.wallDmg : 0;   // 밀리다 벽에 부딪히면 이만큼 추가 피해(feelWall)
  if (l > 0) { e.kx += kx / l * push; e.ky += ky / l * push; }
}
function killEnemy(e) {
  e.dead = true;
  G.kills++; PLAYER.totalKills++; onKill();
  enemyDeathFx(e);
  if (feelOn()) feelKill(e);
  if (e.boss && !e.key.startsWith('mid_')) grantRelic(e);   // 보스만 보물(중간 보스 제외)
  if (G.mode === 'survival') survivalDrop(e); // 생존: 재화 없이 아이템만
  else {
    const [g0, g1] = e.d.gold;
    const coins = e.boss ? 14 : randi(1, 2);
    for (let i = 0; i < coins; i++) dropCoin(e.x, e.y, randi(g0, g1));
    if (Math.random() < 0.09) dropPickup({ kind: 'heart' }, e.x, e.y);
    if (!e.boss && Math.random() < 0.035 * lootMul(PLAYER)) dropPickup({ kind: 'item', item: randomEquipment(G.idx) }, e.x, e.y);
  }
  progressMission('kill');
  discover('enemies', e.key);
  if (G.mode !== 'stage') onEnemyKilled(e);
  if (e.boss) {
    G.shake = 16; SFX.play('explode');
    explosionFx(e.x, e.y - 20, 80);
    dropPickup({ kind: 'item', item: randomEquipment(G.idx + 1, 1) }, e.x, e.y);
    dropPickup({ kind: 'item', item: createItem('bigpotion') }, e.x, e.y);
    banner(e.d.name + ' 격파!', '', '#f0d890');
    progressMission('boss');
  }
}

// ---------------- 플레이어 갱신 ----------------
function updatePlayer(dt) {
  const p = PLAYER;
  p.aimT -= dt; p.dashCd -= dt; p.invuln -= dt; p.flash -= dt; p.muzzle -= dt;
  p.recoil -= dt; if (p.recoil <= 0) p.swing -= dt;   // 역경직 동안 공격 동작 정지
  if (updateAction(p, dt)) return;   // 스킬 중: 스킬이 몸을 움직임(actions.js FSM)
  let mx = (kd(...KEYS.right) ? 1 : 0) - (kd(...KEYS.left) ? 1 : 0);
  let my = (kd(...KEYS.down) ? 1 : 0) - (kd(...KEYS.up) ? 1 : 0);
  if (mx || my) {
    const l = Math.hypot(mx, my); mx /= l; my /= l;
    p.dir = { x: mx, y: my }; p.moving = true;
  } else p.moving = false;
  faceMove(p);

  p.dashBuf = kp(...KEYS.dash) ? COMBAT.buffer * COMBAT_STEP : p.dashBuf - dt;
  if (p.dashBuf > 0 && p.dashCd <= 0) {   // 공격 도중에도 바로 끊고 나감
    p.dashBuf = 0; cancelByDash(p.atk, 5);
    p.dashT = 0.17; p.dashCd = p.dashMax; p.ghostT = 0;
    p.dashV = { x: p.dir.x * 728, y: p.dir.y * 728 };   // 0.17초 × 728 ≈ 124px
    SFX.play('dash'); onDashStart(p);
    burst(p.x, p.y, 8, ['#ffffff', '#7cc4ff'], 80, 0.3, 3, 0);
    burst(p.x, p.y, 6, DUST, 50, 0.35, 3, 0);
  }
  let vx, vy;
  if (p.dashT > 0) {
    p.dashT -= dt; vx = p.dashV.x; vy = p.dashV.y; onDashTick(p);
    if (p.dashT <= 0) burst(p.x, p.y, 5, DUST, 40, 0.3, 3, 0);   // 멈춘 자리 먼지
    p.ghostT -= dt;
    if (p.ghostT <= 0) {   // 잔상은 0.05초 간격(대쉬 1회에 3~4개)
      G.ghosts.push({ x: p.x, y: p.y, flip: p.flip, face: p.face, t: GHOST_LIFE });
      p.ghostT = 0.05;
    }
  } else { const sp = p.speed * (p.atk.slow > 0 ? COMBAT.slowSpeed : 1) * (p.recoil > 0 ? 0.3 : 1) * skillSpeedMul(p); vx = mx * sp; vy = my * sp; }
  moveEntity(p, vx * dt, vy * dt);
  if (p.moving) p.anim += dt * 9;

  updateAttack(p, dt);
  if (kp(...KEYS.swap)) swapWeapon(p);
  if (kp(...KEYS.potion)) quickPotion(p);
  skillInput(p);
  if (kp(...KEYS.hold) && G.mode !== 'stage') toggleHold();
  if (kp(...KEYS.talk)) openStall();
  for (let i = 0; i < 10; i++) if (kp('Digit' + ((i + 1) % 10))) { const it = p.bag[i]; if (it) { if (it.slot === 'use') useItem(p, i); else { equipFromBag(p, i); addText(p.x, p.y - 36, it.name, RARITY_COLOR[it.rarity]); } } }
}
// 바라보는 쪽 = 움직이는 쪽. 공격한 직후에는 조준한 쪽을 유지
function faceMove(p) {
  if (p.aimT > 0) return;
  p.aim = Math.atan2(p.dir.y, p.dir.x);
  setFacing(p, p.dir.x, p.dir.y);
}
function updateAttack(p, dt) {
  const w = weaponOf(p);
  if (p.atkWeapon !== w) { p.atkWeapon = w; p.atk = newAttack(); }   // 무기가 바뀌면 1타부터
  p.tap = p.tap || kp(...KEYS.attack);   // 명령 사이에 눌렀다 떼도 놓치지 않게
  p.atkAcc += dt;
  while (p.atkAcc >= COMBAT_STEP) {
    p.atkAcc -= COMBAT_STEP;
    const input = attackInput(p, p.atk, w, p.tap || kd(...KEYS.attack)), before = p.atk.charge;
    p.tap = false;
    const kind = combatStep(p.atk, input.held, w, p.rateMul * skillRateMul(p));
    chargeFx(p, before, p.atk.charge);
    if (kind) startAttack(p, kind, input.aim, w);
  }
}
function aimAssist(p, ang) {
  let best = null, bd = 1e9;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
    if (d > 380) continue;
    const a = Math.atan2(dy, dx), diff = Math.abs(angDiff(a, ang));
    if (diff > 0.36) continue;
    const score = d * (1 + diff * 3);
    if (score < bd && lineOfSight(p.x, p.y, e.x, e.y)) { bd = score; best = a; }
  }
  return best === null ? ang : best;
}
function spawnBullet(x, y, a, w, dmg, hit, lifeMul = 1, glow = null) {
  const sp = w.speed * rand(0.94, 1.06), h = hit ? hitOf(w, hit.kind) : {}, size = h.size || 1;
  G.bullets.push({ own: 'p', x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
    dmg, life: w.life * rand(0.9, 1.1) * lifeMul, max: w.life * lifeMul, proj: w.proj, pierce: !!(w.pierce || h.pierce), explode: (w.explode || 0) * size, hit: [], ang: a, how: hit, size, glow });
  return G.bullets[G.bullets.length - 1];
}
function meleeHit(x, y, ang, range, arc, dmg, hit) {
  for (const e of G.enemies) {
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y, d = Math.hypot(dx, dy);
    if (d < range + e.r && (d < 14 || Math.abs(angDiff(Math.atan2(dy, dx), ang)) < arc / 2)) damageEnemy(e, dmg, dx, dy, hit);
  }
  for (const o of G.objects) {
    if (o.dead || o.hp === undefined) continue;
    const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy);
    if (d < range + o.r && Math.abs(angDiff(Math.atan2(dy, dx), ang)) < arc / 2) { setFocus(o); damageObject(o, dmg); }
  }
  // 근접 공격은 적 탄을 튕겨냄
  for (const b of G.ebullets) {
    const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy);
    if (d < range + 8 && Math.abs(angDiff(Math.atan2(dy, dx), ang)) < arc / 2) {
      b.dead = true; reflectShot(b);
      burst(b.x, b.y - 12, 5, ['#ffffff', '#f0d890'], 80, 0.25, 2, 0);
    }
  }
}
function playerHitFx(p, real) {
  p.flash = 0.15;
  G.texts.push({ x: p.x, y: p.y - 34, s: '-' + real, color: '#ff5050', size: 14, t: 0.8 });
  burst(p.x, p.y - 12, 8, ['#e8403c', '#a01e2a'], 120, 0.4, 3, 300);
  SFX.play('hurt');
}
function damagePlayer(dmg) {
  const p = PLAYER;
  if (G.raid || p.invuln > 0 || p.dashT > 0 || G.dying > 0 || STATE !== 'play') return;
  if (actionBlocksHit(p)) return;   // 스킬 무적·반격 자세
  const real = defendHit(p, Math.max(1, Math.round(dmg * DIFF.enemyDmg * 20 / (20 + p.def))));
  p.hp -= real; p.invuln = 0.6; onHurt(p);
  G.shake = Math.max(G.shake, 6);
  playerHitFx(p, real);
  if (p.hp <= 0) {
    p.hp = 0; G.dying = 1.6;
    burst(p.x, p.y - 12, 40, ['#3a7ce0', '#7cc4ff', '#e8403c', '#ffffff'], 220, 0.9, 4, 300);
    SFX.play('die');
  }
}

// ---------------- 탄 / 폭발 ----------------
// boom: 스킬 폭발 그림(SPELL_FX 이름, 없으면 기본 원), other: 다른 참가자 폭발(설정·작게)
function explosionFx(x, y, rad, boom, other = false) {
  if (boom) playSpell(boom, x, y, rad * 2.6, { other }); else G.booms.push({ x, y, r: rad, t: 0 });
  if (!other || SETTINGS.otherFx) gfxShock(x, y, rad);
  burst(x, y, 26, ['#f0d890', '#f58a28', '#e8403c', '#ffffff'], rad * 3, 0.5, 4, 0);
  burst(x, y, 12, ['#4a4050', '#2a2234', '#6c7484'], rad * 1.5, 0.9, 5, -40);
  G.shake = Math.max(G.shake, 9);
  SFX.play('explode');
}
function explode(x, y, rad, dmg, hurtsPlayer, hit) {
  explosionFx(x, y, rad, hit && hit.boom, !!hit && !hit.own);
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < rad + e.r) damageEnemy(e, dmg * (1 - 0.5 * d / (rad + e.r)), e.x - x, e.y - y, hit);
  }
  for (const o of G.objects) {
    if (o.dead || o.hp === undefined) continue;
    if (Math.hypot(o.x - x, o.y - y) < rad + o.r) damageObject(o, dmg);
  }
  if (hurtsPlayer && Math.hypot(PLAYER.x - x, PLAYER.y - y) < rad + PLAYER.r) damagePlayer(dmg * 0.6);
}
function updateBullets(dt) {
  for (const b of G.bullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.proj === 'flame') { b.vx *= Math.pow(0.15, dt); b.vy *= Math.pow(0.15, dt); }
    if (b.proj === 'spark' && Math.random() < 0.5) addParticle(b.x, b.y - 12, rand(-30, 30), rand(-30, 30), '#7cc4ff', 0.15, 2);
    if (blocksShot(tileAtPx(b.x, b.y))) {
      b.dead = true;
      if (b.explode) explode(b.x - b.vx * dt, b.y - b.vy * dt, b.explode, b.dmg, false, b.how);
      else burst(b.x - b.vx * dt, b.y - 12 - b.vy * dt, 4, ['#ffffff', '#f0d890', '#b4bcc8'], 70, 0.25, 2, 0);
      continue;
    }
    let hitSomething = false;
    for (const e of G.enemies) {
      if (e.dead || b.hit.includes(e)) continue;
      const hr = e.r + Math.max(2, (b.proj === 'flame' ? 8 : 4) + (b.size - 1) * 15);
      if (dist2(b.x, b.y, e.x, e.y - (e.boss ? 16 : 0)) < hr * hr) {
        if (b.explode) { explode(b.x, b.y, b.explode, b.dmg, false, b.how); b.dead = true; }
        else { damageEnemy(e, b.dmg, b.vx, b.vy, b.hit.length && b.how ? { ...b.how, chained: true } : b.how); b.hit.push(e); if (!b.pierce) b.dead = true; }
        hitSomething = true; break;
      }
    }
    if (!hitSomething && !b.dead) {
      for (const o of G.objects) {
        if (o.dead || !o.solid || o.noShot || b.hit.includes(o)) continue;
        if (dist2(b.x, b.y, o.x, o.y) < (o.r + 3) * (o.r + 3)) {
          if (b.explode) { explode(b.x, b.y, b.explode, b.dmg, false, b.how); b.dead = true; }
          else { if (b.own === 'p') setFocus(o); if (o.hp !== undefined) damageObject(o, b.dmg); b.hit.push(o); if (!b.pierce || o.hp === undefined) b.dead = true; burst(b.x, b.y - 12, 3, ['#ffffff', '#c09060'], 60, 0.2, 2, 0); }
          break;
        }
      }
    }
    if (b.life <= 0 && !b.dead) { b.dead = true; if (b.explode) explode(b.x, b.y, b.explode, b.dmg, false, b.how); }
  }
  G.bullets = G.bullets.filter(b => !b.dead);

  const p = PLAYER;
  for (const b of G.ebullets) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; b.t += dt;
    if (b.life <= 0) { b.dead = true; continue; }
    if (blocksShot(tileAtPx(b.x, b.y))) { b.dead = true; burst(b.x, b.y - 12, 3, ['#ffffff', '#f58a28'], 60, 0.2, 2, 0); continue; }
    if (G.dying <= 0 && p.dashT <= 0 && !p.down && dist2(b.x, b.y, p.x, p.y) < (p.r + 4) * (p.r + 4)) {
      if (p.invuln <= 0) { damagePlayer(b.dmg); b.dead = true; }
    }
    if (!b.dead && G.mode !== 'stage' && ebulletHitOthers(b)) b.dead = true;
  }
  G.ebullets = G.ebullets.filter(b => !b.dead);
}

// ---------------- 오브젝트 / 픽업 ----------------
function damageObject(o, dmg) {
  if (o.dead || o.hp === undefined) return;
  o.hp -= dmg; o.flash = 0.08;
  if (o.hp > 0) return;
  o.dead = true;
  discover('objects', o.type);
  if (o.type === 'crate') {
    burst(o.x, o.y - 10, 14, ['#9a6230', '#5e3818', '#c08a50'], 140, 0.6, 3, 400);
    SFX.play('hit');
    const r = Math.random();
    if (r < 0.45) for (let i = 0, n = randi(1, 3); i < n; i++) dropCoin(o.x, o.y, randi(2, 6) + G.idx * 2);
    else if (r < 0.58) dropPickup({ kind: 'item', item: createItem('potion') }, o.x, o.y);
    else if (r < 0.68) dropPickup({ kind: 'heart' }, o.x, o.y);
    else if (r < 0.72) dropPickup({ kind: 'item', item: randomEquipment(G.idx) }, o.x, o.y);
  } else if (o.type === 'barrel') {
    explode(o.x, o.y - 6, 72, 45, true);
  } else if (o.type === 'totem') {
    burst(o.x, o.y - 20, 30, ['#9a48d8', '#3e4a66', '#f0d890', '#b4bcc8'], 180, 0.8, 4, 300);
    G.shake = Math.max(G.shake, 6); SFX.play('explode');
    for (let i = 0; i < 3; i++) dropCoin(o.x, o.y, randi(5, 10));
    progressMission('destroy', 'totem');
  } else if (o.type === 'barrier') onBarrierBroken(o);
}
function dropCoin(x, y, value) { dropPickup({ kind: 'coin', value }, x, y); }
function dropPickup(pk, x, y) {
  const a = rand(0, Math.PI * 2), s = rand(20, 90);
  G.pickups.push(Object.assign({ x, y, z: 4, vz: rand(120, 200), vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, delay: 0.35 }, pk));
}
function updateObjects(dt) {
  const p = PLAYER;
  for (const o of G.objects) {
    if (o.dead) continue;
    o.flash = (o.flash || 0) - dt;
    if (o.type === 'totem') {
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      o.cd -= dt;
      if (d < 280 && o.cd <= 0 && G.dying <= 0) {
        o.cd = 3.8;
        const off = rand(0, 1);
        for (let i = 0; i < 8; i++) enemyShoot(o.x, o.y, off + i / 8 * Math.PI * 2, 120, 'orb', 8);
        burst(o.x, o.y - 26, 8, ['#c86cff', '#ffffff'], 60, 0.4, 3, 0);
      }
    } else if (o.type === 'chest') {
      if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + p.r + 6) {
        o.dead = true;
        discover('objects', 'chest');
        SFX.play('pickup');
        burst(o.x, o.y - 10, 24, ['#f0d890', '#ffffff', '#f58a28'], 150, 0.7, 3, 200);
        dropPickup({ kind: 'item', item: randomEquipment(G.idx + (o.rarity >= 2 ? 1 : 0), o.rarity) }, o.x, o.y);
        for (let i = 0; i < 4; i++) dropCoin(o.x, o.y, randi(4, 9) + G.idx * 3);
        G.texts.push({ x: o.x, y: o.y - 24, s: '보물상자!', color: '#f0d890', size: 12, t: 1 });
      }
    } else if (o.type === 'npc') {
      o.t += dt;
      if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + p.r + 8) {
        o.dead = true;
        discover('objects', 'npc');
        SFX.play('pickup');
        for (let k = 0; k < 20; k++) addParticle(o.x + rand(-12, 12), o.y - rand(0, 30), rand(-10, 10), rand(-90, -40), pick(['#ffffff', '#f0d890', '#7cc4ff']), 0.9, 3);
        G.texts.push({ x: o.x, y: o.y - 34, s: '구출 완료!', color: '#7cc4ff', size: 12, t: 1.2 });
        dropCoin(o.x, o.y, 15);
        progressMission('rescue');
      }
    }
  }
  G.objects = G.objects.filter(o => !o.dead);
}
function updatePickups(dt) {
  const p = PLAYER;
  for (const k of G.pickups) {
    k.t += dt; k.delay = (k.delay || 0) - dt;
    if (k.z > 0 || k.vz > 0) {
      k.vz -= 500 * dt; k.z += k.vz * dt;
      if (k.z <= 0) { k.z = 0; k.vz = Math.abs(k.vz) > 60 ? -k.vz * 0.4 : 0; }
    }
    if (k.vx || k.vy) {
      const nx = k.x + k.vx * dt, ny = k.y + k.vy * dt;
      if (!blockedAt(nx, k.y, 4)) k.x = nx; else k.vx = -k.vx;
      if (!blockedAt(k.x, ny, 4)) k.y = ny; else k.vy = -k.vy;
      const f = Math.pow(0.05, dt); k.vx *= f; k.vy *= f;
      if (Math.abs(k.vx) + Math.abs(k.vy) < 2) k.vx = k.vy = 0;
    }
    if (G.dying > 0 || k.delay > 0) continue;
    const d = Math.hypot(p.x - k.x, p.y - k.y);
    if (k.noPick) { if (d > 48) k.noPick = false; else continue; }
    if ((k.kind === 'coin' || (k.kind === 'heart' && p.hp < p.maxHp)) && d < (p.magnet || 80)) {
      k.x += (p.x - k.x) / d * 320 * dt; k.y += (p.y - k.y) / d * 320 * dt;
    }
    if (d < p.r + 10) {
      if (k.kind === 'coin' || k.kind === 'heart') discover('objects', k.kind);
      if (k.kind === 'mission') discover('objects', k.target);
      if (k.kind === 'coin') { k.value = Math.round(k.value * (1 + relicVal(p, 'relic_seal') / 100)); p.gold += k.value; p.totalGold += k.value; k.dead = true; SFX.play('coin'); addText(k.x, k.y - 16, '+' + k.value + 'G', '#f0d890', 10); }
      else if (k.kind === 'heart') { if (p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + 15); k.dead = true; SFX.play('heal'); addText(k.x, k.y - 16, '+15', '#62dc62'); } }
      else if (k.kind === 'mission') {
        k.dead = true; SFX.play('pickup');
        burst(k.x, k.y - 10, 16, ['#f0d890', '#ffffff', '#38d0c0'], 120, 0.6, 3, 0);
        progressMission('collect', k.target);
      } else if (k.kind === 'item') {
        if (bagAdd(p, k.item)) {
          k.dead = true; SFX.play('pickup');
          addText(k.x, k.y - 20, k.item.name + ' 획득', RARITY_COLOR[k.item.rarity]);
        } else if (!k.warned || G.time - k.warned > 2) { k.warned = G.time; notify(bagFullMsg(p, k.item), '#ff6060'); }
      }
    }
  }
  G.pickups = G.pickups.filter(k => !k.dead);
}

// ---------------- 미션 ----------------
function progressMission(type, target) {
  for (const m of G.missions) {
    if (m.done || m.type !== type || (m.target && m.target !== target)) continue;
    m.progress++;
    if (m.progress >= m.count) completeMission(m);
  }
}
function completeMission(m) {
  m.done = true;
  const p = PLAYER;
  let sub = '+' + m.reward.gold + 'G';
  p.gold += m.reward.gold; p.totalGold += m.reward.gold;
  if (m.reward.item) {
    const it = randomEquipment(G.idx + (m.reward.item >= 2 ? 1 : 0), m.reward.item);
    if (bagAdd(p, it)) sub += '  ·  ' + it.name + ' 획득';
    else { dropPickup({ kind: 'item', item: it }, p.x, p.y); sub += '  ·  ' + it.name + ' (바닥에 떨어짐)'; }
  }
  banner((m.main ? '미션 완료! ' : '보너스 완료! ') + m.text, sub, m.main ? '#62dc62' : '#f0d890');
  SFX.play('mission');
  if (!G.exitOpen && G.missions.filter(x => x.main).every(x => x.done)) {
    G.exitOpen = true; G.portal.open = true;
    setTimeoutGame(1.2, () => { banner('출구 포탈이 열렸습니다!', '시작 지점의 포탈로 이동하세요', '#38d0c0'); SFX.play('portal'); });
  }
}

// ---------------- 메인 갱신 ----------------
function updateGame(dt) {
  G.time += dt;
  for (const t of TIMERS) { if (t.g !== G) { t.done = true; continue; } t.t -= dt; if (t.t <= 0 && !t.done) { t.done = true; t.fn(); } }
  for (let i = TIMERS.length - 1; i >= 0; i--) if (TIMERS[i].done) TIMERS.splice(i, 1);

  if (G.dying > 0) {
    G.dying -= dt;
    if (G.dying <= 0) { STATE = 'gameover'; UI.sel = 0; }
  } else updatePlayer(dt);

  G.flowT -= dt;
  if (G.flowT <= 0) { G.flowT = 0.25; computeFlow(...flowTarget()); }

  for (const e of G.enemies) if (!e.dead) updateEnemy(e, dt);
  G.enemies = G.enemies.filter(e => !e.dead);

  updateBullets(dt);
  updateSkills(dt);
  updateWaves(dt);
  updateObjects(dt);
  updatePickups(dt);

  // 증원 (스테이지 모드) / 모드별 진행
  if (G.mode !== 'stage') modeUpdate(dt);
  else G.spawnT -= dt;
  if (G.mode === 'stage' && G.spawnT <= 0) {
    G.spawnT = (G.exitOpen ? rand(7, 10) : rand(3.5, 6)) * DIFF.spawnMul;
    const alive = G.enemies.filter(e => !e.boss).length;
    if (alive < G.def.cap + DIFF.capDelta) {
      for (let t = 0; t < 30; t++) {
        const tx = randi(1, MAP_W - 2), ty = randi(1, MAP_H - 2);
        if (G.map.T[ty * MAP_W + tx] !== 0) continue;
        const x = tx * TILE + 16, y = ty * TILE + 16;
        if (Math.hypot(x - PLAYER.x, y - PLAYER.y) < 440) continue;
        if (G.flow && G.flow[ty * MAP_W + tx] < 0) continue;
        const br = G.map.boss;
        if (tx >= br.x && tx < br.x + br.w && ty >= br.y && ty < br.y + br.h) continue;
        const e = makeEnemy(pick(G.def.enemies), x, y);
        if (Math.random() < 0.5) e.alert = true;
        G.enemies.push(e);
        break;
      }
    }
  }

  updateEffects(dt);
  if (feelOn()) updateFeel(dt);

  // 출구
  if (G.portal && G.portal.open && G.dying <= 0 && Math.hypot(PLAYER.x - G.portal.x, PLAYER.y - G.portal.y) < 22) stageClear();
}
// 이펙트·알림·카메라(혼자/온라인 공용)
function updateEffects(dt) {
  for (const pt of G.particles) { pt.vy += pt.grav * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt; }
  G.particles = G.particles.filter(pt => pt.life > 0);
  for (const t of G.texts) { t.t -= dt; t.y -= 26 * dt; }
  G.texts = G.texts.filter(t => t.t > 0);
  for (const s of G.slashes) s.t += dt;
  G.slashes = G.slashes.filter(s => s.t < s.max);
  for (const b of G.booms) b.t += dt;
  G.booms = G.booms.filter(b => b.t < 0.35);
  updateHitFx(dt);
  for (const g of G.ghosts) g.t -= dt;
  G.ghosts = G.ghosts.filter(g => g.t > 0);
  updateUltCut(dt);
  if (G.banners.length) { G.banners[0].t -= dt; if (G.banners[0].t <= 0) G.banners.shift(); }
  if (G.notice) { G.notice.t -= dt; if (G.notice.t <= 0) G.notice = null; }
  G.shake = Math.max(0, G.shake - dt * 30);

  // 카메라
  const tx = clamp(PLAYER.x - VIEW_W / 2, 0, MAP_W * TILE - VIEW_W);
  const ty = clamp(PLAYER.y - 12 - VIEW_H / 2, 0, MAP_H * TILE - VIEW_H);
  G.cam.x = lerp(G.cam.x, tx, Math.min(1, dt * 8));
  G.cam.y = lerp(G.cam.y, ty, Math.min(1, dt * 8));
}
function stageClear() {
  STATE = 'clear';
  SFX.play('clear');
  G.summary = { kills: G.kills, gold: PLAYER.gold - G.goldStart };
}
