// 직업·스킬 수치. 혼자 하기(브라우저)가 읽고, 온라인은 서버(Raid/RaidData·RaidSkill)가 같은 파일을 읽음. 대입하는 값은 JSON 문법이어야 함(주석·끝 쉼표 금지)
// 스킬 = 이벤트 목록(at = 시작 뒤 초). 실행기는 js/actions.js 하나 — 스킬을 늘릴 때 코드는 바꾸지 않음
//   move  {dur, speed, dir: aim|target|back}            캐릭터 이동
//   hit   {shape: arc|circle|line, range, arc, width, ahead, dmg, launch, poise}   판정 1회(dmg = 무기 1타 배율)
//   wave  {speed, life, width, dmg}                  날아가는 검기(관통, 적마다 1번)
//   pull  {dur, radius, ahead, power}                주변 적을 앞쪽 한 점으로 끌어당김(보스 제외)
//   guard {dur, counter: hit}                        이 동안 맞으면 피해 없이 반격(counter) 후 끝
//   raise {dur}                                      무기를 머리 위로 치켜든 자세
//   skyfall {count, radius, range, fall, every, dmg, look, center} 하늘에서 떨어져 꽂힘(look: sword·arrow·bolt·meteor).
//     center: self(주변 적 먼저 노림)·ahead(앞쪽 ahead 거리 둘레)·screen(지금 화면 전체). center 없이 ahead면 앞쪽 한 곳
//   판정 이벤트 공통: dmg = 무기 1타 × 발 수 배율, poise, launch, elem(ice·fire)
//   shoot {count, spread, dmg, speed, proj, pierce, explode, size}  바라보는 쪽 부채꼴로 발사(빠진 값은 든 무기 값)
//   chain {range, jump, count, falloff, dmg}         range 안 가장 가까운 적에 번개 → jump 안의 안 맞은 적으로 count번 튐(튈 때마다 피해 × falloff)
//   swing {move, arc, power} / fx {shake, freeze, ring, ahead, pop}    그림·화면 효과(판정 없음, 서버는 무시). pop = 타격 그림(js/fx.js FX_SHEETS)
//   그림만(서버는 무시, 이름은 js/fx.js SPELL_FX): 모든 이벤트 vfx·vfxSize·vfxDur·vfxRot(그 자리=ahead에 이펙트, Rot면 바라보는 쪽),
//     shoot boom(터질 때)·impact(맞은 자리)·flash(총구 불꽃 크기), chain bolt(번개 줄), skyfall sky·skySize(떨어지는 곳)·land(착지 타격 그림), look fire·shock = 떨어지는 그림 없음
// spr = 캐릭터 그림, start = 혼자 하기 시작 무기(온라인 방 무기 2개는 raid.js jobs — 서버도 읽음), weapons = 쓸 수 있는 무기(계열)
// bar = C·V 칸 기본 스킬, ultimate = F 필살기(직업마다 1개). time = 스킬 길이, cancel = 이 시각부터 대쉬로 끊을 수 있음, iframe = [시작, 끝] 무적
const CLASS_DATA = {
  "swordsman": {
    "name": "검사",
    "spr": "player",
    "start": "sword",
    "weapons": ["sword", "greatsword", "dagger", "spear", "axe"],
    "bar": ["rising", "gale"],
    "ultimate":
      {"id": "skyfall", "name": "천검 강림", "desc": "검을 높이 치켜들어 하늘에서 거대한 검들을 떨어뜨린다", "cd": 60, "time": 1.5, "cancel": 1.5, "iframe": [0, 1.5], "events": [
        {"at": 0, "type": "raise", "dur": 1.2},
        {"at": 0, "type": "fx", "shake": 4, "freeze": 0.1},
        {"at": 0.3, "type": "skyfall", "count": 14, "radius": 230, "range": 46, "fall": 0.32, "every": 0.05, "dmg": 3.0, "launch": true, "poise": 3, "sky": "holy-pillar", "skySize": 90},
        {"at": 1.15, "type": "skyfall", "count": 1, "radius": 0, "ahead": 36, "range": 110, "fall": 0.3, "every": 0, "dmg": 6.0, "launch": true, "poise": 4, "big": true},
        {"at": 1.45, "type": "fx", "shake": 16, "freeze": 0.12}
      ]},
    "skills": [
      {"id": "rising", "name": "하늘 가르기", "desc": "앞을 크게 올려 베어 적을 띄운다", "cd": 4, "time": 0.32, "cancel": 0.22, "events": [
        {"at": 0, "type": "swing", "move": "up", "arc": 2.4, "power": 3},
        {"at": 0.07, "type": "hit", "shape": "arc", "range": 72, "arc": 2.4, "dmg": 1.8, "launch": true, "poise": 3}
      ]},
      {"id": "gale", "name": "질풍참", "desc": "앞으로 순식간에 달려 나가며 지나간 길을 벤다", "cd": 6, "time": 0.34, "cancel": 0.24, "iframe": [0, 0.2], "events": [
        {"at": 0, "type": "swing", "move": "thrust", "arc": 0.6, "power": 3},
        {"at": 0, "type": "move", "dur": 0.16, "speed": 760, "dir": "aim"},
        {"at": 0.16, "type": "hit", "shape": "line", "range": 140, "width": 46, "ahead": -125, "dmg": 2.2, "poise": 2}
      ]},
      {"id": "whirl", "name": "선풍", "desc": "제자리에서 네 번 회전하며 주변을 벤다", "cd": 8, "time": 0.6, "cancel": 0.5, "events": [
        {"at": 0, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.08, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
        {"at": 0.2, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.2, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
        {"at": 0.32, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.32, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
        {"at": 0.44, "type": "swing", "move": "spin", "arc": 6.3, "power": 3},
        {"at": 0.44, "type": "hit", "shape": "circle", "range": 78, "dmg": 1.3, "launch": true, "poise": 2}
      ]},
      {"id": "crescent", "name": "초승 검기", "desc": "초승달 모양의 검기를 날려 줄지은 적을 꿰뚫는다", "cd": 5, "time": 0.3, "cancel": 0.2, "events": [
        {"at": 0, "type": "swing", "move": "slash", "arc": 2.2, "power": 3},
        {"at": 0.08, "type": "wave", "speed": 430, "life": 0.6, "width": 48, "dmg": 2.4}
      ]},
      {"id": "quake", "name": "대지 균열", "desc": "뛰어올라 내려찍어 충격파로 주변을 띄운다", "cd": 10, "time": 0.56, "cancel": 0.44, "iframe": [0.04, 0.3], "events": [
        {"at": 0, "type": "swing", "move": "slam", "arc": 1.6, "power": 3},
        {"at": 0, "type": "move", "dur": 0.24, "speed": 260, "dir": "aim"},
        {"at": 0.3, "type": "hit", "shape": "circle", "range": 96, "ahead": 30, "dmg": 3.0, "launch": true, "poise": 3, "vfx": "consecration", "vfxSize": 230, "vfxDur": 0.9},
        {"at": 0.3, "type": "fx", "shake": 9, "freeze": 0.05}
      ]},
      {"id": "parry", "name": "흘려 베기", "desc": "자세를 잡고 기다리다 공격을 받으면 흘리고 크게 되벤다", "cd": 9, "time": 0.8, "cancel": 0.8, "events": [
        {"at": 0, "type": "guard", "dur": 0.7, "counter": {"type": "hit", "shape": "arc", "range": 96, "arc": 3.6, "dmg": 4.0, "launch": true, "poise": 3}}
      ]},
      {"id": "vortex", "name": "소용돌이 검", "desc": "칼바람으로 주변 적을 끌어모은 뒤 한꺼번에 벤다", "cd": 14, "time": 0.62, "cancel": 0.52, "events": [
        {"at": 0, "type": "pull", "dur": 0.34, "radius": 170, "ahead": 40, "power": 340, "vfx": "black-hole", "vfxSize": 170, "vfxDur": 0.42},
        {"at": 0, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.2, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.38, "type": "swing", "move": "spin", "arc": 6.3, "power": 3},
        {"at": 0.4, "type": "hit", "shape": "circle", "range": 84, "ahead": 30, "dmg": 2.6, "launch": true, "poise": 3},
        {"at": 0.4, "type": "fx", "shake": 6, "freeze": 0.04}
      ]}
    ]
  },
  "archer": {
    "name": "슈터",
    "spr": "shooter",
    "start": "crossbow",
    "weapons": ["crossbow", "repeater", "longbow", "knives"],
    "bar": ["spread", "backstep"],
    "ultimate":
      {"id": "arrowstorm", "name": "미니건 난사", "desc": "미니건을 꺼내 전방 부채꼴로 탄을 끝없이 퍼붓는다", "cd": 60, "time": 1.6, "cancel": 1.6, "iframe": [0, 1.6], "events": [
        {"at": 0, "type": "fx", "shake": 3, "freeze": 0.08},
        {"at": 0.12, "type": "fx", "ahead": 22, "vfx": "muzzle", "vfxSize": 96, "vfxRot": true, "vfxDur": 1.3},
        {"at": 0.15, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.27, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.39, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.51, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.63, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.75, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.87, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 0.99, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 1.11, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 1.23, "type": "shoot", "count": 15, "spread": 1.5, "dmg": 0.9, "speed": 620, "proj": "bullet", "pierce": true},
        {"at": 1.4, "type": "fx", "shake": 8}
      ]},
    "skills": [
      {"id": "rapid", "name": "점사", "desc": "짧은 틈에 다섯 발을 잇달아 쏜다", "cd": 4, "time": 0.5, "cancel": 0.4, "events": [
        {"at": 0.0, "type": "shoot", "count": 1, "spread": 0.06, "dmg": 1.0},
        {"at": 0.08, "type": "shoot", "count": 1, "spread": 0.06, "dmg": 1.0},
        {"at": 0.16, "type": "shoot", "count": 1, "spread": 0.06, "dmg": 1.0},
        {"at": 0.24, "type": "shoot", "count": 1, "spread": 0.06, "dmg": 1.0},
        {"at": 0.32, "type": "shoot", "count": 1, "spread": 0.06, "dmg": 1.0}
      ]},
      {"id": "spread", "name": "산탄 사격", "desc": "산탄 일곱 발을 부채꼴로 흩뿌린다", "cd": 5, "time": 0.3, "cancel": 0.2, "events": [
        {"at": 0, "type": "shoot", "count": 7, "spread": 1.0, "dmg": 0.9, "proj": "pellet", "flash": 64},
        {"at": 0, "type": "fx", "shake": 3}
      ]},
      {"id": "piercer", "name": "관통탄", "desc": "줄지은 적을 모두 꿰뚫는 강한 탄을 쏜다", "cd": 6, "time": 0.4, "cancel": 0.3, "events": [
        {"at": 0.12, "type": "shoot", "count": 1, "spread": 0, "dmg": 3.5, "speed": 980, "pierce": true, "poise": 3, "proj": "bullet", "flash": 70},
        {"at": 0.12, "type": "fx", "shake": 5, "freeze": 0.05}
      ]},
      {"id": "backstep", "name": "후퇴 사격", "desc": "뒤로 뛰어 물러나며 세 발을 쏜다", "cd": 7, "time": 0.34, "cancel": 0.24, "iframe": [0, 0.2], "events": [
        {"at": 0, "type": "move", "dur": 0.16, "speed": 430, "dir": "back"},
        {"at": 0.06, "type": "shoot", "count": 3, "spread": 0.4, "dmg": 1.2}
      ]},
      {"id": "blast", "name": "유탄", "desc": "맞으면 터지는 유탄으로 주변을 함께 친다", "cd": 8, "time": 0.35, "cancel": 0.25, "events": [
        {"at": 0.1, "type": "shoot", "count": 1, "spread": 0, "dmg": 2.5, "explode": 60, "poise": 3, "proj": "orb", "boom": "fire-boom", "flash": 60},
        {"at": 0.1, "type": "fx", "shake": 4}
      ]},
      {"id": "rain", "name": "화염 지대", "desc": "앞쪽 땅에 불길을 깔아 잠시 동안 계속 태운다", "cd": 12, "time": 0.4, "cancel": 0.3, "events": [
        {"at": 0.05, "type": "skyfall", "look": "fire", "ahead": 140, "count": 7, "range": 72, "fall": 0.05, "every": 0.25, "dmg": 0.9, "poise": 1, "vfx": "ring-of-fire", "vfxSize": 190, "vfxDur": 1.85}
      ]},
      {"id": "concuss", "name": "전기 지뢰", "desc": "앞쪽에 지뢰를 던져 잠시 뒤 전기를 터뜨려 적을 띄운다", "cd": 9, "time": 0.3, "cancel": 0.2, "events": [
        {"at": 0.08, "type": "skyfall", "look": "shock", "ahead": 120, "count": 1, "range": 84, "fall": 0.6, "every": 0, "dmg": 2.6, "poise": 5, "launch": true, "vfx": "static-field", "vfxSize": 170}
      ]}
    ]
  },
  "mage": {
    "name": "마법사",
    "spr": "spirit",
    "start": "scatter",
    "weapons": ["scatter", "flame", "bomb", "lightning", "frost"],
    "bar": ["fireball", "chain"],
    "ultimate":
      {"id": "meteor", "name": "메테오 스톰", "desc": "지팡이를 치켜들어 지금 보이는 곳 전체에 메테오를 떨어뜨린다", "cd": 60, "time": 1.8, "cancel": 1.8, "iframe": [0, 1.8], "events": [
        {"at": 0, "type": "raise", "dur": 1.5},
        {"at": 0, "type": "fx", "shake": 3, "freeze": 0.1},
        {"at": 0.3, "type": "skyfall", "look": "meteor", "center": "screen", "count": 20, "range": 64, "sky": "meteor-strike", "skySize": 170, "fall": 0.55, "every": 0.06, "dmg": 3.0, "launch": true, "poise": 3, "elem": "fire"},
        {"at": 1.6, "type": "fx", "shake": 14}
      ]},
    "skills": [
      {"id": "fireball", "name": "화염구", "desc": "부딪히면 크게 터지는 불덩이를 던진다", "cd": 4, "time": 0.35, "cancel": 0.25, "events": [
        {"at": 0.1, "type": "shoot", "count": 1, "spread": 0, "dmg": 2.6, "speed": 380, "proj": "flame", "explode": 56, "elem": "fire", "poise": 2, "boom": "fire-boom"},
        {"at": 0.1, "type": "fx", "shake": 3}
      ]},
      {"id": "icelance", "name": "얼음 창", "desc": "적을 꿰뚫고 얼리는 얼음 창을 날린다", "cd": 6, "time": 0.35, "cancel": 0.25, "events": [
        {"at": 0.1, "type": "shoot", "count": 1, "spread": 0, "dmg": 2.4, "speed": 760, "proj": "ice", "pierce": true, "elem": "ice", "size": 2, "poise": 2, "impact": "ice-burst"}
      ]},
      {"id": "thunder", "name": "낙뢰", "desc": "주변 적 다섯에게 번개를 내리꽂는다", "cd": 8, "time": 0.4, "cancel": 0.3, "events": [
        {"at": 0.1, "type": "skyfall", "look": "bolt", "count": 5, "radius": 220, "range": 36, "fall": 0.08, "every": 0.07, "dmg": 2.2, "poise": 3, "land": "zap"},
        {"at": 0.1, "type": "fx", "shake": 5}
      ]},
      {"id": "chain", "name": "연쇄 번개", "desc": "가까운 적에게 번개를 쏘아 주변 적으로 세 번 튀게 한다", "cd": 5, "time": 0.4, "cancel": 0.3, "events": [
        {"at": 0.1, "type": "chain", "range": 260, "jump": 140, "count": 3, "falloff": 0.85, "dmg": 2.2, "poise": 1.5, "bolt": "chain-bolt"}
      ]},
      {"id": "nova", "name": "서리 폭발", "desc": "주변에 냉기를 터뜨려 적을 얼린다", "cd": 10, "time": 0.4, "cancel": 0.3, "events": [
        {"at": 0.08, "type": "hit", "shape": "circle", "range": 100, "dmg": 1.8, "elem": "ice", "poise": 3},
        {"at": 0.08, "type": "fx", "shake": 6, "vfx": "frost-nova", "vfxSize": 250}
      ]},
      {"id": "barrage", "name": "마력탄 연발", "desc": "마력탄을 세 번 흩뿌린다", "cd": 7, "time": 0.5, "cancel": 0.4, "events": [
        {"at": 0.0, "type": "shoot", "count": 4, "spread": 0.5, "dmg": 0.8, "speed": 560, "proj": "magic", "vfx": "arcane-missiles", "vfxSize": 230, "vfxRot": true},
        {"at": 0.12, "type": "shoot", "count": 4, "spread": 0.5, "dmg": 0.8, "speed": 560, "proj": "magic"},
        {"at": 0.24, "type": "shoot", "count": 4, "spread": 0.5, "dmg": 0.8, "speed": 560, "proj": "magic"}
      ]},
      {"id": "gravity", "name": "중력장", "desc": "앞쪽에 적을 빨아들인 뒤 터뜨린다", "cd": 14, "time": 0.9, "cancel": 0.8, "events": [
        {"at": 0, "type": "pull", "dur": 0.7, "radius": 170, "ahead": 110, "power": 240, "vfx": "black-hole", "vfxSize": 210, "vfxDur": 0.75},
        {"at": 0.7, "type": "hit", "shape": "circle", "ahead": 110, "range": 80, "dmg": 3.0, "launch": true, "poise": 4},
        {"at": 0.7, "type": "fx", "shake": 9, "ahead": 110, "vfx": "gravity-crush", "vfxSize": 210}
      ]}
    ]
  }
};
