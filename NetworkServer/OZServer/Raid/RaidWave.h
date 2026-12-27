#pragma once
#include <algorithm>
#include <cmath>
#include "Raid/RaidAi.h"

// 협동 방의 수호석·웨이브 진행(Game/js/modes.js setupWave·updateCoop와 같은 규칙). 생존 방에서는 아무것도 안 함
// 웨이브 k(1부터)의 적 = count + (k-1) × count_per. 모두 쓰러뜨리면 쉬는 시간 뒤 다음 웨이브, bossEvery마다 보스
class RaidWave {
public:
    RaidWave(RaidState& state, RaidAi& ai) : _state(state), _ai(ai) {}

    void Update(double dt)
    {
        RaidCoopState& coop = _state.coop;
        if (!_state.IsCoop() || coop.won || (coop.wave > 0 && !coop.CrystalStands())) return;
        if (coop.wave == 0) Begin();
        if (coop.rest > 0) {
            const double before = std::ceil(coop.rest);
            coop.rest -= dt;
            if (coop.rest <= 0) Setup(coop.wave + 1);
            else if (std::ceil(coop.rest) != before) coop.changed = true;   // 남은 초가 바뀔 때만 보냄
            return;
        }
        Spawn(dt);
        if (coop.left == 0 && (!coop.need_boss || coop.boss_spawned) && _state.enemies.empty()) Clear();
    }

    // 수호석이 부서졌거나 마지막 웨이브를 막아 냄
    bool IsOver() const { return _state.IsCoop() && _state.coop.wave > 0 && (_state.coop.won || !_state.coop.CrystalStands()); }

private:
    // 첫 틱: 가운데에 수호석(인원이 많을수록 단단하게)
    void Begin()
    {
        RaidCoopState& coop = _state.coop;
        coop.crystal_x = (_state.map.GetWidth() / 2 + 0.5) * RAID_TILE;
        coop.crystal_y = (_state.map.GetHeight() / 2 + 0.5) * RAID_TILE;
        const double extra = static_cast<double>(std::max<size_t>(1, _state.members.size()) - 1);
        coop.crystal_max = coop.crystal_hp = RAID_CRYSTAL_HP + extra * RAID_CRYSTAL_HP_PER_PLAYER;
        Setup(1);
    }

    void Setup(uint32_t wave)
    {
        const RaidCoopData& data = _state.data.coop;
        RaidCoopState& coop = _state.coop;
        const double k = wave - 1.0;
        coop.wave = wave;
        coop.total = coop.left = data.count + static_cast<uint32_t>(k) * data.count_per;
        coop.hp_mul = 1 + k * data.hp_up;
        coop.damage_mul = 1 + k * data.damage_up;
        coop.need_boss = wave % data.boss_every == 0 && BossData() != nullptr;
        coop.boss_spawned = false;
        coop.rest = 0;
        coop.spawn_timer = 1.5;
        coop.changed = true;
    }

    void Clear()
    {
        RaidCoopState& coop = _state.coop;
        if (coop.wave >= _state.data.coop.max_wave) coop.won = true;
        else coop.rest = RAID_WAVE_REST;
        coop.changed = true;
    }

    // 웨이브가 오를수록 빨리, 한 번에 2~(3 + 웨이브/5)마리, 동시에 maxAlive까지
    void Spawn(double dt)
    {
        RaidCoopState& coop = _state.coop;
        coop.spawn_timer -= dt;
        if (coop.spawn_timer > 0) return;
        coop.spawn_timer = std::max(0.3, 1.2 - coop.wave * 0.03);
        const uint32_t alive = static_cast<uint32_t>(_state.enemies.size()), cap = _state.data.coop.max_alive;
        const uint32_t burst = 2 + _state.rng() % (2 + coop.wave / 5);
        const uint32_t count = std::min({ coop.left, burst, cap > alive ? cap - alive : 0u });
        for (uint32_t i = 0; i < count; ++i) {
            if (!_ai.SpawnAway(PickEnemy(), coop.hp_mul, coop.damage_mul)) break;
            --coop.left;
            coop.changed = true;
        }
        if (coop.need_boss && !coop.boss_spawned && coop.total - coop.left >= std::min(RAID_BOSS_AFTER, coop.total) &&
            _ai.SpawnAway(*BossData(), coop.hp_mul * _state.data.coop.boss_mul, coop.damage_mul * _state.data.coop.boss_mul)) {
            coop.boss_spawned = true;
            coop.changed = true;
        }
    }

    // 웨이브 5부터 악마·주술사, 10부터 기사가 섞임(데이터에 없으면 뺌)
    const RaidEnemyData& PickEnemy()
    {
        const char* pool[] = { "goblin", "goblin", "archer", "demon", "cultist", "knight" };
        const uint32_t size = _state.coop.wave >= 10 ? 6 : _state.coop.wave >= 5 ? 5 : 3;
        auto it = _state.data.enemies.find(pool[_state.rng() % size]);
        return it != _state.data.enemies.end() ? it->second : _state.data.enemies.at("goblin");
    }

    const RaidEnemyData* BossData() const
    {
        if (_state.coop.wave < _state.data.coop.boss_every) return nullptr;
        const uint32_t order = std::min<uint32_t>(_state.coop.wave / _state.data.coop.boss_every, 3) - 1;
        auto it = _state.data.enemies.find(RaidData::BOSSES[order]);
        return it != _state.data.enemies.end() ? &it->second : nullptr;
    }

    RaidState& _state;
    RaidAi& _ai;
};
