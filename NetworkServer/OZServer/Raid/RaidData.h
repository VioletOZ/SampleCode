#pragma once
#include <array>
#include <filesystem>
#include <map>
#include <string>
#include <string_view>
#include <vector>

// 웹게임 수치(Game/data/raid.js — 혼자 하기와 같은 파일). 시작할 때 한 번 읽고 바뀌지 않음
enum class RaidAiType { Melee, Ranged, Caster, Boss };

struct RaidEnemyData {
    std::string name;
    RaidAiType ai = RaidAiType::Melee;
    double hp = 0, speed = 0, damage = 0, defense = 0, radius = 0;
    double poise = 1;                            // 이만큼 쌓이면 경직
    double fire = 0, shot_speed = 0, keep = 0;   // 원거리: 발사 간격(초), 탄 속도, 유지 거리
    std::string proj;
};

// 공격 한 번의 성질. 피해·거리·각도·간격은 무기 값에 곱함
struct RaidHitData {
    double damage = 1, range = 1, arc = 1, rate = 1, poise = 1;
    bool launch = false;                         // 경직된 적을 띄움
    bool pierce = false;                         // 원거리: 관통
    double size = 1;                             // 원거리: 탄·폭발 크기
    int count = 0;                               // 원거리: 더 쏘는 탄 수
};

struct RaidWeaponData {
    std::string name;
    bool melee = false, pierce = false, flame = false;
    bool rapid = false;                          // 누르고 있으면 계속 발사(모으기 없음)
    double poise = 1;
    std::vector<RaidHitData> combo;              // 이어 때리는 순서(1~3개)
    uint32_t stage_shots = 1;                    // rapid: 이만큼 쏠 때마다 다음 단계, 마지막 단계는 유지
    double chill = 0;                            // 맞은 적이 느려지는 시간(초)
    double damage = 0, rate = 0;                 // rate = 공격 간격(초)
    double range = 0, arc = 0;                   // 근접
    double speed = 0, spread = 0, life = 0, explode = 0;
    int count = 1;
};

// 공격 규칙(RaidAttack.h·RaidCombat.h). 이름이 _steps인 값은 명령(1/30초) 수
struct RaidCombatData {
    uint32_t buffer_steps = 0, combo_hold_steps = 0, slow_steps = 0, charge_steps = 0, dash_window_steps = 0;
    double slow_speed = 1;
    double windup = 0, stun = 0, launch = 0, boss_stun = 0, boss_stun_damage = 1;   // 초, 배율
    double chill_speed = 1, chill_speed_boss = 1;   // 느려진 적의 속도 배율
    int attackers = 0;                           // 한 사람을 동시에 때리는 근접 적 수
    RaidHitData dash, charge;
};

// 협동 웨이브(raid.js coop): 웨이브 k(0부터)의 적 수 = count + k × count_per, 체력·피해 배율 = 1 + k × up
struct RaidCoopData {
    uint32_t max_wave = 0, count = 0, count_per = 0, max_alive = 0, boss_every = 0;
    double hp_up = 0, damage_up = 0, boss_mul = 1, rage_speed = 1;
};

// 직업 스킬(Game/data/classes.js — 혼자 하기와 같은 파일, 실행은 Raid/RaidSkill.h). 시간은 명령(1/30초) 수
enum class RaidSkillEventType : uint8_t { Move, Hit, Wave, Shoot, Skyfall, Pull, Guard, Chain, Visual };   // Visual = 그림·소리만(서버는 무시)
enum class RaidSkillDir : uint8_t { Aim, Target, Back };
enum class RaidSkillShape : uint8_t { Arc, Circle, Line };
enum class RaidSkillCenter : uint8_t { Single, Self, Ahead, Screen };   // Single = 앞쪽 ahead 한 곳

struct RaidSkillEvent {
    RaidSkillEventType type = RaidSkillEventType::Visual;
    uint32_t at = 0, steps = 0;                  // 시작 단계, 이동·끌기·반격 자세 길이
    RaidSkillDir dir = RaidSkillDir::Aim;
    RaidSkillShape shape = RaidSkillShape::Arc;
    RaidSkillCenter center = RaidSkillCenter::Single;
    RaidHitData hit;                             // damage = 무기 1타 × 발 수 배율, poise·launch·pierce·size
    double chill = 0;                            // 얼음 속성: 느려지는 시간(초)
    double speed = 0, range = 0, arc = 0, width = 0, ahead = 0, radius = 0, power = 0;
    double spread = 0, life = 0, explode = 0, fall = 0, every = 0;   // 발사·떨어짐(초)
    double jump = 0, falloff = 1;                // 연쇄 번개: 튀는 거리, 튈 때마다 피해 배율
    int count = 1;
    bool flame = false;                          // 불 탄(느려짐·판정 크기)
    std::vector<RaidSkillEvent> counter;         // Guard: 맞으면 나가는 반격(0~1개)
};

struct RaidSkillData {
    std::string id;
    uint32_t cooldown = 0, time = 0, cancel = 0;
    uint32_t iframe_from = 1, iframe_to = 0;     // 무적 구간(from > to면 없음)
    std::vector<RaidSkillEvent> events;
};

struct RaidJobSkills {
    std::vector<RaidSkillData> skills;           // code 1~7
    std::vector<RaidSkillData> ultimate;         // code 8(0~1개)
    static constexpr uint32_t ULTIMATE_CODE = 8;
    const RaidSkillData* Find(uint32_t code) const
    {
        if (code == ULTIMATE_CODE) return ultimate.empty() ? nullptr : &ultimate.front();
        return code >= 1 && code <= skills.size() ? &skills[code - 1] : nullptr;
    }
};

struct RaidData {
    static constexpr const char* JOBS[3] = { "swordsman", "archer", "mage" };   // protobuf::RoomJob 순서
    RaidCombatData combat;
    std::array<std::array<std::string, 2>, 3> job_weapons;   // 직업마다 무기 2개(교체), weapons의 이름
    RaidCoopData coop;
    double enemy_hp = 1, enemy_damage = 1, enemy_fire = 1, extra_player_spawn = 0;
    std::map<std::string, RaidEnemyData> enemies;
    std::map<std::string, RaidWeaponData> weapons;
    std::array<RaidJobSkills, 3> job_skills;     // classes.js(없으면 스킬 없음 — 단위 테스트의 짧은 수치)
    static constexpr const char* BOSSES[3] = { "boss1", "boss2", "boss3" };   // 보스 웨이브 순서(넘으면 마지막, 데이터에 없으면 보스 없음)
};

// 형식이 틀리거나 빠진 값이 있으면 std::runtime_error
RaidData ParseRaidData(std::string_view text);
void ParseClassData(RaidData& data, std::string_view text);   // classes.js의 스킬을 data.job_skills에
// raid.js와 같은 폴더의 classes.js도 읽음
RaidData LoadRaidData(const std::filesystem::path& path);
