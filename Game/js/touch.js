'use strict';
// ============================================================
//  모바일 터치: 터치를 키보드·마우스 입력(Input)으로 바꿔 넣음. PC는 영향 없음
// ============================================================
const TouchIn = {
  on: matchMedia('(pointer: coarse)').matches,
  ptrs: new Map(),   // 손가락 id → { kind: 'stick'|'btn'|'ui', ... }
  stick: null,       // 그리기용 조이스틱 { ox, oy, x, y }
  release: 0,        // 손을 뗀 뒤 클릭을 처리하고 마우스 위치를 치울 프레임 수(툴팁이 남지 않게)
};
const STICK_R = 40, LONG_PRESS = 0.4;
const DIR_CODES = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'];
// 게임 중 버튼: 원(x, y, r) + 보낼 키 코드. show가 있으면 그때만
const TOUCH_BTNS = [
  { id: 'attack', x: 580, y: 318, r: 34, code: 'KeyJ', label: '공격' },
  { id: 'dash', x: 512, y: 344, r: 22, code: 'KeyK', label: '대쉬' },
  { id: 'swap', x: 518, y: 280, r: 18, code: 'KeyL', label: '교체' },
  { id: 'potion', x: 456, y: 352, r: 18, get code() { return KEYS.potion[0]; }, label: '물약' },
  { id: 'talk', x: 512, y: 218, r: 20, code: 'KeyE', label: '상점', show: () => typeof nearStall === 'function' && !!nearStall() },
  { id: 'menu', x: 236, y: 18, r: 14, code: 'KeyP', label: '≡' },
  { id: 'inv', x: 272, y: 18, r: 14, code: 'KeyI', label: '가방', show: () => !G.raid },
  { id: 'units', x: 308, y: 18, r: 14, code: 'KeyU', label: '유닛', show: () => G.mode !== 'stage' && !G.raid },
  { id: 'hold', x: 344, y: 18, r: 14, get code() { return KEYS.hold[0]; }, label: '용병', show: () => G.mode !== 'stage' && !G.raid },
  { id: 'skillWin', x: 380, y: 18, r: 14, code: 'KeyO', label: '스킬', show: () => !G.raid && hasSkills(PLAYER) },
  // 스킬 칸 2개 + 필살기(공격 버튼 위). 이름 첫 글자 + 대기 시간
  ...SKILL_SLOT_KEYS.map((k, i) => ({ id: 'skill' + i, x: [600, 560][i], y: [258, 244][i], r: 17, get code() { return KEYS[k][0]; },
    skill: () => SKILL_BY_ID[skillBar()[i]], show: () => !G.raid && hasSkills(PLAYER) && !!SKILL_BY_ID[skillBar()[i]] })),
  { id: 'ult', x: 606, y: 214, r: 19, get code() { return KEYS.ult[0]; }, skill: () => jobOf(PLAYER).ultimate, show: () => !G.raid && hasSkills(PLAYER) },
];
const FULLSCREEN_BTN = { x: VIEW_W - 112, y: 54, w: 104, h: 22 };   // 프로필 칸(위 40px) 밑
// 오른쪽 버튼은 화면 오른쪽 끝 기준(가로가 바뀌면 같이 이동)
for (const b of TOUCH_BTNS) if (b.x > UI_W / 2) b.right = UI_W - b.x;   // 위쪽 작은 버튼(메뉴·가방 등)은 왼쪽 기준 그대로
const placeTouchBtns = () => { for (const b of TOUCH_BTNS) if (b.right !== undefined) b.x = VIEW_W - b.right; FULLSCREEN_BTN.x = VIEW_W - 112; };
placeTouchBtns(); VIEW_HOOKS.push(placeTouchBtns);
const BACK_BTN = { x: 6, y: 6, w: 58, h: 22 };

