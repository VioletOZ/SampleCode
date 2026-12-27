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
  const key = hit.elem === 'shock' ? 'zap' : powerOf(hit.kind || 1) >= 3 ? 'crit' : HEAVY_WEAPONS.includes(hit.wkey) ? 'blunt' : 'spark';
  playFx(key, e.x, e.y + 4, kx < 0, other);
}
function drawFx() {
  if (!G.fxs || !G.fxs.length) return;
  G.fxs = G.fxs.filter(f => (G.time - f.t0) * FX_FPS < f.s.n);
  for (const f of G.fxs) {
    const s = f.s, i = s.from + Math.floor((G.time - f.t0) * FX_FPS);
    if (!s.img.complete || !s.img.naturalWidth) continue;
    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    if (f.flip) ctx.scale(-1, 1);
    if (f.other) { ctx.scale(OTHER_FX.scale, OTHER_FX.scale); ctx.globalAlpha = OTHER_FX.alpha; }
    ctx.drawImage(s.img, (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, -s.px, -s.py, s.w, s.h);
    ctx.restore();
  }
}
