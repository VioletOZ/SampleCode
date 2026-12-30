'use strict';
// ============================================================
//  렌더링 / UI / 화면 전환 / 메인 루프
// ============================================================
const canvas = document.getElementById('game');
let ctx = canvas.getContext('2d');   // 고급 그래픽은 그리는 동안 층 캔버스로 바꿈(gfx.js)
canvas.width = VIEW_W * RES; canvas.height = VIEW_H * RES;
const FOOT_Y = 4;   // 좌표(몸 중심 아래)에서 발밑까지

function fitCanvas() {
  const w = viewWidthFor(window.innerWidth, window.innerHeight);
  if (w !== VIEW_W) { VIEW_W = w; canvas.width = VIEW_W * RES; for (const f of VIEW_HOOKS) f(); }
  const s = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * s) + 'px';
  canvas.style.height = Math.floor(VIEW_H * s) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();
function mousePos(e) {
  const r = canvas.getBoundingClientRect();
  Input.mouse.x = (e.clientX - r.left) * VIEW_W / r.width;
  Input.mouse.y = (e.clientY - r.top) * VIEW_H / r.height;
}
canvas.addEventListener('mousemove', mousePos);
canvas.addEventListener('mousedown', e => {
  mousePos(e); SFX.init();
  if (e.button === 0) Input.mouse.clicked = true;
  if (e.button === 2) Input.mouse.rclicked = true;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

const UI = { sel: null, menuSel: 0, shop: [], t: 0, msg: null };
const inRect = (x, y, w, h) => Input.mouse.x >= x && Input.mouse.x < x + w && Input.mouse.y >= y && Input.mouse.y < y + h;

// ---------------- 공용 위젯 ----------------
function pcirc(x, y, r, col) {
  x = Math.round(x); y = Math.round(y); r = Math.max(1, Math.round(r));
  ctx.fillStyle = col;
  if (r <= 2) { ctx.fillRect(x - r, y - r, r * 2, r * 2); return; }
  const c = Math.max(1, Math.round(r * 0.35));
  ctx.fillRect(x - r + c, y - r, 2 * r - 2 * c, 2 * r);
  ctx.fillRect(x - r, y - r + c, 2 * r, 2 * r - 2 * c);
}
// 어두운 나무 판 + 금색 테두리 + 청록 모서리 장식(작은 판은 장식 없음)
function panel(x, y, w, h, col = '#2a1f1a') {
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = '#7a5c34'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = col; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,214,150,0.08)'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fillRect(x, y + h - 2, w, 2); ctx.fillRect(x + w - 2, y, 2, h);
  if (w < 100 || h < 40) return;
  for (const [a, b] of [[x - 3, y - 3], [x + w - 3, y - 3], [x - 3, y + h - 3], [x + w - 3, y + h - 3]]) {
    ctx.fillStyle = PAL.K; ctx.fillRect(a, b, 6, 6);
    ctx.fillStyle = PAL.C; ctx.fillRect(a + 1, b + 1, 4, 4);
    ctx.fillStyle = PAL.c; ctx.fillRect(a + 2, b + 2, 3, 3);
  }
}
function button(x, y, w, h, label, o = {}) {
  const en = o.enabled !== false, hover = en && inRect(x, y, w, h), hot = hover || o.hot;
  const base = !en ? '#34302e' : (o.color || '#5a4232');
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
  if (hot) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x, y, w, h); }
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y + h - 3, w, 3);
  txt(ctx, label, x + w / 2, y + h / 2 - 1, { size: o.size || 12, align: 'center', base: 'middle', color: en ? (hot ? '#f0d890' : '#ffffff') : '#95877a' });
  if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); return true; }
  return false;
}
// 반환: 'l' 좌클릭, 'r' 우클릭, null
function slot(x, y, s, it, o = {}) {
  const hover = inRect(x, y, s, s);
  ctx.fillStyle = PAL.K; ctx.fillRect(x - 2, y - 2, s + 4, s + 4);
  ctx.fillStyle = o.selected ? '#5e4632' : hover ? '#3a2a22' : '#1a1311';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y, s, 2); ctx.fillRect(x, y, 2, s);
  if (it) {
    if (it.rarity >= 4) { ctx.fillStyle = RARITY_COLOR[it.rarity]; ctx.globalAlpha = 0.22 + Math.sin(UI.t * 4) * 0.1; ctx.fillRect(x, y, s, s); ctx.globalAlpha = 1; }   // 전설·유물은 은은하게 빛남
    ctx.strokeStyle = RARITY_COLOR[it.rarity]; ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
    const sc = s >= 56 ? 4 : s >= 40 ? 3 : 2;
    const img = itemIcon(it, sc), [iw, ih] = artSize(img);
    drawArt(img, Math.round(x + (s - iw) / 2), Math.round(y + (s - ih) / 2));
    if (it.qty > 1) txt(ctx, 'x' + it.qty, x + s - 3, y + s - 3, { size: s >= 40 ? 11 : 10, align: 'right', base: 'bottom' });
  } else if (o.ph) {
    txt(ctx, o.ph, x + s / 2, y + s / 2, { size: 10, align: 'center', base: 'middle', color: '#5c4e44', outline: false });
  }
  if (o.selected) {
    const b = (Math.sin(UI.t * 8) + 1) / 2;
    ctx.strokeStyle = `rgba(255,210,62,${0.6 + b * 0.4})`; ctx.lineWidth = 2;
    ctx.strokeRect(x - 1, y - 1, s + 2, s + 2);
  }
  if (o.num) txt(ctx, o.num, x + 2, y + 1, { size: 9, color: '#b8a894' });
  if (hover && it && o.tip !== false) UI.tip = it;
  if (hover && Input.mouse.clicked) { Input.mouse.clicked = false; SFX.play('click'); return 'l'; }
  if (hover && Input.mouse.rclicked) { Input.mouse.rclicked = false; return 'r'; }
  return null;
}
function overlay(a = 0.6, col = '8,10,16') { ctx.fillStyle = `rgba(${col},${a})`; ctx.fillRect(-UiFrame.ox, 0, UiFrame.on ? UiFrame.w : VIEW_W, VIEW_H); }   // 메뉴 틀 안에서도 화면 전체

