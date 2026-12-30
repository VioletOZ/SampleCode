'use strict';
// ============================================================
//  캐릭터 동작 FSM + 스킬 실행기(혼자 하기. 온라인은 서버로 옮길 예정 — 같은 data/classes.js를 읽음)
//  상태: free(이동·기본 공격·대쉬 — game.js updatePlayer) ↔ skill(스킬이 몸을 가짐). 넘어갈 수 있는 상태는 ACTION_NEXT 한 곳에서
//  스킬은 데이터(이벤트 목록)라 스킬·직업을 늘려도 이 실행기는 그대로
// ============================================================
const hasSkills = p => !!p && jobOf(p).skills.length > 0;
const SKILL_BY_ID = Object.fromEntries(Object.values(CLASS_DATA).flatMap(c => [...c.skills, c.ultimate].filter(Boolean)).map(s => [s.id, s]));   // id는 직업 사이에서도 겹치지 않음
const SKILL_SLOT_KEYS = ['skill1', 'skill2'];   // 스킬 칸 = KEYS 이름(키는 설정에서 바꿈). 필살기는 KEYS.ult
const SKILL_BAR_KEY = 'pixelraiders_skillbar_v2';   // 직업마다 _직업 키를 붙여 따로 저장
const ACTION_NEXT = { free: ['skill'], skill: ['free'] };
const TARGET_RANGE = 230;   // dir: target 이동이 찾는 거리
const WAVE_HIT_R = 10;

// 지금 플레이어 직업의 스킬 칸(저장값이 그 직업 스킬이 아니면 기본 칸)
function skillBar() {
  const job = (PLAYER && PLAYER.job) || 'swordsman', c = CLASS_DATA[job], bars = skillBar.v ||= {};
  if (!bars[job]) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SKILL_BAR_KEY + '_' + job)); } catch (e) { /* 무시 */ }
    bars[job] = Array.isArray(saved) && saved.length === SKILL_SLOT_KEYS.length && saved.every(id => id === null || c.skills.some(s => s.id === id)) ? saved : c.bar.slice();
  }
  return bars[job];
}
function setSkillBar(i, id) {
  const bar = skillBar(), j = bar.indexOf(id);
  if (j >= 0) bar[j] = bar[i];   // 이미 다른 칸에 있으면 자리 바꿈
  bar[i] = id;
  try { localStorage.setItem(SKILL_BAR_KEY + '_' + PLAYER.job, JSON.stringify(bar)); } catch (e) { /* 무시 */ }
}

function act(p) { return p.act || (p.act = { state: 'free', cds: {} }); }
function actGo(p, state, data) {
  const a = act(p);
  if (!ACTION_NEXT[a.state].includes(state)) return false;
  a.state = state; a.s = data || null;
  if (state === 'free') p.raised = false;
  return true;
}
const skillCd = (p, id) => act(p).cds[id] || 0;

// 매 틱 입력: 스킬 칸 키·필살기 키
function skillInput(p) {
  if (!hasSkills(p) || G.raid) return;   // 온라인은 Raid가 명령에 실어 보냄(raid.js)
  SKILL_SLOT_KEYS.forEach((k, i) => { if (kp(...KEYS[k])) castSkill(p, SKILL_BY_ID[skillBar()[i]]); });
  if (kp(...KEYS.ult)) castSkill(p, jobOf(p).ultimate);
}
// 스킬 사용. 근접 무기(직업 무기)일 때만
function castSkill(p, s) {
  if (!s) return;
  const it = p.equip.weapon;
  if (!it || !jobWeapon(p, it)) { notify('직업 무기를 들어야 스킬을 쓸 수 있습니다', '#f0d890'); SFX.play('error'); return; }
  if (skillCd(p, s.id) > 0 || p.dashT > 0) { SFX.play('error'); return; }
  const foe = nearestFoe(p, TARGET_RANGE);
  beginSkill(p, s, foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : p.aim);
}
// 스킬 시작(검사 없이). 온라인은 내 예측 시작·다른 참가자의 RAID_SKILL에서 그림만(판정은 서버)
function beginSkill(p, s, ang) {
  aimAt(p, ang);
  if (!actGo(p, 'skill', { skill: s, t: 0, next: 0, mv: null, guard: null, pull: null, raise: 0 })) return;
  act(p).cds[s.id] = s.cd;
  p.atk = newAttack(); p.swing = 0;
  const ult = s === jobOf(p).ultimate;
  addText(p.x, p.y - 40, s.name, ult ? '#ff9a3c' : '#ffe496');
  if (ult && p === PLAYER) startUltCut(p, s);   // 다른 참가자 필살기는 이름 글자만
}

