#pragma once
#include <algorithm>
#include <cmath>
#include <numbers>
#include "Raid/RaidState.h"

// 참가자 공격, 탄, 피해, 쓰러짐·일으키기. 규칙은 Game/js/combat.js·game.js(startAttack, meleeHit, updateBullets)와 같음
class RaidCombat {
public:
    explicit RaidCombat(RaidState& state) : _state(state) {}

    // StepAttack이 정한 공격 1번. angle은 클라이언트가 조준한 방향
    void Attack(uint32_t member_id, RaidMember& member, uint32_t kind, double angle)
    {
        const RaidWeaponData& weapon = *member.weapons[member.weapon_slot];
        if (weapon.melee) Swing(member_id, member, weapon, kind, angle);
        else Shoot(member_id, member, weapon, kind, angle);
    }

    void Update(double dt)
    {
        UpdatePlayerShots(dt);
        UpdateEnemyShots(dt);
        UpdateMembers(dt);
        std::erase_if(_state.enemies, [](const RaidEnemy& enemy) { return enemy.hp <= 0; });
    }

    // 협동 수호석이 맞음(적 근접 공격·적 탄). 부서지면 RaidWave가 판을 끝냄
    void DamageCrystal(double damage)
    {
        RaidCoopState& coop = _state.coop;
        if (!coop.CrystalStands()) return;
        coop.crystal_hp = std::max(0.0, coop.crystal_hp - std::max(1.0, std::round(damage * _state.data.enemy_damage)));
        coop.changed = true;
    }

    void DamageMember(uint32_t member_id, RaidMember& member, double damage)
    {
        if (!CanBeHit(member)) return;
        if (member.skill.guard) { member.skill.guard_hit = true; return; }   // 반격 자세: 피해 없이 다음 명령에서 반격(RaidSkill)
        const double real = std::max(1.0, std::round(damage * _state.data.enemy_damage));
        member.hp = std::max(0.0, member.hp - real);
        member.invulnerable = RAID_HIT_INVULNERABLE;
        member.changed = true;
        protobuf::RaidEvent& event = _state.AddEvent(protobuf::RAID_PLAYER_HIT, member.x, member.y);
        event.set_target_id(member_id);
        event.set_value(static_cast<uint32_t>(real));
        if (member.hp > 0) return;
        member.down = true;
        member.moving = false;
        member.dash_steps = member.dash_buffer = 0;
        member.attack = {};
        member.skill = {};
        member.revive = 0;
        _state.AddEvent(protobuf::RAID_PLAYER_DOWN, member.x, member.y).set_target_id(member_id);
    }

    // 스킬 판정 1번(RaidSkill): 피해 = 무기 1타 × 발 수 × 배율(Game/js/actions.js skillHit)
    void StrikeEnemy(uint32_t member_id, RaidEnemy& enemy, const RaidWeaponData& weapon, const RaidSkillEvent& skill, double push_x, double push_y, double scale = 1)
    {
        Strike(member_id, enemy, weapon, RAID_ATTACK_SKILL, skill.hit, skill.chill, SkillDamage(weapon, skill) * scale, push_x, push_y);
    }
    // 스킬 탄(발사·검기). 판정·피해 성질은 skill
    void AddSkillShot(uint32_t member_id, const RaidMember& member, const RaidWeaponData& weapon, const RaidSkillEvent& skill, double angle, double speed, double life)
    {
        _state.player_shots.push_back({ member_id, &weapon, member.x + std::cos(angle) * 10, member.y + std::sin(angle) * 10,
                                        std::cos(angle) * speed, std::sin(angle) * speed, life, RAID_ATTACK_SKILL, {}, &skill });
    }
    static double SkillDamage(const RaidWeaponData& weapon, const RaidSkillEvent& skill) { return weapon.damage * weapon.count * skill.hit.damage; }

private:
    static bool CanBeHit(const RaidMember& member) { return !member.down && member.invulnerable <= 0 && member.dash_steps == 0 && !member.skill.Invulnerable(); }
    const RaidHitData& ShotHit(const RaidPlayerShot& shot) const { return shot.skill ? shot.skill->hit : HitOf(_state.data.combat, *shot.weapon, shot.kind); }
    double ShotDamage(const RaidPlayerShot& shot) const { return shot.skill ? SkillDamage(*shot.weapon, *shot.skill) : shot.weapon->damage * ShotHit(shot).damage; }
    static double ShotExplode(const RaidPlayerShot& shot) { return shot.skill ? shot.skill->explode : shot.weapon->explode; }
    static bool ShotFlame(const RaidPlayerShot& shot) { return shot.skill ? shot.skill->flame : shot.weapon->flame; }
    double ShotChill(const RaidPlayerShot& shot) const { return shot.skill ? shot.skill->chill : shot.weapon->chill; }
    void HitByShot(const RaidPlayerShot& shot, RaidEnemy& enemy, double damage, double push_x, double push_y)
    {
        Strike(shot.owner, enemy, *shot.weapon, shot.kind, ShotHit(shot), ShotChill(shot), damage, push_x, push_y);
    }
    static double AngleGap(double a, double b) { return std::abs(std::remainder(a - b, 2 * std::numbers::pi)); }
    static double DistanceSquared(double ax, double ay, double bx, double by) { return (ax - bx) * (ax - bx) + (ay - by) * (ay - by); }

