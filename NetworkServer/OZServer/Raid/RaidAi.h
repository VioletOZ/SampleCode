#pragma once
#include <algorithm>
#include <cmath>
#include <limits>
#include <numbers>
#include "Raid/RaidCombat.h"

// 적의 등장·추적·공격. 규칙은 Game/js/game.js updateEnemy와 같고, 대상만 가장 가까운 참가자로 고름
class RaidAi {
public:
    RaidAi(RaidState& state, RaidCombat& combat) : _state(state), _combat(combat) {}

    void Update(double dt)
    {
        _flow_timer -= dt;
        if (_flow_timer <= 0) {
            _flow_timer = 0.25;
            UpdateFlow();
        }
        if (!_state.IsCoop()) Spawn(dt);   // 협동은 RaidWave가 SpawnAway로 웨이브마다 냄
        for (RaidEnemy& enemy : _state.enemies) if (enemy.hp > 0) UpdateEnemy(enemy, dt);   // 입력 처리 중 죽은 적은 이 틱의 RaidCombat::Update가 지움
        for (RaidEnemy& enemy : _state.enemies) MarkChanged(enemy);
    }

    RaidEnemy& AddEnemy(const RaidEnemyData& data, double x, double y)
    {
        RaidEnemy& enemy = _state.enemies.emplace_back();
        enemy.id = _state.next_id++;
        enemy.data = &data;
        enemy.x = x;
        enemy.y = y;
        enemy.hp = enemy.max_hp = std::round(data.hp * _state.data.enemy_hp);
        enemy.speed = data.speed * _state.Random(0.9, 1.1);
        enemy.fire_cooldown = _state.Random(0.6, std::max(0.6, data.fire));
        enemy.strafe = _state.Random(0, 1) < 0.5 ? 1 : -1;
        return enemy;
    }

    // 협동 웨이브: 참가자 화면 밖, 수호석에서 먼 빈 칸에 1마리. 자리를 못 찾으면 false(다음에 다시)
    bool SpawnAway(const RaidEnemyData& data, double hp_mul, double damage_mul)
    {
        const RaidCoopState& coop = _state.coop;
        const double width = _state.map.GetWidth() * RAID_TILE, height = _state.map.GetHeight() * RAID_TILE;
        for (int attempt = 0; attempt < 60; ++attempt) {
            const auto [x, y] = RaidMap::TileCenter(_state.Random(0, width), _state.Random(0, height));
            if (_state.map.DistanceAt(_distances, x, y) < 0 || IsOnScreen(x, y) || std::hypot(x - coop.crystal_x, y - coop.crystal_y) < RAID_WAVE_SPAWN_MIN_DISTANCE) continue;
            RaidEnemy& enemy = AddEnemy(data, x, y);
            enemy.hp = enemy.max_hp = std::round(enemy.hp * hp_mul);
            enemy.damage_mul = damage_mul;
            return true;
        }
        return false;
    }

private:
    void UpdateFlow()
    {
        std::vector<std::pair<double, double>> goals;
        for (const auto& [id, member] : _state.members) if (!member.down) goals.emplace_back(member.x, member.y);
        if (_state.IsCoop() && _state.coop.CrystalStands()) goals.emplace_back(_state.coop.crystal_x, _state.coop.crystal_y);
        _state.map.FillDistances(goals, _distances);
    }

    // 2단계의 임시 등장 규칙(낮밤·웨이브는 3·4단계): 서 있는 참가자 주변 화면 밖에서 계속 나옴
    void Spawn(double dt)
    {
        _spawn_timer -= dt;
        if (_spawn_timer > 0) return;
        const double scale = 1 + (static_cast<double>(_state.members.size()) - 1) * _state.data.extra_player_spawn;
        _spawn_timer = RAID_SPAWN_INTERVAL / scale;
        if (_state.enemies.size() >= RAID_MAX_ENEMIES * scale) return;

        std::vector<const RaidMember*> standing;
        for (const auto& [id, member] : _state.members) if (!member.down) standing.push_back(&member);
        if (standing.empty()) return;
        const RaidMember& center = *standing[_state.rng() % standing.size()];
        for (int attempt = 0; attempt < 40; ++attempt) {
            const double angle = _state.Random(0, 2 * std::numbers::pi), distance = _state.Random(430, 600);
            const double x = center.x + std::cos(angle) * distance, y = center.y + std::sin(angle) * distance;
            if (_state.map.DistanceAt(_distances, x, y) < 0 || IsOnScreen(x, y)) continue;   // 막힌 방 안·벽 제외
            const auto [tile_x, tile_y] = RaidMap::TileCenter(x, y);
            AddEnemy(_state.data.enemies.at(_state.rng() % 3 == 0 ? "archer" : "goblin"), tile_x, tile_y);
            return;
        }
    }

