'use strict';
// ============================================================
//  전투 규칙과 타격감(혼자 하기·온라인 공용). 수치는 data/raid.js의 combat·weapons·enemies.poise
//  combatStep·addPoise는 서버 Raid/RaidAttack.h·RaidCombat.h와 순서까지 같아야 함(다르면 온라인에서 보정이 계속 일어남)
// ============================================================
const COMBAT = RAID_DATA.combat;
const COMBAT_STEP = 1 / 30;                 // 공격 규칙의 단위(명령 1개)
const KIND_DASH = 4, KIND_CHARGE = 5;       // 1~3 = 이어 때리는 순서(rapid는 단계)
const POISE_REST = 3, POISE_RECOVER = 5;    // 3초 안 맞으면 초당 5씩 줄어듦
// 켬/끔 설정(브라우저에 저장): 이름 → [저장 키, 기본값]
const SETTING_KEYS = { auto: ['pixelraiders_auto_v1', false], otherFx: ['pixelraiders_otherfx_v1', true], shake: ['pixelraiders_shake_v1', true], gfx: ['pixelraiders_gfx_v1', true] };
const SETTINGS = {};
for (const [k, [key, def]] of Object.entries(SETTING_KEYS)) {
  try { const v = localStorage.getItem(key); SETTINGS[k] = v === null ? def : v === '1'; } catch (e) { SETTINGS[k] = def; }
}
function toggleSetting(k) {
  SETTINGS[k] = !SETTINGS[k];
  try { localStorage.setItem(SETTING_KEYS[k][0], SETTINGS[k] ? '1' : '0'); } catch (e) { /* 무시 */ }
}

// ---------------- 공격 상태 ----------------
function newAttack() { return { wait: 0, slow: 0, combo: 0, comboLeft: 0, charge: 0, buffer: 0, dashLeft: 0, strong: false, held: false }; }
function hitOf(w, kind) { return kind === KIND_CHARGE ? COMBAT.charge : kind === KIND_DASH ? COMBAT.dash : w.combo[kind - 1]; }
function cancelByDash(a, dashSteps) { a.wait = 0; a.slow = 0; a.dashLeft = dashSteps + COMBAT.dashWindow; }
// 명령 1개. 이번에 나가는 공격 종류(없으면 0)
function combatStep(a, held, w, rateMul = 1) {
  a.wait = Math.max(a.wait - 1, -1);
  if (a.slow > 0) a.slow--;
  if (a.dashLeft > 0) a.dashLeft--;
  if (a.comboLeft > 0 && --a.comboLeft === 0) a.combo = 0;
  if (a.buffer > 0 && --a.buffer === 0) a.strong = false;
  if (held && w.rapid) a.buffer = 1;
  else if (held && !a.held) a.buffer = COMBAT.buffer;
  if (!held && a.charge >= COMBAT.chargeSteps) { a.buffer = COMBAT.buffer; a.strong = true; }
  a.charge = held && !w.rapid ? Math.min(a.charge + 1, COMBAT.chargeSteps) : 0;
  a.held = held;
  if (a.buffer === 0 || a.wait > 0) return 0;

  const kind = a.strong ? KIND_CHARGE : w.melee && a.dashLeft > 0 ? KIND_DASH : Math.floor(a.combo / (w.stageShots || 1)) + 1;
  a.buffer = 0; a.strong = false;
  a.wait += w.rate * 30 * hitOf(w, kind).rate * rateMul;
  if (w.rapid) a.combo = Math.min(a.combo + 1, w.combo.length * w.stageShots - 1);
  else a.combo = kind === KIND_CHARGE ? 0 : (kind === KIND_DASH ? 1 : kind) % w.combo.length;
  a.comboLeft = Math.ceil(a.wait) + COMBAT.comboHold;
  if (!w.melee) return kind;
  a.slow = COMBAT.slowSteps; a.dashLeft = 0;
  return kind;
}