    void AnnounceAttack(uint32_t member_id, const RaidWeaponData& weapon, uint32_t kind, double x, double y, double angle)
    {
        protobuf::RaidEvent& event = _state.AddEvent(protobuf::RAID_ATTACK, x, y);
        event.set_source_id(member_id);
        event.set_weapon(weapon.name);
        event.set_kind(kind);
        event.set_angle(static_cast<float>(angle));
    }

    void Swing(uint32_t member_id, RaidMember& member, const RaidWeaponData& weapon, uint32_t kind, double angle)
    {
        const RaidHitData& hit = HitOf(_state.data.combat, weapon, kind);
        const double range = weapon.range * hit.range, arc = weapon.arc * hit.arc;   // arc가 360도를 넘으면 한 바퀴
        AnnounceAttack(member_id, weapon, kind, member.x, member.y, angle);
        auto in_arc = [&](double x, double y, double reach, double free) {
            const double dx = x - member.x, dy = y - member.y, distance = std::hypot(dx, dy);
            return distance < range + reach && (distance < free || AngleGap(std::atan2(dy, dx), angle) < arc / 2);
        };
        for (RaidEnemy& enemy : _state.enemies) {
            if (enemy.hp > 0 && in_arc(enemy.x, enemy.y, enemy.data->radius + RAID_MELEE_LENIENCY, 14)) DamageEnemy(member_id, enemy, weapon, kind, weapon.damage * hit.damage, enemy.x - member.x, enemy.y - member.y);
        }
        for (RaidEnemyShot& shot : _state.enemy_shots) if (in_arc(shot.x, shot.y, 8, 0)) EndShot(shot);   // 적 탄을 쳐냄
    }

    void Shoot(uint32_t member_id, RaidMember& member, const RaidWeaponData& weapon, uint32_t kind, double angle)
    {
        const int count = weapon.count + HitOf(_state.data.combat, weapon, kind).count;
        const double spread = weapon.count > 1 ? weapon.spread : 0.13 * (count - 1);
        for (int i = 0; i < count; ++i) {
            const double offset = count > 1 ? (static_cast<double>(i) / (count - 1) - 0.5) * spread + _state.Random(-0.05, 0.05)
                                                   : _state.Random(-weapon.spread, weapon.spread);
            const double a = angle + offset, speed = weapon.speed * _state.Random(0.94, 1.06);
            _state.player_shots.push_back({ member_id, &weapon, member.x + std::cos(a) * 10, member.y + std::sin(a) * 10,
                                            std::cos(a) * speed, std::sin(a) * speed, weapon.life * _state.Random(0.9, 1.1), kind, {} });
            AnnounceAttack(member_id, weapon, kind, member.x, member.y, a);
        }
    }

    void DamageEnemy(uint32_t member_id, RaidEnemy& enemy, const RaidWeaponData& weapon, uint32_t kind, double damage, double push_x, double push_y)
    {
        Strike(member_id, enemy, weapon, kind, HitOf(_state.data.combat, weapon, kind), weapon.chill, damage, push_x, push_y);
    }

