'use strict';
// ============================================================
//  모드 UI: 모드 선택, 동료/수호석/장애물 그리기, 밤 효과, HUD, 증강 화면
// ============================================================

// ---------------- 모드 선택 ----------------
const MODE_CARDS = [
  { name: '스테이지 모드', color: '#2f5a8a', lines: ['3개의 스테이지를 공략하는 미션 모드', '미션 완료 → 출구 탈출', '스테이지 사이 상점에서 장비 구매·판매'] },
  { name: '생존 모드', color: '#2e6a64', lines: ['5배 넓은 맵에서 낮과 밤을 버텨라', '밤마다 몰려오는 몬스터 무리', '동료 모집 · 봉인된 방 탐험'] },
  { name: '협동 모드', color: '#6a3a7a', lines: ['동료와 함께 수호석을 지키는 방어전', '웨이브를 버티고 골드 획득', '증강 선택 · 리롤로 강해지기'] },
];
// 스테이지는 검사로 바로 시작, 생존·협동은 직업 고르는 화면을 거침
function startMode(i) {
  SFX.init(); SFX.play('click');
  if (i === 0) { Title.modeSel = false; PLAYER = newPlayer(); startStage(0); }
  else Title.jobSel = { mode: i, sel: Math.max(0, JOB_KEYS.indexOf(savedJob())) };
}
function startWithJob(mode, job) {
  Title.modeSel = false; Title.jobSel = null;
  try { localStorage.setItem(JOB_SAVE, job); } catch (e) { /* 무시 */ }
  if (mode === 1) startSurvival(job); else startCoop(job);
}

// ---------------- 직업 선택(혼자 하는 생존·협동) ----------------
const JOB_KEYS = Object.keys(CLASS_DATA), JOB_SAVE = 'pixelraiders_job';
const JOB_LINES = { swordsman: ['근접 무기(검·대검·단검·창·도끼)', '스킬 7개 + 필살기'], archer: ['활 계열(석궁·연발 석궁·장궁·투척 단검)', '멀리서 빠르게 쏘기'], mage: ['지팡이 계열(마법봉·화염·오브·번개·얼음)', '범위 마법'] };
function savedJob() { try { const j = localStorage.getItem(JOB_SAVE); return CLASS_DATA[j] ? j : 'swordsman'; } catch (e) { return 'swordsman'; } }
function updateJobSel() {
  const js = Title.jobSel, n = JOB_KEYS.length;
  if (kp('Escape', 'Backspace')) { Title.jobSel = null; return; }
  if (kp(...KEYS.left)) { js.sel = (js.sel + n - 1) % n; SFX.play('click'); }
  if (kp(...KEYS.right)) { js.sel = (js.sel + 1) % n; SFX.play('click'); }
  if (kp('Enter', 'KeyZ', 'Space', 'NumpadEnter')) { SFX.play('click'); startWithJob(js.mode, JOB_KEYS[js.sel]); }
}
// 직업 카드 줄(혼자 하기 직업 선택·온라인 대기방 공용). 카드를 누르면 onPick(번호)
function drawJobCards(x0, y, w, h, sel, onPick) {
  const gap = 12, fi = Math.floor(UI.t * 5) % 4;
  JOB_KEYS.forEach((k, i) => {
    const c = CLASS_DATA[k], x = x0 + i * (w + gap), on = sel === i;
    panel(x, y, w, h, on ? '#4a3628' : '#261c18');
    if (on) { ctx.strokeStyle = '#f0d890'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y - 1, w + 2, h + 2); }
    const s = getChar(c.spr, 4), cy = y + 20 + s.h;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x + w / 2, cy, 30, 7, 0, 0, Math.PI * 2); ctx.fill();
    drawArt(s.down[on ? fi : 0], x + w / 2 - s.w / 2, cy - s.h + 4);
    txt(ctx, c.name, x + w / 2, cy + 10, { size: 16, align: 'center', color: on ? '#f0d890' : '#ffffff' });
    (JOB_LINES[k] || []).forEach((l, j) => wrapText(ctx, T(l), w - 16, 10).forEach((s2, m) => txt(ctx, s2, x + w / 2, cy + 34 + j * 28 + m * 12, { size: 10, align: 'center', color: '#d8ccb8' })));
    if (inRect(x, y, w, h) && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); onPick(i); }
  });
}
function drawJobSel() {
  const js = Title.jobSel, w = 170, x0 = (VIEW_W - (w * 3 + 24)) / 2;
  txt(ctx, '직업 선택', VIEW_W / 2, 28, { size: 26, align: 'center', color: '#f0d890', od: 2 });
  txt(ctx, js.mode === 1 ? '생존 모드' : '협동 모드', VIEW_W / 2, 62, { size: 13, align: 'center', color: '#b8a894' });
  drawJobCards(x0, 90, w, 260, js.sel, i => { if (js.sel === i) startWithJob(js.mode, JOB_KEYS[i]); else js.sel = i; });
  if (button(VIEW_W / 2 - 80, 362, 160, 28, '시작', { hot: true })) startWithJob(js.mode, JOB_KEYS[js.sel]);
  txt(ctx, '← → 선택   Z / ENTER 시작   ESC 뒤로', VIEW_W / 2, 404, { size: 11, align: 'center', color: '#d8ccb8' });
  if (button(VIEW_W / 2 - 70, 428, 140, 26, '돌아가기')) Title.jobSel = null;
}