// ---------------- 조준 ----------------
function weaponOf(p) { return p.equip.weapon ? p.equip.weapon.w : FIST; }
// 이번 명령에서 공격 키를 누른 것으로 볼지와 조준 방향. 자동 공격은 누른 적이 없을 때만 대신 누름
function attackInput(p, a, w, pressed) {
  if (!pressed && SETTINGS.auto && !p.down && G.dying <= 0) {
    const aim = autoTarget(p, w);
    if (aim !== null) return { held: w.rapid || !a.held, aim };
  }
  const facing = Math.atan2(p.dir.y, p.dir.x);
  return { held: pressed, aim: w.melee ? meleeAssist(p, facing, w) : aimAssist(p, facing) };
}
function nearestEnemy(p, range, accept) {
  let best = null, bd = range;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bd && accept(e) && lineOfSight(p.x, p.y, e.x, e.y)) { bd = d; best = e; }
  }
  return best && Math.atan2(best.y - p.y, best.x - p.x);
}
function autoTarget(p, w) { return nearestEnemy(p, w.melee ? w.range + 18 : 300 + (p.rangeBonus || 0), () => true); }
function meleeAssist(p, facing, w) {   // 바라보는 쪽 가까이에 있는 적으로 맞춰 줌
  const a = nearestEnemy(p, w.range + 20, e => Math.abs(angDiff(Math.atan2(e.y - p.y, e.x - p.x), facing)) < 1);
  return a === null ? facing : a;
}

// ---------------- 공격 나가기 ----------------
function aimAt(p, ang) { p.aim = ang; p.aimT = 0.2; setFacing(p, Math.cos(ang), Math.sin(ang)); }
function startAttack(p, kind, ang, w) {
  const h = hitOf(w, kind), hit = skillTag(p, { own: true, kind, poise: (w.poise || 1) * h.poise, launch: !!h.launch, rapid: !!w.rapid, chill: w.chill || 0 }), dmg = w.dmg * p.dmgMul * h.dmg;
  aimAt(p, ang);
  if (w.melee) {
    hit.blade = true;   // 칼에 맞는 소리(bladehit)
    const range = (w.range + (p.rangeBonus || 0) * 0.2) * h.range;
    slashFx(p, p.x, p.y, ang, w, kind);
    meleeHit(p.x, p.y, ang, range, w.arc * h.arc, dmg, hit);
    meleeFinisher(p, ang, range, kind);
    return;
  }
  startSwing(p, w, kind, 0);
  staffRelease(p, w, kind, ang);
  const cnt = w.count + (h.count || 0) + (p.multishot || 0) + extraShots(p), spr = w.count > 1 ? w.spread : 0.13 * (cnt - 1);
  for (let i = 0; i < cnt; i++) {
    let a = ang;
    if (cnt > 1) a += (i / (cnt - 1) - 0.5) * spr + rand(-0.05, 0.05) * (w.count > 1 ? 1 : 0.3);
    else a += rand(-w.spread, w.spread);
    spawnBullet(p.x, p.y, a, w, dmg, hit, 1 + (p.rangeBonus || 0) / 300, gearGlow(p.equip.weapon));
  }
  gunFlash(p);
  const mcol = PROJ_COLOR[w.proj];
  p.muzzle = MUZZLE_LIFE; p.muzzleColor = mcol; p.muzzleSize = h.size || 1;
  for (let k = 0; k < 3 * powerOf(kind); k++) addParticle(p.x + Math.cos(ang) * 16, p.y - 12 + Math.sin(ang) * 16, Math.cos(ang) * rand(30, 90) + rand(-20, 20), Math.sin(ang) * rand(30, 90) + rand(-20, 20), mcol, 0.15, 2);
  SFX.play(!w.rapid && powerOf(kind) >= 3 ? 'strong' : { knife: 'slash', ice: 'spark', bolt: 'shoot', bullet: 'gun', pellet: 'gun', magic: 'magic', flame: 'flame', orb: 'bomb', spark: 'spark' }[w.proj]);
}
// 다 모인 순간을 알림(직전 값과 비교)
function chargeFx(p, before, now) {
  if (before >= COMBAT.chargeSteps || now < COMBAT.chargeSteps) return;
  burst(p.x, p.y - 14, 14, ['#ffffff', '#ffe496'], 110, 0.35, 3, 0);
  SFX.play('charged');
}

