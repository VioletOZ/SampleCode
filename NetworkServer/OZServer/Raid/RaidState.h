#pragma once
#include <array>
#include <chrono>
#include <cstdint>
#include <map>
#include <random>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>
#include "Raid/RaidAttack.h"
#include "Raid/RaidMap.h"
#include "proto/GamePacket.pb.h"
#include "proto/RoomPacket.pb.h"

// 쓰는 중인 스킬(RaidSkill). 단위는 명령(1/30초). 이동·잠금·대기는 브라우저 예측(raid.js raidSkillStep)과 같아야 함
struct RaidSkillRun {
    const RaidSkillData* skill = nullptr;
    uint32_t code = 0, step = 0, next = 0;       // code 0 = 쓰는 중 아님
    double angle = 0;
    double move_x = 0, move_y = 0;               // 초당 픽셀
    uint32_t move_left = 0;
    const RaidSkillEvent* pull = nullptr;        // 끌어당기는 중
    uint32_t pull_left = 0;
    const RaidSkillEvent* guard = nullptr;       // 반격 자세(맞으면 guard_hit)
    uint32_t guard_left = 0;
    bool guard_hit = false;
    bool Active() const { return code != 0; }
    bool Invulnerable() const { return Active() && skill->iframe_from <= step && step <= skill->iframe_to; }
};

// 한 판의 상태. 규칙은 RaidCombat(공격·피해), RaidAi(적), RaidSkill(스킬), RaidGame(입력·진행·전송)이 나눠 가짐
struct RaidMember {
    using Clock = std::chrono::steady_clock;
    RaidMember(std::string member_name, Clock::time_point now) : name(std::move(member_name)), budget(RAID_COMMAND_LIMIT, now) {}

    std::string name;
    double x = 0, y = 0;
    uint32_t direction = 2;        // 0~7, 오른쪽부터 시계 방향 45도씩(처음은 아래)
    bool moving = false;
    uint32_t dash_steps = 0, dash_cooldown = 0;
    uint32_t seq = 0, sent_seq = 0;   // 처리한 / 마지막으로 보낸 명령 번호
    TokenBucket budget;

    double hp = RAID_PLAYER_HP, invulnerable = 0;   // invulnerable = 남은 무적 시간(초)
    bool down = false;
    double revive = 0;             // 일으키기 진행률(0~1)
    std::array<const RaidWeaponData*, 2> weapons{};
    uint32_t weapon_slot = 0;
    protobuf::RoomJob job = protobuf::JOB_SWORDSMAN;
    RaidAttackState attack;
    uint32_t dash_buffer = 0;      // 먼저 누른 대쉬가 남아 있는 시간(명령 수)
    uint32_t kills = 0;
    RaidSkillRun skill;
    std::array<uint32_t, RaidJobSkills::ULTIMATE_CODE> skill_cooldowns{};   // [code - 1] 남은 명령 수

    bool changed = true;
    bool synced = false;           // 전체 상태를 보냈는지
    std::unordered_map<uint32_t, uint32_t> known_enemies;   // 이 사람에게 보낸 적 -> 보낸 틱
};

struct RaidEnemy {
    uint32_t id = 0;
    const RaidEnemyData* data = nullptr;
    double x = 0, y = 0, hp = 0, max_hp = 0, speed = 0;
    double push_x = 0, push_y = 0;        // 맞아서 밀리는 속도
    double fire_cooldown = 0, hit_cooldown = 0;
    double windup = 0;                    // 공격 준비 동작의 남은 시간
    double stun = 0, poise = 0, poise_rest = 0;   // 남은 경직, 쌓인 경직치, 마지막으로 맞은 뒤 시간
    bool launched = false;                // 떠 있는 경직
    double chill = 0;                     // 느려진 남은 시간
    double sight_timer = 0, target_timer = 0;
    bool sees_target = false, moving = false;
    double strafe = 1;
    uint32_t target = 0;                  // 0 = 없음 또는 수호석(at_crystal)
    bool at_crystal = false;
    uint32_t ShownTarget() const { return at_crystal ? 0 : target; }   // 브라우저가 바라볼 대상(0 = 수호석·없음)
    double damage_mul = 1;                // 협동 웨이브 배율

