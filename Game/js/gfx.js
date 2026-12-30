'use strict';
// ============================================================
//  고급 그래픽(WebGL, PixiJS — vendor/): 2D로 그린 장면·이펙트 층을 받아 GPU로 합성
//  조명(곱하기 빛 지도: 바탕 + 캐릭터·횃불·용암·줍기 + 이펙트 번짐), 이펙트 빛 번짐, 폭발 충격파, 색 보정, 비네팅
//  층 나누기: drawWorld에서 gfxBegin(장면) → gfxLayer('fx')(이펙트) → gfxLayer('main')(글자·HUD는 위 2D 캔버스)
//  WebGL이 안 되거나 설정이 기본이면 지금처럼 2D 한 장
// ============================================================
const GFX = { on: false, ready: false, failed: false, used: false, shown: false, app: null, main: ctx, L: null, S: null, m: null, last: 0, shocks: [] };
const GFX_AMBIENT = { water: 0xb4b0c8, pit: 0x9c98b0, lava: 0xc4a494 };   // 테마별 바탕 밝기(곱하기, 1 = 원래 밝기)
const GFX_LIGHT_MAX = 80, GFX_LAVA_MAX = 30, GFX_SHOCK_MAX = 2, GFX_SHOCK_TIME = 0.55, GFX_SHOCK_MIN = 24;

function gfxRadial(size, stops) {
  const [c, g] = makeCanvas(size, size), r = size / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [k, col] of stops) gr.addColorStop(k, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}
const gfxTex = (c, nearest) => new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: c, scaleMode: nearest ? 'nearest' : 'linear' }) });

async function gfxInit() {
  if (GFX.app || GFX.failed) return;
  if (typeof PIXI === 'undefined' || !PIXI.filters) { GFX.failed = true; return; }
  const app = new PIXI.Application();
  GFX.app = app;
  try {
    await app.init({ width: VIEW_W * RES, height: VIEW_H * RES, preference: 'webgl', antialias: false, background: 0x000000, resolution: 1, autoStart: false, powerPreference: 'high-performance' });
  } catch (e) { console.warn('WebGL을 쓸 수 없어 기본 그래픽으로 그림', e); GFX.app = null; GFX.failed = true; return; }
  app.ticker?.stop();
  const pc = app.canvas;
  pc.style.cssText = 'position:fixed;pointer-events:none;image-rendering:pixelated;visibility:hidden;z-index:0;';
  canvas.parentNode.insertBefore(pc, canvas);
  canvas.style.position = 'relative'; canvas.style.zIndex = '1';
  const mk = () => { const [c, g] = makeCanvas(1, 1); return { c, g, tex: null }; };
  GFX.L = { scene: mk(), fx: mk() };
  const S = GFX.S = {}, F = PIXI.filters, lamp = gfxTex(gfxRadial(128, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]), false);
  S.lampTex = lamp;
  // 빛 지도(따로 그려 S.lightRT에 담음): 바탕 밝기 + 빛 + 이펙트를 흐리게 더해 주변을 밝힘
  S.lit = new PIXI.Container();
  S.ambient = new PIXI.Graphics().rect(0, 0, 1, 1).fill(0xffffff);
  S.lamps = new PIXI.Container();
  S.glow = new PIXI.Sprite(); S.glow.blendMode = 'add';
  const blur = new PIXI.BlurFilter({ strength: 28, quality: 3 }); blur.blendMode = 'add';
  S.glow.filters = [blur];
  S.lit.addChild(S.ambient, S.lamps, S.glow);
  // 화면: (장면 × 빛 지도) + 이펙트(빛 번짐) → 색 보정·충격파 → 비네팅
  S.world = new PIXI.Container();
  S.scene = new PIXI.Sprite();
  S.light = new PIXI.Sprite(); S.light.blendMode = 'multiply';
  S.fx = new PIXI.Sprite();
  S.fx.filters = [new F.AdvancedBloomFilter({ threshold: 0.32, bloomScale: 1.15, brightness: 1, blur: 7, quality: 4 })];
  S.world.addChild(S.scene, S.light, S.fx);
  S.adjust = new F.AdjustmentFilter({ gamma: 1.02, contrast: 1.12, saturation: 1.18, brightness: 1.1 });
  S.world.filters = [S.adjust];
  S.vignette = new PIXI.Sprite(gfxTex(gfxRadial(256, [[0.5, '#ffffff'], [0.8, '#c8c4d0'], [1, '#6a6474']]), false));
  S.vignette.blendMode = 'multiply';
  app.stage.addChild(S.world, S.vignette);
  for (let i = 0; i < GFX_SHOCK_MAX; i++) GFX.shocks.push({ t: -1, x: 0, y: 0, f: new F.ShockwaveFilter({ speed: 620, amplitude: 16, wavelength: 130, brightness: 1.12, radius: 260 }) });
  GFX.ready = true;
  gfxResize();
}

