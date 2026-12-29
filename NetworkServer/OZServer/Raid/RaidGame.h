#pragma once
#include <algorithm>
#include <cmath>
#include <numbers>
#include <string>
#include "Raid/RaidSkill.h"
#include "Raid/RaidWave.h"

// 웹게임 한 판(생존/협동)의 서버 계산 — 소켓/세션을 모르는 순수 로직(단위 테스트: ServerTest/RaidGameTest.cpp).
// Room이 시작 때 만들고 모두 끝나면 없앰. GameLoop 스레드에서만 호출. data는 판보다 오래 살아 있어야 함(RoomManager 소유)
class RaidGame {
public:
    using Clock = RaidMember::Clock;

    RaidGame(const RaidData& data, protobuf::RoomMode mode, uint32_t seed) : _state(data, mode, seed), _combat(_state), _skill(_state, _combat), _ai(_state, _combat), _wave(_state, _ai) {}
    RaidGame(const RaidGame&) = delete;   // _combat, _skill, _ai, _wave가 _state를 참조
    RaidGame& operator=(const RaidGame&) = delete;

    // 시작 전에 참가자마다 한 번. 가운데(협동은 수호석 아래)에 나란히 섬
    void AddPlayer(uint32_t player_id, std::string name, Clock::time_point now, protobuf::RoomJob job = protobuf::JOB_SWORDSMAN)
    {
        RaidMember member(std::move(name), now);
        member.x = (_state.map.GetWidth() / 2 + 0.5) * RAID_TILE + START_OFFSETS[_state.members.size() % START_OFFSETS.size()];
        member.y = (_state.map.GetHeight() / 2 + 0.5) * RAID_TILE + (_state.mode == protobuf::ROOM_COOP ? 70.0 : 0.0);
        const auto& pair = _state.data.job_weapons.at(job);   // job은 WebMatch::SetJob이 검사한 값
        member.weapons = { &_state.data.weapons.at(pair[0]), &_state.data.weapons.at(pair[1]) };
        member.job = job;
        _state.members.emplace(player_id, std::move(member));
    }

    void RemovePlayer(uint32_t player_id)
    {
        if (_state.members.erase(player_id) > 0) _state.removed_members.push_back(player_id);
    }

    // 명령을 번호 순으로 한 번씩만 적용. 빠진 번호(빈도 제한에 버려진 패킷)는 움직이지 않은 것으로 치고 이어 감.
    // 예산을 넘긴 명령은 처리한 것으로 치고 움직이지 않음(클라이언트가 보정)
    protobuf::StatusCode ApplyInput(uint32_t player_id, const protobuf::C_GameInput& input, Clock::time_point now)
    {
        auto it = _state.members.find(player_id);
        if (it == _state.members.end()) return protobuf::ERR_INVALID_STATE;
        RaidMember& member = it->second;
        if (input.commands_size() > RAID_MAX_COMMANDS || input.first_seq() <= member.seq) return protobuf::ERR_INVALID_ARGUMENT;
        if (!std::all_of(input.commands().begin(), input.commands().end(), IsValidCommand)) return protobuf::ERR_INVALID_ARGUMENT;

        member.seq = input.first_seq() - 1;
        for (uint32_t command : input.commands()) {
            ++member.seq;
            if (!member.budget.TryTake(now) || member.down) continue;
            if (_skill.Step(player_id, member, (command >> SKILL_SHIFT) & SKILL_MASK, (command & COMMAND_DASH) != 0, AimOf(member, command))) continue;
            if (const uint32_t kind = Step(member, command)) _combat.Attack(player_id, member, kind, AimOf(member, command));
        }
        return protobuf::OK;
    }

    // 매 틱. 이번 틱에 상태를 보내야 하면 true -> 참가자마다 BuildWorld 후 FinishSend
    bool Update()
    {
        ++_state.tick;
        _ai.Update(RAID_TICK);
        _wave.Update(RAID_TICK);
        _combat.Update(RAID_TICK);
        _skill.Update(RAID_TICK);
        return _state.tick % RAID_SEND_EVERY_TICKS == 0 || IsOver();
    }

    // 서 있는 참가자가 없음, 또는 협동에서 수호석이 부서졌거나 마지막 웨이브를 막아 냄
    bool IsOver() const
    {
        return _wave.IsOver() || std::all_of(_state.members.begin(), _state.members.end(), [](const auto& entry) { return entry.second.down; });
    }