const touchPlaying = () => STATE === 'play' && G && G.dying <= 0;
const touchBtns = () => TOUCH_BTNS.filter(b => !b.show || b.show());
const titleSub = () => STATE === 'title' && (Title.howto || Title.keys || settingsOpen() || Profile.open || Title.codex || Title.modeSel || (typeof Online !== 'undefined' && Online.ranking));
const inBox = (x, y, b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
function toView(t) {
  const r = canvas.getBoundingClientRect();
  return { x: (t.clientX - r.left) * VIEW_W / r.width, y: (t.clientY - r.top) * VIEW_H / r.height };
}
function keyDown(code) { if (!Input.down[code]) Input.pressed[code] = true; Input.down[code] = true; }
// 조이스틱 방향 → 8방향 키(축마다 22.5° 넘으면 누름)
function setStickDir(dx, dy) {
  const d = Math.hypot(dx, dy), on = d > 8, cx = on ? dx / d : 0, cy = on ? dy / d : 0;
  Input.down.ArrowRight = cx > 0.38; Input.down.ArrowLeft = cx < -0.38;
  Input.down.ArrowDown = cy > 0.38; Input.down.ArrowUp = cy < -0.38;
}

function onTouchStart(e) {
  e.preventDefault(); TouchIn.on = true; SFX.init();
  for (const t of e.changedTouches) {
    const { x, y } = toView(t);
    if (STATE === 'title' && !titleSub() && inBox(x, y, FULLSCREEN_BTN)) { goFullscreen(); continue; }
    if (titleSub() && inBox(x, y, BACK_BTN)) { keyDown('Escape'); TouchIn.ptrs.set(t.identifier, { kind: 'btn', code: 'Escape' }); continue; }
    if (touchPlaying()) {
      const b = touchBtns().find(b => Math.hypot(x - b.x, y - b.y) < b.r + 6);
      if (b) { keyDown(b.code); TouchIn.ptrs.set(t.identifier, { kind: 'btn', code: b.code }); continue; }
      if (x < VIEW_W * 0.45 && !TouchIn.stick) {
        TouchIn.stick = { id: t.identifier, ox: x, oy: y, x, y };
        TouchIn.ptrs.set(t.identifier, { kind: 'stick' }); continue;
      }
    }
    Input.mouse.x = x; Input.mouse.y = y;   // 메뉴·상점: 짧게 = 클릭, 길게 = 우클릭
    TouchIn.ptrs.set(t.identifier, { kind: 'ui', t0: performance.now(), long: false });
  }
}
function onTouchMove(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const p = TouchIn.ptrs.get(t.identifier), { x, y } = toView(t);
    if (!p) continue;
    if (p.kind === 'stick') {
      const s = TouchIn.stick, dx = x - s.ox, dy = y - s.oy, d = Math.hypot(dx, dy);
      const k = d > STICK_R ? STICK_R / d : 1;
      s.x = s.ox + dx * k; s.y = s.oy + dy * k;
      setStickDir(dx, dy);
    } else if (p.kind === 'ui') { Input.mouse.x = x; Input.mouse.y = y; }
  }
}
function onTouchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const p = TouchIn.ptrs.get(t.identifier);
    TouchIn.ptrs.delete(t.identifier);
    if (!p) continue;
    if (p.kind === 'stick') { TouchIn.stick = null; setStickDir(0, 0); }
    else if (p.kind === 'btn') Input.down[p.code] = false;
    else { if (!p.long && e.type === 'touchend') Input.mouse.clicked = true; TouchIn.release = 2; }
  }
}
// 매 프레임: 길게 누르기 판정, 게임 밖으로 나가면 누른 키 풀기
function updateTouch() {
  if (!TouchIn.on) return;
  if (TouchIn.release && --TouchIn.release === 0 && ![...TouchIn.ptrs.values()].some(p => p.kind === 'ui')) { Input.mouse.x = -1; Input.mouse.y = -1; }
  const now = performance.now();
  for (const p of TouchIn.ptrs.values()) if (p.kind === 'ui' && !p.long && now - p.t0 > LONG_PRESS * 1000) { p.long = true; Input.mouse.rclicked = true; }
  if (!touchPlaying() && TouchIn.stick) { TouchIn.ptrs.delete(TouchIn.stick.id); TouchIn.stick = null; setStickDir(0, 0); }
}
function goFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

function drawTouch() {
  if (!TouchIn.on) return;
  if (window.innerHeight > window.innerWidth) {   // 세로 화면
    overlay(0.85);
    txt(ctx, '가로로 돌려 주세요', VIEW_W / 2, VIEW_H / 2 - 10, { size: 20, align: 'center', color: '#f0d890' });
    return;
  }
  if (STATE === 'title') {
    if (titleSub()) touchRect(BACK_BTN, '◀ 뒤로');
    else if (!document.fullscreenElement) touchRect(FULLSCREEN_BTN, '전체 화면');
    return;
  }
  if (!touchPlaying()) return;
  const s = TouchIn.stick;
  if (s) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(s.ox, s.oy, STICK_R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, Math.PI * 2); ctx.fill();
  } else txt(ctx, '왼쪽을 눌러 이동', 16, VIEW_H * 0.55, { size: 10, color: 'rgba(255,255,255,0.45)', outline: false });
  for (const b of touchBtns()) {
    const down = Input.down[b.code];
    ctx.fillStyle = down ? 'rgba(240,216,144,0.45)' : 'rgba(20,14,12,0.45)';
    ctx.strokeStyle = 'rgba(240,216,144,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const sk = b.skill && b.skill(), cd = sk ? skillCd(PLAYER, sk.id) : 0;
    if (cd > 0) {   // 스킬 대기 시간
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.moveTo(b.x, b.y);
      ctx.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cd / sk.cd); ctx.fill();
    }
    txt(ctx, sk ? sk.name.slice(0, 1) : b.label, b.x, b.y - (b.r > 16 ? 6 : 5), { size: b.r > 16 ? 11 : 9, align: 'center' });
  }
}
function touchRect(b, s) {
  ctx.fillStyle = 'rgba(20,14,12,0.7)'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = '#8a6a4c'; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h);
  txt(ctx, s, b.x + b.w / 2, b.y + 5, { size: 11, align: 'center' });
}

canvas.addEventListener('touchstart', onTouchStart, { passive: false });
canvas.addEventListener('touchmove', onTouchMove, { passive: false });
canvas.addEventListener('touchend', onTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