    protobuf::RaidEnemyAction GetAction() const
    {
        if (stun > 0) return launched ? protobuf::RAID_ENEMY_LAUNCHED : protobuf::RAID_ENEMY_STUNNED;
        return windup > 0 ? protobuf::RAID_ENEMY_WINDUP : protobuf::RAID_ENEMY_NORMAL;
    }
    uint32_t GetPoisePercent() const { return static_cast<uint32_t>(std::min(1.0, poise / data->poise) * 100); }

    uint32_t changed_tick = 0;
    std::array<int32_t, 5> sent{};        // 바뀌었는지 비교할 값(위치, 체력, 움직임·대상, 동작·경직치)
};

struct RaidPlayerShot {
    uint32_t owner = 0;
    const RaidWeaponData* weapon = nullptr;
    double x = 0, y = 0, vx = 0, vy = 0, life = 0;
    uint32_t kind = 1;                    // 공격 종류(RaidAttack.h). 스킬 탄은 RAID_ATTACK_SKILL
    std::vector<uint32_t> hit;            // 관통 탄이 이미 맞힌 적
    const RaidSkillEvent* skill = nullptr;   // 스킬 탄이면 판정·피해 성질(무기 대신)
};

// 스킬로 하늘에서 떨어지는 것(검·화살·번개·메테오): wait가 지나면 그 자리 범위 판정 1번
struct RaidSkyStrike {
    uint32_t owner = 0;
    const RaidWeaponData* weapon = nullptr;
    const RaidSkillEvent* skill = nullptr;
    double x = 0, y = 0, wait = 0;
};

struct RaidEnemyShot {
    uint32_t id = 0;
    const std::string* proj = nullptr;
    double x = 0, y = 0, vx = 0, vy = 0, life = 0, damage = 0;
    bool announced = false, ended = false;
};

// 협동 방: 가운데 수호석 + 웨이브(RaidWave가 진행)
struct RaidCoopState {
    double crystal_x = 0, crystal_y = 0, crystal_hp = 0, crystal_max = 0;
    uint32_t wave = 0, total = 0, left = 0;   // 0 = 아직 시작 전. left = 아직 안 나온 수(보스 제외)
    bool need_boss = false, boss_spawned = false, won = false;
    double hp_mul = 1, damage_mul = 1, rest = 0, spawn_timer = 0;
    bool changed = true;

    bool CrystalStands() const { return crystal_hp > 0; }
};

struct RaidState {
    RaidState(const RaidData& raid_data, protobuf::RoomMode room_mode, uint32_t seed)
        : data(raid_data), rng(seed), map(room_mode == protobuf::ROOM_COOP ? RaidMap::CreateArena(rng) : RaidMap::CreateSurvival(rng)), mode(room_mode)
    {
    }

    double Random(double low, double high) { return std::uniform_real_distribution<double>(low, high)(rng); }
    bool IsCoop() const { return mode == protobuf::ROOM_COOP; }
    protobuf::RaidEvent& AddEvent(protobuf::RaidEventType type, double x, double y)
    {
        protobuf::RaidEvent& event = events.emplace_back();
        event.set_type(type);
        event.set_x(static_cast<float>(x));
        event.set_y(static_cast<float>(y));
        return event;
    }

    const RaidData& data;
    std::mt19937 rng;   // map보다 먼저 초기화
    RaidMap map;
    protobuf::RoomMode mode;
    RaidCoopState coop;
    uint32_t tick = 0;
    uint32_t next_id = 1;   // 적·적 탄 번호
    std::map<uint32_t, RaidMember> members;
    std::vector<RaidEnemy> enemies;
    std::vector<RaidPlayerShot> player_shots;
    std::vector<RaidEnemyShot> enemy_shots;
    std::vector<RaidSkyStrike> sky_strikes;
    // 다음 전송에 담고 비움
    std::vector<uint32_t> removed_members, ended_shots;
    std::vector<protobuf::RaidEvent> events;
};