    // 받는 사람 한 명의 상태(주변 적만). 새로 보낼 것이 없으면 false
    bool BuildWorld(uint32_t viewer_id, protobuf::S_GameWorld& out)
    {
        auto it = _state.members.find(viewer_id);
        if (it == _state.members.end()) return false;
        RaidMember& viewer = it->second;
        const bool full = !viewer.synced;

        for (const auto& [id, member] : _state.members) if (full || member.changed) FillPlayer(id, member, full, *out.add_players());
        out.mutable_removed_players()->Add(_state.removed_members.begin(), _state.removed_members.end());
        FillEnemies(viewer, out);
        FillShotsAndEvents(viewer_id, viewer, out);
        if (full) FillMap(*out.mutable_map());
        if (_state.IsCoop() && (full || _state.coop.changed)) FillCoop(*out.mutable_coop());
        const bool same = !out.has_coop() && out.players_size() + out.removed_players_size() + out.enemies_size() + out.removed_enemies_size() +
                          out.shots_size() + out.ended_shots_size() + out.events_size() == 0;
        if (!full && viewer.seq == viewer.sent_seq && same && !IsOver()) return false;

        out.set_status_code(protobuf::OK);
        out.set_full(full);
        out.set_tick(_state.tick);
        out.set_over(IsOver());
        out.set_kills(viewer.kills);
        FillSelf(viewer_id, viewer, *out.mutable_self());
        return true;
    }

    void FinishSend()
    {
        for (auto& [id, member] : _state.members) {
            member.synced = true;
            member.changed = false;
            member.sent_seq = member.seq;
        }
        for (RaidEnemyShot& shot : _state.enemy_shots) shot.announced = true;
        _state.coop.changed = false;
        _state.removed_members.clear();
        _state.ended_shots.clear();
        _state.events.clear();
    }

    const RaidMap& GetMap() const { return _state.map; }
    size_t GetPlayerCount() const { return _state.members.size(); }
    RaidState& GetState() { return _state; }   // 단위 테스트가 상황을 만들 때만 사용
    RaidAi& GetAi() { return _ai; }

private:
    static constexpr std::array<double, 3> START_OFFSETS{ 0.0, -40.0, 40.0 };
    static constexpr uint32_t COMMAND_DASH = 16, COMMAND_ATTACK = 32, COMMAND_SWAP = 64;
    static constexpr uint32_t AIM_SHIFT = 7, AIM_MASK = 0x1FF, AIM_STEPS = 256;   // 7~15비트 = 조준(0 바라보는 쪽, 1~256 오른쪽부터 시계 방향)
    static constexpr uint32_t SKILL_SHIFT = 16, SKILL_MASK = 0xF;                // 16~19비트 = 스킬 code(0 없음, 1~7, 8 필살기)

    static bool IsValidCommand(uint32_t command)
    {
        return ((command >> AIM_SHIFT) & AIM_MASK) <= AIM_STEPS && ((command >> SKILL_SHIFT) & SKILL_MASK) <= RaidJobSkills::ULTIMATE_CODE
            && (command >> (SKILL_SHIFT + 4)) == 0 && (command & 3) != 3 && ((command >> 2) & 3) != 3;
    }
    static double AimOf(const RaidMember& member, uint32_t command)
    {
        const uint32_t aim = (command >> AIM_SHIFT) & AIM_MASK;
        return aim > 0 ? (aim - 1) * 2 * std::numbers::pi / AIM_STEPS : member.direction * std::numbers::pi / 4;
    }
    static int32_t ToWire(double position) { return static_cast<int32_t>(std::lround(position * RAID_POSITION_SCALE)); }
    static std::pair<double, double> DirectionVector(uint32_t direction)
    {
        constexpr double D = std::numbers::sqrt2 / 2;
        constexpr std::array<std::pair<double, double>, 8> VECTORS{ { { 1, 0 }, { D, D }, { 0, 1 }, { -D, D }, { -1, 0 }, { -D, -D }, { 0, -1 }, { D, -D } } };
        return VECTORS[direction];
    }

