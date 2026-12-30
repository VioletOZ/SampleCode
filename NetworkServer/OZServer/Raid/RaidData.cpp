#include "stdafx.h"
#include "Raid/RaidData.h"
#include "Raid/RaidRules.h"
#include <algorithm>
#include <cmath>
#include <fstream>
#include <iterator>
#include <stdexcept>
#include <google/protobuf/struct.pb.h>
#include <google/protobuf/util/json_util.h>

namespace {
using google::protobuf::Struct;
using google::protobuf::Value;

const Value* Find(const Struct& object, const std::string& key)
{
    auto it = object.fields().find(key);
    return it == object.fields().end() ? nullptr : &it->second;
}

double Number(const Struct& object, const std::string& key)
{
    const Value* value = Find(object, key);
    if (!value || value->kind_case() != Value::kNumberValue || value->number_value() < 0) throw std::runtime_error("raid data: missing or invalid number '" + key + "'");
    return value->number_value();
}
double NumberOr(const Struct& object, const std::string& key, double fallback) { return Find(object, key) ? Number(object, key) : fallback; }
double Positive(const Struct& object, const std::string& key)
{
    const double value = Number(object, key);
    if (value <= 0) throw std::runtime_error("raid data: '" + key + "' must be greater than 0");
    return value;
}
double PositiveOr(const Struct& object, const std::string& key, double fallback) { return Find(object, key) ? Positive(object, key) : fallback; }
bool Flag(const Struct& object, const std::string& key) { const Value* value = Find(object, key); return value && value->bool_value(); }
std::string Text(const Struct& object, const std::string& key) { const Value* value = Find(object, key); return value ? value->string_value() : std::string(); }

const Struct& Object(const Struct& object, const std::string& key)
{
    const Value* value = Find(object, key);
    if (!value || !value->has_struct_value()) throw std::runtime_error("raid data: missing object '" + key + "'");
    return value->struct_value();
}

RaidHitData ParseHit(const Struct& source)
{
    return { Number(source, "dmg"), PositiveOr(source, "range", 1), PositiveOr(source, "arc", 1), Positive(source, "rate"), Number(source, "poise"),
             Flag(source, "launch"), Flag(source, "pierce"), PositiveOr(source, "size", 1), static_cast<int>(NumberOr(source, "count", 0)) };
}

RaidCombatData ParseCombat(const Struct& source)
{
    const auto steps = [&source](const char* key) { return static_cast<uint32_t>(Positive(source, key)); };
    RaidCombatData combat;
    combat.buffer_steps = steps("buffer");
    combat.combo_hold_steps = steps("comboHold");
    combat.slow_steps = steps("slowSteps");
    combat.charge_steps = steps("chargeSteps");
    combat.dash_window_steps = steps("dashWindow");
    combat.slow_speed = Number(source, "slowSpeed");
    combat.windup = Positive(source, "windup");
    combat.stun = Positive(source, "stun");
    combat.launch = Positive(source, "launch");
    combat.boss_stun = Positive(source, "bossStun");
    combat.boss_stun_damage = Positive(source, "bossStunDmg");
    combat.attackers = static_cast<int>(Positive(source, "attackers"));
    combat.chill_speed = Positive(source, "chill");
    combat.chill_speed_boss = Positive(source, "chillBoss");
    combat.dash = ParseHit(Object(source, "dash"));
    combat.charge = ParseHit(Object(source, "charge"));
    return combat;
}

RaidCoopData ParseCoop(const Struct& source)
{
    const auto count = [&source](const char* key) { return static_cast<uint32_t>(Positive(source, key)); };
    RaidCoopData coop;
    coop.max_wave = count("maxWave");
    coop.count = count("count");
    coop.count_per = static_cast<uint32_t>(Number(source, "countPer"));
    coop.max_alive = count("maxAlive");
    coop.boss_every = count("bossEvery");
    coop.hp_up = Number(source, "hpUp");
    coop.damage_up = Number(source, "dmgUp");
    coop.boss_mul = Positive(source, "bossMul");
    coop.rage_speed = Positive(source, "rageSpeed");
    return coop;
}

RaidAiType ParseAi(const std::string& name)
{
    if (name == "melee") return RaidAiType::Melee;
    if (name == "ranged") return RaidAiType::Ranged;
    if (name == "caster") return RaidAiType::Caster;
    if (name == "boss") return RaidAiType::Boss;
    throw std::runtime_error("raid data: unknown ai '" + name + "'");
}

RaidEnemyData ParseEnemy(const std::string& name, const Struct& source)
{
    RaidEnemyData enemy;
    enemy.name = name;
    enemy.ai = ParseAi(Text(source, "ai"));
    enemy.hp = Positive(source, "hp");
    enemy.speed = Number(source, "speed");
    enemy.damage = Number(source, "dmg");
    enemy.defense = NumberOr(source, "def", 0);
    enemy.radius = Positive(source, "r");
    enemy.poise = Positive(source, "poise");
    if (enemy.ai == RaidAiType::Ranged || enemy.ai == RaidAiType::Caster) {
        enemy.fire = Positive(source, "fire");
        enemy.shot_speed = Positive(source, "bspeed");
        enemy.keep = Number(source, "keep");
        enemy.proj = Text(source, "proj");
    }
    return enemy;
}

RaidWeaponData ParseWeapon(const std::string& name, const Struct& source)
{
    RaidWeaponData weapon;
    weapon.name = name;
    weapon.melee = Flag(source, "melee");
    weapon.damage = Number(source, "dmg");
    weapon.rate = Positive(source, "rate");
    weapon.rapid = Flag(source, "rapid");
    weapon.poise = NumberOr(source, "poise", 1);
    weapon.stage_shots = static_cast<uint32_t>(PositiveOr(source, "stageShots", 1));
    weapon.chill = NumberOr(source, "chill", 0);
    const Value* combo = Find(source, "combo");
    if (combo && combo->has_list_value()) for (const Value& hit : combo->list_value().values()) weapon.combo.push_back(ParseHit(hit.struct_value()));
    if (weapon.combo.empty() || weapon.combo.size() > 3 || weapon.stage_shots == 0) throw std::runtime_error("raid data: '" + name + "' needs 1 to 3 combo hits");
    if (weapon.melee) {
        weapon.range = Positive(source, "range");
        weapon.arc = Positive(source, "arc");
        return weapon;
    }
    weapon.speed = Positive(source, "speed");
    weapon.spread = Number(source, "spread");
    weapon.life = Positive(source, "life");
    weapon.count = static_cast<int>(Positive(source, "count"));
    weapon.explode = NumberOr(source, "explode", 0);
    weapon.pierce = Flag(source, "pierce");
    weapon.flame = Text(source, "proj") == "flame";
    return weapon;
}
}

