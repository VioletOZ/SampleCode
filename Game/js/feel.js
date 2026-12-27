'use strict';
// ============================================================
//  손맛(스토리 모드부터): 넉백 세기·벽 충돌, 처치 멈춤·느린 화면, 날아가는 적·핏자국, 카메라 밀림·확대, 효과음 샘플
//  수치는 FEEL 한 곳. 다른 모드는 feelOn()이 false라 기존 그대로
// ============================================================
const FEEL = {
  push: [0, 150, 200, 270],     // 공격 세기 1~3(띄우기·모으기는 3) -> 밀리는 처음 속도(px/s)
  weightPerR: 0.1,              // 무게 = 반지름 × 이 값(최소 1). 클수록 덜 밀림
  wallSpeed: 160,               // 이 속도 이상으로 밀리다 막히면 벽 충돌
  wallDmg: 0.2, wallStop: 0.06, wallShake: 3,
  killFreeze: 0.05, killGap: 0.25, bigFreeze: 0.12, bigSlow: 0.3, slowRate: 0.35,
  flingSpeed: 260, flingTime: 0.35,
  decalTime: 4, decalMax: 60,
  kick: 2, kickDecay: 30,       // 카메라 밀림(px)·줄어드는 속도(px/s)
  zoom: 0.03, zoomTime: 0.12,
  stopMax: 0.12,                // 맞은 적 멈춤 상한(피해가 클수록 길게)
  pitchVar: 0.08, chainPitch: 0.03, chainPitchMax: 0.3,
};
const feelOn = () => !!G && G.mode === 'stage' && !G.raid;
function feel() { return G.feel || (G.feel = { freeze: 0, slow: 0, killAt: -9, kx: 0, ky: 0, zoom: 0, corpses: [], decals: [] }); }
const jitter = v => 1 + rand(-v, v);

// 화면 멈춤·느린 화면을 반영한 시간. 카메라 밀림·확대는 실제 시간으로 줄어듦
function feelDt(dt) {
  if (!feelOn()) return dt;
  const f = feel(), l = Math.hypot(f.kx, f.ky);
  if (l > 0) { const k = Math.max(0, l - FEEL.kickDecay * dt) / l; f.kx *= k; f.ky *= k; }
  f.zoom = Math.max(0, f.zoom - dt);
  if (f.freeze > 0) { f.freeze -= dt; return 0; }
  if (f.slow > 0) { f.slow -= dt; return dt * FEEL.slowRate; }
  return dt;
}

// 밀리는 속도: 공격 세기 ÷ 무게(동료·폭발은 약하게)
function feelPush(e, hit) {
  const power = hit.launch ? 3 : clamp(powerOf(hit.kind || 1), 1, 3);
  return FEEL.push[power] * (hit.own ? 1 : 0.7) / Math.max(1, e.r * FEEL.weightPerR);
}

// 밀리다 벽에 막힘: 작은 추가 피해 + 멈춤 + 먼지 + 흔들림(한 번 밀릴 때 1번)
function feelWall(e, x0, y0, ix, iy) {
  if (!e.slamDmg || Math.hypot(e.kx, e.ky) < FEEL.wallSpeed) return;
  if (Math.hypot(e.x - x0, e.y - y0) >= Math.hypot(ix, iy) * 0.4) return;
  const dmg = Math.max(1, Math.round(e.slamDmg));
  e.slamDmg = 0; e.kx = e.ky = 0;
  e.stop = Math.max(e.stop, FEEL.wallStop); e.flash = 0.08;
  burst(e.x + Math.sign(ix) * e.r, e.y - 4, 8, DUST, 110, 0.4, 3, 150);
  G.shake = Math.max(G.shake, FEEL.wallShake);
  SFX.sample('wall', jitter(FEEL.pitchVar), 0.45) || SFX.play('hit2');
  e.hp -= dmg;
  G.texts.push({ x: e.x, y: e.y - e.spr.h + 2, s: String(dmg), color: '#d8c8a8', size: 12, t: 0.5 });
  if (e.hp <= 0) killEnemy(e);
}

