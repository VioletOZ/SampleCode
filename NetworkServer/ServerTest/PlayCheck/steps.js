// 플레이 점검: 각 화면(iframe)에 넣는 감시·조회 도우미. 게임 함수는 감싸서 기록만 하고 동작은 그대로
(() => {
  if (window.PC) return 'ok';
  const PC = window.PC = { last: [], cur: [], texts: [], tcur: [], fx: { own: 0, other: 0 }, maxEnemies: 0, edgeFrames: 0, raidFrames: 0,
    coopLog: [], minCrystal: null, notices: [] };
  const ob = window.button;
  window.button = function (x, y, w, h, label, o) {
    PC.cur.push({ label: tr(label), x: x + (UiFrame.on ? UiFrame.ox : 0), y, w, h, en: !(o && o.enabled === false) });
    return ob.apply(this, arguments);
  };
  const ot = window.txt;
  window.txt = function (c, s, x, y, o) { PC.tcur.push(String(s)); return ot.apply(this, arguments); };
  const od = window.draw;
  window.draw = function () { PC.cur = []; PC.tcur = []; const r = od.apply(this, arguments); PC.last = PC.cur; PC.texts = PC.tcur; return r; };
  const of = window.playFx;
  window.playFx = function (key, x, y, flip, other) { if (other) PC.fx.other++; else PC.fx.own++; return of.apply(this, arguments); };
  const ou = window.update;
  window.update = function () {
    const r = ou.apply(this, arguments);
    if (G && G.raid && STATE === 'play') {
      PC.raidFrames++;
      PC.maxEnemies = Math.max(PC.maxEnemies, Raid.enemies.size);
      const band = (VIEW_W - UI_W) / 2;
      if (band > 0 && G.enemies.some(e => { const sx = e.x - G.cam.x; return sx >= -8 && sx <= VIEW_W + 8 && (sx < band || sx > VIEW_W - band); })) PC.edgeFrames++;
      const c = Raid.coop;
      if (c) {
        const k = `${c.wave}|${c.total}|${c.rest > 0 ? 'rest' : 'fight'}`, last = PC.coopLog[PC.coopLog.length - 1];
        if (!last || last.k !== k) PC.coopLog.push({ k, wave: c.wave, total: c.total, left: c.left, rest: +c.rest.toFixed(2), hp: c.crystalHp, t: +UI.t.toFixed(1), goal: PC.texts.find(s => s.startsWith('다음 웨이브') || s.startsWith('목표')) || '' });
        PC.minCrystal = PC.minCrystal === null ? c.crystalHp : Math.min(PC.minCrystal, c.crystalHp);
      }
    }
    if (Net.notice && PC.notices[PC.notices.length - 1] !== Net.notice) PC.notices.push(Net.notice);
    return r;
  };
  const fullW = () => (UiFrame.on ? UiFrame.w : VIEW_W);
  // 게임 좌표(전체 화면 기준) → iframe 안 화면 좌표
  PC.toClient = (gx, gy) => { const r = canvas.getBoundingClientRect(); return { x: r.left + gx * r.width / fullW(), y: r.top + gy * r.height / VIEW_H }; };
  // 메뉴 틀(가운데 640) 안 좌표 → 전체 좌표
  PC.ui = (gx, gy) => PC.toClient(gx + (fullW() - UI_W) / 2, gy);
  PC.btn = (label, i = 0) => {
    if (label === '#input') { const r = textInput.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { err: 'input hidden' }; }   // 입력칸(HTML input)
    let m = PC.last.filter(b => b.label === label);
    if (!m.length) m = PC.last.filter(b => b.label.startsWith(label));
    const b = m[i];
    if (!b) return { err: 'no button ' + label, have: PC.last.map(b => b.label) };
    if (!b.en) return { err: 'disabled ' + label, have: PC.last.map(b => b.label) };
    return PC.toClient(b.x + b.w / 2, b.y + b.h / 2);
  };
  PC.labels = () => PC.last.map(b => (b.en ? '' : '(x)') + b.label);
  PC.has = s => PC.texts.some(t => t.includes(s));
  PC.state = () => {
    const c = typeof Raid !== 'undefined' ? Raid.coop : null;
    return {
      STATE, net: Net.state, user: Net.user && Net.user.name, nickReq: Net.nickRequired, channel: Net.channel, notice: Net.notice,
      room: Net.room, members: (Net.members || []).map(u => `${u.name}${u.host ? '[H]' : ''}${u.ready ? '[R]' : ''}${u.playing ? '[P]' : ''}`),
      rooms: Net.rooms ? { page: Net.rooms.page, total: Net.rooms.totalPages, list: Net.rooms.roomList.map(r => `#${r.roomId} ${r.roomName} ${r.mode}`) } : null,
      chat: (Net.chat || []).slice(-6).map(c => c.notice ? `*${c.name} ${c.joined ? 'in' : 'out'}` : `${c.name}: ${c.text}`),
      playing: Net.playing, online: Online.open, modeSel: Online.modeSel, gameChat: !!Online.gameChat, profile: Profile.open,
      VIEW_W, canvasW: Math.round(canvas.getBoundingClientRect().width), winW: innerWidth, winH: innerHeight,
      raid: !!(G && G.raid), over: typeof Raid !== 'undefined' ? Raid.over : null,
      coop: c ? { wave: c.wave, total: c.total, left: c.left, boss: c.boss, crystalHp: c.crystalHp, crystalMax: c.crystalMax, rest: c.rest, won: c.won } : null,
      crystal: G && G.crystal ? { x: G.crystal.x, y: G.crystal.y, chp: G.crystal.chp, cmax: G.crystal.cmax, inObjects: G.objects.includes(G.crystal) } : null,
      enemies: G && G.raid ? Raid.enemies.size : null, others: G && G.raid ? [...Raid.others.values()].map(o => `${o.name}@${Math.round(o.x)},${Math.round(o.y)}${o.down ? '(down)' : ''}`) : null,
      me: PLAYER && G ? { x: Math.round(PLAYER.x), y: Math.round(PLAYER.y), hp: PLAYER.hp, maxHp: PLAYER.maxHp, down: PLAYER.down } : null,
      kills: G ? G.kills : null, map: G && G.raid ? [MAP_W, MAP_H] : null,
      settings: { ...SETTINGS }, fx: { ...PC.fx }, fxsOther: G && G.fxs ? G.fxs.filter(f => f.other).length : 0,
      maxEnemies: PC.maxEnemies, edgeFrames: PC.edgeFrames, raidFrames: PC.raidFrames, minCrystal: PC.minCrystal,
    };
  };
  // 손맛 감시(스토리): 콘솔 오류·벽 충돌·처치 멈춤·G.time 정지·프레임 비용 기록. 원래 함수는 그대로 부름
  PC.feelWatch = () => {
    if (PC.fw) return 'ok';
    const W = PC.fw = { errs: [], slams: [], doubleSlam: 0, kills: 0, bossKills: 0, maxFreeze: 0, stall: 0, maxStall: 0, lastTime: null, lastG: null,
      frames: [], maxKick: 0, maxZoom: 0, shakeOffKick: 0, shakeOffZoom: 0, shakeOffShakeFrames: 0, feelSeen: 0, pushes: 0, maxCorpses: 0, maxDecals: 0 };
    const ce = console.error;
    console.error = function (...a) { W.errs.push(a.map(x => (x && x.stack) || String(x)).join(' ').slice(0, 400)); return ce.apply(this, a); };
    window.addEventListener('error', ev => W.errs.push('onerror ' + ev.message));
    const op = window.pushEnemy;
    window.pushEnemy = function (e) { W.pushes++; e._pcArm = true; return op.apply(this, arguments); };
    const ow = window.feelWall;
    window.feelWall = function (e) {
      const before = e.slamDmg, hp0 = e.hp;
      const r = ow.apply(this, arguments);
      if (before && !e.slamDmg) {
        if (!e._pcArm) W.doubleSlam++;
        W.slams.push({ key: e.key, armed: !!e._pcArm, hp0, hp1: e.hp, dmg: hp0 - e.hp, dead: !!e.dead, killedHpLE0: e.hp <= 0, inList: G.enemies.includes(e) });
        e._pcArm = false;
      }
      return r;
    };
    const ok = window.feelKill;
    window.feelKill = function (e) { W.kills++; if (e.boss) W.bossKills++; const r = ok.apply(this, arguments); W.maxFreeze = Math.max(W.maxFreeze, G.feel ? G.feel.freeze : 0); return r; };
    let t0 = 0, up = 0;
    const ou = window.update;
    window.update = function (dt) {
      t0 = performance.now();
      const r = ou.apply(this, arguments);
      up = performance.now() - t0;
      if (G && STATE === 'play' && !G.raid) {
        if (W.lastG === G && G.time === W.lastTime) { W.stall += dt; W.maxStall = Math.max(W.maxStall, W.stall); } else W.stall = 0;
        W.lastG = G; W.lastTime = G.time;
        if (G.feel) {
          W.feelSeen++;
          const k = Math.hypot(G.feel.kx, G.feel.ky);
          W.maxKick = Math.max(W.maxKick, k); W.maxZoom = Math.max(W.maxZoom, G.feel.zoom);
          W.maxCorpses = Math.max(W.maxCorpses, G.feel.corpses.length); W.maxDecals = Math.max(W.maxDecals, G.feel.decals.length);
          if (!SETTINGS.shake) { W.shakeOffKick = Math.max(W.shakeOffKick, k); W.shakeOffZoom = Math.max(W.shakeOffZoom, G.feel.zoom); }
        }
        if (!SETTINGS.shake && G.shake > 0) W.shakeOffShakeFrames++;
      }
      return r;
    };
    const od2 = window.draw;
    window.draw = function () {
      const a = performance.now(); const r = od2.apply(this, arguments);
      if (G && STATE === 'play') {
        W.frames.push({ ms: up + performance.now() - a, en: G.enemies.length, c: G.feel ? G.feel.corpses.length : -1, d: G.feel ? G.feel.decals.length : -1, p: G.particles.length });
        if (W.frames.length > 20000) W.frames.shift();
      }
      return r;
    };
    return 'installed';
  };
  // 프레임 비용 요약(구간: 손맛 연출 있는 프레임 / 없는 프레임)
  PC.frameStats = (from = 0) => {
    const f = PC.fw.frames.slice(from), q = (a, p) => { const s = a.map(x => x.ms).sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3) : null; };
    const busy = f.filter(x => x.c > 0 || x.d > 10), idle = f.filter(x => x.c <= 0 && x.d <= 10);
    return { n: f.length, all: { p50: q(f, 0.5), p95: q(f, 0.95), max: q(f, 1) }, busy: { n: busy.length, p50: q(busy, 0.5), p95: q(busy, 0.95), max: q(busy, 1) },
      idle: { n: idle.length, p50: q(idle, 0.5), p95: q(idle, 0.95), max: q(idle, 1) } };
  };
  // 자동 조작용 판단(읽기만): 가장 가까운 적으로 가는 첫 칸(BFS) 방향 키 + 공격 여부
  // goal: 'obj' = 가까운 적(120px 안)이 없으면 미션 물건(줍기) → 열린 출구로 감
  PC.bot = (near = 40, range = 90, goal = '') => {
    if (!G || !PLAYER || STATE !== 'play') return { keys: [], atk: false, state: STATE };
    const p = PLAYER, ptx = Math.floor(p.x / TILE), pty = Math.floor(p.y / TILE);
    let live = G.enemies.filter(e => !e.dead);
    if (goal === 'obj' && !live.some(e => Math.hypot(e.x - p.x, e.y - p.y) < 120)) {
      const objs = G.pickups.filter(k => k.kind === 'mission').map(k => ({ x: k.x, y: k.y, goal: 1 }));
      if (objs.length) live = objs; else if (G.portal && G.portal.open) live = [{ x: G.portal.x, y: G.portal.y, goal: 1 }];
    }
    if (!live.length) return { keys: [], atk: false, n: 0 };
    let best = null, bd = 1e9;
    for (const e of live) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
    let tx = best.x, ty = best.y;
    if (bd > near && !lineOfSight(p.x, p.y, best.x, best.y)) {
      const goal = new Set(live.map(e => Math.floor(e.y / TILE) * MAP_W + Math.floor(e.x / TILE)));
      const prev = new Int32Array(MAP_W * MAP_H).fill(-1), s = pty * MAP_W + ptx, qq = [s]; prev[s] = s;
      let hit = -1;
      for (let i = 0; i < qq.length && hit < 0; i++) {
        const c = qq[i], cx = c % MAP_W, cy = (c / MAP_W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy, n = ny * MAP_W + nx;
          if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H || prev[n] >= 0 || G.map.T[n] !== 0) continue;
          prev[n] = c; qq.push(n); if (goal.has(n)) { hit = n; break; }
        }
      }
      if (hit >= 0) { let c = hit; while (prev[c] !== s) c = prev[c]; tx = (c % MAP_W + 0.5) * TILE; ty = (((c / MAP_W) | 0) + 0.5) * TILE; }
    }
    const dx = tx - p.x, dy = ty - p.y, keys = [];
    if (best.goal || bd > near * 0.6) {
      const m = best.goal ? 3 : 6;
      if (dx > m) keys.push('ArrowRight'); else if (dx < -m) keys.push('ArrowLeft');
      if (dy > m) keys.push('ArrowDown'); else if (dy < -m) keys.push('ArrowUp');
    } else {   // 붙었으면 그 쪽을 보도록 짧게
      if (Math.abs(dx) > Math.abs(dy)) keys.push(dx > 0 ? 'ArrowRight' : 'ArrowLeft'); else keys.push(dy > 0 ? 'ArrowDown' : 'ArrowUp');
    }
    return { keys, atk: !best.goal && bd < range && lineOfSight(p.x, p.y, best.x, best.y), goal: !!best.goal, potion: p.hp < p.maxHp * 0.45, n: live.length, d: Math.round(bd), hp: p.hp };
  };
  return 'injected';
})()