function updateModeSel() {
  if (Title.jobSel) { updateJobSel(); return; }
  if (kp('Escape', 'Backspace')) { Title.modeSel = false; return; }
  if (kp(...KEYS.left)) { Title.msel = (Title.msel + 2) % 3; SFX.play('click'); }
  if (kp(...KEYS.right)) { Title.msel = (Title.msel + 1) % 3; SFX.play('click'); }
  if (kp('Enter', 'KeyZ', 'Space', 'NumpadEnter')) startMode(Title.msel);
}
function drawModeSel() {
  if (Title.jobSel) { drawJobSel(); return; }
  txt(ctx, '모드 선택', VIEW_W / 2, 28, { size: 26, align: 'center', color: '#f0d890', od: 2 });
  const w = 184, h = 312, gap = 14, x0 = (VIEW_W - (w * 3 + gap * 2)) / 2, y = 78;
  MODE_CARDS.forEach((m, i) => {
    const x = x0 + i * (w + gap), sel = Title.msel === i, lift = sel ? -6 : 0;
    if (inRect(x, y, w, h)) Title.msel = i;
    panel(x, y + lift, w, h, sel ? '#4a3628' : '#261c18');
    ctx.fillStyle = m.color; ctx.fillRect(x, y + lift, w, 6);
    if (sel) { ctx.strokeStyle = '#f0d890'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y + lift - 1, w + 2, h + 2); }
    // 그림
    const cy = y + lift + 112;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x + w / 2, cy, 46, 10, 0, 0, Math.PI * 2); ctx.fill();
    const fi = Math.floor(UI.t * 5) % 4;
    if (i === 0) {
      const s = getChar('player', 4);
      drawArt(s.down[sel ? fi : 0], x + w / 2 - s.w / 2, cy - s.h + 6);
    } else if (i === 1) {
      const a = getChar('player', 2, ALLY_DEFS.swordsman.pal);
      const b = getChar('archer', 2, ALLY_DEFS.ranger.pal);
      const p = getChar('player', 4);
      drawArt(a.down[sel ? (fi + 2) % 4 : 0], x + w / 2 - 70, cy - a.h + 2);
      drawArt(b.down[sel ? (fi + 1) % 4 : 0], x + w / 2 + 70 - b.w, cy - b.h + 2);
      drawArt(p.down[sel ? fi : 0], x + w / 2 - p.w / 2, cy - p.h + 6);
    } else {
      const c = getIcon('crystal', 4), bob = Math.sin(UI.t * 3) * 3;
      ctx.drawImage(c, x + w / 2 - c.width / 2, cy - c.height + 4 + bob);
    }
    txt(ctx, m.name, x + w / 2, y + lift + 130, { size: 18, align: 'center', color: sel ? '#f0d890' : '#ffffff' });
    m.lines.forEach((l, j) => {
      wrapText(ctx, l, w - 24, 11).forEach((s2, k) => txt(ctx, s2, x + 12, y + lift + 162 + j * 30 + k * 13, { size: 11, color: '#d8ccb8' }));
    });
    const rec = i === 1 ? `최고 기록: ${RECORDS.survivalDays}일 생존` : i === 2 ? `최고 기록: 웨이브 ${RECORDS.coopWave}` : '';
    if (rec) txt(ctx, rec, x + w / 2, y + lift + 250, { size: 11, align: 'center', color: '#7cc4ff' });
    if (button(x + 22, y + lift + h - 36, w - 44, 26, '시작', { hot: sel, color: m.color })) startMode(i);
  });
  txt(ctx, '← → 선택   Z / ENTER 시작   ESC 뒤로', VIEW_W / 2, 404, { size: 11, align: 'center', color: '#d8ccb8' });
  if (button(VIEW_W / 2 - 70, 428, 140, 26, '돌아가기')) Title.modeSel = false;
}

// ---------------- 월드 그리기 ----------------
function drawModeObject(o) {
  if (o.type === 'stall') { drawStall(o); return true; }
  if (o.type === 'rescue') {
    const t = G.time, pulse = (t * 0.8) % 1;
    ctx.strokeStyle = `rgba(98,220,98,${1 - pulse})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(o.x, o.y, 14 + pulse * 30, (14 + pulse * 30) * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(98,220,98,0.25)';
    ctx.beginPath(); ctx.ellipse(o.x, o.y, 22, 10, 0, 0, Math.PI * 2); ctx.fill();
    // 신호탄 빛기둥
    ctx.fillStyle = `rgba(140,255,140,${0.18 + Math.sin(t * 5) * 0.06})`; ctx.fillRect(Math.round(o.x - 6), Math.round(o.y - 120), 12, 120);
    ctx.fillStyle = 'rgba(220,255,220,0.35)'; ctx.fillRect(Math.round(o.x - 2), Math.round(o.y - 120), 4, 120);
    // 깃대
    ctx.fillStyle = PAL.K; ctx.fillRect(Math.round(o.x - 2), Math.round(o.y - 36), 4, 38);
    ctx.fillStyle = '#d8d8e0'; ctx.fillRect(Math.round(o.x - 1), Math.round(o.y - 35), 2, 36);
    const wave = Math.floor(t * 6) % 2;
    ctx.fillStyle = PAL.K; ctx.fillRect(Math.round(o.x + 1), Math.round(o.y - 37), 18, 12);
    ctx.fillStyle = '#62dc62'; ctx.fillRect(Math.round(o.x + 2), Math.round(o.y - 36), 15 + wave, 10);
    if (Math.random() < 0.3) addParticle(o.x + rand(-6, 6), o.y - rand(0, 100), 0, -40, pick(['#62dc62', '#ffffff', '#b8ffb8']), 0.8, 2);
    txt(ctx, '구출 지점', o.x, o.y + 12, { size: 10, align: 'center', color: '#b8ffb8' });
    return true;
  }
  if (o.type === 'crystal') {
    const t = G.time, r = 26 + Math.sin(t * 3) * 3;
    ctx.fillStyle = 'rgba(124,196,255,0.18)';
    ctx.beginPath(); ctx.ellipse(o.x, o.y, r + 10, (r + 10) * 0.45, 0, 0, Math.PI * 2); ctx.fill();
    shadow(o.x, o.y, 18);
    const img = getIcon('crystal', 3, null, o.flash > 0);
    ctx.drawImage(img, Math.round(o.x - img.width / 2), Math.round(o.y - img.height + 6 + Math.sin(t * 2) * 1));
    if (Math.random() < 0.15) addParticle(o.x + rand(-14, 14), o.y - rand(20, 50), 0, -30, pick(['#7cc4ff', '#ffffff', '#38d0c0']), 0.6, 2);
    const w = 44, x = Math.round(o.x - w / 2), y = Math.round(o.y + 10), hr = clamp(o.chp / o.cmax, 0, 1);
    ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, 6);
    ctx.fillStyle = hr < 0.3 ? '#ff5050' : '#38d0c0'; ctx.fillRect(x, y, Math.round(w * hr), 4);
    if (o.beam > 0) {   // 방어 광선
      ctx.strokeStyle = `rgba(150,230,255,${o.beam / 0.15})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(o.x, o.y - 40); ctx.lineTo(o.bx, o.by); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
    }
    return true;
  }
  if (o.type === 'barrier') {
    const bt = BARRIER_TIERS[o.tier];
    const img = getIcon(bt.icon, 2, bt.pal || null, o.flash > 0);
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(Math.round(o.x - 15), Math.round(o.y + 4), 30, 6);
    ctx.drawImage(img, Math.round(o.x - img.width / 2), Math.round(o.y - img.height + 10));
    if (o.tier >= 2) { ctx.fillStyle = `rgba(200,108,255,${0.15 + Math.sin(G.time * 4) * 0.1})`; ctx.fillRect(Math.round(o.x - 14), Math.round(o.y - 14), 28, 24); }
    const near = Math.hypot(PLAYER.x - o.x, PLAYER.y - o.y) < 110;
    if (o.hp < o.maxHp || near) {
      const w = 28, x = Math.round(o.x - w / 2), y = Math.round(o.y - 20);
      ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, 5);
      ctx.fillStyle = bt.col; ctx.fillRect(x, y, Math.round(w * o.hp / o.maxHp), 3);
    }
    if (near && o.label) txt(ctx, `${bt.name} (${Math.ceil(o.hp)})`, o.x, o.y - 34, { size: 10, align: 'center', color: bt.col });
    return true;
  }
  return false;
}
function drawAlly(a) {
  const gcol = GRADE_COLOR[a.grade];
  if (a.hold) {   // 지키는 자리 깃발
    const x = Math.round(a.hold.x) + 8, y = Math.round(a.hold.y);
    ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 17, 3, 18);
    ctx.fillStyle = '#d8ccb8'; ctx.fillRect(x, y - 16, 1, 16);
    ctx.fillStyle = gcol; ctx.fillRect(x + 1, y - 16, 7, 5);
  }
  if (a.recruited) {
    ctx.strokeStyle = gcol; ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(Math.round(a.x), Math.round(a.y), 12, 5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  } else shadow(a.x, a.y, a.r);
  const bob = a.recruited ? 0 : Math.abs(Math.sin(a.t * 2)) * 2;
  drawCharSprite(a.spr, a.x, a.y - bob, { moving: a.moving, anim: a.anim, flip: a.flip, face: a.face, white: a.flash > 0 });
  if (!a.recruited) {
    const bx = Math.round(a.x), by = Math.round(a.y - 52 + Math.sin(G.time * 3) * 2);
    const label = a.name;
    const w = textWidth(ctx, label, 10) + 12;
    panel(bx - w / 2, by, w, 14, '#1a1311');
    txt(ctx, label, bx, by + 1, { size: 10, align: 'center', color: gcol, outline: false });
    txt(ctx, '+', bx, by - 16, { size: 14, align: 'center', color: '#62dc62' });
  } else {
    const w = 20, x = Math.round(a.x - w / 2), y = Math.round(a.y - a.spr.h + 2);
    if (a.hp < a.maxHp) {
      ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, 5);
      ctx.fillStyle = '#62dc62'; ctx.fillRect(x, y, Math.max(0, Math.round(w * a.hp / a.maxHp)), 3);
    }
    if (G.mode === 'survival' && a.grade < MAX_GRADE) {   // 경험치
      ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y + 4, w + 2, 3);
      ctx.fillStyle = '#ffe496'; ctx.fillRect(x, y + 5, Math.round(w * a.exp / expNeed(a)), 1);
    }
  }
}

