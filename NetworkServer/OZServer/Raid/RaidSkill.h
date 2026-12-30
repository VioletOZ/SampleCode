#pragma once
#include <algorithm>
#include <cmath>
#include <numbers>
#include <vector>
#include "Raid/RaidCombat.h"

// 직업 스킬(Game/data/classes.js) 실행 — 소켓 없는 순수 로직. 명령 1개(1/30초)마다 Step.
// 시작·잠금·대기·이동·대쉬로 끊기는 것은 브라우저 예측(Game/js/raid.js raidSkillStep)과 같아야 함.
// 판정·피해는 서버만 하고 그림은 브라우저(Game/js/actions.js)가 RAID_SKILL을 받아 그림
class RaidSkill {
public:
    RaidSkill(RaidState& state, RaidCombat& combat) : _state(state), _combat(combat) {}

    // code: 0 없음, 1~7 직업 스킬, 8 필살기. 스킬을 쓰는 중이거나 이번에 시작하면 true(이번 명령의 보통 이동·공격은 하지 않음).
    // 대쉬로 끊으면 false를 돌려 이어서 보통 명령(대쉬)을 처리
    bool Step(uint32_t member_id, RaidMember& member, uint32_t code, bool dash, double aim)
    {
        for (uint32_t& cooldown : member.skill_cooldowns) if (cooldown > 0) --cooldown;
        RaidSkillRun& run = member.skill;
        if (run.Active()) {
            ++run.step;
            if (dash && run.step >= run.skill->cancel) {
                run = {};
                return false;
            }
        }
        else if (!Start(member_id, member, code, aim)) return false;
        Advance(member_id, member);
        return true;
    }

    // 하늘에서 떨어지는 것(매 틱)
    void Update(double dt)
    {
        for (RaidSkyStrike& strike : _state.sky_strikes) {
            strike.wait -= dt;
            if (strike.wait <= 0) HitCircle(strike.owner, *strike.weapon, *strike.skill, strike.x, strike.y, strike.skill->range);
        }
        std::erase_if(_state.sky_strikes, [](const RaidSkyStrike& strike) { return strike.wait <= 0; });
    }

private:
    bool Start(uint32_t member_id, RaidMember& member, uint32_t code, double aim)
    {
        const RaidSkillData* skill = code == 0 ? nullptr : _state.data.job_skills[member.job].Find(code);
        if (!skill || member.skill_cooldowns[code - 1] > 0 || member.dash_steps > 0) return false;
        member.skill = {};
        member.skill.skill = skill;
        member.skill.code = code;
        member.skill.angle = aim;
        member.skill_cooldowns[code - 1] = skill->cooldown;
        member.attack = {};
        protobuf::RaidEvent& event = _state.AddEvent(protobuf::RAID_SKILL, member.x, member.y);
        event.set_source_id(member_id);
        event.set_kind(code);
        event.set_angle(static_cast<float>(aim));
        return true;
    }

    // 이번 단계까지의 이벤트 → 이동·끌기·반격 자세 → 끝났는지
    void Advance(uint32_t member_id, RaidMember& member)
    {
        RaidSkillRun& run = member.skill;
        const RaidSkillData& skill = *run.skill;
        if (run.guard_hit && run.guard) {   // 반격 자세에서 맞음: 반격하고 끝
            for (const RaidSkillEvent& counter : run.guard->counter) Run(member_id, member, counter);
            member.invulnerable = std::max(member.invulnerable, COUNTER_INVULNERABLE);
            run = {};
            return;
        }
        while (run.next < skill.events.size() && skill.events[run.next].at <= run.step) Run(member_id, member, skill.events[run.next++]);
        if (run.move_left > 0) {
            --run.move_left;
            _state.map.Move(member.x, member.y, RAID_PLAYER_RADIUS, run.move_x * RAID_STEP, run.move_y * RAID_STEP);
            member.changed = true;
        }
        if (run.pull_left > 0) { --run.pull_left; Pull(member, *run.pull); }
        if (run.guard_left > 0 && --run.guard_left == 0) run.guard = nullptr;
        if (member.moving) member.changed = true;
        member.moving = false;
        if (run.step + 1 >= skill.time) run = {};
    }

