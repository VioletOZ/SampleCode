'use strict';
// ============================================================
//  장비 스킬(혼자 하기 전용, 온라인은 3-3에서 서버에)과 속성 효과(화상·출혈·냉기·빙결)
//  무기 = 고유 능력(누르는 스킬은 직업 스킬 — actions.js), 방어구 = 지속 스킬. 스킬 레벨 = 장비 등급 + 1. 수치는 data/raid.js의 skills
// ============================================================
const SK = RAID_DATA.skills, ST = SK.status;
const ARMOR_SLOTS = ['helmet', 'armor', 'gloves', 'boots'];
const ELEM = { flame: 'fire', bomb: 'fire', frost: 'ice', lightning: 'shock' };
const ELEM_COLOR = { fire: '#ff8a30', ice: '#a8e8ff', shock: '#9ad0ff' };
const SKILL_NAME = {
  sword: ['회전 베기', '탄 되받아치기'], greatsword: ['대지 가르기', '충격파'], dagger: ['그림자 습격', '출혈'], spear: ['돌진 찌르기', '창끝'],
  axe: ['회전 도끼', '강타'], crossbow: ['관통 볼트', '정밀 사격'], repeater: ['화살비', '약점 사격'], longbow: ['저격', '꿰뚫는 화살'],
  knives: ['칼날 폭풍', '여러 자루'], scatter: ['마력 폭발', '근접 사격'], flame: ['화염 장판', '화상'], bomb: ['유성', '불붙는 폭발'],
  lightning: ['연쇄 번개', '감전'], frost: ['서리 고리', '냉기'],
  leather: '날렵함', chain: '가시 사슬', plate: '철벽', robe: '마력 순환', dragon: '용의 숨결', cap: '행운', helm: '정신 집중', crown: '기백',
  hood: '급소', horned: '광폭', shoes: '질주', swift: '바람 칼날', greaves: '버팀', shadow: '그림자 습격', glove: '손놀림', gauntlet: '강타',
  marksman: '정조준', titan: '대지 강타',
};
// 설명의 {0} = 레벨에 따른 값
const SKILL_DESC = {
  sword: ['주변의 적을 한 바퀴 베어 초당 피해의 {0}배', '베기로 튕겨낸 적 탄을 되돌려 보냄(초당 피해의 {0}배)'],
  greatsword: ['앞으로 땅을 갈라 줄지어 선 적에게 초당 피해의 {0}배', '3타·모으기 공격 때 충격파(초당 피해의 {0}배)'],
  dagger: ['가까운 적 뒤로 순간 이동해 초당 피해의 {0}배', '맞은 적은 2초 동안 출혈(매초 초당 피해의 {0})'],
  spear: ['앞으로 돌진하며 지나간 적에게 초당 피해의 {0}배', '사거리 끝으로 맞히면 피해 +{0}%'],
  axe: ['도끼를 던져 갔다 돌아오며 초당 피해의 {0}배', '적이 더 쉽게 경직됨(+{0}%)'],
  crossbow: ['적을 모두 꿰뚫는 큰 볼트(초당 피해의 {0}배)', '치명타 확률 {0}%(피해 2배)'],
  repeater: ['조준한 곳에 화살을 쏟아부음(한 발에 초당 피해의 {0}배)', '같은 적을 계속 맞히면 피해가 쌓임(한 번에 +{0}%, 5번까지)'],
  longbow: ['멀리까지 꿰뚫는 강한 화살(초당 피해의 {0}배)', '꿰뚫은 뒤 맞는 적에게 피해 +{0}%'],
  knives: ['사방으로 단검 12자루(한 자루에 초당 피해의 {0}배)', '한 번에 던지는 단검 +{0}'],
  scatter: ['주변을 터뜨려 초당 피해의 {0}배를 주고 밀어냄', '가까운 적에게 피해 +{0}%'],
  flame: ['불타는 장판 4초(0.25초마다 초당 피해의 {0}배)', '맞은 적은 3초 동안 화상(매초 초당 피해의 {0})'],
  bomb: ['잠시 뒤 유성이 떨어져 초당 피해의 {0}배', '폭발에 맞은 적은 화상(매초 초당 피해의 {0})'],
  lightning: ['번개가 적 5명을 타고 튐(초당 피해의 {0}배)', '{0}% 확률로 옆 적에게 번개가 튐'],
  frost: ['주변을 얼려 초당 피해의 {0}배를 주고 바로 빙결', '3번 맞히면 빙결 {0}초 · 빙결 중 얼음 피해 증가'],
  leather: '대쉬 뒤 1초 동안 이동 속도 +{0}%', chain: '맞으면 가까운 적들에게 초당 피해의 {0}배', plate: '체력이 절반 이하면 받는 피해 -{0}%',
  robe: '스킬 대기 시간 -{0}%', dragon: '맞으면 {0}% 확률로 주변에 불꽃 폭발(화상)', cap: '장비가 떨어질 확률 +{0}%',
  helm: '맞은 뒤 무적 시간 +{0}%', crown: '적을 쓰러뜨리면 2초 동안 피해 +{0}%', hood: '치명타 확률 {0}%(피해 2배)',
  horned: '체력이 낮을수록 공격 속도 증가(최대 +{0}%)', shoes: '3초 동안 안 맞으면 이동 속도 +{0}%', swift: '대쉬로 지나간 적에게 초당 피해의 {0}배',
  greaves: '받는 피해 -{0}', shadow: '대쉬 뒤 1.5초 안의 첫 공격 피해 +{0}%', glove: '무기를 바꾼 뒤 2초 동안 공격 속도 +{0}%',
  gauntlet: '3타·모으기 공격 피해 +{0}%', marksman: '멀리 있는 적에게 피해 +{0}%', titan: '근접 3타에 충격파(초당 피해의 {0}배)',
};
const PCT = new Set(['spear', 'axe', 'crossbow', 'repeater', 'longbow', 'scatter', 'lightning', 'leather', 'plate', 'robe', 'dragon', 'cap', 'helm', 'crown', 'hood', 'horned', 'shoes', 'shadow', 'glove', 'gauntlet', 'marksman']);

