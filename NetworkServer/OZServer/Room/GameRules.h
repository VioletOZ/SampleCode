#pragma once
#include <array>
#include <chrono>
#include <cstddef>
#include <cstdint>
#include "Common/TokenBucket.h"

// 방 게임(코인 줍기) 규칙 수치. 흐름·검증 로직은 Room/RoomGame.h, 패킷은 proto/GamePacket.proto

// 방 정원(초과 입장 ERR_ROOM_FULL). 스냅샷 1개의 크기 상한도 이 값으로 정해진다
constexpr size_t ROOM_CAPACITY = 10;
// 웹게임 방(생존/협동) 정원
constexpr size_t WEB_ROOM_CAPACITY = 3;
// 이 인원 이상이 모두 준비하면 카운트다운 시작. 진행 중 이 인원 미만이 되면 바로 결과
constexpr size_t GAME_MIN_PLAYERS = 2;

constexpr auto GAME_COUNTDOWN_TIME = std::chrono::seconds(3);
constexpr auto GAME_PLAY_TIME      = std::chrono::seconds(60);
constexpr auto GAME_RESULT_TIME    = std::chrono::seconds(5);

// 맵: 0 ~ GAME_MAP_SIZE 정사각형 격자(1칸 = 1). 벽·시작 칸은 Room/GameMap.h
constexpr float GAME_MAP_SIZE = 30.0f;

// 이동 검증: 이동 거리를 토큰으로 쓰는 버킷. 초당 최대 속도(+10% 여유)만큼 차고, 최대 0.5초분까지 쌓임(+ 경로의 벽 검사).
// 네트워크에서 이동 패킷이 몰려 한 틱에 여러 개 들어와도 지나간 시간만큼 쌓인 거리로 통과한다
constexpr float     GAME_MAX_SPEED   = 3.0f;    // 칸/초(순간 여유 1.5칸 — 클라이언트가 키를 누르자마자 1칸 이동)
constexpr RateLimit GAME_MOVE_BUDGET{ GAME_MAX_SPEED * 0.5, GAME_MAX_SPEED * 1.1 };

// 스냅샷: 진행 중 이 틱 수마다 바뀐 것만 방 인원에게(20 TPS / 2 = 10Hz)
constexpr uint32_t GAME_SNAPSHOT_EVERY_TICKS = 2;

// 몬스터: 진행 시작 때 인원 × GAME_MONSTERS_PER_PLAYER(반올림)마리가 중앙 칸에서 나와, 가장 가까운 플레이어를 벽을 돌아 쫓는다(코인은 안 먹음).
// 닿으면(반경 안) 플레이어 점수 -1(0 아래로는 안 내려감) + 무적 시간
constexpr float GAME_MONSTERS_PER_PLAYER = 2.5f;
constexpr float GAME_MONSTER_HIT_RADIUS  = 0.6f;
constexpr auto  GAME_HIT_INVULNERABLE    = std::chrono::seconds(1);

// 스테이지: 진행 시간을 GAME_STAGE_COUNT개로 나눔(20초씩). 스테이지마다 몬스터 속도(칸/초) — 플레이어 최대 속도의 60/70/80%
constexpr uint32_t GAME_STAGE_COUNT = 3;
constexpr auto     GAME_STAGE_TIME  = GAME_PLAY_TIME / GAME_STAGE_COUNT;
constexpr std::array<float, GAME_STAGE_COUNT> GAME_MONSTER_SPEEDS{ GAME_MAX_SPEED * 0.6f, GAME_MAX_SPEED * 0.7f, GAME_MAX_SPEED * 0.8f };

// 코인: 맵에 최대 GAME_MAX_COINS개, GAME_COIN_SPAWN_INTERVAL마다 모자란 만큼 빈칸에 생성. 이동한 위치에서 반경 안이면 획득(+1점)
constexpr size_t GAME_MAX_COINS           = 5;
constexpr auto   GAME_COIN_SPAWN_INTERVAL = std::chrono::seconds(2);
constexpr float  GAME_COIN_RADIUS         = 0.7f;