RaidData ParseRaidData(std::string_view text)
{
    const size_t begin = text.find('{'), end = text.rfind('}');
    if (begin == std::string_view::npos || end == std::string_view::npos || end < begin) throw std::runtime_error("raid data: no JSON object");
    Struct root;
    const auto status = google::protobuf::util::JsonStringToMessage(std::string(text.substr(begin, end - begin + 1)), &root);
    if (!status.ok()) throw std::runtime_error("raid data: " + std::string(status.message()));

    RaidData data;
    const Struct& tuning = Object(root, "tuning");
    data.enemy_hp = Positive(tuning, "enemyHp");
    data.enemy_damage = Number(tuning, "enemyDmg");
    data.enemy_fire = Positive(tuning, "enemyFire");
    data.extra_player_spawn = Number(tuning, "extraPlayerSpawn");
    data.combat = ParseCombat(Object(root, "combat"));
    data.coop = ParseCoop(Object(root, "coop"));
    for (const auto& [name, value] : Object(root, "enemies").fields()) data.enemies.emplace(name, ParseEnemy(name, value.struct_value()));
    for (const auto& [name, value] : Object(root, "weapons").fields()) data.weapons.emplace(name, ParseWeapon(name, value.struct_value()));
    for (const char* name : { "goblin", "archer" }) if (!data.enemies.contains(name)) throw std::runtime_error(std::string("raid data: missing enemy ") + name);
    const Struct& jobs = Object(root, "jobs");
    for (size_t i = 0; i < std::size(RaidData::JOBS); ++i) {
        const Value* list = Find(jobs, RaidData::JOBS[i]);
        if (!list || !list->has_list_value() || list->list_value().values_size() != 2) throw std::runtime_error(std::string("raid data: job needs 2 weapons: ") + RaidData::JOBS[i]);
        for (int k = 0; k < 2; ++k) {
            const std::string& name = list->list_value().values(k).string_value();
            if (!data.weapons.contains(name)) throw std::runtime_error("raid data: missing weapon " + name);
            data.job_weapons[i][k] = name;
        }
    }
    return data;
}