// ---------------- 스토리: 벽 뒤 암흑 시야 ----------------
// 주인공에서 사방으로 광선을 칸 단위로 쏴 벽에 막히는 곳까지만 보이게 함(그림만 — 규칙은 그대로)
const SIGHT_CV = makeCanvas(VIEW_MAX_W, VIEW_H), SIGHT_RAYS = 720, SIGHT_DARK = 'rgba(4,3,8,0.9)';
const SIGHT_WALLS = new Set();   // 이번 프레임에 광선이 닿은 벽 칸(칸 전체를 밝혀 가장자리가 톱니처럼 안 보이게)
// 광선이 처음 닿는 벽 칸을 빠져나가는 거리, 없으면 max
function sightDistance(ox, oy, dx, dy, max) {
  let tx = Math.floor(ox / TILE), ty = Math.floor(oy / TILE);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const ddx = dx ? Math.abs(TILE / dx) : Infinity, ddy = dy ? Math.abs(TILE / dy) : Infinity;
  let nx = dx ? ((tx + (dx > 0 ? 1 : 0)) * TILE - ox) / dx : Infinity;
  let ny = dy ? ((ty + (dy > 0 ? 1 : 0)) * TILE - oy) / dy : Infinity;
  for (;;) {
    if (nx < ny) { if (nx > max) return max; tx += sx; nx += ddx; }
    else { if (ny > max) return max; ty += sy; ny += ddy; }
    if (blocksShot(tileAt(tx, ty))) { SIGHT_WALLS.add(ty * MAP_W + tx); return Math.min(max, nx, ny); }
  }
}
function drawSight(cx, cy) {
  const [c, g] = SIGHT_CV, ox = PLAYER.x, oy = PLAYER.y - 8, max = Math.hypot(VIEW_W, VIEW_H) / 2 + TILE * 2;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, VIEW_W, VIEW_H);
  g.fillStyle = SIGHT_DARK; g.fillRect(0, 0, VIEW_W, VIEW_H);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';   // 불투명으로 지워야 보이는 곳이 완전히 밝음
  g.beginPath();
  for (let i = 0; i < SIGHT_RAYS; i++) {
    const a = i / SIGHT_RAYS * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a), d = sightDistance(ox, oy, dx, dy, max);
    g.lineTo(ox + dx * d - cx, oy + dy * d - cy);
  }
  g.closePath(); g.fill();
  for (const k of SIGHT_WALLS) g.fillRect((k % MAP_W) * TILE - cx, Math.floor(k / MAP_W) * TILE - cy, TILE, TILE);
  SIGHT_WALLS.clear();
  ctx.drawImage(c, 0, 0);
}

// ---------------- 밤 효과 ----------------
const NIGHT_CV = makeCanvas(VIEW_MAX_W, VIEW_H);   // 가장 넓은 화면 기준
const NIGHT_MAX = 0.86, LIGHT_R = 64, TORCH_LIGHT = 120;
// 가운데가 진한 원형 그라데이션(빛 하나 = 이 그림을 크기만 바꿔 그림)
function radialSprite(rgb, a) {
  const [c, g] = makeCanvas(LIGHT_R * 2, LIGHT_R * 2);
  const gr = g.createRadialGradient(LIGHT_R, LIGHT_R, LIGHT_R * 0.15, LIGHT_R, LIGHT_R, LIGHT_R);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, LIGHT_R * 2, LIGHT_R * 2);
  return c;
}
const LIGHT_HOLE = radialSprite('0,0,0', 1), LIGHT_WARM = radialSprite('255,140,60', 0.34), LIGHT_COOL = radialSprite('90,130,230', 0.15);
const flicker = (x, t) => 1 + Math.sin(t * 9 + x) * 0.03 + Math.sin(t * 23 + x * 1.7) * 0.02;
// 어둠을 깔고 lights([x, y, 반지름, 세기]) 자리만 걷어낸 뒤, 횃불에는 따뜻한 빛을 더함
function drawDarkness(dark, lights, torches, cx, cy, time) {
  const [c, g] = NIGHT_CV;
  const stamp = (dst, img, x, y, r, a) => {
    const sx = x - cx, sy = y - cy;
    if (sx < -r || sx > VIEW_W + r || sy < -r || sy > VIEW_H + r) return;
    dst.globalAlpha = a; dst.drawImage(img, sx - r, sy - r, r * 2, r * 2);
  };
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, VIEW_W, VIEW_H);
  g.fillStyle = `rgba(5,7,20,${dark})`; g.fillRect(0, 0, VIEW_W, VIEW_H);
  g.globalCompositeOperation = 'destination-out';
  for (const [x, y, r, a] of lights) stamp(g, LIGHT_HOLE, x, y, r, a);
  for (const o of torches) stamp(g, LIGHT_HOLE, o.x, o.y, TORCH_LIGHT * flicker(o.x, time), 0.9);
  ctx.drawImage(c, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const o of torches) stamp(ctx, LIGHT_WARM, o.x, o.y, TORCH_LIGHT * 0.8 * flicker(o.x, time), 1);
  ctx.restore();
}
function drawNight(cx, cy) {
  const lights = [], add = (x, y, r, a = 1) => lights.push([x, y - 10, r, a]);
  if (G.dying <= 0) add(PLAYER.x, PLAYER.y, 210);
  for (const a of G.allies) if (a.recruited) add(a.x, a.y, 80, 0.7);
  for (const b of G.booms) add(b.x, b.y, b.r * 2.5);
  if (G.rescue) add(G.rescue.x, G.rescue.y - 20, 120);
  if (G.portal && G.portal.open) add(G.portal.x, G.portal.y, 90);
  for (const b of G.ebullets.slice(0, 30)) if (b.proj !== 'arrow') add(b.x, b.y - 12, 34, 0.6);
  for (const b of G.bullets.slice(0, 20)) add(b.x, b.y - 12, 28, 0.5);
  for (const k of G.pickups) if (k.kind === 'item') add(k.x, k.y, 30, 0.6);
  drawDarkness(Math.max(G.theme.dark, NIGHT_MAX * G.dark), lights, G.tiles.torches, cx, cy, G.time);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';   // 주인공 주변 푸른 빛
  ctx.drawImage(LIGHT_COOL, PLAYER.x - cx - 190, PLAYER.y - cy - 200, 380, 380);
  ctx.restore();
}