// 매 틱(updatePlayer 앞부분). 스킬 중이면 true(이동·기본 공격을 건너뜀)
function updateAction(p, dt) {
  const a = act(p);
  for (const id in a.cds) a.cds[id] = Math.max(0, a.cds[id] - dt);
  if (a.state !== 'skill') return false;
  const st = a.s, s = st.skill;
  st.t += dt;
  if (!G.raid && kp(...KEYS.dash) && st.t >= s.cancel) { actGo(p, 'free'); return false; }   // 대쉬로 끊기(대쉬는 이어서 처리). 온라인은 Raid가 끊음
  while (st.next < s.events.length && s.events[st.next].at <= st.t) runEvent(p, st, s.events[st.next++]);
  if (st.mv && st.t < st.mv.until && !G.raid) moveEntity(p, st.mv.vx * dt, st.mv.vy * dt);   // 온라인 위치는 서버·예측
  if (st.pull && st.t < st.pull.until && !G.raid) pullEnemies(p, st.pull, dt);
  if (st.guard && st.t >= st.guard.until) st.guard = null;
  p.raised = st.t < st.raise;
  p.moving = false;
  if (st.t >= s.time) { p.raised = false; actGo(p, 'free'); }
  return true;
}
// 받는 공격 처리(damagePlayer 앞): 무적 구간이면 막고, 반격 자세면 반격 후 막음
function actionBlocksHit(p) {
  const a = act(p);
  if (a.state !== 'skill') return false;
  const st = a.s, f = st.skill.iframe;
  if (st.guard) { const c = st.guard.counter; st.guard = null; counterHit(p, c); return true; }
  return !!f && st.t >= f[0] && st.t <= f[1];
}
function counterHit(p, c) {
  p.invuln = Math.max(p.invuln, 0.4);
  burst(p.x, p.y - 12, 16, ['#ffffff', '#ffe496'], 220, 0.3, 3, 0);
  runEvent(p, act(p).s, { type: 'swing', move: 'spin', arc: c.arc || 3, power: 3 });
  runEvent(p, act(p).s, c);
  runEvent(p, act(p).s, { type: 'fx', shake: 10, freeze: 0.1 });
  act(p).s.t = Math.max(act(p).s.t, act(p).s.skill.time - 0.2);   // 반격 뒤 바로 끝
}