namespace {
uint32_t Steps(double seconds) { return static_cast<uint32_t>(std::lround(seconds * RAID_STEPS_PER_SEC)); }

RaidSkillEvent ParseSkillEvent(const Struct& source)
{
    static const std::map<std::string, RaidSkillEventType> TYPES{ { "move", RaidSkillEventType::Move }, { "hit", RaidSkillEventType::Hit },
        { "wave", RaidSkillEventType::Wave }, { "shoot", RaidSkillEventType::Shoot }, { "skyfall", RaidSkillEventType::Skyfall },
        { "pull", RaidSkillEventType::Pull }, { "guard", RaidSkillEventType::Guard }, { "chain", RaidSkillEventType::Chain } };
    RaidSkillEvent event;
    const auto type = TYPES.find(Text(source, "type"));
    event.type = type == TYPES.end() ? RaidSkillEventType::Visual : type->second;
    event.at = Steps(NumberOr(source, "at", 0));
    event.steps = Steps(NumberOr(source, "dur", 0));
    const std::string dir = Text(source, "dir"), shape = Text(source, "shape"), center = Text(source, "center");
    event.dir = dir == "target" ? RaidSkillDir::Target : dir == "back" ? RaidSkillDir::Back : RaidSkillDir::Aim;
    event.shape = shape == "circle" ? RaidSkillShape::Circle : shape == "line" ? RaidSkillShape::Line : RaidSkillShape::Arc;
    const Value* ahead = Find(source, "ahead");   // 뒤쪽이면 음수
    event.ahead = ahead ? ahead->number_value() : 0;
    // center가 없으면 ahead가 있을 때 앞쪽 한 곳, 없으면 주변(actions.js skyfall과 같음)
    event.center = center == "self" ? RaidSkillCenter::Self : center == "ahead" ? RaidSkillCenter::Ahead : center == "screen" ? RaidSkillCenter::Screen
                 : event.ahead > 0 ? RaidSkillCenter::Single : RaidSkillCenter::Self;
    event.hit.damage = NumberOr(source, "dmg", 0);
    event.hit.poise = NumberOr(source, "poise", 1);
    event.hit.launch = Flag(source, "launch");
    event.hit.pierce = Flag(source, "pierce") || event.type == RaidSkillEventType::Wave;
    event.chill = Text(source, "elem") == "ice" ? RAID_SKILL_ICE_CHILL : 0;
    event.flame = Text(source, "proj") == "flame";
    event.speed = NumberOr(source, "speed", 0);
    event.range = NumberOr(source, "range", 0);
    event.arc = NumberOr(source, "arc", 0);
    event.width = NumberOr(source, "width", 0);
    event.radius = NumberOr(source, "radius", 0);
    event.power = NumberOr(source, "power", 0);
    event.spread = NumberOr(source, "spread", 0);
    event.life = NumberOr(source, "life", 0);
    event.explode = NumberOr(source, "explode", 0);
    event.fall = NumberOr(source, "fall", 0);
    event.every = NumberOr(source, "every", 0);
    event.jump = NumberOr(source, "jump", 0);
    event.falloff = NumberOr(source, "falloff", 1);
    event.count = static_cast<int>(NumberOr(source, "count", 1));
    event.hit.size = event.type == RaidSkillEventType::Wave ? 1 + std::max(0.0, event.width / 2 - 4) / 15 : PositiveOr(source, "size", 1);   // 판정 반지름 = 4 + (size-1)×15
    if (event.count < 1 || event.count > 64) throw std::runtime_error("raid data: skill count must be 1 to 64");
    if (event.type == RaidSkillEventType::Guard) {
        const Value* counter = Find(source, "counter");
        if (counter && counter->has_struct_value()) event.counter.push_back(ParseSkillEvent(counter->struct_value()));
    }
    return event;
}

RaidSkillData ParseSkill(const Struct& source)
{
    RaidSkillData skill;
    skill.id = Text(source, "id");
    skill.cooldown = Steps(Positive(source, "cd"));
    skill.time = std::max<uint32_t>(1, Steps(Positive(source, "time")));
    skill.cancel = Steps(Number(source, "cancel"));
    const Value* iframe = Find(source, "iframe");
    if (iframe && iframe->has_list_value() && iframe->list_value().values_size() == 2) {
        skill.iframe_from = Steps(iframe->list_value().values(0).number_value());
        skill.iframe_to = Steps(iframe->list_value().values(1).number_value());
    }
    const Value* events = Find(source, "events");
    if (!events || !events->has_list_value()) throw std::runtime_error("raid data: skill '" + skill.id + "' needs events");
    for (const Value& event : events->list_value().values()) skill.events.push_back(ParseSkillEvent(event.struct_value()));
    std::stable_sort(skill.events.begin(), skill.events.end(), [](const RaidSkillEvent& a, const RaidSkillEvent& b) { return a.at < b.at; });
    return skill;
}
}

