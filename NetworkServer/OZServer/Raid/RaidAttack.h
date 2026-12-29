#pragma once
#include <algorithm>
#include <cmath>
#include "Raid/RaidData.h"
#include "Raid/RaidRules.h"

// 공격 종류. 1~3 = 이어 때리는 순서(rapid는 단계)
constexpr uint32_t RAID_ATTACK_DASH = 4, RAID_ATTACK_CHARGE = 5, RAID_ATTACK_SKILL = 6;   // 스킬 피해(RaidSkill)

// 참가자의 공격 상태(명령 단위). 브라우저 예측과 같아야 함(Game/js/combat.js)
struct RaidAttackState {
    double wait = 0;               // 다음 공격까지 남은 명령 수
    uint32_t slow = 0;             // 공격 직후 느리게 걷는 동안
    uint32_t combo = 0, combo_left = 0;   // 다음 타수(0부터, rapid는 쏜 수), 이어 때릴 수 있는 남은 시간
    uint32_t charge = 0;           // 누르고 있는 시간
    uint32_t buffer = 0;           // 먼저 누른 공격이 남아 있는 시간
    uint32_t dash_left = 0;        // 대쉬 베기가 되는 남은 시간
    bool strong = false, held = false;    // 먼저 누른 것이 모으기인지, 직전 명령에서 누르고 있었는지
};

inline const RaidHitData& HitOf(const RaidCombatData& combat, const RaidWeaponData& weapon, uint32_t kind)
{
    if (kind == RAID_ATTACK_CHARGE) return combat.charge;
    if (kind == RAID_ATTACK_DASH) return combat.dash;
    return weapon.combo[kind - 1];
}

inline void CancelByDash(RaidAttackState& state, const RaidCombatData& combat, uint32_t dash_steps)
{
    state.wait = 0;
    state.slow = 0;
    state.dash_left = dash_steps + combat.dash_window_steps;
}

// 명령 1개. 이번에 나가는 공격 종류(없으면 0). 순서는 Game/js/combat.js combatStep과 같아야 함
inline uint32_t StepAttack(RaidAttackState& state, bool held, const RaidWeaponData& weapon, const RaidCombatData& combat)
{
    state.wait = std::max(state.wait - 1, -1.0);
    if (state.slow > 0) --state.slow;
    if (state.dash_left > 0) --state.dash_left;
    if (state.combo_left > 0 && --state.combo_left == 0) state.combo = 0;
    if (state.buffer > 0 && --state.buffer == 0) state.strong = false;
    if (held && weapon.rapid) state.buffer = 1;
    else if (held && !state.held) state.buffer = combat.buffer_steps;
    if (!held && state.charge >= combat.charge_steps) {
        state.buffer = combat.buffer_steps;
        state.strong = true;
    }
    state.charge = held && !weapon.rapid ? std::min(state.charge + 1, combat.charge_steps) : 0;
    state.held = held;
    if (state.buffer == 0 || state.wait > 0) return 0;

    const uint32_t kind = state.strong ? RAID_ATTACK_CHARGE : weapon.melee && state.dash_left > 0 ? RAID_ATTACK_DASH : state.combo / weapon.stage_shots + 1;
    state.buffer = 0;
    state.strong = false;
    state.wait += weapon.rate * RAID_STEPS_PER_SEC * HitOf(combat, weapon, kind).rate;
    const uint32_t size = static_cast<uint32_t>(weapon.combo.size());
    if (weapon.rapid) state.combo = std::min(state.combo + 1, size * weapon.stage_shots - 1);
    else state.combo = kind == RAID_ATTACK_CHARGE ? 0 : (kind == RAID_ATTACK_DASH ? 1 : kind) % size;
    state.combo_left = static_cast<uint32_t>(std::ceil(state.wait)) + combat.combo_hold_steps;
    if (!weapon.melee) return kind;
    state.slow = combat.slow_steps;
    state.dash_left = 0;
    return kind;
}