const skillLv = it => it.rarity + 1;
const scaled = (t, L) => t.k + t.per * (L - 1);
const lvMul = L => 1 + SK.levelUp * (L - 1);
function weaponDps(p) { const w = weaponOf(p); return w.dmg * (w.count || 1) / w.rate * p.dmgMul; }
function gearLv(p, key) { for (const s of ARMOR_SLOTS) { const it = p.equip[s]; if (it && it.key === key) return skillLv(it); } return 0; }
function armorVal(p, key) { const L = gearLv(p, key); return L ? scaled(SK.armor[key], L) : 0; }
function weaponKey(p) { const it = p.equip.weapon; return it ? it.key : null; }
function passiveVal(p) { const it = p.equip.weapon; return it ? scaled(SK.passive[it.key], skillLv(it)) : 0; }

// ---------------- 설명(툴팁) ----------------
function skillValue(key, L) {
  const t = SK.passive[key] || SK.armor[key], v = scaled(t, L);
  if (key === 'flame' || key === 'bomb' || key === 'dagger') return Math.round(scaled(t, L) * 100) + '%';
  if (key === 'knives') return Math.floor(v);
  if (key === 'frost') return +(ST.freeze + ST.freezePer * (L - 1)).toFixed(1);
  return PCT.has(key) ? Math.round(v * 100) : Math.round(v * 10) / 10;
}
function skillLines(it) {
  if (it.slot === 'relic') { const f = RELIC_FX[it.key], k = it.rarity >= MAX_RARITY ? 1.2 : 1; return [`[${T('보물')}] ` + T(f.desc, Math.round(f.v * k * 10) / 10, f.time)]; }
  if (it.slot === 'use' || !SKILL_NAME[it.key]) return [];
  const L = skillLv(it), n = SKILL_NAME[it.key];
  if (it.w) return [`[${T('고유')}] ${T(n[1])} Lv${L}`, T(SKILL_DESC[it.key][1], skillValue(it.key, L))];
  return [`[${T('스킬')}] ${T(n)} Lv${L}`, T(SKILL_DESC[it.key], skillValue(it.key, L))];
}

