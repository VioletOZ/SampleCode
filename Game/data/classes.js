// 직업·스킬 수치. 혼자 하기(브라우저)가 읽고, 온라인은 서버(Raid/)가 같은 파일을 읽을 예정. 대입하는 값은 JSON 문법이어야 함(주석·끝 쉼표 금지)
// 스킬 = 이벤트 목록(at = 시작 뒤 초). 실행기는 js/actions.js 하나 — 스킬을 늘릴 때 코드는 바꾸지 않음
//   move  {dur, speed, dir: aim|target}            캐릭터 이동
//   hit   {shape: arc|circle|line, range, arc, width, ahead, dmg, launch, poise}   판정 1회(dmg = 무기 1타 배율)
//   wave  {speed, life, width, dmg}                  날아가는 검기(관통, 적마다 1번)
//   pull  {dur, radius, ahead, power}                주변 적을 앞쪽 한 점으로 끌어당김(보스 제외)
//   guard {dur, counter: hit}                        이 동안 맞으면 피해 없이 반격(counter) 후 끝
//   raise {dur}                                      무기를 머리 위로 치켜든 자세
//   skyfall {count, radius, range, fall, every, dmg} 하늘에서 거대한 검이 떨어져 꽂힘(주변 적 먼저 노림, ahead면 앞쪽 한 곳)
//   swing {move, arc, power} / fx {shake, freeze}    그림·화면 효과(판정 없음, 서버는 무시)
// spr = 캐릭터 그림, start = 혼자 하기 시작 무기, raid = 온라인 방 무기 2개(교체), weapons = 쓸 수 있는 무기(계열)
// bar = C·V 칸 기본 스킬, ultimate = F 필살기(직업마다 1개). time = 스킬 길이, cancel = 이 시각부터 대쉬로 끊을 수 있음, iframe = [시작, 끝] 무적
const CLASS_DATA = {
  "swordsman": {
    "name": "검사",
    "spr": "player",
    "start": "sword",
    "raid": ["sword", "spear"],
    "weapons": ["sword", "greatsword", "dagger", "spear", "axe"],
    "bar": ["rising", "gale"],
    "ultimate":
      {"id": "skyfall", "name": "천검 강림", "desc": "검을 높이 치켜들어 하늘에서 거대한 검들을 떨어뜨린다", "cd": 60, "time": 1.5, "cancel": 1.5, "iframe": [0, 1.5], "events": [
        {"at": 0, "type": "raise", "dur": 1.2},
        {"at": 0, "type": "fx", "shake": 4, "freeze": 0.1},
        {"at": 0.3, "type": "skyfall", "count": 14, "radius": 230, "range": 46, "fall": 0.32, "every": 0.05, "dmg": 3.0, "launch": true, "poise": 3},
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
        {"at": 0.3, "type": "hit", "shape": "circle", "range": 96, "ahead": 30, "dmg": 3.0, "launch": true, "poise": 3},
        {"at": 0.3, "type": "fx", "shake": 9, "freeze": 0.05}
      ]},
      {"id": "parry", "name": "흘려 베기", "desc": "자세를 잡고 기다리다 공격을 받으면 흘리고 크게 되벤다", "cd": 9, "time": 0.8, "cancel": 0.8, "events": [
        {"at": 0, "type": "guard", "dur": 0.7, "counter": {"type": "hit", "shape": "arc", "range": 96, "arc": 3.6, "dmg": 4.0, "launch": true, "poise": 3}}
      ]},
      {"id": "vortex", "name": "소용돌이 검", "desc": "칼바람으로 주변 적을 끌어모은 뒤 한꺼번에 벤다", "cd": 14, "time": 0.62, "cancel": 0.52, "events": [
        {"at": 0, "type": "pull", "dur": 0.34, "radius": 170, "ahead": 40, "power": 340},
        {"at": 0, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.2, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
        {"at": 0.38, "type": "swing", "move": "spin", "arc": 6.3, "power": 3},
        {"at": 0.4, "type": "hit", "shape": "circle", "range": 84, "ahead": 30, "dmg": 2.6, "launch": true, "poise": 3},
        {"at": 0.4, "type": "fx", "shake": 6, "freeze": 0.04}
      ]}
    ]
  },
  "archer": {
    "name": "궁수",
    "spr": "archer",
    "start": "crossbow",
    "raid": ["crossbow", "longbow"],
    "weapons": ["crossbow", "repeater", "longbow", "knives"],
    "bar": [],
    "ultimate": null,
    "skills": []
  },
  "mage": {
    "name": "마법사",
    "spr": "wizard",
    "start": "scatter",
    "raid": ["scatter", "frost"],
    "weapons": ["scatter", "flame", "bomb", "lightning", "frost"],
    "bar": [],
    "ultimate": null,
    "skills": []
  }
};
