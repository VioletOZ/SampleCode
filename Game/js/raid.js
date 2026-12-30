'use strict';
// ============================================================
//  같은 맵에서 함께 플레이(온라인 방) — 계산은 서버(Raid/RaidGame.h), 여기는 입력·예측·보정·그리기
//  내 캐릭터: 입력을 바로 적용하고(예측), 서버가 처리한 번호 뒤의 명령만 서버 위치에서 다시 적용해 맞춤(보정)
//  다른 참가자·적: 받은 위치 사이를 조금 늦은 시각으로 이어 그림. 그 사건(피해 숫자·죽음)도 같은 시각에 보여 줌
//  적 탄: 내 캐릭터와 같은 시각으로 앞당겨 그림 → 화면에서 피하면 서버에서도 피함
//  내 공격: 베기·탄과 맞은 반응(번쩍임·멈칫·경직)은 화면에서 바로 재생. 실제로 맞았는지와 피해·경직치는 서버가 정함
// ============================================================
// 서버 Raid/RaidRules.h와 같게
const RAID_STEP = 1 / 30, RAID_SPEED = 150, RAID_DASH_SPEED = 728, RAID_DASH_STEPS = 5, RAID_DASH_COOLDOWN = 18, RAID_SCALE = 8;
const RAID_AIM_STEPS = 256;         // 조준 방향 수(명령 7~15비트, 0 = 바라보는 쪽)
const RAID_SKILL_SHIFT = 16, RAID_ULT = 8;   // 명령 16~19비트 = 스킬 code(1~7 = 직업 스킬 순서 + 1, 8 = 필살기)
const RAID_KIND_SKILL = 6;         // 스킬 피해의 events.kind(서버 RAID_ATTACK_SKILL)
const RAID_SKILL_TARGET = 230;     // 스킬 이동 dir: target이 찾는 거리(서버 RAID_SKILL_TARGET_RANGE)
const RAID_HIT_PIN = 0.3;          // 맞힌 적을 화면에서 먼저 멈춰 두는 시간(서버의 경직이 도착할 때까지)
const RAID_MAX_COMMANDS = 16;      // 입력 패킷 1개의 명령 수 상한
const RAID_BATCH = 2;              // 명령을 모아 보내는 수(초당 15번)
const RAID_DELAY = 0.13;           // 다른 참가자를 그리는 지연(상태 간격 0.1초 + 여유)
const RAID_SEND_GAP = 0.1;         // 서버 상태 전송 간격
const RAID_TICK = 0.05;            // 서버 틱
const RAID_MAX_LEAD = 0.25;        // 적 탄을 앞당기는 시간의 상한
const RAID_REVIVE_SECONDS = 5, RAID_REVIVE_SECONDS_TWO = 3;   // 옆에 1명 / 2명 이상
const RAID_OVER_DELAY = 1.6;       // 전원이 쓰러진 뒤 결과 화면까지
const RAID_SNAP = 64;              // 보정 거리가 이보다 크면 부드럽게 옮기지 않고 바로 이동
const D45 = Math.SQRT1_2;
const RAID_DIRS = [[1, 0], [D45, D45], [0, 1], [-D45, D45], [-1, 0], [-D45, -D45], [0, -1], [D45, -D45]];
const RAID_DIR_OF = [[5, 6, 7], [4, 8, 0], [3, 2, 1]];   // [세로][가로], 8 = 정지

// 명령 1개. 나가는 공격 종류를 돌려줌(없으면 0). 순서와 수치는 서버 RaidGame::Step과 같아야 함
function raidStep(s, cmd) {
  if (s.down) { s.moving = false; return 0; }
  const dir = RAID_DIR_OF[(cmd >> 2) & 3][cmd & 3], moving = dir !== 8;
  if (cmd & 64) { s.slot ^= 1; s.atk = newAttack(); }
  if (s.dashCd > 0) s.dashCd--;
  if (moving && s.dash === 0) s.dir = dir;
  if (cmd & 16) s.dashBuf = COMBAT.buffer; else if (s.dashBuf > 0) s.dashBuf--;
  if (s.dashBuf > 0 && s.dashCd === 0) { s.dashBuf = 0; cancelByDash(s.atk, RAID_DASH_STEPS); s.dash = RAID_DASH_STEPS; s.dashCd = RAID_DASH_COOLDOWN; }
  const kind = combatStep(s.atk, !!(cmd & 32), Raid.weapons[s.slot].w);
  const speed = s.dash > 0 ? RAID_DASH_SPEED : !moving ? 0 : s.atk.slow > 0 ? RAID_SPEED * COMBAT.slowSpeed : RAID_SPEED;
  if (s.dash > 0) s.dash--;
  if (speed > 0) moveEntity(s, RAID_DIRS[s.dir][0] * speed * RAID_STEP, RAID_DIRS[s.dir][1] * speed * RAID_STEP);
  s.moving = moving;
  return kind;
}