// ---------------- HUD ----------------
function fmtTime(t) { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
function hudBar(x, y, w, h, r, col) {
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = '#1a1311'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col; ctx.fillRect(x, y, Math.round(w * clamp(r, 0, 1)), h);
}
// 왼쪽 위 체력 칸 밑: 지금 목표 한 줄 + 진행 막대(모드마다 값만 다름)
function goalInfo() {
  if (G.raid) return Raid.coop ? raidGoal(Raid.coop) : null;
  if (G.mode === 'stage') {
    const m = G.missions.find(x => x.main && !x.done);
    if (!m) return { text: '목표: 출구로 이동!', right: '', r: 1, col: '#62dc62' };
    return { text: T('목표: {0}', tr(m.text)), right: `${Math.min(m.progress, m.count)}/${m.count}`, r: m.progress / m.count, col: '#f0d890' };
  }
  if (G.mode === 'survival') {
    const s = G.sv, full = SURV.dayLen + SURV.nightLen;
    if (G.rescue) { const d = Math.hypot(PLAYER.x - G.rescue.x, PLAYER.y - G.rescue.y); return { text: '목표: 구출 지점으로 이동!', right: `${Math.round(d / TILE)}m`, r: 1, col: '#62dc62' }; }
    const done = s.phase === 'day' ? SURV.dayLen - s.t : full - s.t;
    const text = s.day >= SURV.finalDay ? '목표: 최종 보스 처치 / 밤 생존' : T('목표: {0}일째 밤 생존', SURV.finalDay);
    return { text, right: `${s.day}/${SURV.finalDay}`, r: (s.day - 1 + done / full) / SURV.finalDay, col: '#ffb030' };
  }
  const c = G.cp, rem = coopRemaining(), b = G.boss;
  if (c.needBoss && b && !b.dead && rem <= 1) return { text: '목표: 보스 처치!', right: `${Math.ceil(b.hp)}`, r: b.hp / b.maxHp, col: '#ff7070' };
  return { text: T('목표: 웨이브 {0} 적 처치', c.wave), right: `${c.total - Math.max(0, rem - (c.needBoss ? 1 : 0))}/${c.total}`, r: 1 - rem / (c.total + (c.needBoss ? 1 : 0)), col: '#7cc4ff' };
}
// 온라인 협동: 서버가 보낸 웨이브 상태로
function raidGoal(c) {
  const all = c.total + (c.boss ? 1 : 0);
  if (c.won) return { text: '목표 완료!', right: '', r: 1, col: '#62dc62' };
  if (c.rest > 0) return { text: T('다음 웨이브까지 {0}초', Math.ceil(c.rest)), right: '', r: 1 - c.rest / 5, col: '#62dc62' };
  if (c.boss && c.left === 1) return { text: '목표: 보스 처치!', right: '', r: 1, col: '#ff7070' };
  return { text: T('목표: 웨이브 {0} 적 처치', c.wave), right: `${all - c.left}/${all}`, r: 1 - c.left / Math.max(1, all), col: '#7cc4ff' };
}
function drawGoal() {
  const g = goalInfo();
  if (!g) return;
  panel(8, 62, 212, 32, 'rgba(28,20,16,0.88)');
  txt(ctx, g.text, 14, 66, { size: 10, color: g.col });
  txt(ctx, g.right, 214, 66, { size: 10, align: 'right', color: '#ffffff' });
  hudBar(14, 82, 200, 5, g.r, g.col);
  ctx.strokeStyle = '#6a5442'; ctx.lineWidth = 1; ctx.strokeRect(13.5, 81.5, 201, 6);   // 비어 있어도 칸이 보이게
}
function drawModePanel() {
  const w = 228, x = VIEW_W - w - 8;
  if (G.raid) drawRaidPanel(x, w);
  else if (G.mode === 'survival') {
    const s = G.sv, night = s.phase === 'night';
    panel(x, 8, w, 64, 'rgba(28,20,16,0.88)');
    txt(ctx, '생존 모드', x + 8, 12, { size: 11, color: '#f0d890' });
    txt(ctx, `${s.day}일차`, x + w - 8, 12, { size: 12, align: 'right', color: '#ffffff' });
    txt(ctx, night ? '밤 - 적 습격 중!' : '낮 - 안전', x + 8, 28, { size: 12, color: night ? '#ff7070' : '#f0d890' });
    txt(ctx, fmtTime(s.t), x + w - 8, 28, { size: 12, align: 'right', color: night ? '#ff7070' : '#f0d890' });
    hudBar(x + 8, 44, w - 16, 5, s.t / (night ? SURV.nightLen : SURV.dayLen), night ? '#6a5aff' : '#f0d890');
    txt(ctx, `동료 ${followerCount()}/${MAX_ALLIES}   처치 ${G.kills}`, x + 8, 54, { size: 10, color: '#d8ccb8' });
  } else if (G.mode === 'coop') {
    const c = G.cp, cr = G.crystal;
    panel(x, 8, w, 62, 'rgba(28,20,16,0.88)');
    txt(ctx, '협동 모드 · 수호전', x + 8, 12, { size: 11, color: '#f0d890' });
    txt(ctx, `웨이브 ${c.wave}/${COOP.maxWave}`, x + w - 8, 12, { size: 12, align: 'right' });
    const lw = textWidth(ctx, tr('수호석'), 10) + 14;   // 영어 이름이 길어도 막대와 안 겹치게
    txt(ctx, '수호석', x + 8, 30, { size: 10, color: '#7cc4ff' });
    hudBar(x + lw, 32, w - lw - 8, 7, cr.chp / cr.cmax, cr.chp / cr.cmax < 0.3 ? '#ff5050' : '#38d0c0');
    txt(ctx, `${Math.ceil(cr.chp)}/${cr.cmax}`, x + lw + (w - lw - 8) / 2, 30, { size: 9, align: 'center' });
    txt(ctx, `동료 ${followerCount()}   처치 ${G.kills}`, x + 8, 48, { size: 10, color: '#d8ccb8' });
  }
}
function drawModeMinimap(dot) {
  for (const o of G.objects) {
    if (o.type === 'barrier') dot(o.x, o.y, o.tier >= 2 ? 3 : 2, BARRIER_TIERS[o.tier].col);
    else if (o.type === 'crystal') dot(o.x, o.y, 5, Math.floor(UI.t * 3) % 2 ? '#38d0c0' : '#ffffff');
    else if (o.type === 'stall') dot(o.x, o.y, 4, '#f0d890', true);
  }
  for (const a of G.allies) dot(a.x, a.y, a.recruited ? 2 : 3, a.recruited ? '#62dc62' : '#7cc4ff');
  if (G.rescue) dot(G.rescue.x, G.rescue.y, Math.floor(UI.t * 3) % 2 ? 6 : 4, '#62ff62');
}
function drawModeArrows() {
  if (G.mode === 'coop' && G.crystal) edgeArrow(G.crystal.x, G.crystal.y, '#38d0c0', '수호석');
  if (G.mode === 'survival') {   // 가장 가까운 노점
    let s = null, bd = 1e12;
    for (const o of G.objects) if (o.type === 'stall') { const d = dist2(o.x, o.y, PLAYER.x, PLAYER.y); if (d < bd) { bd = d; s = o; } }
    if (s) edgeArrow(s.x, s.y, '#f0d890', '상점');
  }
  if (G.rescue) edgeArrow(G.rescue.x, G.rescue.y, '#62dc62', `구출 ${Math.round(Math.hypot(G.rescue.x - PLAYER.x, G.rescue.y - PLAYER.y) / TILE)}m`);
}

// ---------------- 인트로 / 게임오버 ----------------
function drawModeIntro() {
  const a = Math.min(1, G.introT * 3);
  ctx.globalAlpha = a;
  overlay(0.68);
  const surv = G.mode === 'survival';
  txt(ctx, surv ? '생존 모드' : '협동 모드', VIEW_W / 2, 70, { size: 36, align: 'center', color: '#f0d890', od: 3 });
  txt(ctx, surv ? '낮과 밤을 버텨라' : '수호석을 지켜라', VIEW_W / 2, 118, { size: 16, align: 'center', color: '#7cc4ff', od: 2 });
  const lines = surv ? [
    '· 공격을 이어 누르면 연속 베기, 길게 눌렀다 떼면 강공격입니다.',
    `· 낮(${SURV.dayLen}초)은 안전합니다. (3일차부터는 낮에도 가끔 적 출현)`,
    `· 밤(${SURV.nightLen}초)에는 근접 몬스터가 몰려옵니다. 3일차~ 중간 보스, 4일마다 보스!`,
    `· 동료에게 다가가면 합류합니다. (최대 ${MAX_ALLIES}명) 근접은 곁을 호위, 원거리는 엄호.`,
    '· 내가 공격하는 장애물·상자는 동료들도 함께 공격합니다.',
    '· 나무 < 석재 < 철문 < 결계 : 단단할수록 높은 등급(최대 유물)의 동료·아이템!',
    `· ${SURV.finalDay}일째 밤의 최종 보스를 잡거나, 밤을 버틴 뒤 구출 지점에 가면 생존!`,
  ] : [
    '· 동료들과 함께 중앙의 수호석을 지키세요.',
    `· 웨이브마다 나온 적을 모두 쓰러뜨리면 클리어. 총 ${COOP.maxWave} 웨이브, ${COOP.bossEvery}웨이브마다 보스.`,
    '· 적이 떨어뜨린 골드로 웨이브 사이에 증강을 구매합니다.',
    '· 마음에 드는 증강이 없으면 골드를 내고 리롤할 수 있습니다.',
    `· ${COOP.bossEvery}웨이브마다 보스 등장! 수호석이 부서지면 패배합니다.`,
  ];
  panel(36, 152, 568, 22 + lines.length * 22, 'rgba(36,26,20,0.95)');
  lines.forEach((l, i) => txt(ctx, l, 50, 164 + i * 22, { size: 12, color: '#e8ecf2' }));
  const rec = surv ? `최고 기록: ${RECORDS.survivalDays}일 생존` : `최고 기록: 웨이브 ${RECORDS.coopWave}`;
  txt(ctx, rec, VIEW_W / 2, 330, { size: 12, align: 'center', color: '#7cc4ff' });
  if (Math.floor(UI.t * 2) % 2) txt(ctx, 'Z / ENTER 를 눌러 시작', VIEW_W / 2, 380, { size: 14, align: 'center' });
  ctx.globalAlpha = 1;
}
function drawModeGameOver() {
  overlay(0.65, '40,0,10');
  txt(ctx, 'GAME OVER', VIEW_W / 2, 100, { size: 48, align: 'center', color: '#e8403c', od: 3 });
  if (G.raid) {
    const c = Raid.coop;
    txt(ctx, !c ? '모두 쓰러졌습니다' : c.won ? '모든 웨이브를 막아 냈습니다!' : c.crystalHp <= 0 ? '수호석이 파괴되었습니다' : '모두 쓰러졌습니다', VIEW_W / 2, 170, { size: 16, align: 'center', color: '#ffffff' });
    if (c) txt(ctx, T('웨이브 {0} 도달 · 최고 기록 웨이브 {1}', c.wave, RECORDS.coopWave), VIEW_W / 2, 224, { size: 13, align: 'center', color: '#7cc4ff' });
    txt(ctx, T('처치 {0}', G.kills), VIEW_W / 2, 200, { size: 13, align: 'center', color: '#b8a894' });
    if (button(VIEW_W / 2 - 110, 260, 220, 32, '대기방으로', { color: '#2e6a64' })) STATE = 'title';
    return;
  }
  let l1, l2;
  if (G.mode === 'survival') {
    const s = G.sv;
    l1 = `${s.day}일차 ${s.phase === 'night' ? '밤' : '낮'}에 쓰러졌습니다`;
    l2 = `생존 ${s.day - 1}일 · 최고 기록 ${RECORDS.survivalDays}일`;
  } else {
    l1 = G.crystalBroken ? '수호석이 파괴되었습니다' : '전투 중 쓰러졌습니다';
    l2 = `웨이브 ${G.cp.wave} 도달 · 최고 기록 웨이브 ${RECORDS.coopWave}`;
  }
  txt(ctx, l1, VIEW_W / 2, 166, { size: 16, align: 'center', color: '#ffffff' });
  txt(ctx, l2, VIEW_W / 2, 194, { size: 13, align: 'center', color: '#7cc4ff' });
  txt(ctx, `처치 ${G.kills}   동료 ${followerCount()}명`, VIEW_W / 2, 218, { size: 12, align: 'center', color: '#b8a894' });
  if (button(VIEW_W / 2 - 110, 260, 220, 32, '다시 시작 (ENTER)', { color: '#2e6a64' })) restartMode();
  if (button(VIEW_W / 2 - 110, 304, 220, 28, '타이틀로', { color: '#7a2a3a' })) STATE = 'title';
}

// ---------------- 증강 선택 ----------------
// 증강 카드 내용(등급·그림·이름·설명) — 협동 증강·생존 노점 공용
function augCardBody(card, x, y, w) {
  const col = AUG_TIER_COLOR[card.tier];
  txt(ctx, AUG_TIER_NAME[card.tier], x + w / 2, y + 16, { size: 11, align: 'center', color: col });
  const bx = x + w / 2 - 34, by = y + 34;
  ctx.fillStyle = '#1a1311'; ctx.fillRect(bx, by, 68, 68);
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(bx, by, 68, 68);
  drawAugIcon(card.a.id, x + w / 2, by + 34, 58);
  txt(ctx, card.a.name, x + w / 2, y + 112, { size: 15, align: 'center', color: '#ffffff' });
  wrapText(ctx, card.a.desc(card.v), w - 24, 12).forEach((s, k) => txt(ctx, s, x + w / 2, y + 138 + k * 16, { size: 12, align: 'center', color: '#e8ecf2' }));
}
// 생존: 상인 노점 창
function drawStallShop() {
  overlay(0.74);
  const p = PLAYER, st = UI.stall.stock;
  txt(ctx, '상인 노점', VIEW_W / 2, 22, { size: 26, align: 'center', color: '#f0d890', od: 2 });
  txt(ctx, '골드로 특별한 능력을 삽니다 · 날이 바뀌면 새 물건', VIEW_W / 2, 54, { size: 12, align: 'center', color: '#d8ccb8' });
  ctx.drawImage(getIcon('coin', 2), VIEW_W - 130, 26);
  txt(ctx, `${p.gold} G`, VIEW_W - 20, 25, { size: 16, align: 'right', color: '#f0d890' });
  const w = 180, h = 250, gap = 20, x0 = (VIEW_W - (w * 3 + gap * 2)) / 2, y = 84;
  st.forEach((card, i) => {
    const x = x0 + i * (w + gap);
    ctx.globalAlpha = card.sold ? 0.4 : 1;
    panel(x, y, w, h, '#2a1f1a');
    ctx.fillStyle = AUG_TIER_COLOR[card.tier]; ctx.fillRect(x, y, w, 6);
    augCardBody(card, x, y, w);
    ctx.globalAlpha = 1;
    if (card.sold) txt(ctx, '품절', x + w / 2, y + h - 34, { size: 14, align: 'center', color: '#95877a' });
    else if (button(x + 20, y + h - 40, w - 40, 28, `구매 ${card.cost} G`, { enabled: p.gold >= card.cost, color: '#2f7a3a', size: 12 })) buyStall(i);
  });
  if (button(VIEW_W / 2 - 80, VIEW_H - 60, 160, 28, '닫기 (E / ESC)')) STATE = 'play';
}
// 노점 그림(천막 + 깃발), 가까우면 E 안내
function drawStall(o) {
  const x = Math.round(o.x), y = Math.round(o.y);
  shadow(x, y, 18);
  ctx.fillStyle = '#5a3a24'; ctx.fillRect(x - 16, y - 14, 32, 14);          // 진열대
  ctx.fillStyle = '#7a5234'; ctx.fillRect(x - 16, y - 14, 32, 3);
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 17, y - 36, 2, 36); ctx.fillRect(x + 15, y - 36, 2, 36);   // 기둥
  for (let i = 0; i < 5; i++) {   // 줄무늬 천막
    ctx.fillStyle = i % 2 ? '#e8e0d0' : '#c8403c';
    ctx.beginPath(); ctx.moveTo(x - 20 + i * 8, y - 34); ctx.lineTo(x - 12 + i * 8, y - 34); ctx.lineTo(x - 12 + i * 8 + 2, y - 26); ctx.lineTo(x - 20 + i * 8 + 2, y - 26); ctx.fill();
  }
  ctx.fillStyle = '#f0d890'; ctx.fillRect(x - 6, y - 19, 4, 4); ctx.fillStyle = '#7cc4ff'; ctx.fillRect(x + 2, y - 20, 4, 5);   // 물건
  const fy = y - 50 + Math.sin(G.time * 3) * 1.5;
  ctx.fillStyle = PAL.K; ctx.fillRect(x + 15, fy, 2, 16); ctx.fillStyle = '#f0d890'; ctx.fillRect(x + 17, fy, 9, 6);   // 깃발
  if (Math.hypot(o.x - PLAYER.x, o.y - PLAYER.y) < STALL_REACH + o.r) txt(ctx, 'E 상점', x, y - 66, { size: 11, align: 'center', color: '#f0d890' });
}
function drawAugment() {
  overlay(0.74);
  const p = PLAYER, c = G.cp, picked = UI.augSel >= 0, warn = UI.augWarn > 0 && Math.sin(UI.t * 18) > 0;
  txt(ctx, `웨이브 ${c.wave} 클리어!`, VIEW_W / 2, 22, { size: 26, align: 'center', color: '#f0d890', od: 2 });
  txt(ctx, UI.augWarn > 0 ? '증강을 하나 고르세요!' : picked ? '선택한 증강은 웨이브 시작 때 적용됩니다' : '증강을 1개 선택하세요 (무료)', VIEW_W / 2, 52, { size: 12, align: 'center', color: UI.augWarn > 0 ? '#ff7070' : picked ? '#62dc62' : '#d8ccb8' });
  drawAugTime(VIEW_W / 2, 68);
  ctx.drawImage(getIcon('coin', 2), VIEW_W - 130, 26);
  txt(ctx, `${p.gold} G`, VIEW_W - 20, 25, { size: 16, align: 'right', color: '#f0d890' });
  const w = 180, h = 230, gap = 20, x0 = (VIEW_W - (w * 3 + gap * 2)) / 2, y = 84;
  UI.aug.forEach((card, i) => {
    const x = x0 + i * (w + gap), col = AUG_TIER_COLOR[card.tier];
    const sel = UI.augSel === i, hover = !sel && inRect(x, y, w, h), dim = picked && !sel;
    const lift = hover ? -4 : 0;
    ctx.globalAlpha = dim ? 0.45 : 1;
    panel(x, y + lift, w, h, sel ? '#3a3a24' : hover ? '#4a3628' : '#2a1f1a');
    ctx.fillStyle = col; ctx.fillRect(x, y + lift, w, 6);
    if (warn) { ctx.strokeStyle = '#ff5050'; ctx.lineWidth = 3; ctx.strokeRect(x - 2, y - 2, w + 4, h + 4); }
    if (sel || hover) { ctx.strokeStyle = sel ? '#62dc62' : '#f0d890'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y + lift - 1, w + 2, h + 2); }
    augCardBody(card, x, y + lift, w);
    if (sel) txt(ctx, '✔ 선택됨', x + w / 2, y + h - 36, { size: 14, align: 'center', color: '#62dc62' });
    else {
      txt(ctx, '클릭하여 선택', x + w / 2, y + lift + h - 30, { size: 11, align: 'center', color: hover ? '#f0d890' : '#95877a' });
      if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; UI.augSel = i; UI.augWarn = 0; SFX.play('click'); }
    }
    ctx.globalAlpha = 1;
  });
  // 현재 능력치
  panel(30, 330, 400, 82, 'rgba(36,26,20,0.95)');
  const w0 = p.equip.weapon ? p.equip.weapon.w : FIST, a = p.aug;
  const rows = [
    `공격력 +${a.dmg || 0}%   공격속도 +${a.rate || 0}%   투사체 +${a.multi || 0}`,
    `체력 ${Math.ceil(p.hp)}/${p.maxHp}   방어 ${p.def}   이동 ${p.speed}   재생 ${a.regen || 0}/초`,
    `흡혈 ${a.steal || 0}   사거리 +${a.range || 0}   동료 ${followerCount()}명 (훈련 +${G.allyBuff}%)`,
    `수호석 ${Math.ceil(G.crystal.chp)}/${G.crystal.cmax}   무기 ${p.equip.weapon ? p.equip.weapon.name : '맨손'} (${Math.round(w0.dmg * p.dmgMul)})`,
  ];
  rows.forEach((s, i) => txt(ctx, s, 42, 338 + i * 17, { size: 11, color: '#d8ccb8' }));
  if (button(446, 328, 164, 26, `리롤 ${c.reroll}G`, { enabled: p.gold >= c.reroll, color: '#624a36', size: 12 })) {
    p.gold -= c.reroll; c.reroll += 5; UI.aug = rollAugments(); UI.augSel = -1; SFX.play('buy');
  }
  if (button(446, 360, 164, 26, '유닛 강화 (U)', { color: '#8a5a1a', size: 12 })) openUnits('augment');
  if (button(446, 392, 164, 30, '상점으로 ▶', { color: picked ? '#2f7a3a' : '#4a5a4a', size: 13 })) nextWave();
  txt(ctx, 'ENTER: 다음 웨이브 · 시간이 다 되면 고른 증강(없으면 무작위)으로 시작', VIEW_W / 2, 432, { size: 10, align: 'center', color: '#95877a' });
}
function drawAugTime(x, y) {
  const s = Math.max(0, Math.ceil(UI.augT));
  txt(ctx, `남은 시간 ${s}초`, x, y, { size: 12, align: 'center', color: s <= 10 ? '#ff6060' : '#f0d890' });
}