// 스킬 피해 = 무기 1타 × 발 수 × 배율(산탄 무기도 같은 무게). elem은 이벤트 값이 무기 속성보다 우선
function skillHit(p, ev) {
  const w = weaponOf(p);
  const hit = skillTag(p, { own: p === PLAYER, kind: 2, poise: ev.poise || 1, launch: !!ev.launch, skill: true, blade: !!w.melee, chained: true });
  if (ev.elem) { hit.elem = ev.elem; if (ev.elem === 'fire' && !G.raid) hit.burn = hit.burn || weaponDps(p) * SKILL_BURN; }
  return { dmg: w.dmg * (w.count || 1) * (p.dmgMul || 1) * ev.dmg, hit };   // 온라인 피해는 서버가 정함(여기 값은 쓰지 않음)
}
const SKILL_BURN = 0.4;   // 스킬 불 속성의 지속 피해(초당 무기 피해 대비)
// 바라보는 쪽 부채꼴로 발사. 속도·수명·그림은 이벤트 값, 없으면 든 무기 값
function skillShoot(p, ev) {
  const w = weaponOf(p), { dmg, hit } = skillHit(p, ev), n = ev.count || 1, spread = ev.spread || 0;
  const sw = { speed: ev.speed || w.speed || 560, life: ev.life || w.life || 0.8, proj: ev.proj || w.proj || 'bolt', explode: ev.explode || 0,
    pierce: !!ev.pierce, combo: [{ size: ev.size || 1, pierce: !!ev.pierce }] };
  hit.kind = 1; hit.boom = ev.boom; hit.impact = ev.impact;
  gunFlash(p, ev.flash);
  for (let i = 0; i < n; i++) spawnBullet(p.x, p.y - 6, p.aim + (n > 1 ? spread * (i / (n - 1) - 0.5) : rand(-0.04, 0.04)), sw, dmg, { ...hit });
  p.recoil = 0.12;
  SFX.play(sw.proj === 'flame' || sw.proj === 'magic' || sw.proj === 'ice' ? 'magic' : GUN_PROJ.includes(sw.proj) ? 'gun' : 'shoot');
}
function runEvent(p, st, ev) {
  const ang = p.aim, cx = Math.cos(ang), cy = Math.sin(ang), ahead = ev.ahead || 0;
  switch (ev.type) {
    case 'swing': skillSwing(p, ev); break;
    case 'shoot': skillShoot(p, ev); break;
    case 'move': {
      let a = ev.dir === 'back' ? ang + Math.PI : ang;
      if (ev.dir === 'target') { const e = nearestFoe(p, TARGET_RANGE); if (e) { a = Math.atan2(e.y - p.y, e.x - p.x); aimAt(p, a); } }
      st.mv = { vx: Math.cos(a) * ev.speed, vy: Math.sin(a) * ev.speed, until: st.t + ev.dur };
      G.ghosts.push({ x: p.x, y: p.y, flip: p.flip, face: p.face, t: GHOST_LIFE });
      break;
    }
    case 'hit': {
      const { dmg, hit } = skillHit(p, ev), x = p.x + cx * ahead, y = p.y + cy * ahead;
      if (ev.shape === 'circle') areaHit(x, y, ev.range, dmg, hit);
      else if (ev.shape === 'line') lineHit(x, y, ang, ev.range, ev.width, dmg, hit);
      else meleeHit(x, y, ang, ev.range, ev.arc, dmg, hit);
      break;
    }
    case 'wave': {
      const { dmg, hit } = skillHit(p, ev);
      (G.waves ||= []).push({ x: p.x + cx * 14, y: p.y + cy * 14, ang, speed: ev.speed, life: ev.life, max: ev.life, width: ev.width, dmg, hit, done: new Set() });
      break;
    }
    case 'raise':
      st.raise = st.t + ev.dur;
      burst(p.x, p.y - 30, 18, ['#ffffff', '#ffe496', '#7cc4ff'], 120, 0.6, 3, -80);
      SFX.play('magic');
      break;
    case 'skyfall': skyfall(p, ev); break;
    case 'chain': chainBolt(p, ev); break;
    case 'pull': st.pull = { until: st.t + ev.dur, radius: ev.radius, ahead, power: ev.power }; break;
    case 'guard': st.guard = { until: st.t + ev.dur, counter: ev.counter }; ringFx(p.x, p.y - 8, 26, '255,228,150'); break;
    case 'fx':
      if (ev.pop) playFx(ev.pop, p.x + cx * ahead, p.y + cy * ahead + 4, cx < 0, p !== PLAYER);
      if (ev.shake) G.shake = Math.max(G.shake, ev.shake);
      if (ev.freeze) feel().freeze = Math.max(feel().freeze, ev.freeze);
      if (ev.ring) ringFx(p.x + cx * ahead, p.y + cy * ahead, ev.ring, '200,230,255');
      break;
  }
  // vfx = 그 자리(ahead)에 이펙트 시트. vfxRot면 바라보는 쪽으로 돌림(손 높이), vfxDur 동안 반복
  if (ev.vfx) playSpell(ev.vfx, p.x + cx * ahead, p.y + cy * ahead - (ev.vfxRot ? 14 : 0), ev.vfxSize || 120, { rot: ev.vfxRot ? ang : 0, dur: ev.vfxDur, other: p !== PLAYER });
}
// 무기 자세 + 베기 그림 + 소리(판정 없음)
function skillSwing(p, ev) {
  const m = MOVES[ev.move], w = weaponOf(p), power = ev.power || 1;
  p.swing = p.swingMax = m.t; p.move = ev.move; p.swingArc = ev.arc; p.swingKind = Math.min(3, power); p.swingDir = m.dir;
  const range = ev.move === 'spin' ? 72 : (w.range || 40) * 1.3;
  const color = power >= 3 ? '255,214,120' : '190,222,255';
  G.slashes.push({ x: p.x, y: p.y, ang: p.aim, t: 0, max: m.t + 0.06, range, arc: ev.arc, dir: m.dir, name: ev.move, power, color, wide: m.wide * (power >= 3 ? 1.4 : 1.1) });
  if (ev.move === 'slam') slamFx(p.x + Math.cos(p.aim) * 30, p.y + Math.sin(p.aim) * 30, 80);
  if (!SFX.sample('blade', jitter(0.06) * (power >= 3 ? 0.85 : 1.05), 0.4)) SFX.play(power >= 3 ? 'strong' : 'slash');
}
function pullEnemies(p, pl, dt) {
  const tx = p.x + Math.cos(p.aim) * pl.ahead, ty = p.y + Math.sin(p.aim) * pl.ahead;
  for (const e of G.enemies) {
    if (e.dead || e.boss) continue;
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    if (d > pl.radius || d < 8) continue;
    const step = Math.min(d - 8, pl.power * dt);
    moveEntity(e, dx / d * step, dy / d * step);
  }
  if (Math.random() < 0.6) addParticle(tx + rand(-pl.radius, pl.radius) * 0.6, ty - 10 + rand(-pl.radius, pl.radius) * 0.4, 0, 0, '#cfe8ff', 0.25, 2);
}