// 스킬 code → 스킬(서버 RaidJobSkills::Find와 같음)
function raidSkill(job, code) { const c = CLASS_DATA[job]; return code === RAID_ULT ? c.ultimate : c.skills[code - 1]; }
// 명령 단위로 바꾼 값(서버 RaidData ParseSkill과 같음: 초 × 30 반올림, 이벤트는 시작 단계 순)
const RAID_SKILL_STEPS = new WeakMap();
function raidSkillSteps(sk) {
  let v = RAID_SKILL_STEPS.get(sk);
  if (!v) {
    const st = sec => Math.round((sec || 0) / RAID_STEP);
    v = { cd: st(sk.cd), time: Math.max(1, st(sk.time)), cancel: st(sk.cancel),
      events: sk.events.map(e => ({ at: st(e.at), dur: st(e.dur), type: e.type, dir: e.dir, speed: e.speed })).sort((a, b) => a.at - b.at) };
    RAID_SKILL_STEPS.set(sk, v);
  }
  return v;
}
// 스킬 명령 1개(서버 RaidSkill::Step과 같은 순서). 스킬 중이거나 이번에 시작하면 true(보통 명령은 건너뜀).
// 위치에 영향을 주는 이동만 예측하고, 판정·반격은 서버가 정함(다르면 보정)
function raidSkillStep(s, code, dash, aim) {
  for (let i = 0; i < s.skillCd.length; i++) if (s.skillCd[i] > 0) s.skillCd[i]--;
  let k = s.skill;
  if (k.code) {
    k.step++;
    if (dash && k.step >= raidSkillSteps(k.def).cancel) { s.skill = { code: 0 }; return false; }
  } else {
    const def = code ? raidSkill(s.job, code) : null;
    if (!def || s.skillCd[code - 1] > 0 || s.dash > 0) return false;
    k = s.skill = { code, def, step: 0, next: 0, angle: aim, mx: 0, my: 0, move: 0 };
    s.skillCd[code - 1] = raidSkillSteps(def).cd; s.atk = newAttack();
  }
  const v = raidSkillSteps(k.def);
  for (; k.next < v.events.length && v.events[k.next].at <= k.step; k.next++) {
    const e = v.events[k.next];
    if (e.type !== 'move') continue;
    let a = e.dir === 'back' ? k.angle + Math.PI : k.angle;
    if (e.dir === 'target') { const f = raidNearest(s); if (f) a = k.angle = Math.atan2(f.y - s.y, f.x - s.x); }
    k.mx = Math.cos(a) * e.speed; k.my = Math.sin(a) * e.speed; k.move = e.dur;
  }
  if (k.move > 0) { k.move--; moveEntity(s, k.mx * RAID_STEP, k.my * RAID_STEP); }
  s.moving = false;
  if (k.step + 1 >= v.time) s.skill = { code: 0 };
  return true;
}
function raidNearest(s) {
  let best = null, bd = RAID_SKILL_TARGET * RAID_SKILL_TARGET;
  for (const e of Raid.enemies.values()) { const d = dist2(e.x, e.y, s.x, s.y); if (!e.dead && d < bd) { best = e; bd = d; } }
  return best;
}