// ---------------- 공격에 붙는 정보 ----------------
// 플레이어 공격(hit)에 무기 속성·레벨·지속 피해를 붙임
function skillTag(p, hit) {
  const it = p.equip.weapon;
  if (!it || G.raid) return hit;
  const k = it.key, L = skillLv(it), v = scaled(SK.passive[k], L);
  hit.wkey = k; hit.lv = L; hit.elem = ELEM[k] || (relicVal(p, 'relic_frost') ? 'ice' : null);   // 서리 심장: 속성 없는 무기에 냉기
  if (hit.elem === 'fire') hit.burn = weaponDps(p) * v;
  if (k === 'dagger') hit.bleed = weaponDps(p) * v;
  if (k === 'axe') hit.poise *= 1 + v;
  return hit;
}
function extraShots(p) { return !G.raid && weaponKey(p) === 'knives' ? Math.floor(passiveVal(p)) : 0; }
// 공격 속도(대기 시간에 곱함, 1보다 작으면 빨라짐)
function skillRateMul(p) {
  if (G.raid) return 1;
  let up = armorVal(p, 'horned') * (1 - p.hp / p.maxHp);
  if (G.time - (p.swapAt ?? -9) < SK.armor.glove.time) up += armorVal(p, 'glove');
  return 1 / (1 + up);
}
function skillSpeedMul(p) {
  if (G.raid) return 1;
  let up = 0;
  if (G.time - (p.dashAt ?? -9) < SK.armor.leather.time) up += armorVal(p, 'leather');
  if (G.time - (p.hurtAt ?? -9) > SK.armor.shoes.after) up += armorVal(p, 'shoes');
  if (G.time - (p.killAt ?? -9) < RELIC_FX.relic_horn.time) up += relicVal(p, 'relic_horn') / 100;
  return 1 + up;
}
function lootMul(p) { return 1 + armorVal(p, 'cap'); }
// 보물: 끼고 있으면 효과 값(유물 등급 1.2배), 아니면 0
function relicVal(p, key) { const it = p.equip.relic; return it && it.key === key ? RELIC_FX[key].v * (it.rarity >= MAX_RARITY ? 1.2 : 1) : 0; }
// 보스 처치 보상: 전설·유물 등급 보물 하나를 가방에(가득 차면 바닥에)
function grantRelic(e) {
  const it = createItem(pick(RELIC_KEYS), randi(MAX_RARITY - 1, MAX_RARITY));
  if (bagAdd(PLAYER, it)) banner('보스 보물 획득!', it.name, RARITY_COLOR[it.rarity]);
  else dropPickup({ kind: 'item', item: it }, e.x, e.y);
  discover('items', it.key);
}

// 내 공격 피해 보정(치명타·거리·누적 등)
function hitBonus(e, dmg, hit) {
  if (!hit.own) return dmg;
  const p = PLAYER, d = Math.hypot(e.x - p.x, e.y - p.y), k = hit.wkey, v = k ? scaled(SK.passive[k], hit.lv) : 0;
  let m = 1;
  if (hit.elem === 'ice' && e.frozen > 0) m *= 1 + ST.frozenBonus + ST.frozenBonusPer * (hit.lv - 1);
  if (k === 'spear' && !hit.skill && d > weaponOf(p).range * (1 - SK.passive.spear.zone)) m *= 1 + v;
  if (k === 'scatter' && d < SK.passive.scatter.near) m *= 1 + v;
  if (k === 'longbow' && hit.chained && !hit.skill) m *= 1 + v;
  if (k === 'repeater' && !hit.skill) { p.focusN = p.focus === e ? Math.min(SK.passive.repeater.max, p.focusN + 1) : 0; p.focus = e; m *= 1 + v * p.focusN; }
  if (hit.kind === 3 && !hit.rapid || hit.kind === KIND_CHARGE) m *= 1 + armorVal(p, 'gauntlet');
  if (d > SK.armor.marksman.far) m *= 1 + armorVal(p, 'marksman');
  if (G.time - (p.killAt ?? -9) < SK.armor.crown.time) m *= 1 + armorVal(p, 'crown');
  if (p.shadowReady && G.time - p.dashAt < SK.armor.shadow.time) { m *= 1 + armorVal(p, 'shadow'); p.shadowReady = false; }
  if (Math.random() < (k === 'crossbow' ? v : 0) + armorVal(p, 'hood') + relicVal(p, 'relic_eye') / 100) {
    m *= 2;
    G.texts.push({ x: e.x, y: e.y - e.spr.h - 6, s: '치명타!', color: '#ff9030', size: 11, t: 0.6 });
  }
  return dmg * m;
}