void ParseClassData(RaidData& data, std::string_view text)
{
    const size_t name = text.find("CLASS_DATA"), begin = text.find('{', name), end = text.rfind('}');   // 앞의 주석에도 중괄호가 있어 이름 뒤부터
    if (name == std::string_view::npos || begin == std::string_view::npos || end == std::string_view::npos || end < begin) throw std::runtime_error("class data: no JSON object");
    Struct root;
    const auto status = google::protobuf::util::JsonStringToMessage(std::string(text.substr(begin, end - begin + 1)), &root);
    if (!status.ok()) throw std::runtime_error("class data: " + std::string(status.message()));
    for (size_t i = 0; i < std::size(RaidData::JOBS); ++i) {
        const Struct& job = Object(root, RaidData::JOBS[i]);
        RaidJobSkills& out = data.job_skills[i];
        const Value* skills = Find(job, "skills");
        if (skills && skills->has_list_value()) for (const Value& skill : skills->list_value().values()) out.skills.push_back(ParseSkill(skill.struct_value()));
        if (out.skills.size() >= RaidJobSkills::ULTIMATE_CODE) throw std::runtime_error("class data: too many skills");
        const Value* ultimate = Find(job, "ultimate");
        if (ultimate && ultimate->has_struct_value()) out.ultimate.push_back(ParseSkill(ultimate->struct_value()));
    }
}

namespace {
std::string ReadFile(const std::filesystem::path& path)
{
    std::ifstream file(path, std::ios::binary);
    if (!file) throw std::runtime_error("raid data: cannot open " + path.string());
    return std::string(std::istreambuf_iterator<char>(file), {});
}
}

RaidData LoadRaidData(const std::filesystem::path& path)
{
    RaidData data = ParseRaidData(ReadFile(path));
    ParseClassData(data, ReadFile(path.parent_path() / "classes.js"));
    return data;
}