const Raid = {
  sim: null,          // 예측한 내 상태(명령 단위)
  prev: null,         // 직전 명령의 위치(그릴 때 사이를 이음)
  err: null,          // 보정으로 생긴 차이(빠르게 0으로 줄임)
  pending: [],        // 서버가 아직 처리하지 않은 명령 [번호, 명령]
  outbox: [], seq: 0, acc: 0, held: 0, myId: 0,
  skillKey: 0,        // 눌러 둔 스킬 code(다음 명령에 실음)
  over: false, overT: 0,
  weapons: [],
  others: new Map(),  // player_id -> 다른 참가자
  enemies: new Map(), // 적 번호 -> 적(G.enemies와 같은 물체)
  clock: { offset: null }, worldT: 0,   // 서버 틱 시각(초)
  later: [],          // 그리는 시각이 되면 실행할 일 [시각, 함수]

  onWorld(m) {
    if (!Net.playing || !m.self) return;
    if (m.full) this.begin(m);
    else if (!G || !G.raid) return;
    for (const id of m.removedPlayers) this.others.delete(id);
    for (const p of m.players) this.onPlayer(p);
    if (!m.full) this.reconcile(m.self);
    this.onEnemies(m);
    for (const s of m.shots) this.onShot(s);
    for (const id of m.endedShots) this.endShot(id);
    for (const ev of m.events) this.onEvent(ev);
    G.kills = m.kills;
    if (m.coop) this.onCoop(m.coop);
    if (m.over && !this.over) {
      this.over = true; this.overT = RAID_OVER_DELAY;
      if (this.coop) saveRecord('coopWave', this.coop.won ? this.coop.wave : this.coop.wave - 1);   // 끝낸 웨이브 수
    }
  },
  // 협동 방: 수호석(그림은 혼자 하기와 같음, 막는 물체는 아님 — 서버와 같게)과 웨이브
  onCoop(c) {
    this.coop = c;
    if (!G.crystal) { G.crystal = { type: 'crystal', x: c.crystalX, y: c.crystalY, r: 20, solid: false, noShot: true, chp: c.crystalHp, cmax: c.crystalMax, flash: 0 }; G.objects.push(G.crystal); }
    if (c.crystalHp < G.crystal.chp) G.crystal.flash = 0.12;
    G.crystal.chp = c.crystalHp; G.crystal.cmax = c.crystalMax;
  },
  onPlayer(p) {
    const me = p.playerId === this.myId;
    if (!me) this.addSample(p);
    const o = me ? PLAYER : this.others.get(p.playerId);
    o.hp = p.hp; o.maxHp = p.maxHp; o.down = p.down; o.revive = p.revivePercent;
  },

  begin(m) {
    const coop = Net.room.mode === 'ROOM_COOP';
    MAP_W = m.map.width; MAP_H = m.map.height;
    const map = { T: new Uint8Array(m.map.cells), rooms: [], spawn: { x: 0, y: 0, w: 0, h: 0 }, boss: { x: 0, y: 0, w: 0, h: 0 } };
    const job = jobKey((Net.me() || {}).job);   // 서버도 방에서 고른 직업으로 무기를 정함
    PLAYER = newPlayer(job); PLAYER.bag.fill(null); PLAYER.gold = 0; PLAYER.aug = {};
    G = baseG('raid', { name: coop ? '협동 모드' : '생존 모드', hpMul: 1, enemies: [], cap: 0, rescuePal: null }, map, coop ? THEMES.dungeon : THEMES.forest);
    G.raid = true;
    this.weapons = RAID_DATA.jobs[job].map(k => createItem(k));   // 서버 RaidGame::AddPlayer와 같게(raid.js jobs)
    this.enemies = new Map(); this.later = []; this.clock = { offset: null }; this.worldT = m.tick * RAID_TICK; this.over = false; this.coop = null;
    this.sim = { r: PLAYER.r, job }; this.load(m.self); this.skillKey = 0;
    this.prev = { x: this.sim.x, y: this.sim.y }; this.err = { x: 0, y: 0 };
    this.pending = []; this.outbox = []; this.seq = m.self.ackSeq; this.acc = 0; this.held = 0; this.myId = m.self.playerId;
    this.others = new Map();
    this.show(0);
    finishSetup();
    STATE = 'play';
  },
  load(self) {
    const s = this.sim, k = self.skill || {}, cds = k.cooldowns || [];
    Object.assign(s, { x: self.x, y: self.y, dir: self.direction, dash: self.dashSteps, dashCd: self.dashCooldown, slot: self.weaponSlot, down: self.down, dashBuf: self.dashBuffer, atk: { ...self.attack } });
    s.skillCd = Array.from({ length: RAID_ULT }, (_, i) => cds[i] || 0);
    s.skill = k.code ? { code: k.code, def: raidSkill(s.job, k.code), step: k.step || 0, next: k.next || 0, angle: k.angle || 0, mx: k.moveX || 0, my: k.moveY || 0, move: k.moveLeft || 0 } : { code: 0 };
  },

  // 서버가 처리한 곳부터 남은 명령을 다시 적용. 그려지던 위치와의 차이는 err에 담아 서서히 없앰
  reconcile(self) {
    const s = this.sim, x = s.x, y = s.y;
    this.pending = this.pending.filter(([seq]) => seq > self.ackSeq);
    this.load(self);
    for (const [, cmd] of this.pending) this.step(cmd);
    const dx = x - s.x, dy = y - s.y;
    if (!dx && !dy) return;
    this.prev.x -= dx; this.prev.y -= dy;
    if (Math.hypot(dx + this.err.x, dy + this.err.y) > RAID_SNAP) this.err = { x: 0, y: 0 };
    else { this.err.x += dx; this.err.y += dy; }
  },

  // 매 프레임. control이 false면(메뉴 등) 움직이지 않는 명령을 보냄 — 게임은 멈추지 않음
  update(dt, control) {
    if (G.crystal) G.crystal.flash -= dt;
    if (this.over && (this.overT -= dt) <= 0) { STATE = 'gameover'; return; }
    if (control && kp(...KEYS.dash)) this.held |= 16;
    if (control && kp(...KEYS.swap) && !this.sim.down) { this.held ^= 64; SFX.play('equip'); }
    const p = PLAYER;
    if (control && kp(...KEYS.attack)) p.tap = true;   // 명령 사이에 눌렀다 떼도 놓치지 않게
    if (control) this.skillKey = this.pressedSkill() || this.skillKey;
    p.invuln -= dt; p.flash -= dt; p.muzzle -= dt; p.aimT -= dt;
    p.recoil = (p.recoil || 0) - dt; if (p.recoil <= 0) p.swing -= dt;   // 역경직은 그림만(위치는 서버)
    this.acc += dt;
    while (this.acc >= RAID_STEP) { this.acc -= RAID_STEP; this.command(control); }
    if (this.outbox.length >= RAID_BATCH) this.flush();
    const f = Math.exp(-dt * 12);
    this.err.x *= f; this.err.y *= f;
    this.show(dt);
    for (const o of this.others.values()) { this.interpolate(o, dt); updateAction(o, dt); }
    updateAction(p, dt);   // 스킬 그림(위치는 서버·예측)
    const t = this.drawTime();
    this.later = this.later.filter(([at, run]) => { if (at > t) return true; run(); return false; });
    for (const e of this.enemies.values()) this.moveEnemy(e, t, dt);
    G.enemies = [...this.enemies.values()];
  },
  command(control) {
    const axis = (neg, pos) => 1 + (control ? (kd(...pos) ? 1 : 0) - (kd(...neg) ? 1 : 0) : 0);
    const p = PLAYER, s = this.sim;
    if (this.over) return;
    let cmd = axis(KEYS.left, KEYS.right) | axis(KEYS.up, KEYS.down) << 2 | this.held;
    const dir = RAID_DIR_OF[(cmd >> 2) & 3][cmd & 3], face = RAID_DIRS[dir !== 8 && s.dash === 0 ? dir : s.dir];
    p.dir = { x: face[0], y: face[1] };
    const w = this.weapons[s.slot ^ (cmd & 64 ? 1 : 0)].w, input = control ? attackInput(p, s.atk, w, p.tap || kd(...KEYS.attack)) : { held: false, aim: 0 };
    if (input.held) cmd |= 32;
    if (input.held || s.atk.buffer > 0 || s.atk.charge > 0) cmd |= this.aimIndex(input.aim) << 7;
    const code = this.takeSkill();
    if (code) cmd = (cmd & ~(0x1FF << 7)) | this.aimIndex(this.skillAim()) << 7 | code << RAID_SKILL_SHIFT;
    this.held = 0; p.tap = false;
    this.prev.x = s.x; this.prev.y = s.y;
    const wasSkill = s.skill.code, before = s.atk.charge, kind = this.step(cmd);
    if (s.skill.code && !wasSkill) beginSkill(p, s.skill.def, s.skill.angle);   // 내 스킬은 바로 그림
    else if (wasSkill && !s.skill.code && act(p).state === 'skill' && cmd & 16) actGo(p, 'free');   // 대쉬로 끊음
    p.equip.weapon = this.weapons[s.slot]; p.bag[0] = this.weapons[s.slot ^ 1];
    if (s.dashCd === RAID_DASH_COOLDOWN && s.dash > 0) { SFX.play('dash'); burst(s.x, s.y, 8, ['#ffffff', '#7cc4ff'], 80, 0.3, 3, 0); burst(s.x, s.y, 6, DUST, 50, 0.35, 3, 0); }
    chargeFx(p, before, s.atk.charge);
    if (kind) startAttack(p, kind, cmd >> 7 ? ((cmd >> 7) - 1) * Math.PI * 2 / RAID_AIM_STEPS : Math.atan2(RAID_DIRS[s.dir][1], RAID_DIRS[s.dir][0]), weaponOf(p));   // 서버와 같은 각도
    this.pending.push([++this.seq, cmd]);
    this.outbox.push(cmd);
  },
  // 명령 1개: 스킬 → (스킬이 아니면) 이동·공격. 서버 RaidGame::ApplyInput과 같은 순서
  step(cmd) {
    const s = this.sim, aim = cmd >> 7 & 0x1FF;
    if (!s.down && raidSkillStep(s, cmd >> RAID_SKILL_SHIFT & 15, !!(cmd & 16), aim ? (aim - 1) * Math.PI * 2 / RAID_AIM_STEPS : Math.atan2(RAID_DIRS[s.dir][1], RAID_DIRS[s.dir][0]))) return 0;
    return raidStep(s, cmd);
  },
  pressedSkill() {
    if (!hasSkills(PLAYER)) return 0;
    const job = jobOf(PLAYER), i = SKILL_SLOT_KEYS.findIndex(k => kp(...KEYS[k]));
    if (i >= 0) { const at = job.skills.findIndex(sk => sk.id === skillBar()[i]); return at >= 0 ? at + 1 : 0; }
    return kp(...KEYS.ult) && job.ultimate ? RAID_ULT : 0;
  },
  // 눌러 둔 스킬을 이번 명령에 실을지. 쓰는 중이면 버리고, 대기 중·대쉬 중이면 알림
  takeSkill() {
    const s = this.sim, code = this.skillKey;
    if (!code || s.down) { this.skillKey = 0; return 0; }
    if (s.skill.code) return 0;   // 스킬이 끝나면 이어서(먼저 누른 것)
    this.skillKey = 0;
    if (s.skillCd[code - 1] > 1 || s.dash > 0) { SFX.play('error'); return 0; }   // 대기는 이번 명령에서 1 줄어든 뒤 확인(서버와 같음)
    return code;
  },
  // 가까운 적(없으면 바라보는 쪽) — 혼자 하기 castSkill과 같음
  skillAim() {
    const s = this.sim, f = raidNearest(s);
    return f ? Math.atan2(f.y - s.y, f.x - s.x) : Math.atan2(RAID_DIRS[s.dir][1], RAID_DIRS[s.dir][0]);
  },
  aimIndex(a) { return (Math.round(a / (Math.PI * 2) * RAID_AIM_STEPS) % RAID_AIM_STEPS + RAID_AIM_STEPS) % RAID_AIM_STEPS + 1; },
  // 내가 맞힌 적: 서버 답을 기다리지 않고 반응을 보이고, 경직될 적은 잠깐 그 자리에 멈춰 둠
  predictHit(e, kx, ky, hit) {
    hitReact(e, hit);
    if (e.boss || e.poise + hit.poise < e.d.poise) return;
    e.atkT = 0; e.stun = Math.max(e.stun, RAID_HIT_PIN);
    if (hit.launch) e.airT = AIR_TIME;
    e.pinT = RAID_HIT_PIN; e.kx = e.ky = 0; pushEnemy(e, kx, ky, hit);
  },
  flush() {
    let first = this.seq - this.outbox.length + 1;
    for (let i = 0; i < this.outbox.length; i += RAID_MAX_COMMANDS, first += RAID_MAX_COMMANDS)
      Net.send('GAME_INPUT', 'C_GameInput', { firstSeq: first, commands: this.outbox.slice(i, i + RAID_MAX_COMMANDS) });
    this.outbox = [];
  },
  // 예측 상태를 화면용 PLAYER에 옮김
  show(dt) {
    const p = PLAYER, s = this.sim, k = this.acc / RAID_STEP;
    p.x = lerp(this.prev.x, s.x, k) + this.err.x; p.y = lerp(this.prev.y, s.y, k) + this.err.y;
    p.atk = s.atk; p.dashCd = s.dashCd * RAID_STEP; p.dashMax = RAID_DASH_COOLDOWN * RAID_STEP;
    p.dashT = s.dash * RAID_STEP; p.dashV = { x: RAID_DIRS[s.dir][0] * RAID_DASH_SPEED, y: RAID_DIRS[s.dir][1] * RAID_DASH_SPEED };
    this.pose(p, s.dir, s.moving, dt);
    this.ghost(p, s.dash > 0, dt);
  },
  pose(p, dir, moving, dt) {
    p.dir = { x: RAID_DIRS[dir][0], y: RAID_DIRS[dir][1] }; p.moving = !!moving;
    faceMove(p);
    if (moving) p.anim += dt * 9;
  },
  ghost(p, dashing, dt) {
    p.ghostT = dashing ? (p.ghostT || 0) - dt : 0;
    if (dashing && p.ghostT <= 0) { G.ghosts.push({ x: p.x, y: p.y, flip: p.flip, face: p.face, t: GHOST_LIFE }); p.ghostT = 0.05; }
  },

  // ---------------- 이어 그리기 ----------------
  addTo(q, s) {
    const last = q[q.length - 1];
    if (last && s.t - last.t > RAID_SEND_GAP * 1.5) q.push({ ...last, t: s.t - RAID_SEND_GAP });   // 한동안 멈춰 있었음(안 바뀌면 보내지 않음)
    q.push(s);
    if (q.length > 20) q.shift();
  },
  // 보낸 쪽 시각과 내 시각의 차이. 도착 시각의 평균을 천천히 따라가고, 늦게 와서 그릴 것이 떨어졌으면 멈춘 곳(from)부터 이어 감(건너뛰지 않음)
  sync(clock, t, from) {
    const off = t - UI.t;
    if (clock.offset === null || off > clock.offset + 0.5) { clock.offset = off; return; }
    clock.offset = Math.min(clock.offset + (off - clock.offset) * 0.05, from + RAID_DELAY - UI.t);
  },
  // 시각 t의 위치를 o에 넣고 [직전 기록, 다음 기록, 그 사이의 비율]을 돌려줌
  place(o, t) {
    const q = o.samples;
    while (q.length > 2 && q[1].t <= t) q.shift();
    const a = q[0], b = q[1] || a, k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 1;
    o.x = lerp(a.x, b.x, k); o.y = lerp(a.y, b.y, k);
    return [a, b, k];
  },

  // ---------------- 다른 참가자 ----------------
  // 시각은 그 사람의 명령 번호(1/30초)로 셈 → 패킷이 몰려 와도 움직임은 고르게 이어짐
  addSample(p) {
    let o = this.others.get(p.playerId);
    if (!o) {
      const job = jobKey(p.job);
      o = { id: p.playerId, name: p.name, job, r: 9, x: 0, y: 0, anim: 0, swing: 0, flash: 0, aim: 0, aimT: 0, samples: [], offset: null, equip: { weapon: createItem(RAID_DATA.jobs[job][0]) } };
      this.others.set(p.playerId, o);
    }
    if (o.slot !== p.weaponSlot) { o.slot = p.weaponSlot; o.equip.weapon = createItem(RAID_DATA.jobs[o.job][p.weaponSlot & 1]); }
    this.addTo(o.samples, { t: p.seq * RAID_STEP, x: p.x / RAID_SCALE, y: p.y / RAID_SCALE, dir: p.direction, moving: p.moving, dashing: p.dashing });
    this.sync(o, p.seq * RAID_STEP, (o.samples[o.samples.length - 2] || o.samples[0]).t);
  },
  interpolate(o, dt) {
    const [a, b, k] = this.place(o, UI.t + o.offset - RAID_DELAY);
    o.swing -= dt; o.flash -= dt; o.aimT -= dt;
    this.pose(o, (k < 1 ? a : b).dir, k < 1 ? b.moving || a.moving : b.moving, dt);
    this.ghost(o, b.dashing && k < 1, dt);
  },

  // ---------------- 적 ----------------
  drawTime() { return UI.t + this.clock.offset - RAID_DELAY; },
  onEnemies(m) {
    const t = m.tick * RAID_TICK;
    this.sync(this.clock, t, Math.max(this.worldT, t - RAID_SEND_GAP));
    this.worldT = t;
    for (const s of m.enemies) {
      let e = this.enemies.get(s.id);
      if (!e || s.kind) {
        e = makeEnemy(s.kind, s.x / RAID_SCALE, s.y / RAID_SCALE);
        Object.assign(e, { id: s.id, maxHp: s.maxHp, alert: true, samples: [], action: 'RAID_ENEMY_NORMAL', pinT: 0, ox: 0, oy: 0 });
        this.enemies.set(s.id, e);
      }
      e.hp = s.hp; e.target = s.targetId; e.poise = s.poisePercent / 100 * e.d.poise; e.chill = s.chilled ? 1 : 0;
      this.addTo(e.samples, { t, x: s.x / RAID_SCALE, y: s.y / RAID_SCALE, moving: s.moving, action: s.action });
    }
    for (const id of m.removedEnemies) {
      const e = this.enemies.get(id);
      this.later.push([t, () => { if (this.enemies.get(id) === e) this.enemies.delete(id); }]);
    }
  },
  moveEnemy(e, t, dt) {
    const px = e.x, py = e.y, [a, b, k] = this.place(e, t), target = e.target === this.myId ? PLAYER : this.others.get(e.target);
    tickEnemyFx(e, dt);
    if (e.pinT > 0) this.movePinned(e, px, py, dt);
    else { const f = Math.exp(-dt * 10); e.ox *= f; e.oy *= f; e.x += e.ox; e.y += e.oy; }
    this.setAction(e, (k < 1 ? a : b).action, dt);
    if (e.stun > 0 || e.atkT > 0) { e.moving = false; return; }
    e.moving = k < 1 ? a.moving || b.moving : b.moving;
    if (e.moving) e.anim += dt * 7;
    const at = target || G.crystal;   // 대상이 없으면 수호석(협동)
    if (at) setFacing(e, at.x - e.x, at.y - e.y);
  },

  // 먼저 멈춰 둔 적: 보이던 자리에서 밀리기만 함. 서버 위치와의 차이는 풀린 뒤 서서히 없앰
  movePinned(e, px, py, dt) {
    const at = { x: px, y: py, r: e.r }, slow = Math.pow(0.0005, dt);
    e.pinT -= dt;
    moveEntity(at, e.kx * dt, e.ky * dt);
    e.kx *= slow; e.ky *= slow;
    e.ox = at.x - e.x; e.oy = at.y - e.y; e.x = at.x; e.y = at.y;
  },
  // 서버가 알려 준 동작을 화면 시간으로 옮김
  setAction(e, action, dt) {
    const changed = e.action !== action;
    e.action = action;
    if (action === 'RAID_ENEMY_WINDUP') { if (changed) e.atkT = COMBAT.windup; else e.atkT = Math.max(0.01, e.atkT - dt); }
    else e.atkT = 0;
    if (e.pinT > 0) { e.atkT = 0; e.stun = e.pinT; return; }
    const stunned = action === 'RAID_ENEMY_STUNNED' || action === 'RAID_ENEMY_LAUNCHED';
    if (stunned && changed) { if (e.boss) bossBreakFx(e); else if (action === 'RAID_ENEMY_LAUNCHED' && UI.t - (e.reactAt ?? -9) > 1) e.airT = AIR_TIME; }
    e.stun = stunned ? 1 : 0;
  },

  // ---------------- 적 탄 / 사건 ----------------
  onShot(s) {
    const lead = Math.min(this.pending.length * RAID_STEP, RAID_MAX_LEAD);
    G.ebullets.push({ id: s.id, x: s.x + s.vx * lead, y: s.y + s.vy * lead, vx: s.vx, vy: s.vy, life: s.life - lead, proj: s.proj, dmg: 0, t: 0 });
    if (dist2(s.x, s.y, PLAYER.x, PLAYER.y) < 520 * 520) SFX.play('eshoot');
  },
  endShot(id) {
    const b = G.ebullets.find(x => x.id === id);
    if (b) { b.dead = true; burst(b.x, b.y - 12, 5, ['#ffffff', '#f0d890'], 80, 0.25, 2, 0); }
  },
  onEvent(ev) {
    const run = () => this.play(ev);
    if (ev.targetId === this.myId && ev.type.startsWith('RAID_PLAYER') || ev.sourceId === this.myId) run();   // 내 피해와 내가 맞힌 것은 바로
    else this.later.push([this.worldT, run]);
  },
  play(ev) {
    const enemy = this.enemies.get(ev.targetId), player = ev.targetId === this.myId ? PLAYER : this.others.get(ev.targetId);
    switch (ev.type) {
      case 'RAID_ATTACK': this.playAttack(ev); break;
      case 'RAID_SKILL': { const o = this.others.get(ev.sourceId), sk = o && raidSkill(o.job || 'swordsman', ev.kind); if (sk) beginSkill(o, sk, ev.angle); break; }
      case 'RAID_ENEMY_HIT': if (enemy) this.enemyHit(enemy, ev); break;
      case 'RAID_ENEMY_DIED': if (enemy) { enemyDeathFx(enemy); this.enemies.delete(ev.targetId); } break;
      case 'RAID_PLAYER_HIT':
        if (!player) break;
        playerHitFx(player, ev.value);
        if (player === PLAYER) { player.invuln = 0.6; G.shake = Math.max(G.shake, 6); }
        break;
      case 'RAID_PLAYER_DOWN': if (player) { burst(player.x, player.y - 12, 20, ['#e8403c', '#ffffff'], 160, 0.7, 3, 300); SFX.play('die'); } break;
      case 'RAID_PLAYER_REVIVED': if (player) { burst(player.x, player.y - 12, 24, ['#62dc62', '#ffffff'], 130, 0.8, 3, -60); SFX.play('heal'); if (player === PLAYER) player.invuln = 1.5; } break;
    }
  },
  enemyHit(e, ev) {
    const w = ITEM_BASES[ev.weapon].w, own = ev.sourceId === this.myId, skill = ev.kind === RAID_KIND_SKILL;   // 스킬은 혼자 하기 스킬 피해(kind 2)처럼 보임
    const hit = { own, kind: skill ? 2 : ev.kind, launch: !skill && !!hitOf(w, ev.kind).launch, rapid: !skill && !!w.rapid, blade: !!w.melee, skill };
    if (!own || UI.t - (e.reactAt ?? -9) > 0.5) hitReact(e, hit);   // 내가 맞힌 반응은 이미 보여 줬음
    const src = this.others.get(ev.sourceId);
    if (!own && src) hitFx(e, e.x - src.x, { ...hit, other: true, wkey: ev.weapon, elem: w.elem });
    hitText(e, ev.value, hit);
  },
  playAttack(ev) {
    const o = this.others.get(ev.sourceId);
    if (!o) return;
    if (o.equip.weapon.key !== ev.weapon) o.equip.weapon = createItem(ev.weapon);
    const w = o.equip.weapon.w;
    aimAt(o, ev.angle);
    if (w.melee) slashFx(o, ev.x, ev.y, ev.angle, w, ev.kind);
    else { startSwing(o, w, ev.kind, 0); staffRelease(o, w, ev.kind, ev.angle); gunFlash(o); spawnBullet(ev.x, ev.y, ev.angle, w, 0, { ...OTHER_HIT, kind: ev.kind }); }
  },
};