// ---------------- 경직 ----------------
// 다 차면 경직: 하던 공격이 끊기고 멈춤. 보스는 오래 무방비가 되고 그동안은 쌓이지 않음
function addPoise(e, amount, launch) {
  if (e.boss && e.stun > 0) return;
  e.poise += amount; e.poiseRest = 0;
  if (e.poise < e.d.poise) return;
  e.poise = 0; e.atkT = 0; e.windup = 0; e.chargeT = 0; e.spiralT = 0;
  if (e.boss) {
    e.stun = COMBAT.bossStun; bossBreakFx(e);
    return;
  }
  e.stun = Math.max(e.stun, launch ? COMBAT.launch : COMBAT.stun);
  if (launch) e.airT = AIR_TIME;
}
// 얼음에 맞은 동안의 이동 속도
function enemySpeed(e) { return e.speed * (e.chill <= 0 ? 1 : e.boss ? COMBAT.chillBoss : COMBAT.chill) * (e.rageSpeed && e.hp < e.maxHp / 2 ? e.rageSpeed : 1); }
function bossBreakFx(e) {
  G.texts.push({ x: e.x, y: e.y - e.spr.h - 8, s: '무방비!', color: '#ffe496', size: 18, t: 1.1 });
  burst(e.x, e.y - e.spr.h / 2, 30, ['#ffe496', '#ffffff'], 220, 0.6, 4, 100);
  G.shake = Math.max(G.shake, 9); SFX.play('explode');
}
function recoverPoise(e, dt) {
  e.chill -= dt;
  e.poiseRest += dt;
  if (e.poiseRest > POISE_REST) e.poise = Math.max(0, e.poise - POISE_RECOVER * dt);
}