    // 명령 1개(1/30초)의 이동과 공격 상태. 나가는 공격 종류를 돌려줌(없으면 0). 순서와 수치는 Game/js/raid.js의 raidStep과 같아야 함
    uint32_t Step(RaidMember& member, uint32_t command) const
    {
        constexpr uint32_t DIRECTIONS[3][3] = { { 5, 6, 7 }, { 4, 8, 0 }, { 3, 2, 1 } };   // [세로][가로], 8 = 정지
        const uint32_t direction = DIRECTIONS[(command >> 2) & 3][command & 3];
        const bool moving = direction != 8;
        const double old_x = member.x, old_y = member.y;
        const uint32_t old_direction = member.direction;

        const RaidCombatData& combat = _state.data.combat;
        if (command & COMMAND_SWAP) {
            member.weapon_slot ^= 1;
            member.attack = {};
            member.changed = true;   // 다른 참가자 화면의 손 무기
        }
        if (member.dash_cooldown > 0) --member.dash_cooldown;
        if (moving && member.dash_steps == 0) member.direction = direction;   // 대쉬 중에는 방향을 바꾸지 않음
        if (command & COMMAND_DASH) member.dash_buffer = combat.buffer_steps;
        else if (member.dash_buffer > 0) --member.dash_buffer;
        if (member.dash_buffer > 0 && member.dash_cooldown == 0) {   // 공격 도중에도 바로 끊고 나감
            member.dash_buffer = 0;
            CancelByDash(member.attack, combat, RAID_DASH_STEPS);
            member.dash_steps = RAID_DASH_STEPS;
            member.dash_cooldown = RAID_DASH_COOLDOWN;
        }
        const uint32_t kind = StepAttack(member.attack, (command & COMMAND_ATTACK) != 0, *member.weapons[member.weapon_slot], combat);
        const double speed = member.dash_steps > 0 ? RAID_DASH_SPEED : !moving ? 0.0 : member.attack.slow > 0 ? RAID_PLAYER_SPEED * combat.slow_speed : RAID_PLAYER_SPEED;
        if (member.dash_steps > 0) --member.dash_steps;
        if (speed > 0) {
            const auto [dx, dy] = DirectionVector(member.direction);
            _state.map.Move(member.x, member.y, RAID_PLAYER_RADIUS, dx * speed * RAID_STEP, dy * speed * RAID_STEP);
        }
        if (member.x != old_x || member.y != old_y || member.direction != old_direction || member.moving != moving) member.changed = true;
        member.moving = moving;
        return kind;
    }

    static void FillPlayer(uint32_t id, const RaidMember& member, bool full, protobuf::RaidPlayer& out)
    {
        out.set_player_id(id);
        if (full) { out.set_name(member.name); out.set_job(member.job); }
        out.set_weapon_slot(member.weapon_slot);
        out.set_x(ToWire(member.x));
        out.set_y(ToWire(member.y));
        out.set_direction(member.direction);
        out.set_moving(member.moving);
        out.set_dashing(member.dash_steps > 0);
        out.set_seq(member.seq);
        out.set_hp(static_cast<uint32_t>(member.hp));
        out.set_max_hp(static_cast<uint32_t>(RAID_PLAYER_HP));
        out.set_down(member.down);
        out.set_revive_percent(static_cast<uint32_t>(member.revive * 100));
    }

    static void FillSelf(uint32_t id, const RaidMember& member, protobuf::RaidSelf& out)
    {
        out.set_player_id(id);
        out.set_ack_seq(member.seq);
        out.set_x(member.x);
        out.set_y(member.y);
        out.set_direction(member.direction);
        out.set_dash_steps(member.dash_steps);
        out.set_dash_cooldown(member.dash_cooldown);
        out.set_weapon_slot(member.weapon_slot);
        out.set_down(member.down);
        out.set_dash_buffer(member.dash_buffer);
        const RaidAttackState& attack = member.attack;
        protobuf::RaidAttack& entry = *out.mutable_attack();
        entry.set_wait(attack.wait);
        entry.set_slow(attack.slow);
        entry.set_combo(attack.combo);
        entry.set_combo_left(attack.combo_left);
        entry.set_charge(attack.charge);
        entry.set_buffer(attack.buffer);
        entry.set_dash_left(attack.dash_left);
        entry.set_strong(attack.strong);
        entry.set_held(attack.held);
        const RaidSkillRun& run = member.skill;
        protobuf::RaidSkillState& skill = *out.mutable_skill();
        skill.set_code(run.code);
        skill.set_step(run.step);
        skill.set_next(run.next);
        skill.set_move_x(run.move_x);
        skill.set_move_y(run.move_y);
        skill.set_move_left(run.move_left);
        skill.set_angle(run.angle);
        for (uint32_t cooldown : member.skill_cooldowns) skill.add_cooldowns(cooldown);
    }

