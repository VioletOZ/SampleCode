'use strict';
// ============================================================
//  타격 이펙트 시트 재생(그림 출처: pixelfx, MIT — assets/fx/LICENSE-pixelfx.txt)
// ============================================================
// w·h = 한 칸, px·py = 발밑 기준점, cols = 시트 열 수, from·n = 재생할 칸, fps 30
const FX_SHEETS = {
  spark:   { file: 'hit-spark', w: 136, h: 80, px: 44, py: 64, cols: 4, from: 0, n: 14 },
  crit:    { file: 'crit-hit', w: 216, h: 136, px: 84, py: 106, cols: 5, from: 0, n: 16 },
  blunt:   { file: 'blunt-hit', w: 128, h: 88, px: 64, py: 72, cols: 5, from: 0, n: 14 },
  zap:     { file: 'zap-hit', w: 144, h: 112, px: 76, py: 56, cols: 5, from: 2, n: 14 },
  shatter: { file: 'ice-shatter', w: 224, h: 112, px: 68, py: 90, cols: 7, from: 20, n: 26 },
};
const FX_FPS = 30, FX_MAX = 24, FX_GAP = 0.08;   // 동시에 최대 24개, 같은 적은 0.08초에 1번
for (const s of Object.values(FX_SHEETS)) { s.img = new Image(); s.img.src = `assets/fx/${s.file}.png`; }
const HEAVY_WEAPONS = ['axe', 'greatsword'];

