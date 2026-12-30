'use strict';
// ============================================================
//  공격 모션(그리기만, 판정은 combat.js). 타수마다 무기 궤적·베기 모양·몸 비틀기가 다름. 캐릭터는 제자리
// ============================================================
// 근접 동작: t = 길이(초), dir = 휘두르는 쪽(1 시계 방향), body = 몸 비틀기
const MOVES = {
  slash:  { t: 0.17, dir: 1, body: 0.4, wide: 9 },     // 내려베기
  up:     { t: 0.17, dir: -1, body: 0.45, wide: 11 },  // 올려베기
  spin:   { t: 0.26, dir: 1, body: 0.75, wide: 17 },   // 크게 돌려 베기
  slam:   { t: 0.28, dir: 1, body: 0.6, wide: 19 },    // 내려찍기 + 충격파
  stab:   { t: 0.12, dir: 1, body: 0.15, wide: 8, thrust: true },
  thrust: { t: 0.18, dir: 1, body: 0.2, wide: 11, thrust: true },
  cast:   { t: 0.16, dir: 1, body: 0.15 },             // 원거리
};
const DASH_MOVE = 'up', CHARGE_MOVE = 'spin';
function moveOf(w, kind) { return !w.melee ? 'cast' : kind === KIND_CHARGE ? CHARGE_MOVE : kind === KIND_DASH ? DASH_MOVE : w.combo[kind - 1].move; }
function powerOf(kind) { return kind === KIND_CHARGE ? 3 : kind === KIND_DASH ? 2 : kind; }
// 손에 든 근접 무기 모양
const HAND = {
  sword: { L: 27, w: 3, hilt: '#e8c46a' }, dagger: { L: 16, w: 3, hilt: '#7a5a40' }, greatsword: { L: 37, w: 5, hilt: '#646c7c' },
  spear: { L: 46, shaft: true, tip: 12 }, axe: { L: 30, shaft: true, axe: true },
};
// 전설·유물 무기의 빛. 그 아래 등급은 null
function gearGlow(it) { return it && it.rarity >= 4 ? RARITY_COLOR[it.rarity] : null; }
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',');

// ---------------- 시작 ----------------
function startSwing(p, w, kind, arc) {
  const name = moveOf(w, kind), m = MOVES[name];
  p.swing = p.swingMax = m.t; p.move = name; p.swingArc = arc; p.swingKind = kind;
  p.swingDir = name === 'stab' && kind === 2 ? -1 : m.dir;
}
function slashFx(p, x, y, ang, w, kind) {
  const h = hitOf(w, kind), arc = Math.min(Math.PI * 2, w.arc * h.arc), name = moveOf(w, kind), m = MOVES[name], power = powerOf(kind), glow = gearGlow(p.equip.weapon);
  startSwing(p, w, kind, arc);
  const color = glow ? rgb(glow) : kind === KIND_DASH ? '124,196,255' : power >= 3 ? '255,214,120' : power === 2 ? '190,222,255' : '226,232,242';
  const range = w.range * h.range;
  G.slashes.push({ x, y, ang, t: 0, max: m.t + 0.06, range, arc, dir: p.swingDir, name, power, color, wide: m.wide * (0.75 + w.range / 300) * (kind === KIND_CHARGE ? 1.3 : 1) });
  if (name === 'slam') slamFx(x + Math.cos(ang) * range * 0.7, y + Math.sin(ang) * range * 0.7, range);
  else if (power >= 3) { burst(p.x + Math.cos(ang) * 8, p.y, 10, DUST, 90, 0.4, 3, 150); G.shake = Math.max(G.shake, 2); }   // 마무리 타: 발밑 흙먼지
  const sampled = SFX.sample('blade', jitter(0.06) * (power >= 3 ? 0.85 : 1), 0.4);   // 칼 휘두르는 소리(세게 칠 때는 합성음도 겹침)
  if (!sampled || power >= 3) SFX.play(power >= 3 ? 'strong' : power === 2 ? 'slash2' : 'slash');
}
function allySlash(a, ang, arc, name) { G.slashes.push({ x: a.x, y: a.y, ang, t: 0, max: MOVES[name].t, range: a.d.range, arc, dir: 1, name, power: 1, color: '226,232,242', wide: MOVES[name].wide }); }
function slamFx(x, y, range) {
  G.slashes.push({ x, y, ang: 0, t: 0, max: 0.4, range: range * 0.7, name: 'shock', color: '255,214,120', cracks: Array.from({ length: 7 }, (_, i) => i * 0.9 + rand(-0.25, 0.25)) });
  burst(x, y, 16, DUST, 150, 0.45, 4, 200);
  G.shake = Math.max(G.shake, 5);
}

