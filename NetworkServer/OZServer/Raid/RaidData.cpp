#include "stdafx.h"
#include "Raid/RaidData.h"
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

RaidData LoadRaidData(const std::filesystem::path& path)
{
    std::ifstream file(path, std::ios::binary);
    if (!file) throw std::runtime_error("raid data: cannot open " + path.string());
    return ParseRaidData(std::string(std::istreambuf_iterator<char>(file), {}));
}