    bool IsOnScreen(double x, double y) const
    {
        return std::any_of(_state.members.begin(), _state.members.end(), [x, y](const auto& entry) {
            return std::abs(entry.second.x - x) < 350 && std::abs(entry.second.y - y) < 280;
        });
    }

    RaidMember* FindTarget(RaidEnemy& enemy, double dt)
    {
        enemy.target_timer -= dt;
        auto it = _state.members.find(enemy.target);
        if (enemy.target_timer > 0 && it != _state.members.end() && !it->second.down) return &it->second;

        enemy.target_timer = _state.Random(0.35, 0.6);
        double best = std::numeric_limits<double>::max();
        RaidMember* target = nullptr;
        enemy.target = 0;
        for (auto& [id, member] : _state.members) {
            const double distance = std::hypot(member.x - enemy.x, member.y - enemy.y);
            if (member.down || distance >= best) continue;
            best = distance;
            target = &member;
            enemy.target = id;
        }
        return target;
    }

    void UpdateEnemy(RaidEnemy& enemy, double dt)
    {
        ApplyPush(enemy, dt);
        enemy.hit_cooldown -= dt;
        enemy.fire_cooldown -= dt;
        enemy.poise_rest += dt;
        enemy.chill = std::max(0.0, enemy.chill - dt);
        if (enemy.poise_rest > RAID_POISE_REST) enemy.poise = std::max(0.0, enemy.poise - RAID_POISE_RECOVER * dt);
        if (enemy.stun > 0) {
            enemy.stun -= dt;
            enemy.moving = false;
            return;
        }
        enemy.launched = false;
        RaidMember* target = FindTarget(enemy, dt);
        enemy.at_crystal = AimsAtCrystal(enemy, target);
        enemy.moving = false;
        if (!target && !enemy.at_crystal) return;

        const double tx = enemy.at_crystal ? _state.coop.crystal_x : target->x, ty = enemy.at_crystal ? _state.coop.crystal_y : target->y;
        const double dx = tx - enemy.x, dy = ty - enemy.y, distance = std::max(1.0, std::hypot(dx, dy));
        enemy.sight_timer -= dt;
        if (enemy.sight_timer <= 0) {
            enemy.sight_timer = _state.Random(0.15, 0.3);
            enemy.sees_target = distance < 520 && _state.map.HasLineOfSight(enemy.x, enemy.y, tx, ty);
        }
        if (enemy.windup > 0) {   // 준비 동작: 멈춰 있다가 끝날 때 공격
            enemy.windup -= dt;
            if (enemy.windup <= 0) Strike(enemy, target, dx, dy);
            return;
        }
        const bool ranged = IsRanged(enemy), in_reach = distance < Reach(enemy);
        std::pair<double, double> velocity{ dx / distance, dy / distance };
        if (ranged && enemy.sees_target) {
            velocity = KeepDistance(enemy, velocity, distance, dt);
            if (enemy.fire_cooldown <= 0 && distance < 420) enemy.windup = _state.data.combat.windup;
        }
        else if (enemy.at_crystal && in_reach) velocity = { 0, 0 };   // 수호석에 붙으면 멈춰서 침(수호석은 막는 칸이 아님)
        else if (!enemy.sees_target && distance >= 40) velocity = _state.map.FlowDirection(_distances, enemy.x, enemy.y, velocity);

        const double rage = enemy.data->ai == RaidAiType::Boss && enemy.hp < enemy.max_hp / 2 ? _state.data.coop.rage_speed : 1.0;
        const double speed = enemy.speed * ChillSpeed(enemy) * rage;
        _state.map.Move(enemy.x, enemy.y, enemy.data->radius, velocity.first * speed * dt, velocity.second * speed * dt);
        enemy.moving = velocity.first != 0 || velocity.second != 0;
        if (!ranged && in_reach && enemy.hit_cooldown <= 0 && (enemy.at_crystal || CountAttackers(enemy.target) < _state.data.combat.attackers)) {
            enemy.windup = _state.data.combat.windup;
        }
    }

    // 협동: 보스가 아니고 (수호석까지 거리 - RAID_CRYSTAL_AGGRO)가 가장 가까운 참가자보다 가까우면 수호석(Game/js/modes.js와 같음)
    bool AimsAtCrystal(const RaidEnemy& enemy, const RaidMember* target) const
    {
        const RaidCoopState& coop = _state.coop;
        if (!_state.IsCoop() || !coop.CrystalStands() || enemy.data->ai == RaidAiType::Boss) return false;
        const double to_crystal = std::max(0.0, std::hypot(enemy.x - coop.crystal_x, enemy.y - coop.crystal_y) - RAID_CRYSTAL_AGGRO);
        return !target || to_crystal < std::hypot(enemy.x - target->x, enemy.y - target->y);
    }
    // 보스는 근접으로 쫓아가 침(혼자 하기의 보스 기술은 아직 없음)
    static bool IsRanged(const RaidEnemy& enemy) { return enemy.data->ai == RaidAiType::Ranged || enemy.data->ai == RaidAiType::Caster; }