// 내 공격이 맞음: 카메라 밀림·확대, 멈춤을 피해에 비례
function feelHit(e, kx, ky, hit, real) {
  if (!hit.own) return;
  const f = feel(), l = Math.hypot(kx, ky) || 1, strong = hit.launch || powerOf(hit.kind || 1) >= 3 || hit.kind === KIND_DASH;
  if (SETTINGS.shake) { f.kx = kx / l * FEEL.kick * (strong ? 1.5 : 1); f.ky = ky / l * FEEL.kick * (strong ? 1.5 : 1); }
  if (strong && SETTINGS.shake) f.zoom = FEEL.zoomTime;
  if (e.stop > 0) e.stop = Math.min(FEEL.stopMax, e.stop * (1 + Math.min(1, real / Math.max(20, e.maxHp * 0.25)) * 0.5));
}
// 타격음: 재생마다 음높이를 조금씩, 연속 타격이 오를수록 높게. 샘플이 없으면 false(합성음으로)
function feelHitSound(hit) {
  const heavy = hit.launch || (hit.kind >= 2 && !hit.rapid);
  const rate = jitter(FEEL.pitchVar) * (1 + Math.min(FEEL.chainPitchMax, G.chain.n * FEEL.chainPitch));
  return SFX.sample(heavy ? 'heavy' : 'hit', rate, heavy ? 0.5 : 0.38);
}
function feelSwingSound(power) {
  return SFX.sample('swing', jitter(FEEL.pitchVar) * (power >= 3 ? 0.85 : 1), 0.3);
}

// 처치: 화면 멈춤(연속 처치는 간격을 두고), 보스는 길게 + 느린 화면. 적은 맞은 방향으로 날아가다 터짐, 핏자국은 잠깐 남음
function feelKill(e) {
  const f = feel();
  if (e.boss) { f.freeze = FEEL.bigFreeze; f.slow = FEEL.bigSlow; f.killAt = UI.t; }
  else if (UI.t - f.killAt >= FEEL.killGap) { f.freeze = Math.max(f.freeze, FEEL.killFreeze); f.killAt = UI.t; }
  SFX.sample('kill', jitter(FEEL.pitchVar) * (e.boss ? 0.7 : 1), 0.55);
  const d = e.hitDir || { x: e.flip ? 1 : -1, y: 0 }, l = Math.hypot(d.x, d.y) || 1;
  if (!e.boss) {
    f.corpses.push({ spr: e.spr, flip: e.flip, face: e.face, x: e.x, y: e.y, vx: d.x / l * FEEL.flingSpeed, vy: d.y / l * FEEL.flingSpeed,
      rot: 0, vr: (d.x >= 0 ? 1 : -1) * 14, t: 0, blood: e.d.blood });
  }
  const blobs = Array.from({ length: e.boss ? 7 : 4 }, () => [rand(-1, 1) * e.r, rand(-0.5, 0.5) * e.r, rand(2, e.boss ? 9 : 5)]);
  f.decals.push({ x: e.x, y: e.y, color: e.d.blood, blobs, t: FEEL.decalTime });
  if (f.decals.length > FEEL.decalMax) f.decals.shift();
}

function updateFeel(dt) {
  const f = feel();
  for (const c of f.corpses) {
    c.t += dt; c.rot += c.vr * dt;
    const fr = Math.pow(0.02, dt); c.vx *= fr; c.vy *= fr;
    moveEntity(Object.assign(c, { r: 4 }), c.vx * dt, c.vy * dt);
    if (c.t >= FEEL.flingTime) burst(c.x, c.y - c.spr.h / 2, 12, [c.blood, PAL.K, '#ffffff'], 170, 0.5, 3, 300);
  }
  f.corpses = f.corpses.filter(c => c.t < FEEL.flingTime);
  for (const d of f.decals) d.t -= dt;
  f.decals = f.decals.filter(d => d.t > 0);
}

// 바닥(타일 다음, 캐릭터 전)
function drawDecals() {
  if (!feelOn()) return;
  for (const d of feel().decals) {
    ctx.globalAlpha = Math.min(1, d.t) * 0.75;
    for (const [dx, dy, r] of d.blobs) pcirc(d.x + dx, d.y + dy, r, d.color);
  }
  ctx.globalAlpha = 1;
}
function drawCorpses() {
  if (!feelOn()) return;
  for (const c of feel().corpses) {
    const k = c.t / FEEL.flingTime;
    drawCharSprite(c.spr, c.x, c.y, { flip: c.flip, face: c.face, white: c.t < 0.08 || Math.floor(c.t * 30) % 2 === 0,
      pose: { bob: -Math.sin(k * Math.PI) * 14, rot: c.rot, sx: 1, sy: 1 } });
  }
}
// 화면 확대(강한 공격 순간): 월드와 시야 어둠에 같은 변환
function applyFeelZoom() {
  if (!feelOn() || feel().zoom <= 0) return;
  const z = 1 + FEEL.zoom * feel().zoom / FEEL.zoomTime;
  ctx.translate(VIEW_W / 2, VIEW_H / 2); ctx.scale(z, z); ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
}
function feelKick() { return feelOn() ? feel() : { kx: 0, ky: 0 }; }
