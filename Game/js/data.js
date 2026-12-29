'use strict';
// ============================================================
//  데이터: 팔레트, 픽셀 스프라이트, 아이템, 적, 스테이지
// ============================================================
const VIEW_H = 480, TILE = 32;
// 화면 가로는 창 비율에 맞춤(4:3 ~ 20:9): 그림은 늘리지 않고 보이는 범위만 넓힘. 메뉴 화면은 가운데 640 안에 그림(UI_W)
const UI_W = 640, VIEW_MAX_W = 1068;
const viewWidthFor = (w, h) => Math.min(VIEW_MAX_W, Math.max(UI_W, Math.round(VIEW_H * w / h / 2) * 2));
let VIEW_W = viewWidthFor(window.innerWidth, window.innerHeight);
const VIEW_HOOKS = [];   // 가로가 바뀔 때 다시 계산할 것(화면 크기에 묶인 그림·버튼)
const RES = 2;   // 캔버스 픽셀 = 게임 좌표 × 2(1280×960). 캐릭터는 이 해상도로 그림
let MAP_W = 50, MAP_H = 38; // 모드에 따라 변경됨
const FONT = '"Galmuri11","Galmuri9","Malgun Gothic","Apple SD Gothic Neo",sans-serif';

// 어두운 판타지 톤(사용자 결정 2026-12-18): 대문자 = 밝은 면, 소문자 = 그늘. 캐릭터 그림은 sprites.js
const PAL = {
  K: '#16131c', W: '#f4f0e8', D: '#2a2530',
  S: '#f2cfb0', s: '#c8937a', U: '#9a6450',               // 피부
  A: '#fbefbe', a: '#dcc483', q: '#a38a52', Q: '#6e5a36', // 연노랑 머리
  V: '#eef1f5', v: '#b3bbc8', X: '#6a7282', x: '#454b58', // 은빛 판금
  T: '#dfe2e8', t: '#a4a9b6', j: '#6f7482', I: '#4c505e', // 망토
  B: '#4a6a9a', b: '#2c4064', L: '#7c9cc8',
  N: '#7a5a40', n: '#4a3424', Y: '#e8c46a', y: '#a8843c',
  R: '#b8343c', r: '#6e1c24', O: '#c97a40', o: '#8a4a24',
  G: '#6e9a56', g: '#456c3a', H: '#9cc47a',
  P: '#6a5a8c', p: '#3e3458', M: '#b05e80', m: '#70344e',
  E: '#a8b0bc', e: '#6a7280', C: '#58c0b8', c: '#2e7c78',
};

// 오브젝트 / 아이콘 (외곽선 자동)
const ICONS = {
  supply: [
    'NNNNNNNNNN',
    'NYnnnnnnYN',
    'NnNNNNNNnN',
    'NnNNYYNNnN',
    'NYYYYYYYYN',
    'NnNNYYNNnN',
    'NnNNNNNNnN',
    'NYnnnnnnYN',
    'NNNNNNNNNN',
    'nnnnnnnnnn',
  ],
  crate: [
    'NNNNNNNNNNNN',
    'NnnnnnnnnnnN',
    'NnNNNNNNNNnN',
    'NnNnNNNNnNnN',
    'NnNNnNNnNNnN',
    'NnNNNnnNNNnN',
    'NnNNNnnNNNnN',
    'NnNNnNNnNNnN',
    'NnNnNNNNnNnN',
    'NnNNNNNNNNnN',
    'NnnnnnnnnnnN',
    'nnnnnnnnnnnn',
  ],
  barrel: [
    '..nnnnnn..',
    '.nRRRRRRn.',
    'nRRRRRRRRn',
    'eeeeeeeeee',
    'nRRWRRRRRn',
    'nRRWYYRRRn',
    'nRRRYYRRRn',
    'eeeeeeeeee',
    'nRRRRRRRRn',
    '.nrrrrrrn.',
    '..nnnnnn..',
  ],
  seal: [
    '....L.....',
    '...LLC....',
    '..LLWCC...',
    '..LWLCC...',
    '.LLLCCcc..',
    '.LLCCCcc..',
    '..LCCcc...',
    '..CCccc...',
    '...Ccc....',
    '....c.....',
  ],
  totem: [
    '...eeee...',
    '..eEEEEe..',
    '.eEPPPPEe.',
    '.eEPYYPEe.',
    '.eEPPPPEe.',
    '.eEEEEEEe.',
    '.eEePPeEe.',
    '.eEEPPEEe.',
    '.eEEPPEEe.',
    '.eEePPeEe.',
    '.eEEEEEEe.',
    '.eEEEEEEe.',
    'eeEEEEEEee',
    'eEEEEEEEEe',
    'eeeeeeeeee',
  ],
  chest: [
    '.NNNNNNNNNN.',
    'NnNNNNNNNNnN',
    'NnNNNNNNNNnN',
    'YYYYYYYYYYYY',
    'NnNNNYYNNNnN',
    'NnNNNYnNNNnN',
    'NnNNNNNNNNnN',
    'nnnnnnnnnnnn',
  ],
  coin: [
    '.YYYY.',
    'YYWYYy',
    'YWYYYy',
    'YYYYYy',
    'YYYYyy',
    '.yyyy.',
  ],
  heart: [
    '.RR.RR.',
    'RWRRRRR',
    'RRRRRRR',
    '.RRRRR.',
    '..RRR..',
    '...R...',
  ],
};