// 연쇄 번개: range 안 가장 가까운 적 → 그 적에서 jump 안의 안 맞은 가장 가까운 적으로 count번(서버 RaidSkill::Chain과 같은 순서)
function chainBolt(p, ev) {
  const { dmg, hit } = skillHit(p, ev), done = [], pts = [p];
  hit.elem = 'shock';
  let from = p, reach = ev.range, k = 1;
  for (let i = 0; i <= ev.count; i++, reach = ev.jump, k *= ev.falloff) {
    let best = null, bd = reach * reach;
    for (const e of G.enemies) { const d = dist2(e.x, e.y, from.x, from.y); if (!e.dead && !done.includes(e) && d < bd) { best = e; bd = d; } }
    if (!best) break;
    done.push(best); pts.push(best);
    damageEnemy(best, dmg * k, best.x - from.x, best.y - from.y, { ...hit });
    from = best;
  }
  if (pts.length < 2) pts.push({ x: p.x + Math.cos(p.aim) * ev.range, y: p.y + Math.sin(p.aim) * ev.range });   // 적이 없으면 앞으로 뻗음(피해 없음)
  if (!ev.bolt) { boltFx(pts); return; }
  for (let i = 1; i < pts.length; i++) {   // 마디마다 번개 시트를 그 길이로 늘림
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y);
    playSpell(ev.bolt, (a.x + b.x) / 2, (a.y + b.y) / 2 - 12, Math.max(40, len), { rot: Math.atan2(b.y - a.y, b.x - a.x), sy: 0.45, other: p !== PLAYER });
  }
}
// 하늘에서 떨어져 꽂힘(look: sword·arrow·bolt·meteor). 자리: center 없이 ahead면 앞쪽 한 곳,
// self/ahead = 그 둘레의 가까운 적부터(남으면 둘레 아무 곳), screen = 지금 화면 전체(적이 있으면 적부터)
function skyfall(p, ev) {
  const { dmg, hit } = skillHit(p, ev), look = SKY_LOOK[ev.look || 'sword'];
  let cx = p.x, cy = p.y, rx = ev.radius || 0, ry = rx * 0.8;
  if (ev.center === 'ahead') { cx += Math.cos(p.aim) * ev.ahead; cy += Math.sin(p.aim) * ev.ahead; }
  if (ev.center === 'screen') { cx = G.cam.x + VIEW_W / 2; cy = G.cam.y + VIEW_H / 2; rx = VIEW_W / 2 - 20; ry = VIEW_H / 2 - 20; }
  const single = !ev.center && ev.ahead;
  const foes = single ? [] : G.enemies.filter(e => !e.dead && ((e.x - cx) / rx) ** 2 + ((e.y - cy) / ry) ** 2 < 1)   // 타원(가로 rx, 세로 ry) 안
    .sort((a, b) => dist2(a.x, a.y, cx, cy) - dist2(b.x, b.y, cx, cy));
  for (let i = 0; i < ev.count; i++) {
    let x, y;
    if (single) { x = p.x + Math.cos(p.aim) * ev.ahead; y = p.y + Math.sin(p.aim) * ev.ahead; }
    else if (i < foes.length) { x = foes[i].x; y = foes[i].y; }
    else { const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()); x = cx + Math.cos(a) * r * rx; y = cy + Math.sin(a) * r * ry; }
    (G.skySwords ||= []).push({ x, y, wait: i * ev.every, fall: ev.fall, t: ev.fall, stuck: look.stuck, range: ev.range, dmg, hit, big: !!ev.big, look,
      sky: SPELL_FX[ev.sky] ? ev.sky : null, skySize: ev.skySize || ev.range * 2.6, land: ev.land, other: p !== PLAYER });
  }
}
const SKY_HEIGHT = 260;
// 생김새별: 남는 시간·꽂힐 때 흔들림·가루 색·소리·그림
const SKY_LOOK = {
  sword: { stuck: 0.5, shake: 5, colors: ['#ffffff', '#cfe8ff', '#ffe496'], ring: '255,228,150', sound: () => { if (!SFX.sample('bladehit', jitter(0.08) * 0.9, 0.5)) SFX.play('strong'); }, draw: drawSkySword },
  arrow: { stuck: 0.35, shake: 1, colors: ['#e8d8b0', '#ffffff'], ring: null, sound: () => SFX.play('hit'), draw: drawSkyArrow },
  bolt: { stuck: 0.18, shake: 4, colors: ['#ffffff', '#bfe6ff', '#7cc4ff'], ring: '160,210,255', sound: () => SFX.play('magic'), draw: drawSkyBolt },
  fire: { stuck: 0, shake: 1, colors: ['#ffd060', '#f58a28', '#e8403c'], ring: null, sound: () => SFX.play('flame'), hidden: true },   // 화염 지대: 그 자리에서 연달아
  shock: { stuck: 0, shake: 8, colors: ['#ffffff', '#bfe6ff', '#7cc4ff'], ring: '160,210,255', sound: () => SFX.play('explode'), hidden: true },   // 전기 지뢰
  meteor: { stuck: 0.3, shake: 9, colors: ['#ffe08a', '#ff9a3c', '#e04a20'], ring: '255,150,60', sound: () => SFX.play('explode'), draw: drawSkyMeteor },
};
function updateSkySwords(dt) {
  if (!G.skySwords) return;
  for (const s of G.skySwords) {
    if (s.wait > 0) { s.wait -= dt; continue; }
    const sheet = s.sky && SPELL_FX[s.sky];
    if (sheet && sheet.hit && !s.shown) {   // 떨어지는 장면까지 든 시트: 닿는 프레임이 착지 때 오도록 시작
      s.shown = true;
      playSpell(s.sky, s.x, s.y, s.skySize, { at: Math.max(0, sheet.hit - s.fall * sheet.fps), other: s.other });
    }
    if (s.t > 0) {
      s.t -= dt;
      if (s.t <= 0) {   // 꽂힘
        const L = s.look;
        areaHit(s.x, s.y, s.range, s.dmg, s.hit);
        G.shake = Math.max(G.shake, s.big ? 14 : L.shake);
        burst(s.x, s.y, s.big ? 40 : 14, L.colors, s.big ? 260 : 150, 0.5, 3, 200);
        burst(s.x, s.y, s.big ? 20 : 8, DUST, 90, 0.5, 3, 0);
        if (L.ring) ringFx(s.x, s.y, s.range, L.ring);
        if (sheet && !sheet.hit) playSpell(s.sky, s.x, s.y, s.big ? s.skySize * 1.8 : s.skySize, { other: s.other });
        if (s.land) playFx(s.land, s.x, s.y + 4, false, s.other);
        L.sound();
        if (s.big) SFX.play('explode');
      }
    } else s.stuck -= dt;
  }
  G.skySwords = G.skySwords.filter(s => s.wait > 0 || s.t > 0 || s.stuck > 0);
}
function drawSkySwords() {
  if (!G.skySwords) return;
  for (const s of G.skySwords) {
    if (s.wait > 0 || s.look.hidden || (s.sky && SPELL_FX[s.sky].hit)) continue;   // 숨은 것·시트가 그리는 것
    const k = s.t > 0 ? 1 - s.t / s.fall : 1, sc = s.big ? 2.2 : 1;
    ctx.globalAlpha = 0.25 + 0.35 * k;   // 땅 그림자
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(s.x, s.y, 14 * sc * k + 4, 5 * sc * k + 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = s.t > 0 ? 1 : Math.max(0, s.stuck / s.look.stuck);
    ctx.save(); ctx.translate(Math.round(s.x), Math.round(s.y - (1 - k) * SKY_HEIGHT)); ctx.scale(sc, sc);
    s.look.draw(s, k);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function drawSkySword(s) {
  if (s.t > 0) { ctx.fillStyle = 'rgba(207,232,255,0.35)'; ctx.fillRect(-3, -70, 6, 40); }   // 떨어지는 빛줄기
  ctx.fillStyle = '#e8f2ff'; ctx.beginPath(); ctx.moveTo(-4, -40); ctx.lineTo(4, -40); ctx.lineTo(4, -4); ctx.lineTo(0, 4); ctx.lineTo(-4, -4); ctx.closePath(); ctx.fill();   // 날(끝이 아래)
  ctx.fillStyle = '#9fb8d8'; ctx.fillRect(0, -40, 4, 40);
  ctx.fillStyle = '#e0b040'; ctx.fillRect(-10, -44, 20, 4);   // 가드
  ctx.fillStyle = '#5a3a22'; ctx.fillRect(-2, -56, 4, 12);    // 손잡이
  ctx.fillStyle = '#e0b040'; ctx.fillRect(-3, -60, 6, 4);
}
function drawSkyArrow() {
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(-1, -26, 2, 24);    // 대
  ctx.fillStyle = '#dfe5ee'; ctx.beginPath(); ctx.moveTo(-3, -3); ctx.lineTo(3, -3); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();   // 촉
  ctx.fillStyle = '#e8e0d0'; ctx.fillRect(-3, -28, 2, 5); ctx.fillRect(1, -28, 2, 5);   // 깃
}
// 번개: 떨어지는 동안 하늘에서 땅까지 지그재그(높이 없이 그 자리에)
function drawSkyBolt(s, k) {
  ctx.translate(0, (1 - k) * SKY_HEIGHT);
  ctx.strokeStyle = s.t > 0 ? 'rgba(191,230,255,0.5)' : '#ffffff'; ctx.lineWidth = s.t > 0 ? 2 : 4;
  ctx.beginPath(); ctx.moveTo(0, -SKY_HEIGHT);
  for (let y = -SKY_HEIGHT + 30; y < 0; y += 30) ctx.lineTo(((y * 7919) % 13) - 6, y);
  ctx.lineTo(0, 0); ctx.stroke();
}
// 메테오: 비스듬히 떨어지는 불덩이 + 꼬리
function drawSkyMeteor(s, k) {
  if (s.t <= 0) { ctx.fillStyle = 'rgba(255,150,60,0.6)'; ctx.beginPath(); ctx.arc(0, 0, 10 + (1 - s.stuck / s.look.stuck) * 30, 0, Math.PI * 2); ctx.fill(); return; }
  ctx.translate(-(1 - k) * 120, 0);
  const g = ctx.createLinearGradient(0, 0, -60, -60);
  g.addColorStop(0, 'rgba(255,200,80,0.9)'); g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(-60, -64); ctx.lineTo(8, -4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd060'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e04a20'; ctx.beginPath(); ctx.arc(-2, 2, 6, 0, Math.PI * 2); ctx.fill();
}

// 검기: 앞으로 날아가며 닿은 적을 한 번씩(관통). 벽에 닿으면 사라짐
function updateWaves(dt) {
  updateSkySwords(dt);
  if (!G.waves) return;
  for (const v of G.waves) {
    v.life -= dt;
    const sp = v.speed * dt, cx = Math.cos(v.ang), cy = Math.sin(v.ang);
    v.x += cx * sp; v.y += cy * sp;
    if (blockedAt(v.x, v.y, 4)) v.life = 0;
    for (const e of G.enemies) {
      if (e.dead || v.done.has(e)) continue;
      const dx = e.x - v.x, dy = e.y - v.y;
      if (Math.abs(dx * cx + dy * cy) < WAVE_HIT_R + e.r && Math.abs(dx * cy - dy * cx) < v.width / 2 + e.r) { v.done.add(e); damageEnemy(e, v.dmg, cx, cy, v.hit); }
    }
  }
  G.waves = G.waves.filter(v => v.life > 0);
}
function drawWaves() {
  drawSkySwords();
  if (!G.waves) return;
  for (const v of G.waves) {
    const k = Math.max(0, v.life / v.max), r = v.width / 2;
    ctx.save(); ctx.translate(Math.round(v.x), Math.round(v.y - 12)); ctx.rotate(v.ang);
    ctx.globalAlpha = 0.35 + 0.5 * k; ctx.lineCap = 'round';
    ctx.strokeStyle = '#7cc4ff'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(-r * 0.6, 0, r, -1.1, 1.1); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-r * 0.6, 0, r, -0.9, 0.9); ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