// 화면 크기(VIEW_W)가 바뀌면 층 캔버스·텍스처·빛 지도를 새 크기로
function gfxResize() {
  if (!GFX.ready) return;
  const W = VIEW_W * RES, H = VIEW_H * RES, S = GFX.S;
  GFX.app.renderer.resize(W, H);
  for (const l of Object.values(GFX.L)) {
    l.c.width = W; l.c.height = H; l.g.imageSmoothingEnabled = false;
    if (l.tex) l.tex.destroy(true);
    l.tex = gfxTex(l.c, true);
  }
  S.scene.texture = GFX.L.scene.tex; S.fx.texture = S.glow.texture = GFX.L.fx.tex;
  if (S.lightRT) S.lightRT.destroy(true);
  S.lightRT = PIXI.RenderTexture.create({ width: W, height: H, resolution: 0.5 });
  S.light.texture = S.lightRT;
  S.ambient.scale.set(W, H);
  S.vignette.width = W; S.vignette.height = H;
  gfxPlace();
}
function gfxPlace() {
  if (!GFX.ready) return;
  const r = canvas.getBoundingClientRect(), st = GFX.app.canvas.style;
  st.left = r.left + 'px'; st.top = r.top + 'px'; st.width = r.width + 'px'; st.height = r.height + 'px';
}
// 설정을 바꾸거나 처음 켤 때
function gfxApply() {
  if (SETTINGS.gfx && !GFX.app && !GFX.failed) gfxInit().then(gfxApply);
  GFX.on = !!SETTINGS.gfx && GFX.ready;
}
const gfxLabel = () => !SETTINGS.gfx ? '기본' : GFX.failed ? '기본(WebGL 미지원)' : '고급(WebGL)';