// ---------------- 자세 ----------------
// 휘두르는 동안의 몸(비틀기·눌림, 센 타일수록 크게)
function swingPose(p) {
  const m = MOVES[p.move], u = 1 - p.swing / p.swingMax, side = Math.cos(p.aim) < 0 ? -1 : 1, k = Math.sin(Math.min(1, u * 1.4) * Math.PI);
  if (p.move === 'slam') return u < 0.4 ? { bob: -5 * (u / 0.4), rot: -side * 0.2 * (u / 0.4), sx: 0.94, sy: 1.08 } : { bob: 0, rot: side * 0.28 * (1 - u), sx: 1.12, sy: 0.88 };
  const s = 0.05 + 0.03 * powerOf(p.swingKind);
  return { bob: 0, rot: side * p.swingDir * (u - 0.5) * m.body, sx: 1 + s * k, sy: 1 - s * 0.9 * k };
}
// 공격 방향으로 몸을 내밀었다 돌아옴(근접), 쏘면 뒤로 밀림(원거리). 그림만 — 판정 위치는 그대로
const LUNGE = [0, 3, 4, 6], RECOIL_PX = 2;
function lungeOffset(p) {
  if (p.swing <= 0 || p.dashT > 0) return { x: 0, y: 0 };
  const u = 1 - p.swing / p.swingMax, m = MOVES[p.move];
  const d = p.move === 'cast' ? -RECOIL_PX * Math.max(0, 1 - u * 3) : LUNGE[Math.min(3, powerOf(p.swingKind))] * (m.thrust ? 1.5 : 1) * Math.sin(Math.min(1, u * 1.6) * Math.PI);
  return { x: Math.round(Math.cos(p.aim) * d), y: Math.round(Math.sin(p.aim) * d * 0.6) };
}
// 무기를 든 각도와 손에서 뻗은 거리
function handPose(p, swing = p.swing) {
  if (swing <= 0) return { rot: p.aim, out: 0 };
  const u = 1 - swing / p.swingMax, e = 1 - Math.pow(1 - Math.min(1, u * 1.35), 3), m = MOVES[p.move];
  if (p.move === 'cast') return castPose(p, u);
  if (m.thrust) return { rot: p.aim + p.swingDir * 0.12 * (1 - e), out: Math.sin(Math.min(1, u * 1.2) * Math.PI) * (p.move === 'stab' ? 10 : 18) };
  if (p.move === 'slam' && u < 0.35) return { rot: p.aim - p.swingDir * (p.swingArc / 2 + 0.5 * u / 0.35), out: 0 };
  return { rot: p.aim + p.swingDir * p.swingArc * (e - 0.5), out: 4 * Math.sin(u * Math.PI) };
}
// 원거리: 1타 겨눔, 2타 반대로 젖힘, 3타 지팡이는 한 바퀴 돌리고 활·석궁은 크게 들어 올림. 지팡이 모으기 공격은 돌리지 않고 곧게 내밂
const STAFF_PROJ = ['magic', 'ice', 'flame', 'spark'];
function castPose(p, u) {
  const proj = weaponOf(p).proj, bolt = ['bolt', 'knife', ...GUN_PROJ].includes(proj), side = Math.cos(p.aim) < 0 ? -1 : 1, power = powerOf(p.swingKind), back = 1 - u;
  if (p.swingKind === KIND_CHARGE && STAFF_PROJ.includes(proj)) return { rot: p.aim, out: 7 * Math.sin(Math.min(1, u * 1.8) * Math.PI) };
  if (power >= 3) return { rot: p.aim + side * (bolt ? -0.5 * back : -Math.PI * 2 * back * back), out: 2 };
  return { rot: p.aim + side * (power === 2 ? 0.45 : -0.3) * back * (bolt ? 0.5 : 1), out: 0 };
}

