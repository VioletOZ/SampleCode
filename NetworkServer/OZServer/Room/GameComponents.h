#pragma once
#include <chrono>
#include <cstdint>
#include <string>
#include "Room/GameRules.h"
#include "Common/TokenBucket.h"

// 방 게임 객체(플레이어·몬스터)를 이루는 컴포넌트. 객체는 필요한 컴포넌트를 멤버로 가진다(Room/RoomGame.h)

struct Transform {
    float x = 0.0f;
    float y = 0.0f;
};

// 지난 스냅샷 뒤로 바뀜 -> 다음 델타 스냅샷에 포함
struct Replicated {
    bool dirty = false;
};

// 클라이언트 이동 입력 검증(치트 방지) — 이동 거리 예산과 마지막으로 받아들인 이동 번호
struct MoveInput {
    TokenBucket budget{ GAME_MOVE_BUDGET };
    uint32_t    last_seq = 0;
};

// 점수, 몬스터에게 맞은 횟수, 맞은 뒤 무적이 끝나는 시각
struct Score {
    uint32_t                              value = 0;
    uint32_t                              hits = 0;
    std::chrono::steady_clock::time_point invulnerable_until{};
};

// 몬스터 행동(작은 FSM): 갈 수 있는 곳에 플레이어가 없으면 대기, 있으면 추적
struct ChaseAi {
    enum class State : uint8_t { Idle, Chase };
    State state = State::Idle;
};

struct PlayerInfo {
    std::string name;
    bool        ready = false;
};

// 위치를 바꾸는 유일한 경로(스냅샷 표시 포함)
inline void MoveTo(Transform& transform, Replicated& replicated, float x, float y)
{
    transform.x = x;
    transform.y = y;
    replicated.dirty = true;
}