// ---------------- 속성 효과 ----------------
function statusFx() { return { burnT: 0, burnDps: 0, bleedT: 0, bleedDps: 0, dotAcc: 0, cold: 0, frozen: 0, thaw: 0 }; }
function freeze(e, L) {
  e.frozen = (ST.freeze + ST.freezePer * (L - 1)) * (e.boss ? ST.freezeBoss : 1);
  e.cold = 0; e.atkT = 0; e.windup = 0; e.chargeT = 0; e.moving = false;
  burst(e.x, e.y - e.spr.h / 2, 12, ['#ffffff', '#a8e8ff', '#5ab4e0'], 90, 0.4, 3, 0);
  SFX.play('spark');
}
function applyStatus(e, hit, dmg) {
  if (e.dead) return;
  if (hit.burn) { e.burnDps = e.burnT > 0 ? Math.max(e.burnDps, hit.burn) : hit.burn; e.burnT = ST.burnTime; }
  if (hit.bleed) { e.bleedDps = e.bleedT > 0 ? Math.max(e.bleedDps, hit.bleed) : hit.bleed; e.bleedT = ST.bleedTime; }
  if (hit.elem === 'ice' && e.frozen <= 0 && e.thaw <= 0) {
    e.chill = Math.max(e.chill, ST.coldTime);
    if (hit.freeze || ++e.cold >= ST.freezeStacks) freeze(e, hit.lv || 1);
  }
  if (hit.elem === 'shock' && !hit.skill && Math.random() < scaled(SK.passive.lightning, hit.lv)) {
    const o = nearestOther(e, SK.passive.lightning.range, []);
    if (o) { boltFx([e, o]); damageEnemy(o, dmg * SK.passive.lightning.dmg, o.x - e.x, o.y - e.y); }
  }
}
// 지속 피해·빙결 시간. 얼어 있거나 지속 피해로 쓰러졌으면 true(이번 프레임 행동 없음)
function tickStatus(e, dt) {
  e.thaw -= dt; e.burnT -= dt; e.bleedT -= dt;
  if (e.chill <= 0) e.cold = 0;
  if (e.frozen > 0) {
    e.frozen -= dt;
    if (e.frozen <= 0) { e.thaw = ST.thaw; e.chill = 0; playFx('shatter', e.x, e.y + 4); burst(e.x, e.y - e.spr.h / 2, 16, ['#ffffff', '#a8e8ff', '#7cc4ff'], 150, 0.45, 3, 260); }
  }
  if (e.burnT > 0 && Math.random() < dt * 14) addParticle(e.x + rand(-e.r, e.r), e.y - rand(4, e.spr.h), rand(-8, 8), -rand(30, 60), pick(['#ffd060', '#ff8a30', '#e8403c']), 0.4, 2);
  if (e.bleedT > 0 && Math.random() < dt * 6) addParticle(e.x + rand(-4, 4), e.y - rand(6, 14), 0, 20, e.d.blood, 0.4, 2, 200);
  e.dotAcc += dt;
  if (e.dotAcc >= ST.dotTick) {
    e.dotAcc -= ST.dotTick;
    const amt = ((e.burnT > 0 ? e.burnDps : 0) + (e.bleedT > 0 ? e.bleedDps : 0)) * ST.dotTick;
    if (amt > 0) {
      const real = Math.max(1, Math.round(amt));
      e.hp -= real;
      G.texts.push({ x: e.x + rand(-6, 6), y: e.y - e.spr.h + 4, s: String(real), color: e.burnT > 0 ? '#ff9a40' : '#e05060', size: 10, t: 0.5 });
      if (e.hp <= 0) killEnemy(e);
    }
  }
  return e.dead || e.frozen > 0;
}
function drawStatus(e) {
  if (e.burnT > 0) { ctx.fillStyle = `rgba(255,110,20,${0.1 + 0.06 * Math.sin(UI.t * 30)})`; ctx.beginPath(); ctx.ellipse(e.x, e.y - e.spr.h / 2, e.spr.w / 2 + 2, e.spr.h / 2 + 2, 0, 0, Math.PI * 2); ctx.fill(); }
  if (e.frozen <= 0) return;
  const w = e.spr.w + 6, h = e.spr.h + 2, x = Math.round(e.x - w / 2), y = Math.round(e.y - h + 3);
  ctx.fillStyle = 'rgba(150,220,255,0.45)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(230,250,255,0.9)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(x + 2, y + 2, 2, h * 0.5); ctx.fillRect(x + 5, y + 2, w * 0.3, 2);
}