// ---------------- 손에 든 무기 ----------------
// 무기는 몸과 함께 움직임: 몸 자세(흔들림·비틀기)를 같이 받고, 손은 어깨를 중심으로 무기 각도를 따라 돎.
// 근접 무기는 쉴 때 앞으로 비스듬히 세워 들고, 휘두르기 시작·끝은 그 자세에서 부드럽게 이어짐. 바꿔 들면 잠깐 커졌다 돌아옴
const TRAIL = [0.05, 0.025];   // 휘두르기 잔상: 이만큼 이전(초) 자세를 옅게
const HOLD = { shoulderX: 3, shoulderY: 15, reachX: 7, reachY: 4, restLift: 0.9, ease: 16, equipPop: 0.18 };
function angleLerp(a, b, k) { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * k; }
// 쉬는 자세 각도: 바라보는 쪽 앞으로 비스듬히 위
function restRot(p) { const side = Math.cos(p.aim) < 0 ? -1 : 1; return angleLerp(p.aim, -Math.PI / 2, HOLD.restLift * 0.55) + side * 0.1; }
function heldPose(p, w) {
  const now = UI.t, dt = Math.min(0.05, now - (p.holdAt ?? now)); p.holdAt = now;
  const pose = handPose(p);
  if (p.raised) { p.holdRot = -Math.PI / 2; return { rot: -Math.PI / 2, out: 2 }; }   // 필살기: 머리 위로 치켜듦
  if (!w.melee || p.swing > 0) { p.holdRot = pose.rot; return pose; }
  p.holdRot = angleLerp(p.holdRot ?? restRot(p), restRot(p), 1 - Math.exp(-HOLD.ease * dt));
  return { rot: p.holdRot, out: 0 };
}
function drawHandWeapon(p, body = { bob: 0, rot: 0 }) {
  const it = p.equip.weapon, w = weaponOf(p), pose = heldPose(p, w), glow = gearGlow(it);
  if ((it && it.uid) !== p.holdUid) { p.holdUid = it && it.uid; p.equipAt = UI.t; }
  ctx.save();   // 몸과 같은 기준점(발밑)으로 흔들림·비틀기
  ctx.translate(p.x, p.y + FOOT_Y + body.bob); ctx.rotate(body.rot); ctx.translate(-p.x, -p.y - FOOT_Y);
  if (w.melee && it && p.swing > 0) TRAIL.forEach((d, i) => { if (p.swing + d < p.swingMax) drawHeld(p, it, w, handPose(p, p.swing + d), glow, 0.18 + 0.14 * i); });
  drawHeld(p, it, w, pose, glow, 1);
  ctx.restore();
  if (glow && Math.random() < 0.15) addParticle(p.x + Math.cos(pose.rot) * rand(12, 30), p.y - 14 + Math.sin(pose.rot) * rand(12, 30), rand(-8, 8), -rand(10, 30), glow, 0.4, 2);
}
function drawHeld(p, it, w, pose, glow, alpha) {
  const a = p.aim, side = Math.cos(a) < 0 ? -1 : 1;
  const pop = 1 + 0.35 * Math.max(0, 1 - (UI.t - (p.equipAt ?? -9)) / HOLD.equipPop);
  // 손 = 어깨 + 무기 각도 방향으로 팔 길이 (+ 찌르기는 겨눈 쪽으로 더 뻗음)
  const hx = p.x + side * HOLD.shoulderX + Math.cos(pose.rot) * HOLD.reachX + Math.cos(a) * pose.out;
  const hy = p.y - HOLD.shoulderY + Math.sin(pose.rot) * HOLD.reachY + Math.sin(a) * pose.out * 0.6;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.translate(Math.round(hx), Math.round(hy));
  ctx.rotate(pose.rot);
  if (pop > 1) ctx.scale(pop, pop);
  if (w.melee) drawBlade(it, glow);
  else { if (Math.cos(a) < 0) ctx.scale(1, -1); drawLauncher(it, w, glow, p.swing > 0 && p.move === 'cast' ? p.swing / p.swingMax : 0, p.atk && !w.rapid ? p.atk.charge / COMBAT.chargeSteps : 0); }
  ctx.restore();
}
function drawBlade(it, glow) {
  if (!it) { pcirc(4, 0, 4, PAL.K); pcirc(4, 0, 3, PAL.S); return; }
  const h = HAND[it.key], L = h.L, rect = (c, x, y, ww, hh) => { ctx.fillStyle = c; ctx.fillRect(x, y, ww, hh); };
  const edge = glow || '#9aa2b4';
  if (glow) { ctx.globalAlpha = 0.35; rect(glow, h.shaft ? L - 14 : 4, -6, h.shaft ? 18 : L, 12); ctx.globalAlpha = 1; }
  if (!h.shaft) {
    const t = Math.ceil(h.w / 2);
    rect(PAL.K, -4, -t - 1, L + 7, h.w + 3); rect(PAL.K, 2, -t - 3, 5, h.w + 7);
    rect(PAL.n, -3, -1, 6, 2); rect(h.hilt, 3, -t - 2, 3, h.w + 5);
    rect('#eef2fa', 6, -t, L - 4, h.w); rect(edge, 6, h.w - t, L - 4, 1); rect('#ffffff', L + 1, -1, 2, 2);
    return;
  }
  rect(PAL.K, -14, -2, L + 14, 4); rect(PAL.N, -13, -1, L + 12, 2);
  if (h.axe) {
    rect(PAL.K, L - 11, -11, 12, 22); rect('#b4bcc8', L - 10, -10, 10, 20); rect('#eef2fa', L - 10, 8, 10, 2); rect(edge, L - 10, -10, 10, 2); rect(PAL.N, L - 8, -2, 6, 4);
    return;
  }
  ctx.fillStyle = PAL.K; ctx.beginPath(); ctx.moveTo(L - h.tip - 1, -5); ctx.lineTo(L + 4, 0); ctx.lineTo(L - h.tip - 1, 5); ctx.fill();
  ctx.fillStyle = '#eef2fa'; ctx.beginPath(); ctx.moveTo(L - h.tip, -3); ctx.lineTo(L + 2, 0); ctx.lineTo(L - h.tip, 3); ctx.fill();
  rect(glow || '#b8343c', L - h.tip - 4, -3, 3, 6);
}
// shot: 쏜 직후 1 → 0(활시위가 튕겨 돌아옴, 지팡이 끝이 빛남)
function drawLauncher(it, w, glow, shot, charge = 0) {
  const rect = (c, x, y, ww, hh) => { ctx.fillStyle = c; ctx.fillRect(x, y, ww, hh); };
  if (glow) { ctx.globalAlpha = 0.3; pcirc(13, 0, 9, glow); ctx.globalAlpha = 1; }
  if (GUN_ART[it.key]) {   // 총: 쏘면 뒤로 살짝 밀림
    ctx.translate(-shot * 3, 0);
    for (const [c, x, y, ww, hh] of GUN_ART[it.key]) rect(c === 'G' ? glow || '#8a93a4' : c, x, y, ww, hh);
  } else if (w.proj === 'knife') {
    for (const y of [-4, 0, 4]) { rect(PAL.K, 2, y - 2, 12, 4); rect(glow || '#dfe5ee', 5, y - 1, 8, 2); rect(PAL.N, 3, y - 1, 2, 2); }
  } else if (w.proj === 'bolt') {
    rect(PAL.K, -3, -3, 18, 6); rect(PAL.K, 8, -8, 5, 16); rect(it.key === 'repeater' ? '#5a6aa0' : PAL.N, -2, -2, 16, 3); rect(glow || '#b4bcc8', 9, -7, 2, 14); rect(PAL.Y, 13, -1, 3, 2);
  } else if (w.proj === 'orb') {
    pcirc(7, 0, 6, PAL.K); pcirc(7, 0, 5, glow || PAL.P); rect('#ffffff', 5, -3, 2, 2);
  } else {
    rect(PAL.K, -4, -2, 20, 4); rect(PAL.N, -3, -1, 18, 2); pcirc(17, 0, 5, PAL.K); pcirc(17, 0, 4, glow || STAFF_COLOR[w.proj]);
    rect('rgba(255,255,255,0.8)', 15, -2, 2, 2);
    if (charge > 0.2) staffCharge(17, 0, charge, glow || STAFF_COLOR[w.proj]);
    if (shot > 0) { ctx.globalAlpha *= shot * 0.6; pcirc(17, 0, 4 + 6 * shot, '#ffffff'); }
  }
}
const STAFF_COLOR = { magic: '#7cc4ff', flame: '#f58a28', spark: '#ffffff', ice: '#a8e8ff' };
// 모으는 중: 지팡이 끝으로 빛줄기가 빨려 들고 구슬이 커짐(k = 모인 정도), 다 차면 맥동
function staffCharge(x, y, k, col) {
  const full = k >= 1, t = G.time, a0 = ctx.globalAlpha;
  for (let i = 0; i < 7; i++) {
    const f = (t * 2.6 + i / 7) % 1, a = i * 2.4 + t * 1.5, d = 22 * (1 - f) + 3;
    ctx.globalAlpha = a0 * f * Math.min(1, k * 1.5); ctx.fillStyle = i % 2 ? col : '#ffffff';
    ctx.fillRect(Math.round(x + Math.cos(a) * d) - 1, Math.round(y + Math.sin(a) * d) - 1, 2, 2);
  }
  const r = 3 + 5 * Math.min(1, k) + (full ? Math.sin(t * 28) * 1.2 : 0);
  ctx.globalAlpha = a0 * 0.35; pcirc(x, y, r + 3, col);
  ctx.globalAlpha = a0 * 0.9; pcirc(x, y, r, col);
  ctx.globalAlpha = a0; pcirc(x, y, Math.max(1, r * 0.45), '#ffffff');
}
// 지팡이 모으기 공격을 쏜 순간: 지팡이 끝에서 빛 터짐(내 공격·다른 참가자 공격 공용)
function staffRelease(p, w, kind, ang) {
  if (kind !== KIND_CHARGE || !STAFF_PROJ.includes(w.proj)) return;
  const x = p.x + Math.cos(ang) * 24, y = p.y - 12 + Math.sin(ang) * 24, col = STAFF_COLOR[w.proj];
  burst(x, y, 18, [col, '#ffffff', col], 170, 0.35, 3, 0);
  G.sparks.push({ x, y, a: ang, r: 22, t: 0 });
}

