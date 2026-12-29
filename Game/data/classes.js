// 직업·스킬 수치. 혼자 하기(브라우저)가 읽고, 온라인은 서버(Raid/)가 같은 파일을 읽을 예정. 대입하는 값은 JSON 문법이어야 함(주석·끝 쉼표 금지)
// 스킬 = 이벤트 목록(at = 시작 뒤 초). 실행기는 js/actions.js 하나 — 스킬을 늘릴 때 코드는 바꾸지 않음
//   move  {dur, speed, dir: aim|target}            캐릭터 이동
//   hit   {shape: arc|circle|line, range, arc, width, ahead, dmg, launch, poise}   판정 1회(dmg = 무기 1타 배율)
//   wave  {speed, life, width, dmg}                  날아가는 검기(관통, 적마다 1번)
//   pull  {dur, radius, ahead, power}                주변 적을 앞쪽 한 점으로 끌어당김(보스 제외)
//   guard {dur, counter: hit}                        이 동안 맞으면 피해 없이 반격(counter) 후 끝
//   swing {move, arc, power} / fx {shake, freeze}    그림·화면 효과(판정 없음, 서버는 무시)
// time = 스킬 길이, cancel = 이 시각부터 대쉬로 끊을 수 있음, iframe = [시작, 끝] 무적
const CLASS_DATA = {
  "swordsman": {
    "name": "검사",
    "weapons": ["sword", "greatsword", "dagger", "spear", "axe"],
    "bar": ["rising", "gale", "whirl", "crescent", "quake", "needles"],
    "skills": [
      {"id": "rising", "name": "하늘 가르기", "desc": "앞을 크게 올려 베어 적을 띄운다", "cd": 4, "time": 0.32, "cancel": 0.22,
        "events": [
          {"at": 0, "type": "swing", "move": "up", "arc": 2.4, "power": 3},
          {"at": 0.07, "type": "hit", "shape": "arc", "range": 72, "arc": 2.4, "dmg": 1.8, "launch": true, "poise": 3}
        ]},
      {"id": "gale", "name": "질풍참", "desc": "앞으로 순식간에 달려 나가며 지나간 길을 벤다", "cd": 6, "time": 0.34, "cancel": 0.24, "iframe": [0, 0.2],
        "events": [
          {"at": 0, "type": "swing", "move": "thrust", "arc": 0.6, "power": 3},
          {"at": 0, "type": "move", "dur": 0.16, "speed": 760, "dir": "aim"},
          {"at": 0.16, "type": "hit", "shape": "line", "range": 140, "width": 46, "ahead": -125, "dmg": 2.2, "poise": 2}
        ]},
      {"id": "whirl", "name": "선풍", "desc": "제자리에서 네 번 회전하며 주변을 벤다", "cd": 8, "time": 0.6, "cancel": 0.5,
        "events": [
          {"at": 0, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.08, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
          {"at": 0.2, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.2, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
          {"at": 0.32, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.32, "type": "hit", "shape": "circle", "range": 70, "dmg": 0.9, "poise": 1},
          {"at": 0.44, "type": "swing", "move": "spin", "arc": 6.3, "power": 3},
          {"at": 0.44, "type": "hit", "shape": "circle", "range": 78, "dmg": 1.3, "launch": true, "poise": 2}
        ]},
      {"id": "crescent", "name": "초승 검기", "desc": "초승달 모양의 검기를 날려 줄지은 적을 꿰뚫는다", "cd": 5, "time": 0.3, "cancel": 0.2,
        "events": [
          {"at": 0, "type": "swing", "move": "slash", "arc": 2.2, "power": 3},
          {"at": 0.08, "type": "wave", "speed": 430, "life": 0.6, "width": 48, "dmg": 2.4}
        ]},
      {"id": "quake", "name": "대지 균열", "desc": "뛰어올라 내려찍어 충격파로 주변을 띄운다", "cd": 10, "time": 0.56, "cancel": 0.44, "iframe": [0.04, 0.3],
        "events": [
          {"at": 0, "type": "swing", "move": "slam", "arc": 1.6, "power": 3},
          {"at": 0, "type": "move", "dur": 0.24, "speed": 260, "dir": "aim"},
          {"at": 0.3, "type": "hit", "shape": "circle", "range": 96, "ahead": 30, "dmg": 3.0, "launch": true, "poise": 3},
          {"at": 0.3, "type": "fx", "shake": 9, "freeze": 0.05}
        ]},
      {"id": "needles", "name": "천침 찌르기", "desc": "눈에 보이지 않을 만큼 빠르게 일곱 번 찌른다", "cd": 7, "time": 0.6, "cancel": 0.5,
        "events": [
          {"at": 0.04, "type": "swing", "move": "stab", "arc": 0.3, "power": 1},
          {"at": 0.06, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.12, "type": "swing", "move": "stab", "arc": 0.3, "power": 1},
          {"at": 0.13, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.2, "type": "swing", "move": "stab", "arc": 0.3, "power": 1},
          {"at": 0.2, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.27, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.28, "type": "swing", "move": "stab", "arc": 0.3, "power": 1},
          {"at": 0.34, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.36, "type": "swing", "move": "stab", "arc": 0.3, "power": 2},
          {"at": 0.41, "type": "hit", "shape": "line", "range": 92, "width": 32, "dmg": 0.55, "poise": 1},
          {"at": 0.44, "type": "swing", "move": "thrust", "arc": 0.3, "power": 3},
          {"at": 0.48, "type": "hit", "shape": "line", "range": 110, "width": 38, "dmg": 1.1, "launch": true, "poise": 3}
        ]},
      {"id": "parry", "name": "흘려 베기", "desc": "자세를 잡고 기다리다 공격을 받으면 흘리고 크게 되벤다", "cd": 9, "time": 0.8, "cancel": 0.8,
        "events": [
          {"at": 0, "type": "guard", "dur": 0.7,
            "counter": {"type": "hit", "shape": "arc", "range": 96, "arc": 3.6, "dmg": 4.0, "launch": true, "poise": 3}}
        ]},
      {"id": "shadow", "name": "그림자 삼연", "desc": "가까운 적에게 세 번 잇달아 파고들며 벤다", "cd": 12, "time": 0.52, "cancel": 0.46, "iframe": [0, 0.5],
        "events": [
          {"at": 0, "type": "swing", "move": "slash", "arc": 1.4, "power": 2},
          {"at": 0, "type": "move", "dur": 0.1, "speed": 900, "dir": "target"},
          {"at": 0.1, "type": "hit", "shape": "line", "range": 100, "width": 44, "ahead": -90, "dmg": 1.4, "poise": 2},
          {"at": 0.16, "type": "swing", "move": "up", "arc": 1.4, "power": 2},
          {"at": 0.16, "type": "move", "dur": 0.1, "speed": 900, "dir": "target"},
          {"at": 0.26, "type": "hit", "shape": "line", "range": 100, "width": 44, "ahead": -90, "dmg": 1.4, "poise": 2},
          {"at": 0.32, "type": "swing", "move": "spin", "arc": 2.4, "power": 3},
          {"at": 0.32, "type": "move", "dur": 0.1, "speed": 900, "dir": "target"},
          {"at": 0.42, "type": "hit", "shape": "line", "range": 100, "width": 44, "ahead": -90, "dmg": 2.0, "launch": true, "poise": 3}
        ]},
      {"id": "vortex", "name": "소용돌이 검", "desc": "칼바람으로 주변 적을 끌어모은 뒤 한꺼번에 벤다", "cd": 14, "time": 0.62, "cancel": 0.52,
        "events": [
          {"at": 0, "type": "pull", "dur": 0.34, "radius": 170, "ahead": 40, "power": 340},
          {"at": 0, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.2, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.38, "type": "swing", "move": "spin", "arc": 6.3, "power": 3},
          {"at": 0.4, "type": "hit", "shape": "circle", "range": 84, "ahead": 30, "dmg": 2.6, "launch": true, "poise": 3},
          {"at": 0.4, "type": "fx", "shake": 6, "freeze": 0.04}
        ]},
      {"id": "brand", "name": "천공 낙인", "desc": "하늘을 가르는 연속 베기 끝에 거대한 일격을 내려꽂는다", "cd": 45, "time": 1.3, "cancel": 1.3, "iframe": [0, 1.3],
        "events": [
          {"at": 0, "type": "fx", "shake": 4, "freeze": 0.12},
          {"at": 0.22, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.25, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.35, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.42, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.45, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.55, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.62, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.65, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.75, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.82, "type": "swing", "move": "spin", "arc": 6.3, "power": 2},
          {"at": 0.85, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 0.95, "type": "hit", "shape": "circle", "range": 170, "dmg": 1.2, "poise": 1},
          {"at": 1.0, "type": "swing", "move": "slam", "arc": 1.6, "power": 3},
          {"at": 1.05, "type": "hit", "shape": "circle", "range": 185, "dmg": 6.0, "launch": true, "poise": 4},
          {"at": 1.05, "type": "fx", "shake": 16, "freeze": 0.14}
        ]}
    ]
  }
};
