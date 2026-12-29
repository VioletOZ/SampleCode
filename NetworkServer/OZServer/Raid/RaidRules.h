#pragma once
#include <cstdint>
#include "Common/TokenBucket.h"

// 웹게임 같은 맵 플레이의 수치. 명령 1개 = 1/30초.
// 이동 수치는 브라우저 예측(Game/js/raid.js)과 같아야 한다(다르면 보정이 계속 일어남)
constexpr double RAID_TILE        = 32.0;
constexpr int    RAID_STEPS_PER_SEC = 30;
constexpr double RAID_STEP        = 1.0 / RAID_STEPS_PER_SEC;
constexpr double RAID_PLAYER_RADIUS = 9.0;
constexpr double RAID_PLAYER_SPEED  = 150.0;   // 초당 픽셀
constexpr double RAID_DASH_SPEED    = 728.0;
constexpr uint32_t RAID_DASH_STEPS    = 5;     // 대쉬 길이(약 121px)
constexpr uint32_t RAID_DASH_COOLDOWN = 18;    // 대쉬 시작부터 다음 대쉬까지(0.6초)

constexpr int RAID_MAX_COMMANDS = 16;          // 입력 패킷 1개의 명령 수 상한(넘으면 거부)
// 명령 예산: 실제 시간보다 빨리 움직이지 못하게 함. 시계 오차만큼(5%) 여유, 끊겼다 몰려오는 입력은 0.5초분까지
constexpr RateLimit RAID_COMMAND_LIMIT{ 15, RAID_STEPS_PER_SEC * 1.05 };
constexpr uint32_t RAID_SEND_EVERY_TICKS = 2;  // 상태 전송 주기(20TPS -> 초당 10번)
constexpr double RAID_POSITION_SCALE = 8.0;    // 참가자·적 위치는 1/8 픽셀 정수로 보냄
constexpr double RAID_TICK = 0.05;             // 적·탄 계산 간격(GameLoop 20TPS)

// 전투. 적·무기 수치는 Game/data/raid.js(RaidData)
constexpr double RAID_PLAYER_HP = 100.0;
constexpr double RAID_SKILL_ICE_CHILL = 1.5;   // 얼음 속성 스킬에 맞은 적이 느려지는 시간(초)
constexpr double RAID_SKILL_TARGET_RANGE = 230;   // 스킬 이동 dir: target이 찾는 거리(Game/js/actions.js TARGET_RANGE)
constexpr double RAID_SKILL_SCREEN_X = 300, RAID_SKILL_SCREEN_Y = 220;   // center: screen의 범위(화면 절반, 640×480 기준)
constexpr double RAID_HIT_INVULNERABLE = 0.6;  // 맞은 뒤 무적(초)
constexpr double RAID_MELEE_LENIENCY = 10.0;   // 화면의 적이 서버보다 조금 늦게 보이는 만큼 베기 거리를 넉넉히
constexpr double RAID_POISE_REST = 3.0;        // 이만큼 안 맞으면 쌓인 경직치가 줄기 시작(초)
constexpr double RAID_POISE_RECOVER = 5.0;     // 초당 줄어드는 양
constexpr double RAID_REVIVE_SECONDS = 5.0;    // 쓰러진 참가자 옆에 1명이 붙어 있어야 하는 시간
constexpr double RAID_REVIVE_SECONDS_TWO = 3.0;   // 2명 이상이면
constexpr double RAID_REVIVE_RANGE = 48.0;     // 1.5칸
constexpr double RAID_REVIVE_HP = 0.5;
constexpr double RAID_REVIVE_INVULNERABLE = 1.5;

// 협동 방 수호석·웨이브(웨이브 수치는 Game/data/raid.js coop — 혼자 하기와 같음)
constexpr double RAID_CRYSTAL_HP = 800.0, RAID_CRYSTAL_HP_PER_PLAYER = 400.0;   // 2명부터 1명당 더함
constexpr double RAID_CRYSTAL_RADIUS = 20.0;
constexpr double RAID_CRYSTAL_AGGRO = 170.0;   // 적은 (수호석까지 거리 - 이 값)이 가장 가까운 참가자보다 가까우면 수호석을 노림
constexpr double RAID_WAVE_REST = 5.0;         // 웨이브 사이 쉬는 시간(초)
constexpr double RAID_WAVE_SPAWN_MIN_DISTANCE = 400.0;   // 수호석에서 이만큼 떨어진 곳에서 나옴
constexpr uint32_t RAID_BOSS_AFTER = 10;       // 보스 웨이브: 적이 이만큼 나온 뒤 보스 등장

constexpr double RAID_SPAWN_INTERVAL = 1.1;    // 1명일 때 적이 나오는 간격(초)
constexpr double RAID_MAX_ENEMIES = 40;        // 1명일 때 동시에 있는 적 수

// 받는 사람에게 적을 보내기 시작하는 / 그만 보내는 거리(가장 넓은 화면 절반 534×240 — Game/js/data.js VIEW_MAX_W)
constexpr double RAID_VIEW_X = 600, RAID_VIEW_Y = 360, RAID_FORGET_X = 680, RAID_FORGET_Y = 440;
constexpr double RAID_EVENT_RANGE = 700;