    double ChillSpeed(const RaidEnemy& enemy) const
    {
        if (enemy.chill <= 0) return 1;
        return enemy.data->ai == RaidAiType::Boss ? _state.data.combat.chill_speed_boss : _state.data.combat.chill_speed;
    }
    static double Reach(const RaidEnemy& enemy) { return enemy.data->radius + (enemy.at_crystal ? RAID_CRYSTAL_RADIUS : RAID_PLAYER_RADIUS) + 6; }

    // 한 사람에게 한꺼번에 달려들지 않게 함
    int CountAttackers(uint32_t member_id) const
    {
        return static_cast<int>(std::count_if(_state.enemies.begin(), _state.enemies.end(), [member_id](const RaidEnemy& enemy) {
            return enemy.windup > 0 && enemy.target == member_id && !enemy.at_crystal && !IsRanged(enemy);
        }));
    }

    void Strike(RaidEnemy& enemy, RaidMember* target, double dx, double dy)
    {
        enemy.windup = 0;
        if (IsRanged(enemy)) {
            Fire(enemy, std::atan2(dy, dx));
            return;
        }
        enemy.hit_cooldown = 0.9;
        if (std::hypot(dx, dy) >= Reach(enemy) + 10) return;   // 그 사이 벗어났으면 빗나감
        const double damage = enemy.data->damage * enemy.damage_mul;
        if (enemy.at_crystal) _combat.DamageCrystal(damage);
        else if (target) _combat.DamageMember(enemy.target, *target, damage);
    }

    void ApplyPush(RaidEnemy& enemy, double dt)
    {
        if (enemy.push_x == 0 && enemy.push_y == 0) return;
        _state.map.Move(enemy.x, enemy.y, enemy.data->radius, enemy.push_x * dt, enemy.push_y * dt);
        const double slow = std::pow(0.0005, dt);
        enemy.push_x *= slow;
        enemy.push_y *= slow;
        if (std::abs(enemy.push_x) + std::abs(enemy.push_y) < 5) enemy.push_x = enemy.push_y = 0;
    }

    // 멀면 다가가고 가까우면 물러나고, 알맞으면 옆으로 돎
    std::pair<double, double> KeepDistance(RaidEnemy& enemy, std::pair<double, double> toward, double distance, double dt)
    {
        if (distance > enemy.data->keep + 50) return toward;
        if (distance < enemy.data->keep - 40) return { -toward.first, -toward.second };
        if (_state.Random(0, 1) < dt * 0.5) enemy.strafe = -enemy.strafe;
        return { -toward.second * 0.6 * enemy.strafe, toward.first * 0.6 * enemy.strafe };
    }

    void Fire(RaidEnemy& enemy, double angle)
    {
        enemy.fire_cooldown = enemy.data->fire * _state.Random(0.8, 1.25) * _state.data.enemy_fire;
        const int side = enemy.data->ai == RaidAiType::Caster ? 1 : 0;   // 마법은 세 갈래
        if (side == 0) angle += _state.Random(-0.05, 0.05);
        for (int k = -side; k <= side; ++k) {
            const double a = angle + k * 0.26;
            _state.enemy_shots.push_back({ _state.next_id++, &enemy.data->proj, enemy.x, enemy.y, std::cos(a) * enemy.data->shot_speed, std::sin(a) * enemy.data->shot_speed, 3.5, enemy.data->damage * enemy.damage_mul });
        }
    }

    void MarkChanged(RaidEnemy& enemy)
    {
        const std::array<int32_t, 5> now{ static_cast<int32_t>(std::lround(enemy.x * RAID_POSITION_SCALE)), static_cast<int32_t>(std::lround(enemy.y * RAID_POSITION_SCALE)),
                                          static_cast<int32_t>(enemy.hp), static_cast<int32_t>(enemy.ShownTarget() * 2 + (enemy.moving ? 1 : 0)),
                                          static_cast<int32_t>((enemy.chill > 0 ? 10000 : 0) + enemy.GetAction() * 1000 + enemy.GetPoisePercent()) };
        if (now == enemy.sent) return;
        enemy.sent = now;
        enemy.changed_tick = _state.tick;
    }

    RaidState& _state;
    RaidCombat& _combat;
    std::vector<int16_t> _distances;   // 칸마다 가장 가까운 참가자까지의 걸음 수(-1 = 갈 수 없음)
    double _flow_timer = 0, _spawn_timer = 2;
};