// ---------------- 방어구·이동 연동 ----------------
function onDashStart(p) { p.dashAt = G.time; p.shadowReady = gearLv(p, 'shadow') > 0; p.windHit = []; }
function onDashTick(p) {
  if (G.raid || !gearLv(p, 'swift')) return;
  p.windHit ||= [];
  const dmg = weaponDps(p) * armorVal(p, 'swift');
  for (const e of G.enemies) {
    if (e.dead || p.windHit.includes(e) || dist2(e.x, e.y, p.x, p.y) > (e.r + p.r + 10) ** 2) continue;
    p.windHit.push(e);
    damageEnemy(e, dmg, e.x - p.x, e.y - p.y, { own: true, kind: 1, poise: 1, launch: false, chained: true, skill: true });
    burst(e.x, e.y - 12, 6, ['#ffffff', '#c8f0ff'], 120, 0.25, 2, 0);
  }
}
// 받는 피해 줄이기(판금·철 각반)
function defendHit(p, real) {
  if (G.raid) return real;
  if (p.hp <= p.maxHp / 2) real *= 1 - armorVal(p, 'plate');
  return Math.max(1, Math.round(real - armorVal(p, 'greaves')));
}
function onHurt(p) {
  p.hurtAt = G.time;
  if (G.raid) return;
  p.invuln *= 1 + armorVal(p, 'helm');
  if (gearLv(p, 'chain')) {
    const dmg = weaponDps(p) * armorVal(p, 'chain');
    for (const e of G.enemies) if (!e.dead && dist2(e.x, e.y, p.x, p.y) < (SK.armor.chain.range + e.r) ** 2) damageEnemy(e, dmg, e.x - p.x, e.y - p.y);
  }
  const L = gearLv(p, 'dragon');
  if (L && Math.random() < armorVal(p, 'dragon')) {
    const dps = weaponDps(p);
    explode(p.x, p.y, SK.armor.dragon.radius, dps * SK.armor.dragon.dmg * lvMul(L), false, { own: true, kind: 1, poise: 1, launch: false, chained: true, skill: true, elem: 'fire', lv: L, burn: dps * 0.15 });
  }
}
function onKill() { PLAYER.killAt = G.time; }
// 근접 3타·모으기 마무리 충격파(대검 고유·거인의 손아귀)
function meleeFinisher(p, ang, range, kind) {
  if (G.raid || (kind !== 3 && kind !== KIND_CHARGE)) return;
  const gs = weaponKey(p) === 'greatsword' ? passiveVal(p) : 0, ti = armorVal(p, 'titan');
  if (!gs && !ti) return;
  const x = p.x + Math.cos(ang) * range * 0.7, y = p.y + Math.sin(ang) * range * 0.7, r = Math.max(gs ? SK.passive.greatsword.radius : 0, ti ? SK.armor.titan.radius : 0);
  slamFx(x, y, r * 1.4);
  areaHit(x, y, r, weaponDps(p) * (gs + ti), { own: true, kind: 1, poise: 2, launch: false, chained: true, skill: true });
}
// 기사의 검: 튕겨낸 적 탄을 되돌림
function reflectShot(b) {
  if (G.raid || weaponKey(PLAYER) !== 'sword') return;
  const a = Math.atan2(-b.vy, -b.vx), sp = Math.hypot(b.vx, b.vy) * 1.4;
  G.bullets.push({ own: 'p', x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: weaponDps(PLAYER) * passiveVal(PLAYER), life: 1, max: 1,
    proj: 'bolt', pierce: false, explode: 0, hit: [], ang: a, size: 1, how: { own: true, kind: 1, poise: 1, launch: false, chained: true, skill: true } });
}