    void FillCoop(protobuf::RaidCoop& out) const
    {
        const RaidCoopState& coop = _state.coop;
        out.set_wave(coop.wave);
        out.set_total(coop.total);
        out.set_left(coop.left + static_cast<uint32_t>(_state.enemies.size()) + (coop.need_boss && !coop.boss_spawned ? 1 : 0));
        out.set_boss(coop.need_boss);
        out.set_crystal_hp(static_cast<uint32_t>(std::ceil(coop.crystal_hp)));
        out.set_crystal_max(static_cast<uint32_t>(coop.crystal_max));
        out.set_crystal_x(static_cast<float>(coop.crystal_x));
        out.set_crystal_y(static_cast<float>(coop.crystal_y));
        out.set_rest(static_cast<float>(std::max(0.0, coop.rest)));
        out.set_won(coop.won);
    }

    void FillMap(protobuf::MapData& out) const
    {
        out.set_width(_state.map.GetWidth());
        out.set_height(_state.map.GetHeight());
        out.set_cells(_state.map.GetCells());
    }

    static bool IsNear(const RaidMember& viewer, double x, double y, double range_x, double range_y)
    {
        return std::abs(viewer.x - x) < range_x && std::abs(viewer.y - y) < range_y;
    }

    void FillEnemies(RaidMember& viewer, protobuf::S_GameWorld& out) const
    {
        std::unordered_map<uint32_t, uint32_t> known;
        known.reserve(viewer.known_enemies.size() + 8);
        for (const RaidEnemy& enemy : _state.enemies) {
            auto before = viewer.known_enemies.find(enemy.id);
            const bool fresh = before == viewer.known_enemies.end();
            if (!IsNear(viewer, enemy.x, enemy.y, fresh ? RAID_VIEW_X : RAID_FORGET_X, fresh ? RAID_VIEW_Y : RAID_FORGET_Y)) continue;
            const bool send = fresh || enemy.changed_tick > before->second;
            known.emplace(enemy.id, send ? _state.tick : before->second);
            if (send) FillEnemy(enemy, fresh, *out.add_enemies());
        }
        for (const auto& [id, tick] : viewer.known_enemies) if (!known.contains(id)) out.add_removed_enemies(id);
        viewer.known_enemies = std::move(known);
    }

    static void FillEnemy(const RaidEnemy& enemy, bool fresh, protobuf::RaidEnemy& out)
    {
        out.set_id(enemy.id);
        if (fresh) {
            out.set_kind(enemy.data->name);
            out.set_max_hp(static_cast<uint32_t>(enemy.max_hp));
        }
        out.set_x(ToWire(enemy.x));
        out.set_y(ToWire(enemy.y));
        out.set_hp(static_cast<uint32_t>(std::max(0.0, enemy.hp)));
        out.set_moving(enemy.moving);
        out.set_target_id(enemy.ShownTarget());
        out.set_action(enemy.GetAction());
        out.set_poise_percent(enemy.GetPoisePercent());
        out.set_chilled(enemy.chill > 0);
    }

    void FillShotsAndEvents(uint32_t viewer_id, const RaidMember& viewer, protobuf::S_GameWorld& out) const
    {
        for (const RaidEnemyShot& shot : _state.enemy_shots) {
            if (shot.announced) continue;   // 한 번만 보내므로 거리와 관계없이 전원에게(나중에 다가와도 보이게)
            protobuf::RaidShot& entry = *out.add_shots();
            entry.set_id(shot.id);
            entry.set_proj(*shot.proj);
            entry.set_x(static_cast<float>(shot.x));
            entry.set_y(static_cast<float>(shot.y));
            entry.set_vx(static_cast<float>(shot.vx));
            entry.set_vy(static_cast<float>(shot.vy));
            entry.set_life(static_cast<float>(shot.life));
        }
        out.mutable_ended_shots()->Add(_state.ended_shots.begin(), _state.ended_shots.end());
        for (const protobuf::RaidEvent& event : _state.events) {
            if (event.type() == protobuf::RAID_ATTACK && event.source_id() == viewer_id) continue;   // 내 공격은 내 화면이 바로 그림
            if (IsNear(viewer, event.x(), event.y(), RAID_EVENT_RANGE, RAID_EVENT_RANGE)) *out.add_events() = event;
        }
    }

    RaidState _state;
    RaidCombat _combat;
    RaidSkill _skill;
    RaidAi _ai;
    RaidWave _wave;
};