const RARITY_NAME = ['일반', '고급', '희귀', '영웅', '전설', '유물'];
const RARITY_PREFIX = ['', '고급 ', '희귀 ', '영웅 ', '전설 ', '유물 '];
const RARITY_COLOR = ['#d8d8e0', '#62dc62', '#4aa8ff', '#c86cff', '#ffb030', '#ff4060'];
const RARITY_MUL = [1, 1.25, 1.55, 2.0, 2.6, 3.4];
// 장비 가격 = 기준가 × 3^등급 × 아이템별 0.8~1.2(기본 price 순서) → 등급이 높을수록 항상 비쌈, 유물 약 1.2~1.8만(사용자 결정 2026-12-30)
const RARITY_PRICE = [1, 3, 9, 27, 81, 243];
const GEAR_PRICE_BASE = 62, GEAR_PRICE_SPREAD = 0.2;
const SELL_RATE = 0.3;   // 판매가 = 구매가 30%
const MAX_RARITY = RARITY_NAME.length - 1;

const SLOT_NAME = { weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑', boots: '신발', relic: '보물', use: '소모품' };   // 보물 = 보스 전용 칸(등급 '유물'과 구분)
const EQUIP_SLOTS = ['weapon', 'helmet', 'armor', 'gloves', 'boots', 'relic'];

// 아이템 베이스
//  w: 무기 스탯 (dmg, rate=발사 간격(초), speed, spread, count, life, proj, pierce, explode, melee, range, arc)
//  s: 장비 스탯 (def 방어, hp 최대체력, spd 이동속도, dash 대쉬쿨감소(초), dmg 공격력%, rate 공격속도%)
const ITEM_BASES = {
  sword:     { slot: 'weapon', name: '기사의 검', price: 90, tier: 0, w: RAID_DATA.weapons.sword },
  crossbow:  { slot: 'weapon', name: '석궁', price: 80, tier: 0, w: RAID_DATA.weapons.crossbow },
  repeater:  { slot: 'weapon', name: '연발 석궁', price: 170, tier: 0, w: RAID_DATA.weapons.repeater },
  scatter:   { slot: 'weapon', name: '산탄 마법봉', price: 180, tier: 0, w: RAID_DATA.weapons.scatter },
  flame:     { slot: 'weapon', name: '화염 지팡이', price: 230, tier: 1, w: RAID_DATA.weapons.flame },
  bomb:      { slot: 'weapon', name: '폭발 오브', price: 260, tier: 1, w: RAID_DATA.weapons.bomb },
  lightning: { slot: 'weapon', name: '번개 지팡이', price: 300, tier: 1, w: RAID_DATA.weapons.lightning },
  greatsword:{ slot: 'weapon', name: '용살자 대검', price: 340, tier: 2, w: RAID_DATA.weapons.greatsword },
  dagger:    { slot: 'weapon', name: '암살 단검', price: 110, tier: 0, w: RAID_DATA.weapons.dagger },
  spear:     { slot: 'weapon', name: '수호자의 창', price: 150, tier: 0, w: RAID_DATA.weapons.spear },
  axe:       { slot: 'weapon', name: '전투 도끼', price: 250, tier: 1, w: RAID_DATA.weapons.axe },
  knives:    { slot: 'weapon', name: '투척 단검', price: 140, tier: 0, w: RAID_DATA.weapons.knives },
  longbow:   { slot: 'weapon', name: '장궁', price: 220, tier: 1, w: RAID_DATA.weapons.longbow },
  frost:     { slot: 'weapon', name: '얼음 지팡이', price: 260, tier: 1, w: RAID_DATA.weapons.frost },

  leather:   { slot: 'armor', name: '가죽 갑옷', price: 70, tier: 0, s: { def: 3 } },
  chain:     { slot: 'armor', name: '사슬 갑옷', price: 160, tier: 0, s: { def: 6, spd: -5 } },
  plate:     { slot: 'armor', name: '판금 갑옷', price: 290, tier: 1, s: { def: 10, hp: 20, spd: -12 } },
  robe:      { slot: 'armor', name: '마법사의 로브', price: 150, tier: 0, s: { def: 4, rate: 8 } },
  dragon:    { slot: 'armor', name: '용비늘 갑옷', price: 460, tier: 2, s: { def: 14, hp: 35, spd: -8 } },
  cap:       { slot: 'helmet', name: '가죽 모자', price: 50, tier: 0, s: { def: 1, hp: 10 } },
  helm:      { slot: 'helmet', name: '철 투구', price: 140, tier: 0, s: { def: 2, hp: 25 } },
  crown:     { slot: 'helmet', name: '용사의 투구', price: 270, tier: 1, s: { def: 4, hp: 45 } },
  hood:      { slot: 'helmet', name: '암살자 두건', price: 130, tier: 0, s: { def: 2, dmg: 6, spd: 5 } },
  horned:    { slot: 'helmet', name: '뿔 투구', price: 380, tier: 2, s: { def: 5, hp: 30, dmg: 10 } },
  shoes:     { slot: 'boots', name: '가죽 신발', price: 60, tier: 0, s: { spd: 12 } },
  swift:     { slot: 'boots', name: '질풍 장화', price: 190, tier: 1, s: { spd: 25, dash: 0.14 } },
  greaves:   { slot: 'boots', name: '철 각반', price: 130, tier: 0, s: { def: 4, hp: 15, spd: 4 } },
  shadow:    { slot: 'boots', name: '그림자 장화', price: 340, tier: 2, s: { spd: 30, dash: 0.16, def: 2 } },
  glove:     { slot: 'gloves', name: '가죽 장갑', price: 60, tier: 0, s: { dmg: 8 } },
  gauntlet:  { slot: 'gloves', name: '힘의 건틀릿', price: 210, tier: 1, s: { dmg: 18, rate: 10 } },
  marksman:  { slot: 'gloves', name: '명사수 장갑', price: 150, tier: 0, s: { rate: 14 } },
  titan:     { slot: 'gloves', name: '거인의 손아귀', price: 390, tier: 2, s: { dmg: 26, hp: 20 } },
  // 보스 전용 보물(보스를 쓰러뜨릴 때만 얻음 — tier 99라 상점·상자·일반 드롭에 안 나옴). 효과 값은 RELIC_FX
  relic_horn:  { slot: 'relic', name: '족장의 뿔피리', price: 600, tier: 99, s: { dmg: 12 } },
  relic_core:  { slot: 'relic', name: '수호의 핵', price: 600, tier: 99, s: { hp: 40 } },
  relic_eye:   { slot: 'relic', name: '심연의 눈', price: 600, tier: 99, s: { def: 2 } },
  relic_frost: { slot: 'relic', name: '서리 심장', price: 600, tier: 99, s: { def: 2 } },
  relic_seal:  { slot: 'relic', name: '황금 인장', price: 600, tier: 99, s: { def: 2 } },

  potion:    { slot: 'use', name: '체력 물약', price: 30, heal: 40 },
  bigpotion: { slot: 'use', name: '대형 물약', price: 75, heal: 100 },
};

// 적 정의
const ENEMY_DEFS = {
  goblin: { ...RAID_DATA.enemies.goblin, name: '고블린', spr: 'goblin', blood: '#46c055' },
  archer: { ...RAID_DATA.enemies.archer, name: '숲 사냥꾼', spr: 'archer', blood: '#e8403c' },
  demon: { ...RAID_DATA.enemies.demon, name: '그림자 악마', spr: 'demon', blood: '#9a48d8' },
  cultist: { ...RAID_DATA.enemies.cultist, name: '붉은 사제', spr: 'cultist', blood: '#e8403c' },
  knight: { ...RAID_DATA.enemies.knight, name: '중갑 기사', spr: 'knight', blood: '#b4bcc8' },
  boss1: { ...RAID_DATA.enemies.boss1, name: '붉은수염 족장', spr: 'king', scale: 3, blood: '#f58a28' },
  boss2: { ...RAID_DATA.enemies.boss2, name: '타락한 기사단장', spr: 'boss2', scale: 3, blood: '#b4bcc8' },
  boss3: { ...RAID_DATA.enemies.boss3, name: '심연의 마왕', spr: 'boss3', scale: 3, blood: '#c8304a' },
};

// ground = 타일 그림 종류(tiles.js), floor·wall 등 = 어두운 → 밝은 색 단계, dark = 낮에도 깔리는 어둠(0~1), fog = 안개 진하기
const THEMES = {
  forest: {   // 밤 숲의 폐허
    bg: '#0a1010', ground: 'grass', floor: ['#0c1614', '#13211c', '#1a2c24', '#22382b', '#2b4533', '#36543b', '#436444'], dirt: ['#14120f', '#1f1b16', '#2c261e', '#3a3227', '#4a4032', '#5c5040'],
    leaf: ['#14241c', '#1e3526', '#2a4830', '#3a5e3a', '#4f7846', '#6a9455'], canopy: ['#070f0e', '#0c1816', '#12231d', '#193026', '#224030'], canopyHi: ['#2e523a', '#3f6845'],
    bark: ['#0e0b0c', '#1c1615', '#2e2420', '#43352b', '#5a4838', '#75604a'], wall: ['#0b0e12', '#15191d', '#20262a', '#2d3436', '#3c4443', '#4f5751', '#666d62', '#828773'], rim: '#2a4032',
    obstacle: 'tree', liquid: ['#22455a', '#1a3648', '#6aa4b4'], liquidName: 'water', liquidRamp: ['#081620', '#0c202c', '#122e3c', '#1a3e4e', '#265364', '#3c7080'],
    niches: [], vine: ['#1a1c16', '#1e3526', '#2a4830', '#3a5e3a', '#4f7846'], vineLeaf: 0.75, vineRate: 0.55, dark: 0.4, fog: 0.22,
  },
  dungeon: {   // 푸른 돌 지하
    bg: '#07080f', ground: 'flag', floor: ['#0b0b16', '#131526', '#1b2036', '#252d48', '#303b5a', '#3f4d6f', '#536487', '#6f80a2', '#92a1bd'],
    wall: ['#08080f', '#10111d', '#191b2b', '#23273b', '#303549', '#40465f', '#545b75', '#6f7690', '#9297ab'], top: ['#06060c', '#0a0b13', '#0f101b', '#151725', '#1c1f30'], rim: '#343a52',
    obstacle: 'pillar', liquid: ['#0a090e', '#13111a', '#3a3650'], liquidName: 'pit', liquidRamp: ['#030308', '#05060c', '#080912', '#0c0e1a'],
    columns: true, niches: [0, 0, 1], glass: ['#101828'], vine: ['#2a2420', '#2c382e', '#3c4a38'], vineLeaf: 0.2, vineRate: 0.16, dark: 0.42, fog: 0.1,
  },
  castle: {   // 나무 바닥의 낡은 성
    bg: '#0c0809', ground: 'plank', floor: ['#120b0c', '#1e1312', '#2c1c18', '#3b2720', '#4c3328', '#5f4233', '#765641'],
    wall: ['#0c080c', '#171015', '#231920', '#32252d', '#43343b', '#57464b', '#6f5d5f', '#8d7b78'], top: ['#080507', '#0d090b', '#140e11', '#1c1417', '#261b1e'], rim: '#46343a',
    obstacle: 'darkpillar', liquid: ['#b8481e', '#8e3014', '#f0b860'], liquidName: 'lava', liquidRamp: ['#1a0a0a', '#341210', '#5e1e12', '#963414', '#cc5c1e', '#f09a3c', '#fbd888'],
    columns: true, niches: [0, 2, 2], glass: ['#0e1a30', '#1a2e50', '#2c4a78', '#4c74a4', '#86acd0'], cloth: ['#1e0a14', '#3a101e', '#5c1a2a', '#802838', '#a44048'],
    vine: ['#2a2420', '#38302a'], vineLeaf: 0.05, vineRate: 0.05, dark: 0.42, fog: 0.08,
  },
};

const STAGES = [
  { name: '초록 숲 전초기지', theme: 'forest', enemies: ['goblin', 'goblin', 'goblin', 'archer'], count: 16, cap: 13, boss: 'boss1', hpMul: 1,
    rescuePal: [[300, 360, 0.15, 210, 1, 1], [12, 34, 0.55, 25, 0.6, 0.7]],
    missions: [
      { type: 'collect', target: 'supply', count: 4, main: true, text: '보급품 상자 회수', reward: { gold: 80 } },
      { type: 'kill', count: 15, main: true, text: '고블린 무리 처치', reward: { gold: 60 } },
      { type: 'rescue', count: 2, main: false, text: '갇힌 주민 구출', reward: { gold: 120, item: 1 } },
      { type: 'boss', count: 1, main: false, text: '붉은수염 족장 처치', reward: { gold: 150, item: 2 } },
    ] },
  { name: '잊혀진 지하 감옥', theme: 'dungeon', enemies: ['goblin', 'archer', 'cultist', 'knight', 'demon'], count: 20, cap: 15, boss: 'boss2', hpMul: 1.35,
    rescuePal: [[300, 360, 0.15, 260, 0.3, 0.8], [12, 34, 0.55, 25, 0.4, 0.45]],
    missions: [
      { type: 'destroy', target: 'totem', count: 4, main: true, text: '어둠의 토템 파괴', reward: { gold: 120 } },
      { type: 'rescue', count: 3, main: true, text: '포로 구출', reward: { gold: 100, item: 1 } },
      { type: 'boss', count: 1, main: false, text: '타락한 기사단장 처치', reward: { gold: 250, item: 2 } },
    ] },
  { name: '심연의 마왕성', theme: 'castle', enemies: ['demon', 'cultist', 'knight', 'archer', 'demon'], count: 24, cap: 17, boss: 'boss3', hpMul: 1.7,
    rescuePal: null,
    missions: [
      { type: 'collect', target: 'seal', count: 3, main: true, text: '봉인석 수집', reward: { gold: 150 } },
      { type: 'boss', count: 1, main: true, text: '심연의 마왕 처치', reward: { gold: 400 } },
      { type: 'kill', count: 40, main: false, text: '마왕군 40마리 처치', reward: { gold: 200, item: 2 } },
    ] },
];

// 스테이지별 희귀도 가중치 [일반, 고급, 희귀, 영웅, 전설, 유물]
const RARITY_WEIGHTS = [[60, 30, 10, 0, 0, 0], [34, 37.5, 22, 5, 1.5, 0], [18, 33, 31, 13, 4, 1], [8, 26, 34, 21, 8, 3]];

// ---------------- 난이도 / 밸런스 ----------------
const DIFF = { ...RAID_DATA.tuning, capDelta: -2 };

// ---------------- 설명 / 도감 ----------------
const ITEM_DESC = {
  sword: '기사단의 기본 검. 부채꼴로 베어내며 적 탄환까지 튕겨낸다.',
  crossbow: '튼튼한 나무 석궁. 정확하고 다루기 쉽다.',
  repeater: '볼트를 빠르게 연사하는 석궁. 대신 탄이 조금 퍼진다.',
  scatter: '마력 구슬을 부채꼴로 흩뿌리는 마법봉. 근거리에서 강력하다.',
  flame: '짧은 거리에 화염을 뿜어 적을 관통한다.',
  bomb: '맞으면 폭발하는 마력 구슬을 던진다. 범위 피해.',
  lightning: '번개를 쏘아 일직선상의 적을 모두 꿰뚫는다.',
  greatsword: '용의 비늘도 가른다는 전설의 대검. 느리지만 강력하다.',
  dagger: '아주 빠르게 두 번 찌르고 크게 돌려 벤다. 사거리가 짧다.',
  spear: '길고 곧게 찌르는 창. 멀리 있는 적을 줄지어 꿰뚫는다.',
  axe: '느리지만 무거운 도끼. 적이 쉽게 경직된다.',
  knives: '단검 여러 개를 부채꼴로 던진다. 세 번째에는 더 많이 던진다.',
  longbow: '멀리 나가는 강한 화살. 두 번째 화살부터 적을 꿰뚫는다.',
  frost: '얼음 조각을 쏜다. 맞은 적은 잠시 느려진다.',
  robe: '마력이 깃든 로브. 공격 속도가 오른다.',
  dragon: '붉은 용의 비늘로 만든 갑옷. 가장 튼튼하다.',
  hood: '얼굴을 가린 두건. 몸놀림과 공격력이 오른다.',
  horned: '커다란 뿔이 달린 투구. 체력과 공격력이 함께 오른다.',
  greaves: '다리를 감싸는 철 각반. 방어력과 체력이 오른다.',
  shadow: '그림자처럼 빠른 장화. 이동과 대쉬가 빨라진다.',
  marksman: '손놀림이 빨라지는 장갑. 공격 속도가 크게 오른다.',
  titan: '거인의 힘이 담긴 장갑. 공격력이 크게 오른다.',
  leather: '가볍고 움직이기 편한 가죽 갑옷.',
  chain: '쇠사슬로 엮은 갑옷. 튼튼하지만 조금 무겁다.',
  plate: '두꺼운 판금 갑옷. 매우 튼튼하지만 움직임이 느려진다.',
  cap: '모험가들이 즐겨 쓰는 가죽 모자.',
  helm: '머리를 단단히 보호하는 철 투구.',
  crown: '전설의 용사가 썼다는 황금 투구.',
  shoes: '발이 편한 가죽 신발. 이동 속도가 오른다.',
  swift: '바람의 가호를 받은 장화. 대쉬가 빨리 돌아온다.',
  glove: '손에 착 붙는 가죽 장갑. 공격력이 오른다.',
  gauntlet: '힘이 솟는 강철 건틀릿. 공격력과 공격 속도가 오른다.',
  potion: '체력을 40 회복하는 빨간 물약. (V 키로 빠른 사용)',
  bigpotion: '체력을 100 회복하는 고농축 보라 물약.',
  relic_horn: '고블린 족장이 부하를 부르던 뿔피리. 보스만 지니고 있다.',
  relic_core: '수호석의 심장부. 지닌 자의 상처를 천천히 메운다.',
  relic_eye: '심연을 들여다본 눈. 적의 급소가 보인다.',
  relic_frost: '얼어붙은 심장. 휘두르는 모든 것에 서리가 서린다.',
  relic_seal: '옛 왕국의 금고 인장. 금화가 저절로 모인다.',
};
// 보물 효과 값(유물 등급이면 1.2배). 설명의 {0}에 들어감
const RELIC_FX = {
  relic_horn: { v: 20, time: 3, desc: '적을 쓰러뜨리면 {1}초 동안 이동 속도 +{0}%' },
  relic_core: { v: 1, desc: '초당 체력 {0} 회복' },
  relic_eye: { v: 10, desc: '치명타 확률 {0}%(피해 2배)' },
  relic_frost: { v: 1, desc: '모든 공격에 냉기가 쌓여 적이 얼어붙음' },
  relic_seal: { v: 50, desc: '골드 획득 +{0}%' },
};
const RELIC_KEYS = Object.keys(RELIC_FX);
const ENEMY_DESC = {
  goblin: '무리 지어 달려드는 숲의 고블린. 약하지만 수가 많다.',
  archer: '거리를 유지하며 화살을 쏘는 사냥꾼.',
  demon: '매우 빠르게 달려드는 그림자 악마.',
  cultist: '세 갈래 화염구를 날리는 붉은 사제.',
  knight: '방패를 든 중갑 기사. 체력과 방어력이 높다.',
  boss1: '숲 고블린의 우두머리. 원형 탄막, 돌진, 부하 소환을 쓴다.',
  boss2: '어둠에 물든 기사단장. 부채꼴 화염과 나선 탄막을 쓴다.',
  boss3: '마왕성의 주인. 나선·원형 탄막, 돌진, 악마 소환을 쓴다.',
};
const CODEX_OBJECTS = [
  { key: 'coin', name: '골드', desc: '적과 상자에서 나온다. 상점에서 장비를 살 때 쓴다.' },
  { key: 'heart', name: '하트', desc: '주우면 체력을 15 회복한다.' },
  { key: 'crate', name: '나무 상자', desc: '부수면 골드, 물약, 하트, 장비가 나올 수 있다.' },
  { key: 'barrel', name: '폭발 통', desc: '공격하면 폭발한다! 주변의 적과 플레이어 모두 피해를 입는다.' },
  { key: 'chest', name: '보물상자', desc: '다가가면 열린다. 장비와 골드가 들어 있다.' },
  { key: 'supply', name: '보급품 상자', desc: '1스테이지 미션 아이템. 모두 회수해야 한다.' },
  { key: 'npc', name: '갇힌 주민', desc: '다가가면 구출된다. 구출 미션의 대상.' },
  { key: 'totem', name: '어둠의 토템', desc: '가까이 가면 탄막을 쏜다. 2스테이지 파괴 목표.' },
  { key: 'seal', name: '봉인석', desc: '마왕의 힘을 봉인한 수정. 3스테이지 미션 아이템.' },
];