    void Strike(uint32_t member_id, RaidEnemy& enemy, const RaidWeaponData& weapon, uint32_t kind, const RaidHitData& hit, double chill, double damage, double push_x, double push_y)
    {
        const bool boss = enemy.data->ai == RaidAiType::Boss;
        if (boss && enemy.stun > 0) damage *= _state.data.combat.boss_stun_damage;
        const double real = std::max(1.0, std::round(damage - enemy.data->defense));
        enemy.hp -= real;
        const double length = std::hypot(push_x, push_y), push = hit.launch ? 240 : 140;
        if (length > 0 && !boss) {
            enemy.push_x += push_x / length * push;
            enemy.push_y += push_y / length * push;
        }
        enemy.chill = std::max(enemy.chill, chill);
        AddPoise(enemy, weapon.poise * hit.poise, hit.launch);
        protobuf::RaidEvent& event = _state.AddEvent(protobuf::RAID_ENEMY_HIT, enemy.x, enemy.y);
        event.set_source_id(member_id);
        event.set_target_id(enemy.id);
        event.set_value(static_cast<uint32_t>(real));
        event.set_weapon(weapon.name);
        event.set_kind(kind);
        if (enemy.hp > 0) return;
        protobuf::RaidEvent& died = _state.AddEvent(protobuf::RAID_ENEMY_DIED, enemy.x, enemy.y);
        died.set_source_id(member_id);
        died.set_target_id(enemy.id);
        if (auto it = _state.members.find(member_id); it != _state.members.end()) ++it->second.kills;
        _state.coop.changed = true;   // 협동: 남은 적 수가 바뀜(생존 방은 보내지 않음)
    }

    // 다 차면 경직: 하던 공격이 끊기고 멈춤. 보스는 오래 무방비가 되고 그동안은 쌓이지 않음
    void AddPoise(RaidEnemy& enemy, double amount, bool launch)
    {
        const bool boss = enemy.data->ai == RaidAiType::Boss;
        if (boss && enemy.stun > 0) return;
        const RaidCombatData& combat = _state.data.combat;
        enemy.poise += amount;
        enemy.poise_rest = 0;
        if (enemy.poise < enemy.data->poise) return;
        enemy.poise = 0;
        enemy.windup = 0;
        enemy.launched = !boss && (launch || (enemy.launched && enemy.stun > 0));
        enemy.stun = boss ? combat.boss_stun : std::max(enemy.stun, launch ? combat.launch : combat.stun);
    }

    void Explode(const RaidPlayerShot& shot, double x, double y)
    {
        for (RaidEnemy& enemy : _state.enemies) {
            const double distance = std::hypot(enemy.x - x, enemy.y - y), reach = ShotExplode(shot) * ShotHit(shot).size + enemy.data->radius;
            if (enemy.hp > 0 && distance < reach) HitByShot(shot, enemy, ShotDamage(shot) * (1 - 0.5 * distance / reach), enemy.x - x, enemy.y - y);
        }
    }

    // 탄이 적을 뛰어넘지 않게 8픽셀 이하로 나눠 움직임
    void UpdatePlayerShots(double dt)
    {
        for (RaidPlayerShot& shot : _state.player_shots) {
            const int steps = std::max(1, static_cast<int>(std::ceil(std::hypot(shot.vx, shot.vy) * dt / 8)));
            for (int i = 0; i < steps && shot.life > 0; ++i) StepPlayerShot(shot, dt / steps);
            if (!ShotFlame(shot)) continue;
            const double slow = std::pow(0.15, dt);
            shot.vx *= slow;
            shot.vy *= slow;
        }
        std::erase_if(_state.player_shots, [](const RaidPlayerShot& shot) { return shot.life <= 0; });
    }

    void StepPlayerShot(RaidPlayerShot& shot, double dt)
    {
        const double old_x = shot.x, old_y = shot.y;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        shot.life -= dt;
        if (_state.map.BlocksShot(shot.x, shot.y)) {   // 벽 앞에서 끝남
            shot.x = old_x;
            shot.y = old_y;
            shot.life = 0;
        }
        else if (RaidEnemy* enemy = FindHit(shot)) {
            if (ShotExplode(shot) > 0) shot.life = 0;
            else {
                HitByShot(shot, *enemy, ShotDamage(shot), shot.vx, shot.vy);
                shot.hit.push_back(enemy->id);
                const bool pierce = ShotHit(shot).pierce || (!shot.skill && shot.weapon->pierce);
                if (!pierce) shot.life = 0;
            }
        }
        if (shot.life <= 0 && ShotExplode(shot) > 0) Explode(shot, shot.x, shot.y);
    }