// ---------------- 맞은 반응 ----------------
const AIR_TIME = 0.6, SQUASH_TIME = 0.14, HIT_CHAIN_TIME = 1.6;
const OTHER_HIT = { own: false, kind: 1, poise: 0.5, launch: false };   // 동료·통 폭발 등
const RECOIL = 0.1, RECOIL_GAP = 0.15;   // 내 캐릭터 역경직(공격 1번에 1번)
// 맞힌 순간: 맞은 적만 잠깐 멈추고(화면 전체는 계속), 내 캐릭터는 공격 1번에 한 번만 역경직
function hitStop(e, hit) {
  e.stop = Math.max(e.stop, hit.launch ? 0.09 : hit.kind >= 2 ? 0.055 : 0.035);
  if (hit.recoiled) return;
  hit.recoiled = true;
  const p = PLAYER;
  if (UI.t - (p.recoilAt ?? -9) < RECOIL_GAP) return;
  p.recoil = RECOIL; p.recoilAt = UI.t;
}
function hitReact(e, hit) {
  const cx = e.x, cy = e.y - e.spr.h / 2;
  e.flash = e.boss ? 0.05 : 0.1; e.squash = SQUASH_TIME; e.reactAt = UI.t;
  burst(cx, cy, hit.launch ? 10 : 4, [e.d.blood, PAL.K], hit.launch ? 170 : 90, 0.35, 3, 300);          // 잉크 튀김
  burst(cx, cy, hit.launch ? 8 : 3, ['#ffffff', '#fff3b0'], hit.launch ? 300 : 200, 0.15, hit.launch ? 3 : 2, 0);   // 맞은 자리 불꽃
  G.sparks.push({ x: cx + rand(-4, 4), y: cy + rand(-4, 4), a: rand(0, Math.PI), r: hit.launch ? 26 : 15, t: 0 });
  if (hit.blade && SFX.sample('bladehit', jitter(0.06) * (hit.launch || hit.kind >= 2 ? 0.85 : 1), 0.45)) { /* 칼 타격음 */ }
  else if (!(feelOn() && feelHitSound(hit))) SFX.play(hit.launch ? 'hit3' : hit.kind >= 2 && !hit.rapid ? 'hit2' : 'hit');
  if (!hit.own || hit.rapid) return;   // 연타 무기·동료·폭발은 멈춤 없음
  hitStop(e, hit);
  if (hit.launch) G.shake = Math.max(G.shake, 7);
}
function hitText(e, real, hit) {
  const big = hit.launch || (hit.kind === 3 && !hit.rapid) || (e.boss && e.stun > 0);
  G.texts.push({ x: e.x + rand(-6, 6), y: e.y - e.spr.h + 6, s: String(real), color: big ? '#ffe496' : '#ffffff', size: big ? 18 : 12, t: big ? 0.8 : 0.55 });
  if (hit.own) { const c = G.chain; c.n = c.t > 0 ? c.n + 1 : 1; c.t = HIT_CHAIN_TIME; }
}
function updateHitFx(dt) {
  G.chain.t -= dt;
  for (const s of G.sparks) s.t += dt;
  G.sparks = G.sparks.filter(s => s.t < 0.12);
}
function tickEnemyFx(e, dt) { e.stop -= dt; if (e.stop > 0) return; e.flash -= dt; e.squash -= dt; e.airT -= dt; }
function enemyFx() { return { stop: 0, stun: 0, chill: 0, poise: 0, poiseRest: 0, atkT: 0, squash: 0, airT: 0, ...statusFx() }; }
// 찌그러짐·띄움·경직 자세. 보통이면 null
function enemyPose(e) {
  const back = e.flip ? 1 : -1;
  if (e.airT > 0) { const k = 1 - e.airT / AIR_TIME; return { bob: -Math.sin(k * Math.PI) * 30, rot: back * Math.sin(k * Math.PI) * 0.9, sx: 1, sy: 1 }; }
  if (e.squash > 0) { const k = e.squash / SQUASH_TIME; return { bob: 0, rot: back * 0.16 * k, sx: 1 + 0.28 * k, sy: 1 - 0.24 * k }; }
  if (e.stun > 0) return { bob: 0, rot: back * 0.14 + Math.sin(G.time * 40) * 0.02, sx: 1, sy: e.boss ? 0.92 : 1 };
  if (e.atkT > 0) { const k = 1 - e.atkT / COMBAT.windup; return { bob: 0, rot: back * 0.14 * k, sx: 1 - 0.1 * k, sy: 1 + 0.1 * k }; }
  return null;
}
// 공격 준비: 발밑에 붉은 원이 차오름
function drawWindup(e) {
  if (e.atkT <= 0) return;
  const k = clamp(1 - e.atkT / COMBAT.windup, 0, 1), r = e.r + 18;
  ctx.strokeStyle = 'rgba(255,80,70,0.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(e.x, e.y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,60,50,0.35)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y, r * k, r * 0.5 * k, 0, 0, Math.PI * 2); ctx.fill();
}
// 경직치 막대: 여러 번 버티는 적만
function drawPoise(e, x, y, w) {
  if (e.d.poise <= 1 || (e.poise <= 0 && e.stun <= 0)) return;
  hudBar(x, y, w, 3, e.stun > 0 ? 1 : e.poise / e.d.poise, e.stun > 0 ? '#ffffff' : '#ffc040');
}
function drawSparks() {
  for (const s of G.sparks) {
    const k = s.t / 0.12, r = s.r * (0.6 + k * 0.7);
    ctx.strokeStyle = `rgba(255,255,255,${1 - k})`; ctx.lineWidth = 3 * (1 - k) + 1;
    ctx.beginPath();
    for (const a of [s.a, s.a + Math.PI / 2]) { ctx.moveTo(s.x - Math.cos(a) * r, s.y - Math.sin(a) * r); ctx.lineTo(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r); }
    ctx.stroke();
  }
}
// 모으는 중: 발밑에서 모여드는 빛, 다 모이면 깜빡이는 고리
function drawCharge(p, a) {
  if (a.charge < 6 || STAFF_PROJ.includes(weaponOf(p).proj)) return;   // 지팡이는 끝에 구슬(motion.js staffCharge)
  const k = a.charge / COMBAT.chargeSteps, full = k >= 1, r = full ? 20 + Math.sin(G.time * 30) * 2 : 34 - 16 * k;
  ctx.strokeStyle = full ? 'rgba(255,228,150,0.95)' : `rgba(200,220,255,${0.25 + k * 0.5})`; ctx.lineWidth = full ? 3 : 2;
  ctx.beginPath(); ctx.arc(p.x, p.y - 14, r, 0, Math.PI * 2); ctx.stroke();
}
function drawHitChain() {
  const c = G.chain;
  if (c.t <= 0 || c.n < 2) return;
  const pop = Math.max(0, c.t - HIT_CHAIN_TIME + 0.12) * 60;
  ctx.globalAlpha = Math.min(1, c.t * 3);
  txt(ctx, String(c.n), VIEW_W - 76, 170 - pop, { size: Math.round(30 + pop), align: 'right', color: c.n >= 30 ? '#ff8050' : '#ffe496', od: 2 });
  txt(ctx, '연타', VIEW_W - 70, 184, { size: 14, color: '#ffffff' });
  ctx.globalAlpha = 1;
}