// ---------------- 범위 판정·대상 찾기 ----------------
function areaHit(x, y, r, dmg, hit) {
  let n = 0;
  for (const e of G.enemies) if (!e.dead && dist2(e.x, e.y, x, y) < (r + e.r) ** 2) { damageEnemy(e, dmg, e.x - x, e.y - y, hit); n++; }
  for (const o of G.objects) if (!o.dead && o.hp !== undefined && dist2(o.x, o.y, x, y) < (r + o.r) ** 2) damageObject(o, dmg);
  return n;
}
// 시작점에서 각도 방향 길이·폭 안의 적
function lineHit(x, y, ang, len, width, dmg, hit) {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  for (const e of G.enemies) {
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y, along = dx * cx + dy * cy;
    if (along > -e.r && along < len + e.r && Math.abs(dx * cy - dy * cx) < width / 2 + e.r) damageEnemy(e, dmg, cx, cy, hit);
  }
}
function nearestOther(from, range, skip) {
  let best = null, bd = range * range;
  for (const e of G.enemies) { if (e.dead || e === from || skip.includes(e)) continue; const d = dist2(e.x, e.y, from.x, from.y); if (d < bd) { bd = d; best = e; } }
  return best;
}
// 가까운 적(벽 무시)
function nearestFoe(p, range) { return nearestOther(p, range, []); }
function boltFx(points) { (G.skillFx ||= []).push({ type: 'bolt', pts: points.map(e => ({ x: e.x, y: e.y - 12 })), t: 0.25 }); SFX.play('spark'); }
function ringFx(x, y, r, color) { (G.skillFx ||= []).push({ type: 'ring', x, y, r, color, t: 0.35, max: 0.35 }); }

// 번개·고리 그림(고유 효과)
function updateSkills(dt) {
  if (!G.skillFx) return;
  for (const f of G.skillFx) f.t -= dt;
  G.skillFx = G.skillFx.filter(f => f.t > 0);
}
function drawSkills() {
  if (!G.skillFx) return;
  for (const f of G.skillFx) {
    if (f.type === 'bolt') {
      ctx.strokeStyle = `rgba(200,235,255,${Math.min(1, f.t * 5)})`; ctx.lineWidth = 2; ctx.beginPath();
      f.pts.forEach((q, i) => { if (!i) { ctx.moveTo(q.x, q.y); return; } const o = f.pts[i - 1]; ctx.lineTo((o.x + q.x) / 2 + rand(-6, 6), (o.y + q.y) / 2 + rand(-6, 6)); ctx.lineTo(q.x, q.y); });
      ctx.stroke();
    } else if (f.type === 'ring') {
      const k = 1 - f.t / f.max;
      ctx.strokeStyle = `rgba(${f.color},${1 - k})`; ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r * k, f.r * k * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