// 그 자리에 누운 모습. 일으키는 중이면 머리 위에 진행 막대
function drawFallen(o) {
  const spr = getChar(jobOf(o).spr);
  shadow(o.x, o.y, o.r * 1.6);
  drawCharSprite(spr, o.x - spr.h / 2, o.y - 6, { face: 0, pose: { bob: 0, rot: Math.PI / 2, sx: 1, sy: 1 } });
  if (o.revive > 0) hudBar(Math.round(o.x - 20), Math.round(o.y - 34), 40, 5, o.revive / 100, '#62dc62');
}
function drawRaidPlayer(o) {
  if (o.down) drawFallen(o);
  else {
    shadow(o.x, o.y, o.r);
    if (o.up) drawHandWeapon(o);
    drawCharSprite(getChar(jobOf(o).spr), o.x, o.y, { moving: o.moving, anim: o.anim, flip: o.flip, face: o.face, white: o.flash > 0 });
    if (!o.up) drawHandWeapon(o);
  }
  txt(ctx, o.name, o.x, o.y - 62, { size: 10, align: 'center', color: o.down ? '#ff8080' : '#a8e8ff' });
}
function drawRaidPanel(x, w) {
  const list = [{ name: Net.user.name, hp: PLAYER.hp, maxHp: PLAYER.maxHp, down: PLAYER.down }, ...Raid.others.values()];
  const c = Raid.coop, top = c ? 44 : 28;   // 협동: 웨이브·수호석 줄
  panel(x, 8, w, top + list.length * 22, 'rgba(28,20,16,0.88)');
  if (c) {
    const lw = textWidth(ctx, tr('수호석'), 10) + 14;
    txt(ctx, T('웨이브 {0}/{1}', c.wave, COOP.maxWave), x + w - 8, 12, { size: 11, align: 'right' });
    txt(ctx, '수호석', x + 8, 28, { size: 10, color: '#7cc4ff' });
    hudBar(x + lw, 30, w - lw - 8, 7, c.crystalHp / Math.max(1, c.crystalMax), c.crystalHp / Math.max(1, c.crystalMax) < 0.3 ? '#ff5050' : '#38d0c0');
  }
  txt(ctx, G.def.name, x + 8, 12, { size: 11, color: '#f0d890' });
  if (!c) txt(ctx, T('처치 {0}', G.kills), x + w - 8, 12, { size: 10, align: 'right', color: '#d8ccb8' });
  list.forEach((o, i) => {
    const y = top + i * 22;
    txt(ctx, o.name, x + 8, y, { size: 11, color: o.down ? '#ff8080' : i ? '#a8e8ff' : '#ffffff' });
    hudBar(x + 8, y + 14, w - 16, 4, o.hp / o.maxHp, '#e8403c');
  });
}
function drawRaidNotice() {
  const p = PLAYER;
  if (!p.down || Raid.over) return;
  txt(ctx, '쓰러졌습니다', VIEW_W / 2, 300, { size: 20, align: 'center', color: '#ff8080', od: 2 });
  txt(ctx, p.revive > 0 ? T('일으키는 중... {0}%', p.revive) : T('다른 참가자가 옆에 있으면 일어납니다 (1명 {0}초, 2명 {1}초)', RAID_REVIVE_SECONDS, RAID_REVIVE_SECONDS_TWO), VIEW_W / 2, 328, { size: 12, align: 'center', color: '#ffffff' });
}