    void Run(uint32_t member_id, RaidMember& member, const RaidSkillEvent& event)
    {
        RaidSkillRun& run = member.skill;
        const RaidWeaponData& weapon = *member.weapons[member.weapon_slot];
        const double cx = std::cos(run.angle), cy = std::sin(run.angle);
        switch (event.type) {
        case RaidSkillEventType::Move: {
            double angle = event.dir == RaidSkillDir::Back ? run.angle + std::numbers::pi : run.angle;
            if (event.dir == RaidSkillDir::Target) if (const RaidEnemy* enemy = Nearest(member, RAID_SKILL_TARGET_RANGE)) angle = run.angle = std::atan2(enemy->y - member.y, enemy->x - member.x);
            run.move_x = std::cos(angle) * event.speed;
            run.move_y = std::sin(angle) * event.speed;
            run.move_left = event.steps;
            break;
        }
        case RaidSkillEventType::Hit: {
            const double x = member.x + cx * event.ahead, y = member.y + cy * event.ahead;
            if (event.shape == RaidSkillShape::Circle) HitCircle(member_id, weapon, event, x, y, event.range);
            else HitAhead(member_id, weapon, event, x, y, run.angle);
            break;
        }
        case RaidSkillEventType::Wave:
            _combat.AddSkillShot(member_id, member, weapon, event, run.angle, event.speed, event.life);
            break;
        case RaidSkillEventType::Shoot:
            for (int i = 0; i < event.count; ++i) {
                const double offset = event.count > 1 ? event.spread * (static_cast<double>(i) / (event.count - 1) - 0.5) : _state.Random(-0.04, 0.04);
                _combat.AddSkillShot(member_id, member, weapon, event, run.angle + offset, event.speed > 0 ? event.speed : weapon.speed > 0 ? weapon.speed : 560,
                                     event.life > 0 ? event.life : weapon.life > 0 ? weapon.life : 0.8);
            }
            break;
        case RaidSkillEventType::Skyfall: Skyfall(member_id, member, weapon, event); break;
        case RaidSkillEventType::Chain: Chain(member_id, member, weapon, event); break;
        case RaidSkillEventType::Pull: run.pull = &event; run.pull_left = event.steps; break;
        case RaidSkillEventType::Guard: run.guard = &event; run.guard_left = event.steps; run.guard_hit = false; break;
        case RaidSkillEventType::Visual: break;
        }
    }

    // 원(중심에서 range 안) / 앞쪽(Arc: 부채꼴, Line: 직선 길이 range·폭 width)
    void HitCircle(uint32_t member_id, const RaidWeaponData& weapon, const RaidSkillEvent& event, double x, double y, double range)
    {
        for (RaidEnemy& enemy : _state.enemies) {
            const double reach = range + enemy.data->radius;
            if (enemy.hp > 0 && Distance2(enemy.x, enemy.y, x, y) < reach * reach) _combat.StrikeEnemy(member_id, enemy, weapon, event, enemy.x - x, enemy.y - y);
        }
    }
    void HitAhead(uint32_t member_id, const RaidWeaponData& weapon, const RaidSkillEvent& event, double x, double y, double angle)
    {
        const double cx = std::cos(angle), cy = std::sin(angle);
        for (RaidEnemy& enemy : _state.enemies) {
            if (enemy.hp <= 0) continue;
            const double dx = enemy.x - x, dy = enemy.y - y, r = enemy.data->radius + RAID_MELEE_LENIENCY;
            bool inside;
            if (event.shape == RaidSkillShape::Line) {
                const double along = dx * cx + dy * cy;
                inside = along > -r && along < event.range + r && std::abs(dx * cy - dy * cx) < event.width / 2 + r;
            }
            else {
                const double distance = std::hypot(dx, dy);
                inside = distance < event.range + r && (distance < 14 || std::abs(std::remainder(std::atan2(dy, dx) - angle, 2 * std::numbers::pi)) < event.arc / 2);
            }
            if (inside) _combat.StrikeEnemy(member_id, enemy, weapon, event, event.shape == RaidSkillShape::Line ? cx : dx, event.shape == RaidSkillShape::Line ? cy : dy);
        }
    }