// ---------------- 증강 아이콘 ----------------
ICONS.aug_eye = [
  '...EEEE...',
  '.EEWWWWEE.',
  'EWWBBBBWWE',
  'EWWBKKBWWE',
  'EWWBKKBWWE',
  'EWWBBBBWWE',
  '.EEWWWWEE.',
  '...EEEE...',
];
ICONS.aug_multi = [
  '.W...W...W.',
  'WWW.WWW.WWW',
  '.N...N...N.',
  '.N...N...N.',
  '.N...N...N.',
  '.N...N...N.',
  'YNY.YNY.YNY',
  'Y.Y.Y.Y.Y.Y',
];
ICONS.aug_magnet = [
  '.RRRRRRRR.',
  'RRRRRRRRRR',
  'RRr....rRR',
  'RRr....rRR',
  'RRr....rRR',
  'RRr....rRR',
  'EEE....EEE',
  'WEE....WEE',
];
ICONS.aug_fang = [
  '....R.....',
  '...RRR....',
  '...RRR....',
  '..RRRRR...',
  '.RRWRRRR..',
  '.RWRRRRR..',
  '.RRRRRRr..',
  '..RRRRr...',
  '...rrr....',
];
ICONS.aug_bolt = [
  '.....YY.',
  '....YY..',
  '...YY...',
  '..YYYYY.',
  '....YY..',
  '...YY...',
  '..YY....',
  '.YY.....',
];
ICONS.aug_wind = [
  '.LLLLL....',
  '......L...',
  'LLLLLLL...',
  '..........',
  '.LLLLLLLL.',
  '.........L',
  '..LLLLLLL.',
];
ICONS.aug_flag = [
  'N.........',
  'NRRRRRR...',
  'NRRYRRRR..',
  'NRYYYRRR..',
  'NRRYRRR...',
  'NRRRRRR...',
  'N.........',
  'N.........',
  'n.........',
];
ICONS.aug_recruit = [
  '..bbbb....',
  '.bBLLBb...',
  '.bBBBBb...',
  '.bSKSKb.G.',
  '.bSSSSbGGG',
  '..BBBB..G.',
  '.BBYYBB...',
  '.BBBBBB...',
];
const AUG_ICON = {
  dmg: ['sword'], rate: ['aug_bolt'], hp: ['heart'], spd: ['shoes'], def: ['plate'], multi: ['aug_multi'],
  regen: ['aug_regen'], steal: ['aug_fang'], range: ['aug_eye'], magnet: ['aug_magnet'],
  dash: ['aug_wind'], repair: ['crystal', { L: '#c8f0a0', C: '#46c055', c: '#1f8040' }], crystal: ['crystal'],
  ally: ['aug_recruit'], allyup: ['aug_flag'],
};
function drawAugIcon(id, cx, cy, box) {
  const [key, pal] = AUG_ICON[id] || ['coin'];
  let img;
  if (ITEM_ART[key]) img = itemIcon({ key }, Math.max(1, Math.floor(box / 13)));
  else {
    const rows = ICONS[key], gw = Math.max(...rows.map(r => r.length)) + 2, gh = rows.length + 2;
    img = getIcon(key, Math.max(1, Math.floor(box / Math.max(gw, gh))), pal || null);
  }
  const [iw, ih] = artSize(img);
  drawArt(img, Math.round(cx - iw / 2), Math.round(cy - ih / 2));
}

