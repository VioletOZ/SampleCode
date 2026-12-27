'use strict';
// ============================================================
//  캐릭터 그림: 원본(sprites_data.js)을 읽어 걷기 동작·색 변형·흰 실루엣을 만듦. 원본 1픽셀 = 캔버스 1픽셀(게임 좌표로는 1/RES)
// ============================================================
const FOOT_LIFT = 4, LEG_RATIO = 0.24;   // 걷기: 아래쪽 24%의 왼쪽/오른쪽 반을 번갈아 4픽셀 올림
const FACE_SIDE = 3;                     // 방향 번호: 0 앞, 1 앞-옆, 2 옆, 3 뒤-옆, 4 뒤
const SPRITE_SRC = {};                   // 이름 → 방향별 원본 캔버스(여백을 잘라 발밑이 맨 아래)
const SPRITE_CACHE = {};

// 바라보는 방향(dx, dy)으로 그림 방향을 정함
function setFacing(o, dx, dy) {
  if (Math.abs(dx) > 0.1) o.flip = dx < 0;
  o.face = Math.round((Math.PI / 2 - Math.atan2(dy, Math.abs(dx))) / (Math.PI / 4));
  o.up = o.face >= FACE_SIDE;
}

async function loadSprites() {
  await Promise.all(Object.entries(SPRITE_PNG).map(async ([key, list]) => {
    const imgs = await Promise.all(list.map(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); return img;
    }));
    SPRITE_SRC[key] = cropSprites(imgs);
  }));
}
// 다섯 방향을 같은 크기로 자름. 좌우는 가운데 기준 대칭(뒤집어도 자리가 같게), 발밑은 방향마다 맞춤
function cropSprites(imgs) {
  const boxes = imgs.map(img => {
    const [, g] = makeCanvas(img.width, img.height);
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data, b = { half: 0, top: img.height, bottom: 0 };
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      if (d[(y * img.width + x) * 4 + 3] < 16) continue;
      b.top = Math.min(b.top, y); b.bottom = Math.max(b.bottom, y + 1);
      b.half = Math.max(b.half, x < img.width / 2 ? img.width / 2 - x : x + 1 - img.width / 2);
    }
    return b;
  });
  const half = Math.ceil(Math.max(...boxes.map(b => b.half))), h = Math.max(...boxes.map(b => b.bottom - b.top));
  return imgs.map((img, i) => {
    const [c, g] = makeCanvas(half * 2, h);
    g.drawImage(img, half - img.width / 2, h - boxes[i].bottom);
    return c;
  });
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
// tint: [색상 시작, 끝, 최소 채도, 새 색상, 채도 배율, 밝기 배율] 목록. 명암은 원본을 따라감
function tintCanvas(src, tint) {
  const [c, g] = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
    const t = tint.find(t => h >= t[0] && h <= t[1] && s >= t[2]);
    if (t) [d[i], d[i + 1], d[i + 2]] = hslToRgb(t[3], Math.min(1, s * t[4]), Math.min(1, l * t[5]));
  }
  g.putImageData(im, 0, 0);
  return c;
}
// side: -1 그대로, 0 왼발 듦, 1 오른발 듦
function spriteFrame(src, k, side) {
  const [c, g] = makeCanvas(Math.round(src.width * k), Math.round(src.height * k));
  const w = src.width / 2, leg = Math.round(src.height * LEG_RATIO), top = src.height - leg;
  const part = (sx, sy, sw, sh, dy) => g.drawImage(src, sx, sy, sw, sh, sx * k, (sy + dy) * k, sw * k, sh * k);
  if (side < 0) part(0, 0, src.width, src.height, 0);
  else {
    part(0, 0, src.width, top, 0);
    part(side ? 0 : w, top, w, leg, 0);
    part(side ? w : 0, top + FOOT_LIFT, w, leg - FOOT_LIFT, -FOOT_LIFT);
  }
  c.res = RES;
  return c;
}
function whiteCanvas(src) {
  const [c, g] = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  c.res = src.res;
  return c;
}
// scale 2 = 원본 크기. dirs[방향][걷기 장면], down = 앞모습, w·h = 게임 좌표 크기
function getChar(key, scale = 2, tint = null) {
  const ck = key + '|' + scale + '|' + (tint ? JSON.stringify(tint) : '');
  if (SPRITE_CACHE[ck]) return SPRITE_CACHE[ck];
  const dirs = SPRITE_SRC[key].map(raw => {
    const src = tint ? tintCanvas(raw, tint) : raw, [stand, left, right] = [-1, 0, 1].map(s => spriteFrame(src, scale / 2, s));
    return [stand, left, stand, right];
  });
  const out = { dirs, down: dirs[0], white: dirs.map(f => whiteCanvas(f[0])), scale };
  [out.w, out.h] = artSize(dirs[0][0]);
  return (SPRITE_CACHE[ck] = out);
}
// 게임 좌표 크기. 아이콘(1픽셀 = 좌표 1)과 캐릭터(RES배로 세밀)를 같이 다룸
function artSize(img) { const r = img.res || 1; return [img.width / r, img.height / r]; }