    // 떨어질 자리: Single = 앞쪽 한 곳, 그 밖은 타원(가로 rx·세로 ry) 안의 가까운 적부터, 남으면 타원 안 아무 곳
    void Skyfall(uint32_t member_id, const RaidMember& member, const RaidWeaponData& weapon, const RaidSkillEvent& event)
    {
        const double angle = member.skill.angle;
        double cx = member.x, cy = member.y, rx = event.radius, ry = event.radius * 0.8;
        if (event.center == RaidSkillCenter::Ahead) { cx += std::cos(angle) * event.ahead; cy += std::sin(angle) * event.ahead; }
        if (event.center == RaidSkillCenter::Screen) { rx = RAID_SKILL_SCREEN_X; ry = RAID_SKILL_SCREEN_Y; }
        std::vector<const RaidEnemy*> foes;
        if (event.center != RaidSkillCenter::Single && rx > 0 && ry > 0) {
            for (const RaidEnemy& enemy : _state.enemies) {
                const double ex = (enemy.x - cx) / rx, ey = (enemy.y - cy) / ry;
                if (enemy.hp > 0 && ex * ex + ey * ey < 1) foes.push_back(&enemy);
            }
            std::sort(foes.begin(), foes.end(), [&](const RaidEnemy* a, const RaidEnemy* b) { return Distance2(a->x, a->y, cx, cy) < Distance2(b->x, b->y, cx, cy); });
        }
        for (int i = 0; i < event.count; ++i) {
            double x, y;
            if (event.center == RaidSkillCenter::Single) { x = member.x + std::cos(angle) * event.ahead; y = member.y + std::sin(angle) * event.ahead; }
            else if (static_cast<size_t>(i) < foes.size()) { x = foes[i]->x; y = foes[i]->y; }
            else {
                const double a = _state.Random(0, 2 * std::numbers::pi), r = std::sqrt(_state.Random(0, 1));
                x = cx + std::cos(a) * r * rx;
                y = cy + std::sin(a) * r * ry;
            }
            _state.sky_strikes.push_back({ member_id, &weapon, &event, x, y, i * event.every + event.fall });
        }
    }

    // 연쇄 번개: range 안 가장 가까운 적 → 그 적에서 jump 안의 안 맞은 가장 가까운 적으로 count번, 튈 때마다 피해 × falloff(Game/js/actions.js chainBolt)
    void Chain(uint32_t member_id, const RaidMember& member, const RaidWeaponData& weapon, const RaidSkillEvent& event)
    {
        std::vector<uint32_t> done;
        double from_x = member.x, from_y = member.y, reach = event.range, scale = 1;
        for (int i = 0; i <= event.count; ++i, reach = event.jump, scale *= event.falloff) {
            RaidEnemy* best = nullptr;
            double best_distance = reach * reach;
            for (RaidEnemy& enemy : _state.enemies) {
                const double distance = Distance2(enemy.x, enemy.y, from_x, from_y);
                if (enemy.hp > 0 && distance < best_distance && std::find(done.begin(), done.end(), enemy.id) == done.end()) { best = &enemy; best_distance = distance; }
            }
            if (!best) return;
            done.push_back(best->id);
            _combat.StrikeEnemy(member_id, *best, weapon, event, best->x - from_x, best->y - from_y, scale);
            from_x = best->x;
            from_y = best->y;
        }
    }

    // 앞쪽 한 점으로 끌어당김(보스 제외)
    void Pull(const RaidMember& member, const RaidSkillEvent& event)
    {
        const double tx = member.x + std::cos(member.skill.angle) * event.ahead, ty = member.y + std::sin(member.skill.angle) * event.ahead;
        for (RaidEnemy& enemy : _state.enemies) {
            if (enemy.hp <= 0 || enemy.data->ai == RaidAiType::Boss) continue;
            const double dx = tx - enemy.x, dy = ty - enemy.y, distance = std::hypot(dx, dy);
            if (distance > event.radius || distance < 8) continue;
            const double step = std::min(distance - 8, event.power * RAID_STEP);
            _state.map.Move(enemy.x, enemy.y, enemy.data->radius, dx / distance * step, dy / distance * step);
        }
    }

    const RaidEnemy* Nearest(const RaidMember& member, double range) const
    {
        const RaidEnemy* best = nullptr;
        double best_distance = range * range;
        for (const RaidEnemy& enemy : _state.enemies) {
            const double distance = Distance2(enemy.x, enemy.y, member.x, member.y);
            if (enemy.hp > 0 && distance < best_distance) { best = &enemy; best_distance = distance; }
        }
        return best;
    }
    static double Distance2(double ax, double ay, double bx, double by) { return (ax - bx) * (ax - bx) + (ay - by) * (ay - by); }

    static constexpr double COUNTER_INVULNERABLE = 0.4;   // 반격 직후 무적(초, actions.js counterHit과 같음)
    RaidState& _state;
    RaidCombat& _combat;
};