    RaidEnemy* FindHit(const RaidPlayerShot& shot)
    {
        const double radius = std::max(2.0, (ShotFlame(shot) ? 8 : 4) + (ShotHit(shot).size - 1) * 15);
        for (RaidEnemy& enemy : _state.enemies) {
            const double reach = enemy.data->radius + radius;
            if (enemy.hp <= 0 || DistanceSquared(shot.x, shot.y, enemy.x, enemy.y) >= reach * reach) continue;
            if (std::find(shot.hit.begin(), shot.hit.end(), enemy.id) == shot.hit.end()) return &enemy;
        }
        return nullptr;
    }

    void EndShot(RaidEnemyShot& shot)
    {
        if (shot.ended) return;
        shot.ended = true;
        if (shot.announced) _state.ended_shots.push_back(shot.id);
    }

    void UpdateEnemyShots(double dt)
    {
        for (RaidEnemyShot& shot : _state.enemy_shots) {
            const int steps = std::max(1, static_cast<int>(std::ceil(std::hypot(shot.vx, shot.vy) * dt / 8)));
            for (int i = 0; i < steps && !shot.ended; ++i) StepEnemyShot(shot, dt / steps);
        }
        std::erase_if(_state.enemy_shots, [](const RaidEnemyShot& shot) { return shot.ended; });
    }

    void StepEnemyShot(RaidEnemyShot& shot, double dt)
    {
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        shot.life -= dt;
        if (shot.life <= 0 || _state.map.BlocksShot(shot.x, shot.y)) {   // 받는 쪽도 스스로 알 수 있어 알리지 않음
            shot.ended = true;
            return;
        }
        const RaidCoopState& coop = _state.coop;
        if (_state.IsCoop() && coop.CrystalStands() && DistanceSquared(shot.x, shot.y, coop.crystal_x, coop.crystal_y) < RAID_CRYSTAL_RADIUS * RAID_CRYSTAL_RADIUS) {
            DamageCrystal(shot.damage);
            EndShot(shot);
            return;
        }
        constexpr double REACH = RAID_PLAYER_RADIUS + 4;
        for (auto& [id, member] : _state.members) {
            if (!CanBeHit(member) || DistanceSquared(shot.x, shot.y, member.x, member.y) >= REACH * REACH) continue;
            DamageMember(id, member, shot.damage);
            EndShot(shot);
            return;
        }
    }

    void UpdateMembers(double dt)
    {
        for (auto& [id, member] : _state.members) {
            member.invulnerable = std::max(0.0, member.invulnerable - dt);
            if (!member.down) continue;
            const double before = member.revive;
            const auto helpers = CountHelpers(member);   // 인원이 바뀌면 찬 만큼 유지하고 속도만 바뀜
            member.revive = helpers == 0 ? 0 : member.revive + dt / (helpers >= 2 ? RAID_REVIVE_SECONDS_TWO : RAID_REVIVE_SECONDS);
            if (member.revive != before) member.changed = true;
            if (member.revive < 1) continue;
            member.down = false;
            member.revive = 0;
            member.hp = RAID_PLAYER_HP * RAID_REVIVE_HP;
            member.invulnerable = RAID_REVIVE_INVULNERABLE;
            _state.AddEvent(protobuf::RAID_PLAYER_REVIVED, member.x, member.y).set_target_id(id);
        }
    }

    auto CountHelpers(const RaidMember& fallen) const
    {
        return std::count_if(_state.members.begin(), _state.members.end(), [&fallen](const auto& entry) {
            return !entry.second.down && DistanceSquared(entry.second.x, entry.second.y, fallen.x, fallen.y) < RAID_REVIVE_RANGE * RAID_REVIVE_RANGE;
        });
    }

    RaidState& _state;
};