const OTHER_FX = { scale: 0.8, alpha: 0.7 };   // 다른 플레이어 타격은 작고 흐리게
function playFx(key, x, y, flip = false, other = false) {
  if (!G.fxs) G.fxs = [];
  if (G.fxs.length >= FX_MAX) G.fxs.shift();
  G.fxs.push({ s: FX_SHEETS[key], x, y, flip, other, t0: G.time });
}
// 내 공격이 맞았을 때: 번개 → 번쩍, 마무리 타 → 강타, 무거운 무기 → 둔탁, 그 밖 → 불꽃
function hitFx(e, kx, hit) {
  const other = !!hit.other;   // 온라인 방의 다른 참가자(설정으로 끔)
  if ((!hit.own && !other) || (other && !SETTINGS.otherFx) || G.time - (e.fxAt ?? -9) < FX_GAP) return;
  e.fxAt = G.time;
  if (hit.impact) { playSpell(hit.impact, e.x, e.y + 4, 80, { other }); return; }   // 스킬 탄이 맞은 자리(얼음 창 등)
  const key = hit.elem === 'shock' ? 'zap' : powerOf(hit.kind || 1) >= 3 ? 'crit' : HEAVY_WEAPONS.includes(hit.wkey) ? 'blunt' : 'spark';
  playFx(key, e.x, e.y + 4, kx < 0, other);
}
// 스킬 이펙트 시트(그림 출처: ParticleFX Studio 무료 라이브러리 — assets/fx/spell/LICENSE.txt). 시트는 원본을 줄이고 그림 영역만 자른 것
// w·h = 한 칸, ax·ay = 기준점(바닥 가운데, muzzle은 총구), fps = 원본 30fps에서 건너뛴 만큼, hit = 떨어져 닿는 프레임
const SPELL_FX = {
  'fire-boom':       { w: 120, h: 94, cols: 6, n: 18, fps: 30, ax: 73, ay: 60 },
  'ice-burst':       { w: 104, h: 66, cols: 6, n: 13, fps: 10, ax: 60, ay: 45 },
  'chain-bolt':      { w: 160, h: 98, cols: 6, n: 12, fps: 10, ax: 80, ay: 49 },
  'frost-nova':      { w: 144, h: 87, cols: 6, n: 16, fps: 10, ax: 69, ay: 43 },
  'arcane-missiles': { w: 160, h: 131, cols: 6, n: 15, fps: 10, ax: 63, ay: 74 },
  'black-hole':      { w: 120, h: 120, cols: 6, n: 12, fps: 5, ax: 60, ay: 60 },
  'gravity-crush':   { w: 128, h: 112, cols: 6, n: 16, fps: 10, ax: 64, ay: 73 },
  'meteor-strike':   { w: 121, h: 144, cols: 6, n: 15, fps: 7.5, ax: 54, ay: 103, hit: 5 },
  'holy-pillar':     { w: 93, h: 144, cols: 6, n: 17, fps: 7.5, ax: 47, ay: 123 },
  'consecration':    { w: 144, h: 112, cols: 6, n: 12, fps: 5, ax: 72, ay: 71 },
  'ring-of-fire':    { w: 144, h: 122, cols: 6, n: 12, fps: 5, ax: 75, ay: 75 },
  'static-field':    { w: 128, h: 82, cols: 6, n: 14, fps: 10, ax: 64, ay: 54 },
  'muzzle':          { w: 96, h: 72, cols: 6, n: 12, fps: 15, ax: 0, ay: 34 },
};
for (const [k, s] of Object.entries(SPELL_FX)) { s.img = new Image(); s.img.src = `assets/fx/spell/${k}.png`; s.px = s.ax; s.py = s.ay; s.from = 0; }
const SPELL_MAX = 48, SPELL_FADE = 0.3;
// size = 화면에서의 그림 너비(px). o.rot 회전, o.dur 동안 반복(끝은 흐려짐), o.at 시작 프레임, o.frames 앞 몇 장만, o.sy 세로 배율(번개 줄), o.other 다른 참가자
function playSpell(key, x, y, size, o = {}) {
  const s = SPELL_FX[key];
  if (!s || (o.other && !SETTINGS.otherFx)) return;
  if (!G.spells) G.spells = [];
  if (G.spells.length >= (GFX.on ? SPELL_MAX * 2 : SPELL_MAX)) G.spells.shift();   // 고급 그래픽은 2배
  G.spells.push({ s, x, y, t0: G.time - (o.at || 0) / s.fps, scale: size / s.w, sy: o.sy, rot: o.rot || 0, dur: o.dur || 0, n: o.frames || s.n, other: !!o.other });
}
// 총(탄 종류 bullet·pellet)을 쏠 때 총구 불꽃. size = 그림 너비
const GUN_PROJ = ['bullet', 'pellet'];
const MUZZLE = { reach: 20, lift: 18, size: 40, frames: 4 };
function gunFlash(p, size) {
  if (!GUN_PROJ.includes(weaponOf(p).proj)) return;
  const c = Math.cos(p.aim), s = Math.sin(p.aim);
  playSpell('muzzle', p.x + c * MUZZLE.reach, p.y - MUZZLE.lift + s * MUZZLE.reach, size || MUZZLE.size, { rot: p.aim, frames: MUZZLE.frames, other: p !== PLAYER });
}
// 지금 프레임(끝났으면 -1)
function spellFrame(f) {
  const t = G.time - f.t0, i = Math.floor(t * f.s.fps);
  if (f.dur) return t < f.dur ? i % f.n : -1;
  return i < f.n ? i : -1;
}
function drawSheet(f, i) {
  const s = f.s;
  if (!s.img.complete || !s.img.naturalWidth) return;
  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y));
  if (f.rot) ctx.rotate(f.rot);
  if (f.flip) ctx.scale(-1, 1);
  if (f.scale) ctx.scale(f.scale, f.sy || f.scale);
  if (f.other) { ctx.scale(OTHER_FX.scale, OTHER_FX.scale); ctx.globalAlpha *= OTHER_FX.alpha; }
  ctx.drawImage(s.img, (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, -s.px, -s.py, s.w, s.h);
  ctx.restore();
}
function drawFx() {
  if (G.spells && G.spells.length) {
    G.spells = G.spells.filter(f => spellFrame(f) >= 0);
    for (const f of G.spells) {
      const left = f.dur - (G.time - f.t0);
      ctx.globalAlpha = f.dur && left < SPELL_FADE ? left / SPELL_FADE : 1;
      drawSheet(f, spellFrame(f));
    }
    ctx.globalAlpha = 1;
  }
  if (!G.fxs || !G.fxs.length) return;
  G.fxs = G.fxs.filter(f => (G.time - f.t0) * FX_FPS < f.s.n);
  for (const f of G.fxs) drawSheet(f, f.s.from + Math.floor((G.time - f.t0) * FX_FPS));
}