// ---------------- 베기 그리기 ----------------
function drawSlashes() {
  for (const s of G.slashes) {
    const k = s.t / s.max;
    if (s.name === 'shock') drawShock(s, k);
    else if (MOVES[s.name].thrust) drawThrust(s, k);
    else drawCrescent(s, k);
  }
}
// 초승달: 끝이 뾰족하고 가운데가 두꺼움. 머리가 먼저 지나가고 꼬리가 따라옴
function crescentPath(s, from, to, r, wide) {
  const n = 18, a0 = s.ang - s.dir * s.arc / 2, at = u => a0 + s.dir * s.arc * (from + (to - from) * u);
  ctx.beginPath();
  for (let i = 0; i <= n; i++) ctx.lineTo(s.x + Math.cos(at(i / n)) * r, s.y - 12 + Math.sin(at(i / n)) * r);
  for (let i = n; i >= 0; i--) { const q = r - wide * Math.pow(Math.sin(Math.PI * Math.pow(i / n, 1.6)), 0.8); ctx.lineTo(s.x + Math.cos(at(i / n)) * q, s.y - 12 + Math.sin(at(i / n)) * q); }
  ctx.closePath(); ctx.fill();
}
function drawCrescent(s, k) {
  const head = 1 - Math.pow(1 - Math.min(1, k * 2), 2), tail = Math.max(0, (k - 0.3) / 0.7) * 0.9, fade = k < 0.5 ? 1 : 2 - k * 2;
  const r = s.range * (0.94 + k * 0.1);
  ctx.fillStyle = `rgba(14,12,20,${0.55 * fade})`; crescentPath(s, tail, head, r + 2, s.wide + 5);   // 먹선
  ctx.fillStyle = `rgba(${s.color},${0.85 * fade})`; crescentPath(s, tail, head, r, s.wide);
  ctx.fillStyle = `rgba(255,255,255,${fade})`; crescentPath(s, tail + (head - tail) * 0.15, head, r - 1, s.wide * 0.45);
  if (s.power < 2) return;
  ctx.fillStyle = `rgba(${s.color},${0.35 * fade})`; crescentPath(s, tail * 0.7, head * 0.94, r * 0.8, s.wide * 0.6);   // 2타부터 잔상
  if (s.power >= 3) { ctx.fillStyle = `rgba(${s.color},${0.22 * fade})`; crescentPath(s, tail * 0.5, head * 0.88, r * 0.63, s.wide * 0.5); }
}
function drawThrust(s, k) {
  const out = 1 - Math.pow(1 - Math.min(1, k * 2.2), 3), fade = 1 - k, big = s.power >= 3 ? 1.6 : 1, L = s.range * (0.35 + 0.7 * out), back = s.range * (0.15 + 0.5 * k);
  ctx.save(); ctx.translate(s.x, s.y - 12); ctx.rotate(s.ang + s.dir * 0.05);
  const spike = (c, w) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(back, 0); ctx.lineTo(L * 0.75, -w); ctx.lineTo(L + 6, 0); ctx.lineTo(L * 0.75, w); ctx.closePath(); ctx.fill(); };
  spike(`rgba(14,12,20,${0.5 * fade})`, s.wide * 0.6 * big + 2); spike(`rgba(${s.color},${0.9 * fade})`, s.wide * 0.6 * big); spike(`rgba(255,255,255,${fade})`, s.wide * 0.25 * big);
  ctx.strokeStyle = `rgba(${s.color},${0.6 * fade})`; ctx.lineWidth = 2;
  for (const y of s.power >= 2 ? [-9, 9] : []) { ctx.beginPath(); ctx.moveTo(back, y * big); ctx.lineTo(L * 0.8, y * big * 0.6); ctx.stroke(); }
  if (s.power >= 3) { ctx.beginPath(); ctx.ellipse(L * 0.8, 0, 5 + k * 5, 12 + k * 16, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function drawShock(s, k) {
  const r = s.range * (0.3 + 0.8 * (1 - Math.pow(1 - k, 2)));
  ctx.strokeStyle = `rgba(${s.color},${1 - k})`; ctx.lineWidth = 5 * (1 - k) + 1;
  ctx.beginPath(); ctx.ellipse(s.x, s.y, r, r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = `rgba(20,14,12,${0.8 * (1 - k)})`; ctx.lineWidth = 2;
  for (const a of s.cracks) { ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(a + 0.2) * r * 0.4, s.y + Math.sin(a + 0.2) * r * 0.2); ctx.lineTo(s.x + Math.cos(a) * r * 0.8, s.y + Math.sin(a) * r * 0.4); ctx.stroke(); }
}

// ---------------- 내 탄 ----------------
function drawPlayerShot(b) {
  ctx.save(); ctx.translate(Math.round(b.x), Math.round(b.y - 12)); ctx.scale(b.size, b.size);
  const heavy = b.size >= 1.3 && b.proj !== 'flame';
  if (heavy) {   // 3타·강공격: 빛무리와 꼬리
    const c = rgb(b.glow || PROJ_COLOR[b.proj]), g = ctx.createLinearGradient(-Math.cos(b.ang) * 26, -Math.sin(b.ang) * 26, 0, 0);
    g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(1, `rgba(${c},0.75)`);
    ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-Math.cos(b.ang) * 26, -Math.sin(b.ang) * 26); ctx.lineTo(0, 0); ctx.stroke();
    ctx.globalAlpha = 0.35; pcirc(0, 0, 8, b.glow || PROJ_COLOR[b.proj]); ctx.globalAlpha = 1;
  }
  SHOT_DRAW[b.proj](b);
  ctx.restore();
}
// 슈터 총 그림(손잡이가 0,0 · 총구가 +x). 'G' 칸은 장비 빛깔(없으면 쇠색)
const GUN_ART = {
  crossbow: [[PAL.K, -2, -4, 17, 7], ['#4a5060', -1, -3, 15, 3], ['G', 0, -3, 12, 1], [PAL.K, 0, 1, 6, 8], ['#5a3a26', 1, 2, 4, 6], ['#c8ccd4', 13, -3, 2, 2]],   // 권총
  repeater: [[PAL.K, -6, -4, 27, 7], ['#3c4250', -5, -3, 25, 3], ['G', -2, -3, 18, 1], [PAL.K, 7, 1, 5, 10], ['#6a7080', 8, 2, 3, 8], [PAL.K, -1, 1, 5, 7], ['#2a2e38', 0, 2, 3, 5], ['#c8ccd4', 19, -3, 2, 2]],   // 기관단총
  longbow: [[PAL.K, -8, -3, 39, 6], ['#3a3226', -7, -2, 12, 4], ['#4a5060', 5, -2, 25, 2], ['G', 5, -2, 25, 1], [PAL.K, 2, -8, 12, 5], ['#2a2e38', 3, -7, 10, 3], ['#9fd8ff', 12, -7, 1, 2], [PAL.K, 0, 1, 5, 7], ['#5a3a26', 1, 2, 3, 5]],   // 저격총
  knives: [[PAL.K, -8, -5, 32, 9], ['#6a4228', -7, -4, 11, 7], ['#4a5060', 4, -4, 19, 3], ['#4a5060', 4, 0, 19, 3], ['G', 4, -4, 19, 1], [PAL.K, 0, 2, 5, 7], ['#5a3a26', 1, 3, 3, 5]],   // 산탄총
};
const shotRects = (b, ...rects) => { ctx.rotate(b.ang); for (const [c, x, y, w, h] of rects) { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); } };
const SHOT_DRAW = {
  bullet: b => shotRects(b, [PAL.K, -5, -2, 10, 4], ['#ffe08a', -4, -1, 8, 2], ['#ffffff', 2, -1, 2, 2]),
  pellet: () => { pcirc(0, 0, 3, PAL.K); pcirc(0, 0, 2, '#ffd070'); },
  bolt: b => shotRects(b, [PAL.K, -8, -2, 16, 4], ['#e8d8b0', -7, -1, 11, 2], ['#ffffff', 4, -1, 3, 2]),
  knife: b => shotRects(b, [PAL.K, -6, -3, 14, 6], [PAL.N, -5, -1, 4, 2], ['#dfe5ee', -1, -2, 7, 3], ['#ffffff', 5, -1, 2, 2]),
  spark: b => shotRects(b, ['#38d0c0', -12, -3, 22, 6], ['#ffffff', -10, -1, 20, 2]),
  ice: b => shotRects(b, [PAL.K, -7, -4, 15, 8], ['#7cc4ff', -6, -3, 10, 6], ['#d8f6ff', -4, -1, 11, 2], ['#ffffff', 5, -1, 2, 2]),
  magic: () => { pcirc(0, 0, 5, PAL.K); pcirc(0, 0, 4, '#7cc4ff'); pcirc(0, 0, 2, '#ffffff'); },
  orb: () => { pcirc(0, 0, 7, PAL.K); pcirc(0, 0, 6, '#9a48d8'); pcirc(-2, -2, 2, '#ffffff'); },
  flame: b => {
    const t = 1 - b.life / b.max;
    ctx.globalAlpha = Math.max(0.1, 1 - t * 0.8);
    pcirc(0, 0, 3 + t * 7, t < 0.3 ? '#f0d890' : t < 0.6 ? '#f58a28' : '#e8403c');
  },
};
// 얼음에 맞아 느려진 적: 발밑 서리
function drawChill(e) {
  if (e.chill <= 0) return;
  ctx.fillStyle = 'rgba(150,220,255,0.4)'; ctx.beginPath(); ctx.ellipse(e.x, e.y, e.r + 7, (e.r + 7) * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  if (Math.random() < 0.08) addParticle(e.x + rand(-e.r, e.r), e.y - rand(0, 20), 0, -12, '#d8f6ff', 0.5, 2);
}