// ---------------- 유닛 관리 (강화) ----------------
function allyTypeLabel(a) {
  if (a.d.melee) return a.d.aoe ? '근접 범위' : '근접';
  if (a.d.pierce) return '원거리 · 관통';
  return a.d.rate < 0.3 ? '원거리 · 연사' : '원거리';
}
function drawUnits() {
  overlay(0.75);
  const p = PLAYER;
  panel(10, 10, VIEW_W - 20, VIEW_H - 20, '#211815');
  txt(ctx, '유닛 관리', 24, 20, { size: 18, color: '#f0d890' });
  txt(ctx, '골드로 동료의 능력치를 강화합니다', 130, 24, { size: 11, color: '#b8a894' });
  if (UI.unitsFrom === 'augment') drawAugTime(VIEW_W / 2 + 90, 24);
  ctx.drawImage(getIcon('coin', 2), VIEW_W - 130, 20);
  txt(ctx, `${p.gold} G`, VIEW_W - 24, 20, { size: 16, align: 'right', color: '#f0d890' });
  const list = G.allies.filter(a => a.recruited && !a.dead);
  if (!list.length) {
    txt(ctx, '합류한 동료가 없습니다.', VIEW_W / 2, 200, { size: 14, align: 'center', color: '#95877a' });
  } else {
    UI.usel = clamp(UI.usel || 0, 0, list.length - 1);
    // 목록
    list.forEach((a, i) => {
      const x = 24 + (i % 2) * 152, y = 54 + Math.floor(i / 2) * 74, w = 144, h = 66, sel = UI.usel === i;
      const hover = inRect(x, y, w, h);
      panel(x, y, w, h, sel ? '#5e4632' : hover ? '#3a2a22' : '#1a1311');
      if (sel) { ctx.strokeStyle = '#f0d890'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y - 1, w + 2, h + 2); }
      const img = a.spr.down[sel ? Math.floor(UI.t * 5) % 4 : 0];
      drawArt(img, x + 22 - a.spr.w / 2, y + (h - a.spr.h) / 2);
      txt(ctx, a.name, x + 42, y + 6, { size: 11, color: GRADE_COLOR[a.grade] });
      txt(ctx, allyTypeLabel(a), x + 42, y + 22, { size: 10, color: '#b8a894' });
      const lv = a.ups.atk + a.ups.hp + a.ups.rate + a.ups.def;
      txt(ctx, `강화 +${lv}`, x + w - 6, y + 50, { size: 9, align: 'right', color: lv ? '#f0d890' : '#95877a' });
      hudBar(x + 42, y + 42, w - 52, 5, a.hp / a.maxHp, '#62dc62');
      txt(ctx, `${Math.ceil(a.hp)}/${a.maxHp}`, x + 42, y + 50, { size: 9, color: '#d8ccb8' });
      if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; UI.usel = i; SFX.play('click'); }
    });
    // 상세
    const a = list[UI.usel], dx = 330, dy = 54, dw = 286;
    panel(dx, dy, dw, 368, '#2a1f1a');
    const big = a.spr.down[Math.floor(UI.t * 4) % 4];
    ctx.fillStyle = '#1a1311'; ctx.fillRect(dx + 10, dy + 10, 76, 84);
    drawArt(big, dx + 48 - a.spr.w, dy + 52 - a.spr.h, 2);
    txt(ctx, a.name, dx + 98, dy + 12, { size: 15, color: GRADE_COLOR[a.grade] });
    txt(ctx, `${GRADE_NAME[a.grade]} 등급 · ${allyTypeLabel(a)}`, dx + 98, dy + 32, { size: 10, color: '#b8a894' });
    const st = [
      ['공격력', Math.round(allyDamage(a) * 10) / 10],
      ['공격 속도', (1 / allyRate(a)).toFixed(2) + '회/초'],
      ['체력', `${Math.ceil(a.hp)} / ${a.maxHp}`],
      ['방어력', a.def],
      ['사거리', a.d.range],
      ...(G.mode === 'survival' ? [['경험치', a.grade < MAX_GRADE ? `${a.exp} / ${expNeed(a)}` : '최고 등급']] : []),
    ];
    st.forEach(([k, v], i) => {
      txt(ctx, k, dx + 98, dy + 50 + i * 14, { size: 10, color: '#b8a894' });
      txt(ctx, String(v), dx + 166, dy + 50 + i * 14, { size: 10 });
    });
    ctx.fillStyle = '#5a4232'; ctx.fillRect(dx + 10, dy + 128, dw - 20, 2);
    txt(ctx, '능력치 강화', dx + 12, dy + 138, { size: 12, color: '#f0d890' });
    UNIT_UPS.forEach((u, i) => {
      const y = dy + 162 + i * 50, lv = a.ups[u.k], max = lv >= UNIT_UP_MAX, cost = upgradeCost(a, u.k);
      txt(ctx, `${u.name} ${u.desc}`, dx + 12, y, { size: 12 });
      txt(ctx, `Lv ${lv}/${UNIT_UP_MAX}`, dx + 12, y + 18, { size: 10, color: '#b8a894' });
      for (let k = 0; k < UNIT_UP_MAX; k++) {
        ctx.fillStyle = PAL.K; ctx.fillRect(dx + 70 + k * 9, y + 19, 8, 8);
        ctx.fillStyle = k < lv ? '#f0d890' : '#34302e'; ctx.fillRect(dx + 71 + k * 9, y + 20, 6, 6);
      }
      if (button(dx + dw - 96, y + 2, 84, 28, max ? 'MAX' : `${cost}G`, { enabled: !max && p.gold >= cost, color: '#8a5a1a', size: 12 })) upgradeAlly(a, u.k);
    });
  }
  if (G.mode === 'survival' && list.length) {
    const a = list[UI.usel], conf = UI.discardAsk === a;
    if (button(VIEW_W - 314, VIEW_H - 50, 140, 28, conf ? '정말 버릴까요?' : '유닛 버리기', { color: conf ? '#b02a3a' : '#7a2a3a', size: 12 })) {
      if (conf) { discardAlly(a); UI.discardAsk = null; UI.usel = Math.max(0, UI.usel - 1); }
      else { UI.discardAsk = a; SFX.play('click'); }
    }
    if (conf) txt(ctx, '한 번 더 누르면 영구히 사라집니다', VIEW_W - 244, VIEW_H - 64, { size: 9, align: 'center', color: '#ff8080' });
    else if (UI.discardAsk && !list.includes(UI.discardAsk)) UI.discardAsk = null;
  }
  if (UI.discardAsk && list[UI.usel] !== UI.discardAsk) UI.discardAsk = null;
  txt(ctx, 'U / ESC: 닫기', 24, VIEW_H - 42, { size: 10, color: '#95877a' });
  if (button(VIEW_W - 164, VIEW_H - 50, 140, 28, '닫기')) STATE = UI.unitsFrom;
}