// ---------------- 층 나누기(drawWorld에서 부름) ----------------
function gfxReset() { ctx = GFX.main; }
function gfxBegin() {
  if (!GFX.on) return;
  GFX.used = true;
  ctx = GFX.L.scene.g;
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
}
// 지금 층의 save를 닫고 다음 층에서 같은 변환으로 다시 save(drawWorld의 save/restore 짝 유지)
function gfxLayer(k) {
  if (!GFX.on) return;
  const m = ctx.getTransform();
  ctx.restore();
  ctx = k === 'fx' ? GFX.L.fx.g : GFX.main;
  if (k === 'fx') { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); GFX.m = m; }
  ctx.save(); ctx.setTransform(m);
}
// 부드러운 발밑 그림자(고급 그래픽)
function gfxShadow(x, y, r) {
  const R = r + 4, g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(0.6, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(1, 0.42);
  ctx.fillStyle = g; ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.restore();
}
// 폭발 충격파(화면 왜곡): 비어 있는 칸이 없으면 가장 오래된 것을 다시 씀
function gfxShock(x, y, rad) {
  if (!GFX.on || rad < GFX_SHOCK_MIN) return;
  const s = GFX.shocks.find(o => o.t < 0) || GFX.shocks.reduce((a, b) => (b.t > a.t ? b : a));
  Object.assign(s, { t: 0, x, y });
}

// ---------------- 합성(매 프레임 draw 뒤) ----------------
function gfxRender(now) {
  if (!GFX.ready) return;
  const show = GFX.on && GFX.used, dt = clamp((now - GFX.last) / 1000, 0, 0.05);
  GFX.last = now; GFX.used = false;
  if (show !== GFX.shown) {
    GFX.shown = show;
    GFX.app.canvas.style.visibility = show ? 'visible' : 'hidden';
    canvas.style.background = show ? 'transparent' : '';
    if (show) gfxPlace();
  }
  if (!show) return;
  const S = GFX.S, r = GFX.app.renderer;
  GFX.L.scene.tex.source.update(); GFX.L.fx.tex.source.update();
  S.ambient.tint = GFX_AMBIENT[G.theme?.liquidName] ?? 0xb0acc4;
  gfxLights();
  gfxShocks(dt);
  r.render({ container: S.lit, target: S.lightRT, clear: true });
  r.render({ container: GFX.app.stage });
}
function gfxShocks(dt) {
  const S = GFX.S, m = GFX.m, on = [];
  for (const s of GFX.shocks) {
    if (s.t < 0) continue;
    s.t += dt;
    if (s.t > GFX_SHOCK_TIME) { s.t = -1; continue; }
    s.f.time = s.t; s.f.center = { x: m.a * s.x + m.c * s.y + m.e, y: m.b * s.x + m.d * s.y + m.f };
    s.f.amplitude = 16 * (1 - s.t / GFX_SHOCK_TIME);
    on.push(s.f);
  }
  if (on.length + 1 !== S.world.filters.length || on.some((f, i) => S.world.filters[i + 1] !== f)) S.world.filters = [S.adjust, ...on];
}
// 빛: 게임 좌표 → 화면 픽셀(drawWorld 변환 GFX.m), 화면 밖은 뺌
function gfxLights() {
  const S = GFX.S, m = GFX.m, W = VIEW_W * RES, H = VIEW_H * RES, ls = S.lamps.children, k = m.a;
  let n = 0;
  const add = (x, y, rad, color, a) => {
    if (n >= GFX_LIGHT_MAX) return;
    const X = m.a * x + m.c * y + m.e, Y = m.b * x + m.d * y + m.f, R = rad * k;
    if (X < -R || Y < -R || X > W + R || Y > H + R) return;
    let s = ls[n];
    if (!s) { s = new PIXI.Sprite(S.lampTex); s.anchor.set(0.5); s.blendMode = 'add'; S.lamps.addChild(s); }
    s.visible = true; s.position.set(X, Y); s.width = s.height = R * 2; s.tint = color; s.alpha = a;
    n++;
  };
  const t = G.time;
  add(PLAYER.x, PLAYER.y - 10, 165, 0xfff0d8, 0.8);
  if (G.raid) for (const o of Raid.others.values()) add(o.x, o.y - 10, 120, 0xffe8d0, 0.6);
  for (const a of G.allies) add(a.x, a.y - 10, 70, 0xd8e4ff, 0.4);
  for (const o of G.tiles.torches) add(o.x, o.y - 5, 74 * (1 + 0.07 * Math.sin(t * 11 + o.x) + 0.04 * Math.sin(t * 23 + o.y)), 0xffa250, 0.85);
  if (G.portal) add(G.portal.x, G.portal.y, G.portal.open ? 110 : 60, 0x80b8ff, G.portal.open ? 0.8 : 0.35);
  for (const p of G.pickups) add(p.x, p.y, 26, 0xffe080, 0.45);
  if (G.theme?.liquidName === 'lava') gfxLava(add, t);
  for (let i = n; i < ls.length; i++) ls[i].visible = false;
}
// 화면 안 용암 칸이 빛을 냄(칸 수 상한)
function gfxLava(add, t) {
  const cx = G.cam.x, cy = G.cam.y, x0 = Math.max(0, Math.floor(cx / TILE) - 1), y0 = Math.max(0, Math.floor(cy / TILE) - 1);
  let c = 0;
  for (let y = y0; y < Math.min(MAP_H, y0 + 19) && c < GFX_LAVA_MAX; y += 2) for (let x = x0; x < Math.min(MAP_W, x0 + 24) && c < GFX_LAVA_MAX; x += 2) {
    if (G.map.T[y * MAP_W + x] !== 3) continue;
    add(x * TILE + TILE / 2, y * TILE + TILE / 2, TILE * 2.4 * (1 + 0.06 * Math.sin(t * 2 + x + y)), 0xff6a28, 0.5);
    c++;
  }
}

VIEW_HOOKS.push(gfxResize);
window.addEventListener('resize', gfxPlace);
gfxApply();