// ---------------- 월드 렌더링 ----------------
function shadow(x, y, r) {
  if (GFX.on) { gfxShadow(x, y, r); return; }
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(Math.round(x), Math.round(y), r + 2, (r + 2) * 0.4, 0, 0, Math.PI * 2); ctx.fill();
}
function drawArt(img, x, y, k = 1) { const [w, h] = artSize(img); ctx.drawImage(img, x, y, w * k, h * k); }
const snap = v => Math.round(v * RES) / RES;   // 캔버스 픽셀에 맞춤(그림이 번지지 않게)
function drawCharSprite(spr, x, y, o) {
  const fi = o.moving ? Math.floor(o.anim) % 4 : 0, face = o.face || 0;
  const img = o.white ? spr.white[face] : spr.dirs[face][fi];
  const bob = o.pose ? o.pose.bob : o.moving && fi % 2 ? -1 : 0;
  const flip = o.flip && face % 4 !== 0;   // 정면·뒷모습은 뒤집지 않음
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ctx.save();   // 발밑 기준
  ctx.translate(snap(x), snap(y + FOOT_Y + bob));
  if (o.pose) ctx.rotate(o.pose.rot);
  ctx.scale((flip ? -1 : 1) * (o.pose ? o.pose.sx : 1), o.pose ? o.pose.sy : 1);
  drawArt(img, -spr.w / 2, -spr.h);
  ctx.restore();
  ctx.globalAlpha = 1;
}
function drawPortal() {
  const pt = G.portal, t = G.time;
  if (!pt.open) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(pt.x, pt.y, 26, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6c7484'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(pt.x, pt.y, 24, 10, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx.fillStyle = '#4a4858'; ctx.fillRect(Math.round(pt.x + Math.cos(a) * 20 - 2), Math.round(pt.y + Math.sin(a) * 8 - 2), 4, 4); }
    return;
  }
  for (let i = 3; i >= 0; i--) {
    const r = 10 + i * 6 + Math.sin(t * 4 + i) * 2;
    ctx.fillStyle = ['#ffffff', '#7cc4ff', '#38d0c0', '#4e3a2c'][i];
    ctx.globalAlpha = i === 3 ? 0.6 : 0.85;
    ctx.beginPath(); ctx.ellipse(pt.x, pt.y, r, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 8; i++) {
    const a = t * 2 + i / 8 * Math.PI * 2, h = (t * 40 + i * 13) % 50;
    ctx.fillStyle = i % 2 ? '#7cc4ff' : '#ffffff';
    ctx.fillRect(Math.round(pt.x + Math.cos(a) * 22), Math.round(pt.y + Math.sin(a) * 8 - h), 2, 4);
  }
  txt(ctx, 'EXIT', pt.x, pt.y - 44 + Math.sin(t * 3) * 2, { size: 12, align: 'center', color: '#7cc4ff' });
}
function drawPickup(k) {
  const bob = k.kind === 'mission' || k.kind === 'item' ? Math.sin(k.t * 3) * 2 : 0;
  shadow(k.x, k.y, k.kind === 'coin' ? 4 : 7);
  let img;
  if (k.kind === 'coin') img = getIcon('coin', 2);
  else if (k.kind === 'heart') img = getIcon('heart', 2);
  else if (k.kind === 'item') {
    img = itemIcon(k.item, 2);
    ctx.fillStyle = RARITY_COLOR[k.item.rarity]; ctx.globalAlpha = 0.18 + Math.sin(k.t * 4) * 0.08;
    ctx.fillRect(Math.round(k.x - 6), Math.round(k.y - 60), 12, 60); ctx.globalAlpha = 1;
  } else if (k.kind === 'mission') {
    img = getIcon(k.target, k.target === 'seal' ? 3 : 2);
    const r = 16 + Math.sin(k.t * 4) * 3;
    ctx.strokeStyle = k.target === 'seal' ? 'rgba(56,208,192,0.7)' : 'rgba(255,210,62,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(k.x, k.y, r, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    txt(ctx, '!', k.x, k.y - img.height - 18 + bob * 2, { size: 14, align: 'center', color: '#f0d890' });
  }
  const [iw, ih] = artSize(img);
  drawArt(img, Math.round(k.x - iw / 2), Math.round(k.y - ih - k.z + bob + 2));
}
function drawObject(o) {
  const t = G.time;
  if (drawModeObject(o)) return;
  if (o.type === 'npc') {
    shadow(o.x, o.y, 8);
    drawCharSprite(o.spr, o.x, o.y - Math.abs(Math.sin(o.t * 6)) * 3, { moving: false, anim: 0, flip: Math.sin(o.t) < 0 });
    const bx = Math.round(o.x), by = Math.round(o.y - 48 + Math.sin(t * 3) * 2);
    panel(bx - 20, by, 40, 14, '#ffffff');
    txt(ctx, 'HELP!', bx, by + 1, { size: 10, align: 'center', color: '#e8403c', outline: false });
    return;
  }
  const key = o.type;
  const scale = 2;
  const img = getIcon(key, scale, null, o.flash > 0);
  shadow(o.x, o.y, o.r - 2);
  if (o.type === 'totem') {
    const g = 0.3 + Math.sin(t * 4) * 0.15;
    ctx.fillStyle = `rgba(200,108,255,${g})`;
    pcirc(o.x, o.y - 26, 14, ctx.fillStyle);
  }
  ctx.drawImage(img, Math.round(o.x - img.width / 2), Math.round(o.y - img.height + 4));
  if (o.type === 'chest' && Math.random() < 0.05) addParticle(o.x + rand(-12, 12), o.y - rand(4, 18), 0, -20, '#f0d890', 0.5, 2);
  if (o.type === 'totem') {
    const r = o.hp / Math.round(90 * G.def.hpMul);
    ctx.fillStyle = PAL.K; ctx.fillRect(Math.round(o.x - 13), Math.round(o.y + 6), 26, 5);
    ctx.fillStyle = '#c86cff'; ctx.fillRect(Math.round(o.x - 12), Math.round(o.y + 7), Math.round(24 * r), 3);
  }
}
function drawEnemy(e) {
  shadow(e.x, e.y, e.r);
  drawWindup(e);
  drawChill(e);
  if (e.boss && e.windup > 0 && Math.floor(G.time * 20) % 2) {
    drawCharSprite(e.spr, e.x, e.y, { white: true, flip: e.flip, face: e.face });
  } else drawCharSprite(e.spr, e.x + (e.stop > 0 ? (Math.floor(UI.t * 60) % 2 ? 1 : -1) : 0), e.y, { moving: e.moving, anim: e.anim, flip: e.flip, face: e.face, white: e.flash > 0, pose: enemyPose(e) });
  drawStatus(e);
  drawPoise(e, Math.round(e.x - (e.boss ? 24 : 11)), Math.round(e.y - e.spr.h + (e.boss ? -4 : 8)), e.boss ? 48 : 22);
  if (!e.boss && e.hp < e.maxHp) {
    const w = 22, x = Math.round(e.x - w / 2), y = Math.round(e.y - e.spr.h + 2);
    ctx.fillStyle = PAL.K; ctx.fillRect(x - 1, y - 1, w + 2, 5);
    ctx.fillStyle = '#e8403c'; ctx.fillRect(x, y, Math.max(0, Math.round(w * e.hp / e.maxHp)), 3);
  }
}
const LEAN_MAX = 0.07;   // 이동 기울기 약 4°
// 걷기: 사인 흔들림 + 발 디딜 때 눌림, 서 있기: 숨쉬기, 대쉬: 진행 방향으로 늘어남
function playerPose(p) {
  if (p.dashT > 0) {
    const hz = Math.abs(p.dashV.x) >= Math.abs(p.dashV.y);
    return { bob: 0, rot: 0, sx: hz ? 1.2 : 0.85, sy: hz ? 0.85 : 1.2 };
  }
  if (p.swing > 0) return swingPose(p);
  p.lean += ((p.moving ? p.dir.x * LEAN_MAX : 0) - p.lean) * 0.2;
  if (p.moving) {
    const w = Math.abs(Math.sin(p.anim * Math.PI / 2)), k = (1 - w) * 0.05;
    return { bob: -w * 2, rot: p.lean, sx: 1 + k, sy: 1 - k };
  }
  const b = Math.sin(G.time * 3) * 0.025;
  return { bob: 0, rot: p.lean, sx: 1 - b / 2, sy: 1 + b };
}
function drawMuzzle(p) {
  if (p.muzzle <= 0) return;
  const k = p.muzzle / MUZZLE_LIFE, a = p.aim;
  const x = p.x + Math.cos(a) * 25, y = p.y - 12 + Math.sin(a) * 22;
  ctx.globalAlpha = k;
  pcirc(x, y, (3 + 4 * k) * p.muzzleSize, p.muzzleColor); pcirc(x, y, (1 + 2 * k) * p.muzzleSize, '#ffffff');
  ctx.globalAlpha = 1;
}
function drawPlayer() {
  const p = PLAYER;
  if (G.dying > 0) return;
  for (const g of G.ghosts) {   // 대쉬 잔상: 옅은 바닥 그림자 + 흰빛 반투명 실루엣
    const k = g.t / GHOST_LIFE;
    ctx.globalAlpha = 0.6 * k; shadow(g.x, g.y, p.r); ctx.globalAlpha = 1;
    drawCharSprite(getChar(jobOf(PLAYER).spr), g.x, g.y, { flip: g.flip, face: g.face, alpha: 0.45 * k, white: true });
  }
  if (p.down) { drawFallen(p); return; }
  shadow(p.x, p.y, p.r);
  if (p.invuln > 0 && Math.floor(G.time * 16) % 2) return;
  const o = lungeOffset(p);   // 공격 내딛기·반동(그림만)
  ctx.save(); ctx.translate(o.x, o.y);
  const pose = playerPose(p);   // 몸과 무기가 같은 자세를 씀
  if (p.up) drawHandWeapon(p, pose);
  drawCharSprite(getChar(jobOf(p).spr), p.x, p.y, { moving: p.moving, anim: p.anim, flip: p.flip, face: p.face, white: p.flash > 0, pose });
  if (!p.up) drawHandWeapon(p, pose);
  ctx.restore();
  drawMuzzle(p);
  drawCharge(p, p.atk);
}
function drawBullets() {
  for (const b of G.bullets) {
    const x = Math.round(b.x), y = Math.round(b.y - 12);
    if (b.proj !== 'flame') {   // 탄 꼬리
      ctx.globalAlpha = 0.45; ctx.strokeStyle = PROJ_COLOR[b.proj] || '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - b.vx * 0.035, y - b.vy * 0.035); ctx.lineTo(x, y); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    drawPlayerShot(b);
  }
  for (const b of G.ebullets) {
    const x = Math.round(b.x), y = Math.round(b.y - 12);
    shadow(b.x, b.y, 2);
    if (b.proj === 'arrow') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = PAL.K; ctx.fillRect(-8, -2, 16, 4);
      ctx.fillStyle = PAL.N; ctx.fillRect(-7, -1, 11, 2);
      ctx.fillStyle = '#e8eef8'; ctx.fillRect(4, -1, 3, 2);
      ctx.fillStyle = '#e8403c'; ctx.fillRect(-7, -1, 2, 2);
      ctx.restore();
    } else if (b.proj === 'fire') { pcirc(x, y, 6, PAL.K); pcirc(x, y, 5, '#f58a28'); pcirc(x, y, 2, '#f0d890'); }
    else { const r = 5 + (Math.floor(b.t * 10) % 2); pcirc(x, y, r + 1, PAL.K); pcirc(x, y, r, '#f0549a'); pcirc(x, y, 2, '#ffffff'); }
  }
}
function drawWorld() {
  const th = G.theme;
  gfxBegin();
  ctx.fillStyle = th.bg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sh = SETTINGS.shake ? G.shake : 0, kick = feelKick();
  const sx = sh > 0 ? rand(-sh, sh) * 0.5 : 0, sy = sh > 0 ? rand(-sh, sh) * 0.5 : 0;
  const cx = Math.round(G.cam.x + sx + kick.kx), cy = Math.round(G.cam.y + sy + kick.ky);
  ctx.save(); applyFeelZoom(); ctx.translate(-cx, -cy);
  drawTileLayer(ctx, G.tiles, cx, cy);
  drawTorches(G.tiles.torches, cx, cy, G.time);
  // 액체 반짝임
  const x0 = Math.max(0, Math.floor(cx / TILE)), y0 = Math.max(0, Math.floor(cy / TILE));
  for (let y = y0; y < Math.min(MAP_H, y0 + 17); y++) for (let x = x0; x < Math.min(MAP_W, x0 + 22); x++) {
    if (G.map.T[y * MAP_W + x] !== 3 || th.liquidName === 'pit') continue;
    const h = (x * 73 + y * 37) % 17, ph = (G.time * 1.5 + h * 0.37) % 3;
    if (ph < 1) { ctx.fillStyle = th.liquid[2]; ctx.globalAlpha = 1 - ph; ctx.fillRect(x * TILE + 4 + (h % 5) * 4, y * TILE + 6 + (h % 4) * 5, 8, 2); }
  }
  ctx.globalAlpha = 1;
  drawDecals();
  if (G.portal) drawPortal();
  for (const k of G.pickups) drawPickup(k);
  const list = [];
  for (const e of G.enemies) list.push([e.y, 0, e]);
  for (const o of G.objects) list.push([o.y, 1, o]);
  list.push([PLAYER.y, 2, PLAYER]);
  if (G.raid) for (const o of Raid.others.values()) list.push([o.y, 5, o]);
  for (const a of G.allies) list.push([a.y, 3, a]);
  for (const o of visibleObstacles(G.tiles, cx, cy)) list.push([o.y, 4, o]);
  list.sort((a, b) => a[0] - b[0]);
  for (const [, t, o] of list) { if (t === 0) drawEnemy(o); else if (t === 1) drawObject(o); else if (t === 3) drawAlly(o); else if (t === 4) drawObstacle(o, PLAYER); else if (t === 5) drawRaidPlayer(o); else drawPlayer(); }
  drawCorpses();
  gfxLayer('fx');
  drawBullets();
  drawSlashes();
  drawFx();
  drawSkills();
  drawWaves();
  for (const b of G.booms) {
    const k = b.t / 0.35;
    ctx.globalAlpha = 1 - k;
    pcirc(b.x, b.y, b.r * (0.45 + k * 0.65), '#24222a');   // 검은 연기
    pcirc(b.x, b.y, b.r * (0.4 + k * 0.6), '#c4502a');
    pcirc(b.x, b.y, b.r * (0.25 + k * 0.4), '#f0d890');
    pcirc(b.x, b.y, b.r * 0.2 * (1 - k), '#ffffff');
    if (b.t < 0.06) { ctx.globalAlpha = 0.8 * (1 - b.t / 0.06); pcirc(b.x, b.y, b.r * 0.9, '#ffffff'); }   // 터지는 순간 섬광
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 3;   // 퍼지는 고리
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.6 + k * 0.7), 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  drawSparks();
  for (const pt of G.particles) {
    ctx.globalAlpha = Math.min(1, pt.life / pt.max * 1.5);
    ctx.fillStyle = pt.color; ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  gfxLayer('main');
  for (const t of G.texts) {
    ctx.globalAlpha = Math.min(1, t.t * 3);
    txt(ctx, t.s, t.x, t.y, { size: t.size, align: 'center', color: t.color });
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (G.mode === 'stage') { ctx.save(); applyFeelZoom(); drawSight(cx, cy); ctx.restore(); }
  drawFog(th, cx, G.time);
  drawNight(cx, cy);
  ctx.drawImage(VIGNETTE, 0, 0);
  if (PLAYER.hp / PLAYER.maxHp < 0.25 && G.dying <= 0) {
    ctx.fillStyle = `rgba(200,0,0,${0.12 + Math.sin(G.time * 6) * 0.06})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
let VIGNETTE = null;
VIEW_HOOKS.push(() => { VIGNETTE = makeVignette(); });
const makeVignette = () => {
  const [c, g] = makeCanvas(VIEW_W, VIEW_H);
  const gr = g.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.85);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = gr; g.fillRect(0, 0, VIEW_W, VIEW_H);
  return c;
};
VIGNETTE = makeVignette();

// 안개: 미리 그린 띠를 카메라보다 느리게 흘림(시차) / 눈: 시간으로 위치를 정하는 눈송이(상태 없음)
const FOG_W = VIEW_MAX_W * 2;   // 가장 넓은 화면 기준(가로가 바뀌어도 그대로)
const FOG = (() => {
  const [c, g] = makeCanvas(FOG_W, VIEW_H);
  const rng = seededRng(99);
  for (let i = 0; i < 40; i++) {
    const x = rng() * FOG_W, y = rng() * VIEW_H, r = 60 + rng() * 110;
    for (const wx of [x - FOG_W, x, x + FOG_W]) {   // 좌우 끝이 이어지게 반대편에도 그림
      const gr = g.createRadialGradient(wx, y, 0, wx, y, r);
      gr.addColorStop(0, 'rgba(150,170,176,0.35)'); gr.addColorStop(1, 'rgba(150,170,176,0)');
      g.fillStyle = gr; g.fillRect(wx - r, y - r, r * 2, r * 2);
    }
  }
  return c;
})();
function drawFog(th, camX, time) {
  const w = FOG_W, ox = ((camX * 0.3 + time * 12) % w + w) % w;
  ctx.globalAlpha = th.fog;
  ctx.drawImage(FOG, -ox, 0); ctx.drawImage(FOG, w - ox, 0);
  ctx.globalAlpha = 1;
}
// 벽 횃불: 쇠 받침 + 흔들리는 불꽃 3장
const TORCH_IMG = ['....y....|...yy....|...yw.y..|..oywyo..|..ywwyo..|.oywwwyo.|.oywwwyo.|..oywyo..', '...y.....|....y....|..y.wy...|..oywyo..|..oywwyo.|.oyywwyo.|.oywwwyo.|..oywyo..', '.....y...|....y....|...ywy...|..oywyy..|..oywwo..|.oywwwyo.|.oywwyyo.|..oywyo..'].map(f => {
  const rows = (f + '|.KbbbbbK.|.KgggggK.|..KbgbK..|...KgK...|...KbK...|...KbK...|....K....').split('|'), pal = { y: '#ffc860', w: '#fff6cc', o: '#d8702c', K: '#0c0a10', b: '#4a382e', g: '#9a7844' };
  const [c, g] = makeCanvas(18, 30);
  rows.forEach((r, y) => [...r].forEach((k, x) => { if (pal[k]) { g.fillStyle = pal[k]; g.fillRect(x * 2, y * 2, 2, 2); } }));
  return c;
});
function drawTorches(torches, cx, cy, time) {
  for (const o of torches) {
    if (o.x < cx - 16 || o.x > cx + VIEW_W + 16 || o.y < cy - 16 || o.y > cy + VIEW_H + 24) continue;
    ctx.drawImage(TORCH_IMG[Math.floor(time * 9 + o.x) % 3], o.x - 4.5, o.y - 8, 9, 15);
  }
}

// ---------------- HUD ----------------
function edgeArrow(wx, wy, color, label) {
  const sx = wx - G.cam.x, sy = wy - 12 - G.cam.y;
  if (sx > 20 && sx < VIEW_W - 20 && sy > 20 && sy < VIEW_H - 20) return;
  // 캐릭터 화면 위치에서 목표 쪽 직선이 화면 테두리(HUD를 피한 여백)와 만나는 점
  const cx = PLAYER.x - G.cam.x, cy = PLAYER.y - 12 - G.cam.y, a = Math.atan2(sy - cy, sx - cx), c = Math.cos(a), s = Math.sin(a);
  const x0 = 34, x1 = VIEW_W - 34, y0 = 94, y1 = VIEW_H - 94;
  const t = Math.min(c > 0 ? (x1 - cx) / c : c < 0 ? (x0 - cx) / c : 1e9, s > 0 ? (y1 - cy) / s : s < 0 ? (y0 - cy) / s : 1e9);
  const ax = clamp(cx + c * Math.max(0, t), x0, x1), ay = clamp(cy + s * Math.max(0, t), y0, y1);
  const b = Math.sin(UI.t * 6) * 3;
  ctx.save(); ctx.translate(ax + Math.cos(a) * b, ay + Math.sin(a) * b); ctx.rotate(a);
  ctx.fillStyle = PAL.K; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, -7); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  txt(ctx, label, ax - Math.cos(a) * 22, ay - Math.sin(a) * 22 - 6, { size: 10, align: 'center', color });
}
function drawHUD() {
  const p = PLAYER;
  // 체력 / 골드 / 대쉬
  panel(8, 8, 212, 50, 'rgba(28,20,16,0.88)');
  ctx.drawImage(getIcon('heart', 2), 14, 13);
  const hr = clamp(p.hp / p.maxHp, 0, 1);
  ctx.fillStyle = PAL.K; ctx.fillRect(34, 12, 180, 16);
  ctx.fillStyle = '#3a1020'; ctx.fillRect(36, 14, 176, 12);
  ctx.fillStyle = hr < 0.25 && Math.floor(UI.t * 6) % 2 ? '#ff8080' : '#e8403c'; ctx.fillRect(36, 14, Math.round(176 * hr), 12);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(36, 14, Math.round(176 * hr), 3);
  txt(ctx, `${Math.ceil(p.hp)} / ${p.maxHp}`, 124, 15, { size: 10, align: 'center' });
  ctx.drawImage(getIcon('coin', 2), 15, 36);
  txt(ctx, p.gold.toLocaleString() + ' G', 36, 36, { size: 12, color: '#f0d890' });
  txt(ctx, '대쉬', 118, 36, { size: 10, color: '#a8e8ff' });
  const dr = clamp(1 - p.dashCd / p.dashMax, 0, 1);
  ctx.fillStyle = PAL.K; ctx.fillRect(144, 38, 70, 8);
  ctx.fillStyle = dr >= 1 ? '#38d0c0' : '#2a6a74'; ctx.fillRect(145, 39, Math.round(68 * dr), 6);

  drawGoal();
  // 미션 (스테이지) / 모드 정보
  if (G.mode !== 'stage') drawModePanel();
  else {
  const ms = G.missions, w = 244, mx = VIEW_W - w - 8, mh = 26 + ms.length * 16;
  panel(mx, 8, w, mh, 'rgba(28,20,16,0.88)');
  txt(ctx, `STAGE ${G.idx + 1} 미션`, mx + 8, 12, { size: 11, color: '#f0d890' });
  txt(ctx, G.exitOpen ? '출구 열림' : '출구 봉인', mx + w - 8, 12, { size: 10, align: 'right', color: G.exitOpen ? '#38d0c0' : '#95877a' });
  ms.forEach((m, i) => {
    const y = 30 + i * 16;
    ctx.fillStyle = PAL.K; ctx.fillRect(mx + 8, y + 2, 9, 9);
    ctx.fillStyle = m.done ? '#62dc62' : m.main ? '#5a4232' : '#6a5420'; ctx.fillRect(mx + 9, y + 3, 7, 7);
    const col = m.done ? '#62dc62' : m.main ? '#ffffff' : '#f0d890';
    txt(ctx, (m.main ? '' : '[보너스] ') + m.text, mx + 22, y, { size: 11, color: col });
    txt(ctx, `${Math.min(m.progress, m.count)}/${m.count}`, mx + w - 8, y, { size: 11, align: 'right', color: col });
  });
  }

  // 무기
  const wy = VIEW_H - 60;
  panel(8, wy, 198, 52, 'rgba(28,20,16,0.88)');
  const wit = p.equip.weapon;
  slot(14, wy + 6, 40, wit, { ph: '맨손' });
  txt(ctx, wit ? wit.name : '맨손', 62, wy + 6, { size: 12, color: wit ? RARITY_COLOR[wit.rarity] : '#ffffff' });
  const nW = p.bag.filter(it => it && it.slot === 'weapon').length;
  const nP = p.bag.reduce((a, it) => a + (it && it.slot === 'use' ? it.qty : 0), 0);
  txt(ctx, T('Q 교체({0})  {1} 물약({2})', nW, keyLabel(KEYS.potion[0]), nP), 62, wy + 23, { size: 10, color: '#d8ccb8' });
  if (hasSkills(PLAYER)) drawSkillBar(8, wy - 30);
  if (G.mode !== 'stage' && G.allies.some(a => a.recruited)) { const h = isHolding(); txt(ctx, T(h ? '{0} 용병: 지키는 중' : '{0} 용병: 따라오는 중', keyLabel(KEYS.hold[0])), 206, wy - 23, { size: 10, color: h ? '#7cc4ff' : '#b8a894' }); }
  txt(ctx, G.raid ? 'ESC 메뉴' : G.mode === 'stage' ? 'I 인벤토리  ESC 메뉴' : 'I 인벤  U 유닛  ESC 메뉴', 62, wy + 37, { size: 10, color: '#8a90a0' });

  // 퀵 슬롯 (가방 10칸)
  const hx = 218, hy = VIEW_H - 34;
  for (let i = 0; i < 10; i++) {
    const r = slot(hx + i * 29, hy, 26, p.bag[i], { num: String((i + 1) % 10) });
    if (r === 'r' && p.bag[i] && !G.raid) equipFromBag(p, i);
  }
  // 보스 체력
  const B = G.boss;
  if (B && B.alert && !B.dead) {
    const bw = 280, bx = (VIEW_W - bw) / 2, by = VIEW_H - 58;
    txt(ctx, B.d.name, VIEW_W / 2, by - 15, { size: 12, align: 'center', color: '#ff7070' });
    ctx.fillStyle = PAL.K; ctx.fillRect(bx - 2, by - 2, bw + 4, 14);
    ctx.fillStyle = '#3a1020'; ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = B.hp / B.maxHp < 0.5 ? '#ff3050' : '#c8304a'; ctx.fillRect(bx, by, Math.round(bw * Math.max(0, B.hp / B.maxHp)), 10);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(bx, by, Math.round(bw * Math.max(0, B.hp / B.maxHp)), 2);
  }
  // 미니맵
  const mS = G.mmS || 2, mw = MAP_W * mS, mh = MAP_H * mS;
  const mmx = VIEW_W - mw - 10, mmy = VIEW_H - mh - 10;
  panel(mmx, mmy, mw + 4, mh + 4, 'rgba(10,8,16,0.85)');
  ctx.drawImage(G.minimap, mmx + 2, mmy + 2);
  // 생존/협동: 가까이 가 본 곳의 오브젝트만 표시 (지형은 항상 표시)
  const dot = (x, y, s, c, always) => { if (!always && G.mode !== 'stage' && !isSeen(x, y)) return; ctx.fillStyle = c; ctx.fillRect(Math.round(mmx + 2 + x / TILE * mS - s / 2), Math.round(mmy + 2 + y / TILE * mS - s / 2), s, s); };
  for (const o of G.objects) dot(o.x, o.y, 3, o.type === 'totem' ? '#c86cff' : o.type === 'npc' ? '#7cc4ff' : o.type === 'chest' ? '#f58a28' : 'rgba(0,0,0,0)');
  for (const k of G.pickups) if (k.kind === 'mission') dot(k.x, k.y, 3, '#f0d890');
  for (const e of G.enemies) if (G.mode === 'stage' || dist2(e.x, e.y, p.x, p.y) < 520 * 520) dot(e.x, e.y, e.boss ? 5 : 2, e.boss ? '#ff3050' : e.alert ? '#ff6060' : '#a03040');
  if (G.portal && G.portal.open && Math.floor(UI.t * 4) % 2) dot(G.portal.x, G.portal.y, 5, '#38d0c0');
  if (G.mode !== 'stage') drawModeMinimap(dot);
  if (G.raid) for (const o of Raid.others.values()) { ctx.fillStyle = '#7cc4ff'; ctx.fillRect(Math.round(mmx + 1 + o.x / TILE * mS), Math.round(mmy + 1 + o.y / TILE * mS), 3, 3); }
  if (Math.floor(UI.t * 5) % 2 === 0) dot(p.x, p.y, 3, '#ffffff');

  // 목표 방향 화살표
  if (G.mode !== 'stage') drawModeArrows();
  else if (G.portal.open) edgeArrow(G.portal.x, G.portal.y, '#38d0c0', '출구');
  else {
    let best = null, bd = 1e9;
    const consider = (x, y) => { const d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = { x, y }; } };
    const need = t => G.missions.some(m => !m.done && m.main && m.type === t);
    if (need('collect')) for (const k of G.pickups) if (k.kind === 'mission') consider(k.x, k.y);
    if (need('destroy')) for (const o of G.objects) if (o.type === 'totem') consider(o.x, o.y);
    if (need('rescue')) for (const o of G.objects) if (o.type === 'npc') consider(o.x, o.y);
    if (!best && need('boss') && G.boss && !G.boss.dead) consider(G.boss.x, G.boss.y);
    if (best) edgeArrow(best.x, best.y, '#f0d890', '목표');
  }

  // 알림 / 배너
  if (G.notice) txt(ctx, G.notice.s, VIEW_W / 2, VIEW_H - 112, { size: 12, align: 'center', color: G.notice.color });
  const bn = G.banners[0];
  if (bn) {
    const a = Math.min(1, bn.t * 2, (2.8 - bn.t) * 4);
    ctx.globalAlpha = Math.max(0, a);
    const bw = Math.max(textWidth(ctx, bn.text, 18), textWidth(ctx, bn.sub || '', 12)) + 40;
    panel((VIEW_W - bw) / 2, 104, bw, bn.sub ? 50 : 34, 'rgba(24,16,12,0.9)');
    txt(ctx, bn.text, VIEW_W / 2, 112, { size: 18, align: 'center', color: bn.color });
    if (bn.sub) txt(ctx, bn.sub, VIEW_W / 2, 136, { size: 12, align: 'center', color: '#ffffff' });
    ctx.globalAlpha = 1;
  }
}

// ---------------- 장비 / 가방 / 상세 패널 ----------------
function selItem() {
  const s = UI.sel, p = PLAYER;
  if (!s) return null;
  if (s.src === 'bag') return p.bag[s.i];
  if (s.src === 'equip') return p.equip[s.slot];
  if (s.src === 'shop') return UI.shop[s.i] ? UI.shop[s.i].item : null;
  return null;
}
function drawGear(x, y, mode) {
  const p = PLAYER, s = UI.sel;
  txt(ctx, '장비 슬롯', x, y, { size: 12, color: '#f0d890' });
  EQUIP_SLOTS.forEach((sl, i) => {
    const sx = x + i * 48, sy = y + 20;   // 6칸(유물 포함)
    const r = slot(sx, sy, 44, p.equip[sl], { selected: s && s.src === 'equip' && s.slot === sl });
    if (r === 'l') UI.sel = { src: 'equip', slot: sl };
    if (r === 'r') unequip(p, sl);
    txt(ctx, SLOT_NAME[sl], sx + 22, sy + 52, { size: 10, align: 'center', color: sl === 'relic' ? '#ff9030' : '#b8a894' });
  });
  txt(ctx, `가방 (${bagCount(p)}/10)`, x, y + 92, { size: 12, color: '#f0d890' });
  txt(ctx, mode === 'shop' ? '우클릭: 빠른 판매' : '우클릭: 장착/사용', x + 282, y + 93, { size: 10, align: 'right', color: '#95877a' });
  for (let i = 0; i < 10; i++) {
    const sx = x + (i % 5) * 58, sy = y + 112 + Math.floor(i / 5) * 58;
    const r = slot(sx, sy, 50, p.bag[i], { selected: s && s.src === 'bag' && s.i === i, num: String((i + 1) % 10) });
    if (r === 'l') UI.sel = { src: 'bag', i };
    if (r === 'r' && p.bag[i]) { if (mode === 'shop') sellItem(i); else equipFromBag(p, i); }
  }
}
function statBlock(x, y) {
  const p = PLAYER, w = p.equip.weapon ? p.equip.weapon.w : FIST;
  const rows = [
    ['체력', `${Math.ceil(p.hp)} / ${p.maxHp}`],
    ['공격력', `${Math.round(w.dmg * p.dmgMul)}${w.count > 1 ? ' x' + w.count : ''}`],
    ['공격속도', `${(1 / (w.rate * p.rateMul)).toFixed(1)}회/초`],
    ['방어력', `${p.def}  (피해 -${Math.round(100 - 2000 / (20 + p.def))}%)`],
    ['이동속도', `${p.speed}`],
    ['대쉬 쿨타임', `${p.dashMax.toFixed(2)}초`],
  ];
  rows.forEach(([k, v], i) => {
    txt(ctx, k, x, y + i * 16, { size: 11, color: '#b8a894' });
    txt(ctx, v, x + 84, y + i * 16, { size: 11 });
  });
}
function sellItem(i) {
  const p = PLAYER, it = p.bag[i];
  if (!it) return;
  const v = sellPrice(it);
  p.gold += v;
  if (it.slot === 'use' && it.qty > 1) it.qty--; else p.bag[i] = null;
  SFX.play('coin');
  UI.msg = { s: `${it.name} 판매 +${v}G`, c: '#f0d890', t: 2 };
  if (UI.sel && UI.sel.src === 'bag' && UI.sel.i === i && !p.bag[i]) UI.sel = null;
}
function buyItem(i) {
  const p = PLAYER, e = UI.shop[i];
  if (!e) return;
  const it = e.item;
  if (p.gold < it.price) { SFX.play('error'); UI.msg = { s: '골드가 부족합니다', c: '#ff6060', t: 2 }; return; }
  const copy = e.inf ? createItem(it.key, it.rarity) : it;
  if (!bagAdd(p, copy)) { SFX.play('error'); UI.msg = { s: bagFullMsg(p, copy), c: '#ff6060', t: 2 }; return; }
  p.gold -= it.price;
  SFX.play('buy');
  UI.msg = { s: `${it.name} 구매!`, c: '#62dc62', t: 2 };
  if (!e.inf) { UI.shop[i] = null; UI.sel = null; }
}
function drawDetail(x, y, w, h, mode) {
  panel(x, y, w, h);
  const it = selItem(), p = PLAYER, s = UI.sel;
  if (!it) {
    txt(ctx, '아이템을 클릭하면 상세 정보가 표시됩니다.', x + w / 2, y + h / 2 - 6, { size: 12, align: 'center', color: '#95877a' });
    return;
  }
  slot(x + 10, y + 10, 60, it, { tip: false });
  txt(ctx, it.name, x + 82, y + 10, { size: 14, color: RARITY_COLOR[it.rarity] });
  txt(ctx, `${it.slot === 'use' ? '소모품' : RARITY_NAME[it.rarity] + ' ' + SLOT_NAME[it.slot]}`, x + 82, y + 30, { size: 10, color: '#b8a894' });
  const lines = itemLines(it);
  lines.forEach(([k, v], i) => {
    txt(ctx, k, x + 82, y + 48 + i * 14, { size: 11, color: '#b8a894' });
    txt(ctx, v, x + 150, y + 48 + i * 14, { size: 11 });
  });
  const sk = skillLines(it).filter((s, i) => i % 2 === 0);   // 스킬 이름만(설명은 마우스를 올리면)
  sk.forEach((s, i) => txt(ctx, s, x + 82, y + 50 + (lines.length + i) * 14, { size: 10, color: '#ffe496' }));
  // 비교
  if (it.slot !== 'use' && s.src !== 'equip') {
    const cur = p.equip[it.slot];
    txt(ctx, '현재 장착', x + 290, y + 10, { size: 10, color: '#95877a' });
    if (cur) {
      txt(ctx, cur.name, x + 290, y + 26, { size: 11, color: RARITY_COLOR[cur.rarity] });
      itemLines(cur).forEach(([k, v], i) => txt(ctx, `${k} ${v}`, x + 290, y + 44 + i * 14, { size: 10, color: '#b8a894' }));
    } else txt(ctx, '없음', x + 290, y + 26, { size: 11, color: '#95877a' });
  }
  // 버튼
  const bx = x + w - 140, bw = 128;
  let by = y + 10;
  if (s.src === 'shop') {
    const ok = p.gold >= it.price;
    txt(ctx, `가격 ${it.price} G`, bx + bw / 2, by, { size: 12, align: 'center', color: ok ? '#f0d890' : '#ff6060' });
    by += 22;
    if (button(bx, by, bw, 30, '구매하기', { color: '#2f7a3a', enabled: ok })) buyItem(s.i);
  } else if (s.src === 'bag') {
    if (button(bx, by, bw, 26, it.slot === 'use' ? '사용' : '장착', { color: '#3a5aa0' })) { equipFromBag(p, s.i); if (!p.bag[s.i]) UI.sel = null; }
    by += 34;
    if (mode === 'shop') { if (button(bx, by, bw, 26, `판매 +${sellPrice(it)}G`, { color: '#8a5a1a' })) sellItem(s.i); }
    else if (button(bx, by, bw, 26, G.mode === 'survival' ? '버리기 (소멸)' : '버리기', { color: '#7a2a3a' })) {
      if (G.mode === 'survival') burst(p.x, p.y - 12, 10, ['#b4bcc8', '#ffffff'], 80, 0.5, 2, -40); // 생존: 버린 아이템은 사라짐
      else { dropPickup({ kind: 'item', item: it }, p.x, p.y); G.pickups[G.pickups.length - 1].noPick = true; }
      p.bag[s.i] = null; UI.sel = null; SFX.play('click');
    }
  } else if (s.src === 'equip') {
    if (button(bx, by, bw, 26, '장착 해제', { color: '#525c74' })) { unequip(p, s.slot); if (!p.equip[s.slot]) UI.sel = null; }
    txt(ctx, '판매하려면 먼저 해제하세요', bx + bw / 2, by + 36, { size: 10, align: 'center', color: '#95877a' });
  }
}

// ---------------- 화면: 인벤토리 ----------------
function drawInventory() {
  overlay(0.7);
  panel(10, 10, VIEW_W - 20, VIEW_H - 20, '#211815');
  txt(ctx, '인벤토리', 24, 20, { size: 18, color: '#f0d890' });
  txt(ctx, `${PLAYER.gold.toLocaleString()} G`, VIEW_W - 24, 22, { size: 14, align: 'right', color: '#f0d890' });
  // 캐릭터
  panel(24, 54, 290, 236, '#2a1f1a');
  const spr = getChar(jobOf(PLAYER).spr, 4);
  drawArt(spr.down[Math.floor(UI.t * 3) % 4], 78 - spr.w / 2, 170 - spr.h);
  statBlock(130, 76);
  txt(ctx, '숫자키 1~0: 가방 칸 장착/사용', 40, 190, { size: 10, color: '#95877a' });
  txt(ctx, 'Q: 가방의 다음 무기로 교체', 40, 206, { size: 10, color: '#95877a' });
  txt(ctx, T('{0}: 체력 물약 빠른 사용', keyLabel(KEYS.potion[0])), 40, 222, { size: 10, color: '#95877a' });
  txt(ctx, `처치 수: ${G.kills}`, 40, 250, { size: 11, color: '#d8ccb8' });
  drawGear(330, 56, 'inv');
  drawDetail(24, 304, VIEW_W - 48, 118, 'inv');
  if (UI.msg) txt(ctx, UI.msg.s, 24, VIEW_H - 44, { size: 12, color: UI.msg.c });
  if (button(VIEW_W - 164, VIEW_H - 50, 140, 28, '닫기 (I / ESC)')) STATE = 'play';
}

// ---------------- 화면: 상점 ----------------
function makeShop(level) {
  const st = [{ item: createItem('potion'), inf: true }, { item: createItem('bigpotion'), inf: true }];
  for (let i = 0; i < 8; i++) st.push({ item: randomEquipment(level) });
  return st;
}
function drawShopBg() {
  for (let y = 0; y < VIEW_H; y += 32) for (let x = 0; x < VIEW_W; x += 32) {
    ctx.fillStyle = (x / 32 + y / 32) % 2 ? '#1c1f28' : '#1a1311'; ctx.fillRect(x, y, 32, 32);
  }
}
function drawShop() {
  const p = PLAYER, next = G.idx + 1;
  panel(10, 8, VIEW_W - 20, 36, '#33251e');
  txt(ctx, '떠돌이 상인의 상점', 22, 16, { size: 16, color: '#f0d890' });
  const coop = UI.shopFrom !== 'stage';
  txt(ctx, coop ? `다음: 웨이브 ${G.cp.wave + 1}` : `다음: STAGE ${next + 1} - ${STAGES[next].name}`, 250, 19, { size: 11, color: '#b8a894' });
  ctx.drawImage(getIcon('coin', 2), VIEW_W - 112, 18);
  txt(ctx, p.gold.toLocaleString() + ' G', VIEW_W - 22, 17, { size: 14, align: 'right', color: '#f0d890' });

  // 판매 물품
  panel(14, 54, 302, 238, '#2a1f1a');
  const wiz = getChar('wizard', 2);
  drawArt(wiz.down[Math.floor(UI.t * 2) % 4], 285 - wiz.w / 2, 102 - wiz.h);
  txt(ctx, '판매 물품', 24, 62, { size: 12, color: '#f0d890' });
  for (let i = 0; i < 10; i++) {
    const sx = 24 + (i % 5) * 58, sy = 84 + Math.floor(i / 5) * 76;
    const e = UI.shop[i];
    const r = slot(sx, sy, 50, e ? e.item : null, { selected: UI.sel && UI.sel.src === 'shop' && UI.sel.i === i, ph: e ? '' : '매진' });
    if (r === 'l' && e) UI.sel = { src: 'shop', i };
    if (r === 'r' && e) buyItem(i);
    if (e) txt(ctx, e.item.price + 'G', sx + 25, sy + 55, { size: 10, align: 'center', color: p.gold >= e.item.price ? '#f0d890' : '#a05050' });
  }
  if (button(24, 240, 136, 26, '물품 새로고침 30G', { enabled: p.gold >= 30, color: '#624a36', size: 11 })) {
    p.gold -= 30;
    for (let i = 2; i < 10; i++) UI.shop[i] = { item: randomEquipment(next) };
    if (UI.sel && UI.sel.src === 'shop') UI.sel = null;
    SFX.play('buy');
  }
  txt(ctx, '우클릭: 빠른 구매', 300, 247, { size: 10, align: 'right', color: '#95877a' });
  txt(ctx, '물약은 무제한 판매', 300, 270, { size: 10, align: 'right', color: '#95877a' });

  panel(326, 54, 300, 238, '#2a1f1a');
  drawGear(334, 62, 'shop');
  drawDetail(14, 302, VIEW_W - 28, 122, 'shop');

  panel(14, 434, 400, 36, '#2a1f1a');
  const w = p.equip.weapon ? p.equip.weapon.w : FIST;
  if (UI.msg) txt(ctx, UI.msg.s, 24, 445, { size: 12, color: UI.msg.c });
  else txt(ctx, `체력 ${Math.ceil(p.hp)}/${p.maxHp}   공격 ${Math.round(w.dmg * p.dmgMul)}   방어 ${p.def}   속도 ${p.speed}`, 24, 446, { size: 11, color: '#d8ccb8' });
  if (UI.shopFrom === 'wave') { if (button(VIEW_W - 206, 436, 192, 32, `웨이브 ${G.cp.wave + 1} 시작 ▶`, { color: '#2f7a3a', size: 13 })) startNextWave(); }
  else if (button(VIEW_W - 206, 436, 192, 32, `STAGE ${next + 1} 출발 ▶`, { color: '#2f7a3a', size: 13 })) startStage(next);
  drawShopStats(p, w);
}
// 상점 왼쪽 여백(넓은 화면)에 캐릭터 스탯. 여백이 좁으면 아래 줄 요약만
function drawShopStats(p, w) {
  const room = UiFrame.ox - 16;
  if (room < 130) return;
  const pw = Math.min(190, room), x = -pw - 8, y = 54;
  const rows = [
    ['체력', `${Math.ceil(p.hp)} / ${p.maxHp}`],
    ['공격력', String(Math.round(w.dmg * p.dmgMul))],
    ['공격 속도', `${Math.round(100 / p.rateMul)}%`],
    ['방어력', String(p.def)],
    ['이동 속도', String(p.speed)],
    ['대쉬 대기', `${p.dashMax.toFixed(2)}초`],
  ];
  panel(x, y, pw, 30 + rows.length * 22, '#2a1f1a');
  txt(ctx, '캐릭터 능력치', x + 10, y + 8, { size: 12, color: '#f0d890' });
  rows.forEach(([k, v], i) => {
    txt(ctx, k, x + 10, y + 32 + i * 22, { size: 11, color: '#b8a894' });
    txt(ctx, v, x + pw - 10, y + 32 + i * 22, { size: 11, align: 'right', color: '#ffffff' });
  });
}

// ---------------- 화면: 타이틀 ----------------
const Title = { sel: 0, bg: null, howto: false, codex: false, tab: 0, csel: null, offline: false, offlineSeen: false };
// 로그인 화면이 타이틀을 가림: 오프라인을 고르지 않았고 로그인 전이거나 닉네임(가입)을 정하는 중
const loginGate = () => !Title.offline && (Net.state !== 'online' || (Net.nickRequired && !Net.nickChange));
function titleItems() { return ['싱글 플레이', '온라인', '순위표', '도감', '설정']; }
function titleAction(i) {
  SFX.init();
  if (i === 0) { Title.modeSel = true; Title.msel = 0; Title.jobSel = null; }
  else if (i === 1) { if (Net.state === 'online') openOnline(); else Title.offline = false; }   // 오프라인이면 로그인 화면으로
  else if (i === 2) openTitleRanking();
  else if (i === 3) { Title.codex = true; Title.csel = null; }
  else openSettings();
}

// ---------------- 설정(타이틀·게임 안 공용) ----------------
// 언어 줄은 번역하지 않음(어느 언어에서도 읽히게)
function settingRows() {
  return [
    ['조작 방법', () => { Title.howto = true; }],
    ['키 설정', () => { Title.keys = true; UI.keySel = 0; UI.keyWait = null; UI.keyMsg = ''; }],
    ['사운드: ' + (SFX.muted ? '끔' : '켬'), () => { SFX.muted = !SFX.muted; }],
    [I18N.lang === 'ko' ? '언어 / Language: 한국어' : '언어 / Language: English', () => setLang(I18N.lang === 'ko' ? 'en' : 'ko')],
    ['자동 공격: ' + (SETTINGS.auto ? '켬' : '끔'), () => toggleSetting('auto')],
    ['다른 플레이어 이펙트: ' + (SETTINGS.otherFx ? '켬' : '끔'), () => toggleSetting('otherFx')],
    ['화면 흔들림: ' + (SETTINGS.shake ? '켬' : '끔'), () => toggleSetting('shake')],
    ['그래픽: ' + gfxLabel(), () => { toggleSetting('gfx'); gfxApply(); }],
    ['닫기', () => { UI.settings = false; }],
  ];
}
// 연 화면(STATE)을 기억: 화면이 바뀌면 저절로 닫힌 것으로 봄
function openSettings() { UI.settings = STATE; UI.setSel = 0; Title.howto = Title.keys = false; SFX.play('click'); }
const settingsOpen = () => UI.settings === STATE;
function updateSettings() {
  if (Title.howto) { if (kp('Escape', 'Enter', 'KeyZ', 'Space')) Title.howto = false; return; }
  if (Title.keys) { updateKeySettings(); return; }
  const rows = settingRows(), n = rows.length;
  if (kp(...KEYS.up)) { UI.setSel = (UI.setSel + n - 1) % n; SFX.play('click'); }
  if (kp(...KEYS.down)) { UI.setSel = (UI.setSel + 1) % n; SFX.play('click'); }
  if (kp('Enter', 'KeyZ', 'Space', 'NumpadEnter')) { rows[UI.setSel][1](); SFX.play('click'); }
  if (kp('Escape')) UI.settings = false;
}
function drawSettings() {
  if (Title.howto) { drawHowto(); return; }
  if (Title.keys) { drawKeySettings(); return; }
  const rows = settingRows(), w = 260, x = (VIEW_W - w) / 2, y0 = 150;
  overlay(0.55);
  panel(x - 20, y0 - 46, w + 40, rows.length * 36 + 62, '#211815');
  txt(ctx, '설정', VIEW_W / 2, y0 - 34, { size: 20, align: 'center', color: '#f0d890' });
  rows.forEach(([s, act], i) => {
    const y = y0 + i * 36, last = i === rows.length - 1;
    if (inRect(x, y, w, 30)) UI.setSel = i;
    if (button(x, y, w, 30, s, { hot: UI.setSel === i, color: last ? '#7a2a3a' : '#5a4232', size: 13 })) act();
  });
}

// ---------------- 툴팁 ----------------
function drawTooltip() {
  const it = UI.tip;
  if (!it) return;
  const lines = itemLines(it);
  const desc = [ITEM_DESC[it.key] || '', ...skillLines(it)].flatMap(s => s ? wrapText(ctx, s, 196, 10) : []);
  const w = 216, h = 42 + lines.length * 14 + 6 + desc.length * 13 + 22;
  let x = Input.mouse.x + 14, y = Input.mouse.y + 14;
  if (x + w > VIEW_W - 4) x = Input.mouse.x - w - 10;
  if (y + h > VIEW_H - 4) y = Math.max(4, VIEW_H - 4 - h);
  x = Math.max(4, x);
  panel(x, y, w, h, 'rgba(20,14,11,0.96)');
  ctx.fillStyle = RARITY_COLOR[it.rarity]; ctx.fillRect(x, y, w, 2);
  txt(ctx, it.name, x + 10, y + 7, { size: 12, color: RARITY_COLOR[it.rarity] });
  txt(ctx, it.slot === 'use' ? '소모품' : `${RARITY_NAME[it.rarity]} ${SLOT_NAME[it.slot]}`, x + 10, y + 23, { size: 10, color: '#b8a894' });
  const wj = it.slot === 'weapon' && weaponJob(it.key);
  if (wj) txt(ctx, T('{0} 무기', T(wj.name)), x + w - 10, y + 23, { size: 10, align: 'right', color: jobWeapon(PLAYER, it) ? '#9ad890' : '#ff6060' });
  let yy = y + 40;
  for (const [k, v] of lines) {
    txt(ctx, k, x + 10, yy, { size: 11, color: '#b8a894' });
    txt(ctx, v, x + 82, yy, { size: 11 });
    yy += 14;
  }
  yy += 4;
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(x + 8, yy - 3, w - 16, 1);
  for (const s of desc) { txt(ctx, s, x + 10, yy, { size: 10, color: '#d8dce6' }); yy += 13; }
  txt(ctx, `가치 ${it.price}G · 판매가 ${sellPrice(it)}G`, x + 10, yy + 4, { size: 10, color: '#f0d890' });
}

// ---------------- 화면: 도감 ----------------
const CODEX_TABS = ['아이템', '몬스터', '오브젝트'];
const CODEX_CAT = ['items', 'enemies', 'objects'];
function codexEntries(tab) {
  if (tab === 0) return Object.keys(ITEM_BASES).map(k => {
    const b = ITEM_BASES[k];
    return { key: k, name: b.name, img: itemIcon({ key: k }, 3), desc: ITEM_DESC[k] };
  });
  if (tab === 1) return Object.keys(ENEMY_DEFS).map(k => {
    const d = ENEMY_DEFS[k];
    return { key: k, name: d.name, img: getChar(d.spr, 2, d.pal || null).down[0], desc: ENEMY_DESC[k], boss: d.boss };
  });
  return CODEX_OBJECTS.map(o => ({
    key: o.key, name: o.name, desc: o.desc,
    img: o.key === 'npc' ? getChar('villager', 2, STAGES[0].rescuePal).down[0] : getIcon(o.key, ['coin', 'heart', 'seal'].includes(o.key) ? 3 : 2),
  }));
}
function updateCodex() {
  if (kp('Escape', 'Backspace')) { Title.codex = false; return; }
  if (kp(...KEYS.left)) { Title.tab = (Title.tab + 2) % 3; Title.csel = null; SFX.play('click'); }
  if (kp(...KEYS.right)) { Title.tab = (Title.tab + 1) % 3; Title.csel = null; SFX.play('click'); }
}
function drawCodex() {
  panel(20, 14, 600, 452, 'rgba(36,26,20,0.97)');
  txt(ctx, '도감', 36, 24, { size: 20, color: '#f0d890' });
  const [found, all] = codexCount();
  txt(ctx, `수집률 ${found}/${all} (${Math.floor(found / all * 100)}%)`, 604, 28, { size: 12, align: 'right', color: '#7cc4ff' });

  CODEX_TABS.forEach((name, t) => {
    const es = codexEntries(t), n = es.filter(e => CODEX[CODEX_CAT[t]][e.key]).length;
    if (button(36 + t * 150, 58, 140, 26, `${name} ${n}/${es.length}`, { hot: Title.tab === t, color: Title.tab === t ? '#5a6a8c' : '#4a3628' })) { Title.tab = t; Title.csel = null; }
  });

  const cat = CODEX_CAT[Title.tab], es = codexEntries(Title.tab);
  let show = Title.csel;
  es.forEach((e, i) => {
    const cs = es.length > 20 ? 34 : 50, per = es.length > 20 ? 14 : 10, gap = cs + 7, x = 36 + (i % per) * gap, y = 98 + Math.floor(i / per) * gap;
    const has = !!CODEX[cat][e.key], hover = inRect(x, y, cs, cs);
    ctx.fillStyle = PAL.K; ctx.fillRect(x - 2, y - 2, cs + 4, cs + 4);
    ctx.fillStyle = Title.csel === i ? '#5e4632' : hover ? '#3a2a22' : '#1a1311';
    ctx.fillRect(x, y, cs, cs);
    if (has) { ctx.strokeStyle = e.boss ? '#ff5050' : '#7a6a9a'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, cs - 2, cs - 2); }
    const img = has ? e.img : silhouette(e.img);
    const [iw, ih] = artSize(img), fit = Math.min(1, (cs - 4) / Math.max(iw, ih));
    drawArt(img, x + (cs - iw * fit) / 2, y + (cs - ih * fit) / 2, fit);
    if (!has) txt(ctx, '?', x + cs / 2, y + cs / 2, { size: 20, align: 'center', base: 'middle', color: '#d8ccb8' });
    if (Title.csel === i) { ctx.strokeStyle = '#f0d890'; ctx.lineWidth = 2; ctx.strokeRect(x - 1, y - 1, cs + 2, cs + 2); }
    if (hover) { show = i; if (Input.mouse.clicked) { Input.mouse.clicked = false; Title.csel = i; SFX.play('click'); } }
  });

  // 상세
  const px = 36, py = 236, pw = 568, ph = 176;
  panel(px, py, pw, ph, '#2a1f1a');
  const e = show !== null ? es[show] : null;
  if (!e) {
    txt(ctx, '항목에 마우스를 올리거나 클릭하면 설명이 표시됩니다.', px + pw / 2, py + ph / 2 - 6, { size: 12, align: 'center', color: '#95877a' });
  } else {
    const has = !!CODEX[cat][e.key];
    ctx.fillStyle = '#1a1311'; ctx.fillRect(px + 12, py + 12, 104, 104);
    const img = has ? e.img : silhouette(e.img);
    const [iw, ih] = artSize(img), sc = Math.max(1, Math.floor(Math.min(96 / iw, 96 / ih)));
    drawArt(img, px + 64 - iw * sc / 2, py + 64 - ih * sc / 2, sc);
    if (!has) txt(ctx, '?', px + 64, py + 64, { size: 40, align: 'center', base: 'middle', color: '#d8ccb8', od: 2 });
    const tx = px + 132;
    if (has) {
      txt(ctx, e.name, tx, py + 14, { size: 16, color: e.boss ? '#ff7070' : '#f0d890' });
      let yy = py + 40;
      if (Title.tab === 0) {
        const it = createItem(e.key, 0);
        txt(ctx, `${SLOT_NAME[it.slot]}${it.slot === 'use' ? '' : ' · 일반 등급 기준'}`, tx, py + 34, { size: 10, color: '#b8a894' });
        yy = py + 52;
        itemLines(it).forEach(([k, v], i) => {
          const cx = tx + (i % 2) * 210, cy = yy + Math.floor(i / 2) * 15;
          txt(ctx, k, cx, cy, { size: 11, color: '#b8a894' }); txt(ctx, v, cx + 72, cy, { size: 11 });
        });
        yy += Math.ceil(itemLines(it).length / 2) * 15 + 8;
      } else if (Title.tab === 1) {
        const d = ENEMY_DEFS[e.key];
        txt(ctx, `${d.boss ? '보스 · ' : ''}체력 ${Math.round(d.hp * DIFF.enemyHp)}   공격력 ${Math.round(d.dmg * DIFF.enemyDmg)}   이동속도 ${d.speed}`, tx, py + 40, { size: 11, color: '#d8ccb8' });
        yy = py + 62;
      } else yy = py + 44;
      for (const s of wrapText(ctx, e.desc || '', pw - 150, 12)) { txt(ctx, s, tx, yy, { size: 12, color: '#e8ecf2' }); yy += 17; }
    } else {
      txt(ctx, '???', tx, py + 14, { size: 16, color: '#95877a' });
      txt(ctx, '아직 발견하지 못했습니다.', tx, py + 44, { size: 12, color: '#b8a894' });
      const hint = ['게임 중에 획득하면 등록됩니다.', '처치하면 등록됩니다.', '줍거나 부수거나 상호작용하면 등록됩니다.'][Title.tab];
      txt(ctx, hint, tx, py + 64, { size: 11, color: '#95877a' });
    }
  }
  txt(ctx, '← → 탭 전환', 36, 432, { size: 10, color: '#95877a' });
  if (button(VIEW_W / 2 - 80, 424, 160, 28, '돌아가기 (ESC)')) Title.codex = false;
}
// 도감 [찾은 수, 전체 수]
function codexCount() {
  let found = 0, all = 0;
  CODEX_TABS.forEach((_, t) => codexEntries(t).forEach(e => { all++; if (CODEX[CODEX_CAT[t]][e.key]) found++; }));
  return [found, all];
}
function drawTitleBg() {
  if (!Title.bg) { const w = MAP_W, h = MAP_H; MAP_W = 50; MAP_H = 38; Title.bg = renderTiles(generateMap(), THEMES.forest, 777); Title.bgW = MAP_W * TILE; Title.bgH = MAP_H * TILE; MAP_W = w; MAP_H = h; }
  const range = Title.bgW - VIEW_W, ph = (UI.t * 18) % (range * 2);
  const cx = Math.round(ph < range ? ph : range * 2 - ph), cy = Math.round((Title.bgH - VIEW_H) / 2);
  ctx.save(); ctx.translate(-cx, -cy);
  drawTileLayer(ctx, Title.bg, cx, cy);
  drawTorches(Title.bg.torches, cx, cy, UI.t);
  for (const o of visibleObstacles(Title.bg, cx, cy)) drawObstacle(o);
  ctx.restore();
  drawFog(THEMES.forest, cx, UI.t);
  drawDarkness(0.78, [[cx + VIEW_W / 2, cy + 230, 330, 0.45]], Title.bg.torches, cx, cy, UI.t);
  ctx.drawImage(VIGNETTE, 0, 0);
}
function drawLogo(y) {
  const t = UI.t;
  txt(ctx, 'PIXEL RAIDERS', VIEW_W / 2, y + 4, { size: 54, align: 'center', color: '#4e3a2c', od: 4 });
  txt(ctx, 'PIXEL RAIDERS', VIEW_W / 2, y + Math.sin(t * 2) * 2, { size: 54, align: 'center', color: '#e8ecf2', od: 4 });
}
// 승리 화면: 등장인물이 줄지어 뜀
const PARADE_GAP = 62;
function drawParade(y, scale, jump) {
  const keys = ['knight', 'goblin', 'archer', 'player', 'king', 'villager', 'cultist', 'demon', 'wizard'];
  const gap = PARADE_GAP, x0 = VIEW_W / 2 - (keys.length - 1) * gap / 2;
  keys.forEach((k, i) => {
    const s = getChar(k, scale), fi = Math.floor(UI.t * 6 + i) % 4;
    const jy = jump ? -Math.abs(Math.sin(UI.t * 5 + i)) * 14 : 0;
    const img = s.down[fi];
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x0 + i * gap, y + 2, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
    drawArt(img, snap(x0 + i * gap - s.w / 2), snap(y + 3 - s.h + jy - fi % 2));
  });
}
// 타이틀 주인공 일러스트(PixelLab으로 만든 그림, 256×256): 뒤 빛 + 숨쉬기 + 반짝임
const HERO_IMG = new Image(); HERO_IMG.src = 'assets/hero.png';
function drawHero(x, y) {
  const t = UI.t, cx = x + 128, cy = y + 140;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 150);
  g.addColorStop(0, 'rgba(255,220,140,0.32)'); g.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = g; ctx.fillRect(cx - 150, cy - 150, 300, 300);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(cx, y + 250, 70, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (HERO_IMG.complete && HERO_IMG.naturalWidth) ctx.drawImage(HERO_IMG, x, Math.round(y + Math.sin(t * 1.6) * 2));
  for (let i = 0; i < 5; i++) {   // 반짝이는 빛 알갱이
    const k = (t * 0.35 + i / 5) % 1, px = cx - 90 + ((i * 53) % 180);
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8; ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(Math.round(px), Math.round(cy + 90 - k * 200), 2, 2);
  }
  ctx.globalAlpha = 1;
}
function updateTitle() {
  if (Net.playing) returnToRoom();
  if (loginGate()) {
    Online.open = Profile.open = false;
    if (kp('Escape', 'Backspace') && Title.offlineSeen && Net.state === 'offline') playOffline();
    return;
  }
  if (Title.modeSel) { updateModeSel(); return; }
  if (Title.codex) { updateCodex(); return; }
  if (Online.ranking) { if (kp('Escape', 'Backspace')) closeRanking(); return; }
  if (Online.open) { updateOnline(); return; }
  if (Title.howto) { if (kp('Escape', 'Enter', 'KeyZ', 'Space')) Title.howto = false; return; }
  if (Title.keys) { updateKeySettings(); return; }
  if (settingsOpen()) { updateSettings(); return; }
  if (Profile.open) { updateProfile(); return; }
  const n = titleItems().length;
  if (kp(...KEYS.up)) { Title.sel = (Title.sel + n - 1) % n; SFX.play('click'); }
  if (kp(...KEYS.down)) { Title.sel = (Title.sel + 1) % n; SFX.play('click'); }
  if (kp('Enter', 'KeyZ', 'Space', 'NumpadEnter')) titleAction(Title.sel);
  if (kp('KeyM')) SFX.muted = !SFX.muted;
  if (kp('KeyL')) setLang(I18N.lang === 'ko' ? 'en' : 'ko');
}
function drawTitle() {
  if (loginGate()) {
    placeTextInput(Net.state === 'online' ? 'nick' : null);
    if (Net.state === 'online') drawNickname(); else drawLogin();
    return;
  }
  if (!Online.open) placeTextInput(null);
  if (Title.howto) { drawHowto(); return; }
  if (Title.keys) { drawKeySettings(); return; }
  if (settingsOpen()) { drawSettings(); return; }
  if (Profile.open) { drawProfile(); return; }
  if (Title.codex) { drawCodex(); return; }
  if (Online.ranking) { drawRanking(); return; }
  if (Online.open) { drawOnline(); return; }
  if (Title.modeSel) { drawModeSel(); return; }
  drawLogo(40);
  drawHero(36, 128);
  const items = titleItems();
  items.forEach((s, i) => {
    const y = 214 + i * 34, w = 220, x = 372;
    if (inRect(x, y, w, 26)) Title.sel = i;
    if (button(x, y, w, 28, s, { hot: Title.sel === i, color: i === 0 ? '#2e6a64' : '#5a4232', size: 14 })) titleAction(i);
    if (Title.sel === i) txt(ctx, '▶', x - 18 + Math.sin(UI.t * 8) * 3, y + 5, { size: 14, color: '#f0d890' });
  });
  endUi(); drawProfileBadge();   // 프로필 칸은 화면 오른쪽 위 끝
}
// 조작 방법: 키보드 그림에 쓰는 키를 색으로 칠하고 아래에 색별 설명. 바꾼 키(설정 > 키 설정)도 그대로 보임
const KEYBOARD_ROWS = [
  [['Escape', 1.5], ...'1234567890'.split('').map(d => ['Digit' + d, 1])],
  [['Tab', 1.5], ...'QWERTYUIOP'.split('').map(c => ['Key' + c, 1])],
  [[null, 1.8], ...'ASDFGHJKL'.split('').map(c => ['Key' + c, 1])],
  [['ShiftLeft', 2.3], ...'ZXCVBNM'.split('').map(c => ['Key' + c, 1]), ['ShiftRight', 2]],
  [[null, 3.5], ['Space', 6]],
];
function howtoGroups() {
  return [
    ['이동', '#4a8ad8', ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']],
    ['공격 (길게 누르면 강공격)', '#d8504a', KEYS.attack],
    ['대쉬 (짧은 무적)', '#3ab8c8', KEYS.dash],
    ['무기 교체', '#8a6ad8', KEYS.swap],
    ['스킬 1 · 2 (근접 무기)', '#d8b040', [...KEYS.skill1, ...KEYS.skill2]],
    ['필살기 (쓰는 동안 무적)', '#ff9a3c', KEYS.ult],
    ['물약', '#4ab85a', KEYS.potion],
    ['용병 지시', '#2a9a8a', KEYS.hold],
    ['상점 열기', '#b8885a', KEYS.talk],
    ['인벤토리', '#9a9aa8', KEYS.inv],
    ['스킬 창', '#c87ab8', KEYS.skillWin],
    ['유닛 (생존·협동)', '#7a9ab8', ['KeyU']],
    ['일시정지', '#6a6a7a', KEYS.pause],
    ['사운드 켜기/끄기', '#6a8a5a', ['KeyM']],
    ['가방 칸 장착·사용', '#8a7a5a', '1234567890'.split('').map(d => 'Digit' + d)],
  ];
}
function drawKeyCap(code, x, y, w, h, color) {
  ctx.fillStyle = '#120c0a'; ctx.fillRect(x, y + 2, w, h);
  ctx.fillStyle = color || '#3a2b22'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y, w, 2);
  txt(ctx, keyLabel(code), x + w / 2, y + h / 2 - 6, { size: 10, align: 'center', color: color ? '#ffffff' : '#8a7a6a' });
}
function drawHowto() {
  panel(40, 24, VIEW_W - 80, VIEW_H - 48, 'rgba(32,23,18,0.96)');
  txt(ctx, '조작 방법', VIEW_W / 2, 34, { size: 20, align: 'center', color: '#f0d890' });
  const groups = howtoGroups(), colorOf = {};
  for (const [, c, codes] of groups) for (const k of codes) colorOf[k] ??= c;
  const u = 27, kh = 24, gap = 3, rowsW = 13 * u, arrowsW = 3 * u, x0 = Math.round((VIEW_W - rowsW - 24 - arrowsW) / 2), y0 = 66;
  KEYBOARD_ROWS.forEach((row, r) => {
    let x = x0;
    for (const [code, wu] of row) {
      const w = Math.round(wu * u) - gap;
      if (code) drawKeyCap(code, x, y0 + r * (kh + gap + 2), w, kh, colorOf[code]);
      x += w + gap;
    }
  });
  const ax = x0 + rowsW + 24, ay = y0 + 3 * (kh + gap + 2);   // 방향키
  drawKeyCap('ArrowUp', ax + u, ay, u - gap, kh, colorOf.ArrowUp);
  ['ArrowLeft', 'ArrowDown', 'ArrowRight'].forEach((c, i) => drawKeyCap(c, ax + i * u, ay + kh + gap + 2, u - gap, kh, colorOf[c]));
  // 설명: 2열(색 · 키 · 이름). 키 칸 너비를 고정해 이름이 옆 열과 겹치지 않게
  const ly = y0 + 5 * (kh + gap + 2) + 8, colW = (VIEW_W - 120) / 2, rows = Math.ceil(groups.length / 2);
  groups.forEach(([name, c, codes], i) => {
    const x = 60 + Math.floor(i / rows) * colW, y = ly + (i % rows) * 16;
    ctx.fillStyle = c; ctx.fillRect(x, y + 2, 10, 10);
    const keys = codes.length > 4 ? keyLabel(codes[0]) + '~' + keyLabel(codes[codes.length - 1]) : [...new Set(codes.map(keyLabel))].join(' ');
    txt(ctx, keys, x + 15, y, { size: 10, color: '#f0d890' });
    txt(ctx, T(name), x + 92, y, { size: 10, color: '#e8dcc8' });
  });
  const tips = [
    '· 미션(주 목표)을 모두 완료하면 시작 지점의 출구 포탈이 열립니다.',
    '· 보너스 미션 / 보물상자 / 적 처치로 골드와 장비를 얻을 수 있습니다.',
    '· 스테이지 클리어 후 상점에서 장비를 구매·판매하세요.',
    '· 빨간 통은 폭발합니다! 근접 무기는 적 탄환을 튕겨냅니다.',
  ];
  tips.forEach((s, i) => txt(ctx, s, 60, ly + rows * 16 + 6 + i * 14, { size: 10, color: '#b8a894' }));
  if (button(VIEW_W / 2 - 80, VIEW_H - 58, 160, 26, '돌아가기')) Title.howto = false;
}

// 키 설정: 줄을 누른 뒤 바꿀 키를 누름(ESC 취소)
function keySettingRows() { return Object.keys(KEY_BINDS); }
function updateKeySettings() {
  if (UI.keyWait) {
    if (kp('Escape')) { UI.keyWait = null; UI.keyMsg = ''; return; }
    const code = Object.keys(Input.pressed).find(c => Input.pressed[c]);
    if (!code) return;
    const err = setKeyBind(UI.keyWait, code);
    UI.keyMsg = err ? T(err) : T('{0}: {1} 키로 바꿨습니다', T(KEY_BINDS[UI.keyWait][0]), keyLabel(code));
    SFX.play(err ? 'error' : 'click');
    if (!err) UI.keyWait = null;
    return;
  }
  const n = keySettingRows().length + 2;
  if (kp(...KEYS.up)) { UI.keySel = (UI.keySel + n - 1) % n; SFX.play('click'); }
  if (kp(...KEYS.down)) { UI.keySel = (UI.keySel + 1) % n; SFX.play('click'); }
  if (kp('Enter', 'NumpadEnter')) keySettingAction(UI.keySel);
  if (kp('Escape')) Title.keys = false;
}
function keySettingAction(i) {
  const rows = keySettingRows();
  SFX.play('click');
  if (i < rows.length) { UI.keyWait = rows[i]; UI.keyMsg = ''; }
  else if (i === rows.length) { resetKeyBinds(); UI.keyMsg = T('기본 키로 되돌렸습니다'); }
  else Title.keys = false;
}
function drawKeySettings() {
  const rows = keySettingRows(), w = 300, x = (VIEW_W - w) / 2, y0 = 120;
  overlay(0.55);
  panel(x - 20, y0 - 50, w + 40, (rows.length + 2) * 34 + 96, '#211815');
  txt(ctx, '키 설정', VIEW_W / 2, y0 - 38, { size: 20, align: 'center', color: '#f0d890' });
  txt(ctx, '줄을 누른 뒤 쓸 키(영문자)를 누르세요', VIEW_W / 2, y0 - 14, { size: 10, align: 'center', color: '#b8a894' });
  rows.forEach((k, i) => {
    const y = y0 + i * 34, wait = UI.keyWait === k;
    if (inRect(x, y, w, 28)) UI.keySel = i;
    const label = `${T(KEY_BINDS[k][0])}:  ${wait ? T('키를 누르세요 (ESC 취소)') : keyLabel(KEYS[k][0])}`;
    if (button(x, y, w, 28, label, { hot: UI.keySel === i || wait, color: wait ? '#7a5a22' : '#5a4232', size: 12 })) keySettingAction(i);
  });
  const by = y0 + rows.length * 34;
  if (inRect(x, by, w, 28)) UI.keySel = rows.length;
  if (button(x, by, w, 28, '기본값으로 되돌리기', { hot: UI.keySel === rows.length, size: 12 })) keySettingAction(rows.length);
  if (inRect(x, by + 34, w, 28)) UI.keySel = rows.length + 1;
  if (button(x, by + 34, w, 28, '돌아가기', { hot: UI.keySel === rows.length + 1, color: '#7a2a3a', size: 12 })) keySettingAction(rows.length + 1);
  if (UI.keyMsg) txt(ctx, UI.keyMsg, VIEW_W / 2, by + 74, { size: 11, align: 'center', color: '#ffe496' });
}

// ---------------- 화면: 인트로 / 일시정지 / 게임오버 / 클리어 / 엔딩 ----------------
function drawIntro() {
  if (G.mode !== 'stage') { drawModeIntro(); return; }
  const a = Math.min(1, G.introT * 3);
  ctx.globalAlpha = a;
  overlay(0.6);
  txt(ctx, `STAGE ${G.idx + 1}`, VIEW_W / 2, 100, { size: 40, align: 'center', color: '#f0d890', od: 3 });
  txt(ctx, G.def.name, VIEW_W / 2, 152, { size: 20, align: 'center', color: '#7cc4ff', od: 2 });
  panel(150, 196, 340, 30 + G.missions.length * 20, 'rgba(36,26,20,0.95)');
  txt(ctx, '작전 목표', VIEW_W / 2, 204, { size: 12, align: 'center', color: '#f0d890' });
  G.missions.forEach((m, i) => {
    const col = m.main ? '#ffffff' : '#f0d890';
    txt(ctx, `${m.main ? '◆ 주 목표' : '★ 보너스'}  ${m.text} (${m.count})`, 168, 226 + i * 20, { size: 12, color: col });
    txt(ctx, `+${m.reward.gold}G${m.reward.item ? ' +장비' : ''}`, 474, 226 + i * 20, { size: 11, align: 'right', color: '#b8a894' });
  });
  if (Math.floor(UI.t * 2) % 2) txt(ctx, 'Z / ENTER 를 눌러 시작', VIEW_W / 2, 380, { size: 14, align: 'center' });
  ctx.globalAlpha = 1;
}
function drawPause() {
  if (settingsOpen()) { drawSettings(); return; }
  if (UI.leaveAsk) { drawLeaveAsk(); return; }   // 확인 창만(뒤 메뉴 버튼은 눌리지 않게)
  overlay(0.6);
  panel(VIEW_W / 2 - 160, 130, 320, 206, '#211815');   // 제목('Menu (game keeps running)')이 들어가는 폭
  txt(ctx, G.raid ? '메뉴 (게임은 계속됩니다)' : '일시정지', VIEW_W / 2, 146, { size: 20, align: 'center', color: '#f0d890' });
  if (button(VIEW_W / 2 - 90, 186, 180, 30, '계속하기')) STATE = 'play';
  if (!G.raid && button(VIEW_W / 2 - 90, 226, 180, 30, '인벤토리')) { STATE = 'inventory'; UI.sel = null; }
  if (button(VIEW_W / 2 - 90, 266, 180, 30, '설정')) openSettings();
  if (G.raid) { if (button(VIEW_W / 2 - 90, 304, 180, 24, '게임 나가기', { color: '#7a2a3a' })) UI.leaveAsk = true; }
  else if (button(VIEW_W / 2 - 90, 304, 180, 24, '타이틀로', { color: '#7a2a3a' })) STATE = 'title';
}
// 온라인 게임 나가기 확인(나가면 대기방으로 — 판은 남은 사람끼리 계속됨)
function drawLeaveAsk() {
  overlay(0.5);
  panel(VIEW_W / 2 - 130, 180, 260, 120, '#211815');
  txt(ctx, '정말로 나가시겠습니까?', VIEW_W / 2, 200, { size: 15, align: 'center', color: '#f0d890' });
  if (button(VIEW_W / 2 - 116, 250, 110, 30, '나가기', { color: '#7a2a3a' })) { UI.leaveAsk = false; STATE = 'title'; }
  if (button(VIEW_W / 2 + 6, 250, 110, 30, '취소')) UI.leaveAsk = false;
}
function retryStage() { restorePlayer(SNAPSHOT.data); startStage(SNAPSHOT.idx); }
function drawGameOver() {
  if (G.mode !== 'stage') { drawModeGameOver(); return; }
  overlay(0.65, '40,0,10');
  txt(ctx, 'GAME OVER', VIEW_W / 2, 120, { size: 48, align: 'center', color: '#e8403c', od: 3 });
  txt(ctx, `STAGE ${G.idx + 1} - ${G.def.name}`, VIEW_W / 2, 186, { size: 14, align: 'center', color: '#d8ccb8' });
  txt(ctx, `처치 ${G.kills}`, VIEW_W / 2, 210, { size: 12, align: 'center', color: '#b8a894' });
  if (button(VIEW_W / 2 - 110, 260, 220, 32, '다시 도전 (ENTER)', { color: '#2e6a64' })) retryStage();
  if (button(VIEW_W / 2 - 110, 304, 220, 28, '타이틀로', { color: '#7a2a3a' })) STATE = 'title';
  txt(ctx, '스테이지 시작 시점의 장비와 골드로 다시 시작합니다', VIEW_W / 2, 350, { size: 10, align: 'center', color: '#b8a894' });
}
function goNextFromClear() {
  if (G.idx >= STAGES.length - 1) { STATE = 'victory'; SFX.play('portal'); return; }
  UI.shop = makeShop(G.idx + 1); UI.shopFrom = 'stage'; UI.sel = null; UI.msg = null; STATE = 'shop';
}
// 협동 상점(웨이브 사이): 웨이브마다 새로 채운 물건
function openShop(from) {
  if (!G.cp.shop) G.cp.shop = makeShop(G.idx + 1);
  UI.shop = G.cp.shop; UI.shopFrom = from; UI.sel = null; UI.msg = null; STATE = 'shop'; SFX.play('click');
}
function drawClear() {
  overlay(0.7);
  panel(110, 50, 420, 380, '#211815');
  txt(ctx, 'STAGE CLEAR!', VIEW_W / 2, 66, { size: 32, align: 'center', color: '#f0d890', od: 3 });
  txt(ctx, G.def.name, VIEW_W / 2, 108, { size: 14, align: 'center', color: '#7cc4ff' });
  G.missions.forEach((m, i) => {
    const y = 144 + i * 24;
    ctx.fillStyle = PAL.K; ctx.fillRect(134, y, 12, 12);
    ctx.fillStyle = m.done ? '#62dc62' : '#5a2030'; ctx.fillRect(136, y + 2, 8, 8);
    txt(ctx, (m.main ? '' : '[보너스] ') + m.text, 156, y - 1, { size: 12, color: m.done ? '#ffffff' : '#95877a' });
    txt(ctx, m.done ? `+${m.reward.gold}G` : '실패', 506, y - 1, { size: 12, align: 'right', color: m.done ? '#f0d890' : '#a05050' });
  });
  const y = 150 + G.missions.length * 24 + 10;
  ctx.fillStyle = '#5a4232'; ctx.fillRect(134, y, 372, 2);
  txt(ctx, '처치한 적', 134, y + 12, { size: 13, color: '#d8ccb8' });
  txt(ctx, String(G.summary.kills), 506, y + 12, { size: 13, align: 'right' });
  txt(ctx, '획득 골드', 134, y + 36, { size: 13, color: '#d8ccb8' });
  txt(ctx, `+${G.summary.gold} G`, 506, y + 36, { size: 13, align: 'right', color: '#f0d890' });
  txt(ctx, '보유 골드', 134, y + 60, { size: 13, color: '#d8ccb8' });
  txt(ctx, `${PLAYER.gold} G`, 506, y + 60, { size: 13, align: 'right', color: '#f0d890' });
  const last = G.idx >= STAGES.length - 1;
  if (button(VIEW_W / 2 - 110, 380, 220, 34, last ? '엔딩 보기 ▶' : '상점으로 ▶ (ENTER)', { color: '#2e6a64', size: 13 })) goNextFromClear();
}
function drawVictory() {
  overlay(0.3, '60,40,0');
  const coop = G && G.mode === 'coop', surv = G && G.mode === 'survival';
  txt(ctx, coop ? 'DEFENSE COMPLETE' : surv ? 'SURVIVED!' : 'MISSION COMPLETE', VIEW_W / 2, 50, { size: 40, align: 'center', color: '#f0d890', od: 3 });
  const msg = coop ? T('동료들과 함께 {0} 웨이브 동안 수호석을 지켜냈습니다!', COOP.maxWave)
    : surv ? (G.sv.won === 'boss' ? `최종 보스를 쓰러뜨리고 ${G.sv.day}일차에 살아남았습니다!` : `구출 지점에 도착해 ${G.sv.day}일차에 구조되었습니다!`)
    : '심연의 마왕을 쓰러뜨리고 왕국에 평화가 찾아왔습니다!';
  txt(ctx, msg, VIEW_W / 2, 108, { size: 14, align: 'center', color: '#ffffff' });
  if (surv) txt(ctx, `함께한 동료 ${followerCount()}명`, VIEW_W / 2, 130, { size: 12, align: 'center', color: '#62dc62' });
  drawParade(250, 2, true);
  if (Math.random() < 0.3) {
    const x = rand(40, VIEW_W - 40), y = rand(140, 200);
    for (let i = 0; i < 1; i++) { ctx.fillStyle = pick(['#f0d890', '#f0549a', '#7cc4ff', '#62dc62']); ctx.fillRect(x, y, 4, 4); }
  }
  panel(170, 280, 300, 92, 'rgba(36,26,20,0.95)');
  txt(ctx, `총 처치 수`, 190, 294, { size: 13, color: '#d8ccb8' });
  txt(ctx, String(PLAYER.totalKills), 450, 294, { size: 13, align: 'right' });
  txt(ctx, `총 획득 골드`, 190, 318, { size: 13, color: '#d8ccb8' });
  txt(ctx, `${PLAYER.totalGold} G`, 450, 318, { size: 13, align: 'right', color: '#f0d890' });
  const wi = PLAYER.equip.weapon;
  txt(ctx, `최종 무기`, 190, 342, { size: 13, color: '#d8ccb8' });
  txt(ctx, wi ? wi.name : '맨손', 450, 342, { size: 13, align: 'right', color: wi ? RARITY_COLOR[wi.rarity] : '#fff' });
  if (button(VIEW_W / 2 - 100, 400, 200, 32, '타이틀로 (ENTER)')) STATE = 'title';
  txt(ctx, 'THANK YOU FOR PLAYING!', VIEW_W / 2, 448, { size: 12, align: 'center', color: '#d8ccb8' });
}

// ---------------- 메인 루프 ----------------
function update(dt) {
  UI.t += dt;
  if (UI.msg) { UI.msg.t -= dt; if (UI.msg.t <= 0) UI.msg = null; }
  updateGameChat();
  tryAutoLogin();
  if (STATE !== 'pause') UI.leaveAsk = false;   // 확인 창은 메뉴 안에서만(판이 끝나 화면이 바뀌면 닫힘)
  if (kp('KeyM') && STATE !== 'title') SFX.muted = !SFX.muted;
  if (STATE === 'augment' || (STATE === 'units' && UI.unitsFrom === 'augment')) tickAugment(dt);
  if (STATE === 'raidwait' || (G && G.raid && (STATE === 'play' || STATE === 'pause'))) updateRaid(dt);
  switch (STATE) {
    case 'title': updateTitle(); break;
    case 'intro':
      G.introT += dt;
      if ((kp(...KEYS.ok) && G.introT > 0.4) || G.introT > 6) { STATE = 'play'; Input.pressed = {}; }
      break;
    case 'play':
      if (kp(...KEYS.pause)) STATE = 'pause';
      else if (G.raid) break;
      else if (kp(...KEYS.inv)) { STATE = 'inventory'; UI.sel = null; }
      else if (kp(...KEYS.skillWin) && hasSkills(PLAYER)) openSkillWindow();
      else if (kp('KeyU') && G.mode !== 'stage') openUnits('play');
      else { const fdt = feelDt(dt); if (fdt > 0) updateGame(fdt); }   // 처치 순간 화면 멈춤·느린 화면(스토리)
      break;
    case 'inventory': if (kp(...KEYS.inv, 'Escape')) STATE = 'play'; break;
    case 'skills': if (kp(...KEYS.skillWin, 'Escape')) closeSkillWindow(); break;
    case 'pause':
      if (settingsOpen()) updateSettings();
      else if (UI.leaveAsk) { if (kp(...KEYS.pause)) UI.leaveAsk = false; }   // 확인 창은 ESC로 취소(메뉴는 그대로)
      else if (kp(...KEYS.pause)) STATE = 'play';
      break;
    case 'gameover': if (kp('Enter', 'NumpadEnter')) restartMode(); break;
    case 'augment': if (kp('Enter', 'NumpadEnter')) nextWave(); else if (kp('KeyU')) openUnits('augment'); break;
    case 'units': if (kp('KeyU', 'Escape')) STATE = UI.unitsFrom; break;
    case 'stall': if (kp(...KEYS.talk, 'Escape')) STATE = 'play'; break;
    case 'shop': if (UI.shopFrom === 'wave' && kp('Enter', 'NumpadEnter')) startNextWave(); break;
    case 'clear': if (kp('Enter', 'NumpadEnter')) goNextFromClear(); break;
    case 'victory': if (kp('Enter', 'NumpadEnter')) STATE = 'title'; break;
  }
}
// 메뉴 화면은 넓은 화면에서도 가운데 640(UI_W) 틀 안에 그림: 그동안 VIEW_W = 640, 마우스도 틀 기준
const UiFrame = { on: false, ox: 0, w: 0 };
function beginUi() {
  if (UiFrame.on) return;
  Object.assign(UiFrame, { on: true, ox: (VIEW_W - UI_W) / 2, w: VIEW_W });
  VIEW_W = UI_W; ctx.translate(UiFrame.ox, 0); Input.mouse.x -= UiFrame.ox;
}
function endUi() {
  if (!UiFrame.on) return;
  VIEW_W = UiFrame.w; ctx.translate(-UiFrame.ox, 0); Input.mouse.x += UiFrame.ox;
  Object.assign(UiFrame, { on: false, ox: 0 });
}
function draw() {
  gfxReset();
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (GFX.on) ctx.clearRect(0, 0, VIEW_W, VIEW_H); else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
  UI.tip = null;
  const world = (hud) => { drawWorld(); if (hud) drawHUD(); beginUi(); };
  switch (STATE) {
    case 'title': drawTitleBg(); beginUi(); drawTitle(); break;
    case 'intro': world(true); drawIntro(); break;
    case 'play': drawWorld(); drawUltCut(); drawHUD(); drawHitChain(); if (G.raid) { drawRaidNotice(); drawGameChat(); } break;
    case 'inventory': world(false); drawInventory(); break;
    case 'skills': world(false); drawSkillWindow(); break;
    case 'pause': world(true); drawPause(); break;
    case 'raidwait': overlay(1); txt(ctx, '맵을 받는 중...', VIEW_W / 2, VIEW_H / 2 - 8, { size: 14, align: 'center', color: '#d8ccb8' }); break;
    case 'gameover': world(false); drawGameOver(); break;
    case 'clear': world(false); drawClear(); break;
    case 'shop': drawShopBg(); beginUi(); drawShop(); break;
    case 'augment': world(true); drawAugment(); break;
    case 'units': world(false); drawUnits(); break;
    case 'stall': world(false); drawStallShop(); break;
    case 'victory': drawTitleBg(); beginUi(); drawVictory(); break;
  }
  endGoogleFrame();
  drawTooltip();
  endUi();
}
let lastT = performance.now();
function frame(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  try {
    updateTouch();
    update(dt);
    draw();
    gfxRender(now);
    drawTouch();
  } catch (err) { endUi(); console.error(err); }
  Input.pressed = {};
  Input.mouse.clicked = false; Input.mouse.rclicked = false;
  requestAnimationFrame(frame);
}
window.addEventListener('load', async () => { await loadSprites(); lastT = performance.now(); requestAnimationFrame(frame); });
