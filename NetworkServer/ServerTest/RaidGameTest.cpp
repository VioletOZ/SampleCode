// 웹게임 같은 맵 플레이의 서버 계산 (Raid/RaidGame.h, Raid/RaidMap.h)
#include <gtest/gtest.h>
#include "Raid/RaidGame.h"

namespace {
constexpr uint32_t IDLE = 1 | (1 << 2), RIGHT = 2 | (1 << 2), DASH = 16, ATTACK = 32, SWAP = 64;
const auto T0 = std::chrono::steady_clock::time_point{} + std::chrono::hours(1);

constexpr const char* TEST_DATA = R"(const RAID_DATA = {
  "tuning": {"enemyHp":1,"enemyDmg":1,"enemyFire":1,"extraPlayerSpawn":0.6},
  "coop": {"maxWave":2,"count":3,"countPer":1,"maxAlive":40,"hpUp":0.1,"dmgUp":0.04,"bossEvery":2,"bossMul":1.5,"rageSpeed":1.2},
  "combat": {"buffer":5,"comboHold":15,"slowSteps":5,"slowSpeed":0.5,"chargeSteps":18,"dashWindow":6,
             "windup":0.35,"chill":0.6,"chillBoss":0.85,"attackers":5,"stun":0.3,"launch":0.6,"bossStun":2.5,"bossStunDmg":1.5,
             "dash": {"dmg":1,"range":1,"arc":1,"rate":1,"poise":1},
             "charge": {"dmg":2,"range":1,"arc":9,"rate":1.5,"poise":3,"launch":true}},
  "jobs": {"swordsman":["crossbow","sword"],"archer":["crossbow","sword"],"mage":["frost","sword"]},
  "enemies": { "goblin": {"poise":1,"hp":24,"speed":90,"dmg":9,"r":10,"ai":"melee"},
               "knight": {"poise":3,"hp":500,"speed":52,"dmg":16,"r":12,"ai":"melee"},
               "boss1": {"poise":4,"hp":5000,"speed":60,"dmg":18,"r":24,"ai":"boss"},
               "archer": {"poise":1,"hp":20,"speed":72,"dmg":8,"r":10,"ai":"ranged","fire":1.7,"bspeed":230,"keep":170,"proj":"arrow"} },
  "weapons": { "sword": {"melee":true,"dmg":10,"rate":0.3,"range":75,"arc":1.9,"combo":[
                 {"dmg":1,"range":1,"arc":1,"rate":1,"poise":1},{"dmg":1,"range":1,"arc":1,"rate":1,"poise":1},
                 {"dmg":2,"range":1,"arc":1,"rate":1,"poise":2,"launch":true}]},
               "crossbow": {"dmg":13,"rate":0.3,"speed":520,"spread":0,"count":1,"life":0.8,"proj":"bolt",
                 "combo":[{"dmg":1,"rate":1,"poise":1},{"dmg":1,"rate":1,"poise":1,"count":1},{"dmg":1,"rate":1,"poise":1,"size":2,"pierce":true}]},
               "frost": {"dmg":10,"rate":0.3,"speed":520,"spread":0,"count":1,"life":0.8,"proj":"ice","chill":2,
                 "combo":[{"dmg":1,"rate":1,"poise":1},{"dmg":1,"rate":1,"poise":1},{"dmg":2,"rate":1,"poise":1,"size":2,"pierce":true}]} }
};)";
const RaidData& TestData()
{
    static const RaidData data = ParseRaidData(TEST_DATA);
    return data;
}

protobuf::C_GameInput Input(uint32_t first_seq, std::initializer_list<uint32_t> commands)
{
    protobuf::C_GameInput input;
    input.set_first_seq(first_seq);
    for (uint32_t command : commands) input.add_commands(command);
    return input;
}
protobuf::S_GameWorld World(RaidGame& game, uint32_t viewer)
{
    protobuf::S_GameWorld world;
    EXPECT_TRUE(game.BuildWorld(viewer, world));
    return world;
}
}

TEST(RaidMap, GeneratedMapsAreFullyReachable)
{
    for (uint32_t seed = 1; seed <= 5; ++seed) {
        std::mt19937 rng(seed);
        const RaidMap map = RaidMap::CreateSurvival(rng);
        EXPECT_GT(map.GetVaults().size(), 40u);
        size_t floor = 0;
        std::vector<char> seen(map.GetCells().size(), 0);
        std::vector<std::pair<int, int>> stack{ { map.GetWidth() / 2, map.GetHeight() / 2 } };
        while (!stack.empty()) {
            const auto [x, y] = stack.back();
            stack.pop_back();
            const size_t at = static_cast<size_t>(y) * map.GetWidth() + x;
            if (seen[at] || (map.At(x, y) != RaidMap::Floor && map.At(x, y) != RaidMap::Gate)) continue;
            seen[at] = 1;
            floor += map.At(x, y) == RaidMap::Floor;
            for (const auto& [dx, dy] : { std::pair{ 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } }) stack.emplace_back(x + dx, y + dy);
        }
        EXPECT_EQ(floor, static_cast<size_t>(std::count(map.GetCells().begin(), map.GetCells().end(), static_cast<char>(RaidMap::Floor))));
    }
}

TEST(RaidMap, MoveStopsAtWall)
{
    std::mt19937 rng(1);
    const RaidMap map = RaidMap::CreateArena(rng);
    double x = 2.5 * RAID_TILE, y = 2.5 * RAID_TILE;
    map.Move(x, y, RAID_PLAYER_RADIUS, -500, 0);
    EXPECT_GE(x - RAID_PLAYER_RADIUS, 2 * RAID_TILE - 0.001);
    EXPECT_DOUBLE_EQ(y, 2.5 * RAID_TILE);
}

TEST(RaidGame, FirstWorldIsFullThenOnlyChanges)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    game.AddPlayer(2, "b", T0);
    const auto first = World(game, 1);
    EXPECT_TRUE(first.full());
    EXPECT_EQ(first.players_size(), 2);
    EXPECT_EQ(first.map().cells().size(), static_cast<size_t>(RaidMap::SURVIVAL_WIDTH * RaidMap::SURVIVAL_HEIGHT));
    game.FinishSend();

    protobuf::S_GameWorld none;
    EXPECT_FALSE(game.BuildWorld(1, none));

    EXPECT_EQ(game.ApplyInput(2, Input(1, { RIGHT }), T0), protobuf::OK);
    const auto delta = World(game, 1);
    EXPECT_FALSE(delta.full());
    ASSERT_EQ(delta.players_size(), 1);
    EXPECT_EQ(delta.players(0).player_id(), 2u);
    EXPECT_FALSE(delta.has_map());
}

TEST(RaidGame, CommandMovesOneStepAndAcks)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    const double start = World(game, 1).self().x();
    EXPECT_EQ(game.ApplyInput(1, Input(1, { RIGHT, RIGHT, IDLE }), T0), protobuf::OK);
    const auto self = World(game, 1).self();
    EXPECT_NEAR(self.x() - start, 2 * RAID_PLAYER_SPEED * RAID_STEP, 1e-9);
    EXPECT_EQ(self.ack_seq(), 3u);
}

TEST(RaidGame, DashHasFixedLengthAndCooldown)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    const double start = World(game, 1).self().x();
    EXPECT_EQ(game.ApplyInput(1, Input(1, { RIGHT | DASH, IDLE, IDLE | DASH, IDLE, IDLE, IDLE, IDLE, IDLE }), T0), protobuf::OK);
    EXPECT_NEAR(World(game, 1).self().x() - start, RAID_DASH_STEPS * RAID_DASH_SPEED * RAID_STEP, 1e-9);
}

TEST(RaidGame, RejectsBadInputWithoutChangingState)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    EXPECT_EQ(game.ApplyInput(1, Input(0, { RIGHT }), T0), protobuf::ERR_INVALID_ARGUMENT);   // 이미 지난 번호
    EXPECT_EQ(game.ApplyInput(1, Input(1, { 3 }), T0), protobuf::ERR_INVALID_ARGUMENT);       // 없는 방향
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | (257u << 7) }), T0), protobuf::ERR_INVALID_ARGUMENT);   // 없는 조준
    EXPECT_EQ(game.ApplyInput(9, Input(1, { RIGHT }), T0), protobuf::ERR_INVALID_STATE);
    EXPECT_EQ(World(game, 1).self().ack_seq(), 0u);
}

TEST(RaidGame, LostCommandsAreSkippedAndInputContinues)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    const double start = World(game, 1).self().x();
    EXPECT_EQ(game.ApplyInput(1, Input(1, { RIGHT }), T0), protobuf::OK);
    EXPECT_EQ(game.ApplyInput(1, Input(6, { RIGHT }), T0), protobuf::OK);   // 2~5번이 버려짐
    const auto self = World(game, 1).self();
    EXPECT_EQ(self.ack_seq(), 6u);
    EXPECT_NEAR(self.x() - start, 2 * RAID_PLAYER_SPEED * RAID_STEP, 1e-9);
    EXPECT_EQ(game.ApplyInput(1, Input(6, { RIGHT }), T0), protobuf::ERR_INVALID_ARGUMENT);   // 같은 번호를 다시 보냄
}

TEST(RaidGame, FastInputCannotExceedTimeBudget)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    const double start = World(game, 1).self().x();
    for (uint32_t seq = 1; seq <= 60; ++seq) EXPECT_EQ(game.ApplyInput(1, Input(seq, { RIGHT }), T0), protobuf::OK);
    const auto self = World(game, 1).self();
    EXPECT_EQ(self.ack_seq(), 60u);   // 처리한 것으로 알려 클라이언트가 보정
    EXPECT_LE(self.x() - start, RAID_COMMAND_LIMIT.burst * RAID_PLAYER_SPEED * RAID_STEP + 1e-9);
}

TEST(RaidGame, LeavingPlayerIsReportedOnceAndGameContinues)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "host", T0);
    game.AddPlayer(2, "b", T0);
    World(game, 2);
    game.FinishSend();
    game.RemovePlayer(1);
    const auto world = World(game, 2);
    ASSERT_EQ(world.removed_players_size(), 1);
    EXPECT_EQ(world.removed_players(0), 1u);
    game.FinishSend();
    protobuf::S_GameWorld none;
    EXPECT_FALSE(game.BuildWorld(2, none));
    EXPECT_EQ(game.ApplyInput(2, Input(1, { IDLE }), T0), protobuf::OK);
}

// 참가자 옆에 적 하나를 둠(협동 맵 가운데는 비어 있음)
static RaidEnemy& PlaceEnemy(RaidGame& game, uint32_t player_id, const char* kind, double offset_x)
{
    const RaidMember& member = game.GetState().members.at(player_id);
    return game.GetAi().AddEnemy(TestData().enemies.at(kind), member.x + offset_x, member.y);
}
static int CountEvents(const protobuf::S_GameWorld& world, protobuf::RaidEventType type)
{
    return static_cast<int>(std::count_if(world.events().begin(), world.events().end(), [type](const auto& event) { return event.type() == type; }));
}

TEST(RaidData, ReadsTheFileUsedByTheBrowser)
{
    const RaidData data = LoadRaidData("../../Game/data/raid.js");   // 작업 폴더 = OZServer
    EXPECT_EQ(data.enemies.size(), 11u);
    EXPECT_EQ(data.weapons.size(), 14u);
    EXPECT_TRUE(data.weapons.at("sword").melee);
    EXPECT_EQ(data.job_weapons[protobuf::JOB_MAGE][1], "frost");
    EXPECT_EQ(data.enemies.at("cultist").ai, RaidAiType::Caster);
}

TEST(RaidData, ReadsTheBrowserClassSkills)
{
    const RaidData data = LoadRaidData("../../Game/data/raid.js");
    EXPECT_EQ(data.job_skills[protobuf::JOB_SWORDSMAN].skills.size(), 7u);
    EXPECT_NE(data.job_skills[protobuf::JOB_MAGE].Find(RaidJobSkills::ULTIMATE_CODE), nullptr);
    EXPECT_EQ(data.job_skills[protobuf::JOB_ARCHER].Find(9), nullptr);
}

static RaidData SkillData()
{
    RaidData data = TestData();
    ParseClassData(data, R"(// {주석}
const CLASS_DATA = {
  "swordsman": {"skills": [
    {"id": "spin", "cd": 1, "time": 0.2, "cancel": 0.1, "iframe": [0, 0.2], "events": [{"at": 0, "type": "hit", "shape": "circle", "range": 60, "dmg": 2}]},
    {"id": "guard", "cd": 1, "time": 0.5, "cancel": 0.5, "events": [{"at": 0, "type": "guard", "dur": 0.5, "counter": {"type": "hit", "shape": "circle", "range": 60, "dmg": 3}}]},
    {"id": "chain", "cd": 1, "time": 0.2, "cancel": 0.2, "events": [{"at": 0, "type": "chain", "range": 260, "jump": 140, "count": 3, "falloff": 0.5, "dmg": 1}]}
  ]},
  "archer": {}, "mage": {}
};)");
    return data;
}

TEST(RaidGame, ServerRunsSkillWithCooldownAndInvulnerability)
{
    const RaidData data = SkillData();
    RaidGame game(data, protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidEnemy& enemy = PlaceEnemy(game, 1, "knight", 40);
    enemy.speed = 0;
    const RaidWeaponData& weapon = *game.GetState().members.at(1).weapons[0];
    constexpr uint32_t SKILL1 = 1u << 16;
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | SKILL1 }), T0), protobuf::OK);
    EXPECT_DOUBLE_EQ(enemy.hp, 500 - weapon.damage * weapon.count * 2);
    EXPECT_TRUE(game.GetState().members.at(1).skill.Invulnerable());
    EXPECT_EQ(CountEvents(World(game, 1), protobuf::RAID_SKILL), 1);
    EXPECT_EQ(game.ApplyInput(1, Input(2, { IDLE, IDLE, IDLE, IDLE, IDLE, IDLE, IDLE | SKILL1 }), T0), protobuf::OK);   // 대기 중: 다시 안 나감
    EXPECT_DOUBLE_EQ(enemy.hp, 500 - weapon.damage * weapon.count * 2);
    EXPECT_FALSE(game.GetState().members.at(1).skill.Active());
    EXPECT_EQ(game.ApplyInput(1, Input(9, { IDLE | (9u << 16) }), T0), protobuf::ERR_INVALID_ARGUMENT);   // 없는 code
}

TEST(RaidGame, GuardSkillCountersInsteadOfTakingDamage)
{
    const RaidData data = SkillData();
    RaidGame game(data, protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidEnemy& enemy = PlaceEnemy(game, 1, "knight", 40);
    enemy.speed = 0;
    RaidMember& member = game.GetState().members.at(1);
    const RaidWeaponData& weapon = *member.weapons[0];
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | (2u << 16) }), T0), protobuf::OK);
    game.GetState().enemy_shots.push_back({ 99, nullptr, member.x, member.y, 0, 0, 1, 10 });
    game.Update();
    EXPECT_DOUBLE_EQ(member.hp, RAID_PLAYER_HP);
    EXPECT_EQ(game.ApplyInput(1, Input(2, { IDLE }), T0), protobuf::OK);
    EXPECT_DOUBLE_EQ(enemy.hp, 500 - weapon.damage * weapon.count * 3);
    EXPECT_FALSE(member.skill.Active());
}

// 폭발하는 스킬 탄(마법사 화염구)이 서버에서 피해를 줌
TEST(RaidGame, ExplodingSkillShotDamagesOnServer)
{
    const RaidData data = LoadRaidData("../../Game/data/raid.js");
    RaidGame game(data, protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0, protobuf::JOB_MAGE);
    const RaidMember& member = game.GetState().members.at(1);
    const uint32_t id = game.GetAi().AddEnemy(data.enemies.at("goblin"), member.x - 94, member.y).id;
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | (129u << 7) | (1u << 16) }), T0), protobuf::OK);   // 화염구, 왼쪽
    int hits = 0;
    for (uint32_t seq = 2; seq < 20; ++seq) {
        EXPECT_EQ(game.ApplyInput(1, Input(seq, { IDLE }), T0 + std::chrono::milliseconds(seq * 34)), protobuf::OK);
        game.Update();
        const protobuf::S_GameWorld world = World(game, 1);
        hits += static_cast<int>(std::count_if(world.events().begin(), world.events().end(), [id](const auto& event) {
            return event.type() == protobuf::RAID_ENEMY_HIT && event.target_id() == id && event.kind() == RAID_ATTACK_SKILL;
        }));
    }
    EXPECT_GT(hits, 0);
}

TEST(RaidGame, ChainSkillJumpsThreeTimesWithFalloff)
{
    const RaidData data = SkillData();
    RaidGame game(data, protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    for (int i = 0; i < 5; ++i) PlaceEnemy(game, 1, "knight", 40 + i * 110).speed = 0;   // 110픽셀 간격으로 한 줄
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | (3u << 16) }), T0), protobuf::OK);
    const double expected[5] = { 500 - 13, 500 - 7, 500 - 3, 500 - 2, 500 };   // 13 × 1, 0.5, 0.25, 0.125(반올림), 4번째 뒤는 안 맞음
    for (int i = 0; i < 5; ++i) EXPECT_DOUBLE_EQ(game.GetState().enemies[i].hp, expected[i]) << i;
}

TEST(RaidData, RejectsBrokenData)
{
    EXPECT_THROW(ParseRaidData("no json"), std::runtime_error);
    EXPECT_THROW(ParseRaidData("{\"tuning\":{}}"), std::runtime_error);
    std::string text = TEST_DATA;
    text.replace(text.find("\"rate\":0.3"), 10, "\"rate\":0.0");
    EXPECT_THROW(ParseRaidData(text), std::runtime_error);   // 공격 간격 0
}

TEST(RaidGame, ShotFollowsAimAndKills)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    World(game, 1);
    game.FinishSend();
    PlaceEnemy(game, 1, "goblin", 120).speed = 0;
    int hits = 0, died = 0;
    for (uint32_t i = 0; i < 20 && died == 0; ++i) {
        EXPECT_EQ(game.ApplyInput(1, Input(i * 2 + 1, { IDLE | ATTACK | (1u << 7), IDLE | (1u << 7) }), T0 + i * std::chrono::milliseconds(70)), protobuf::OK);
        game.Update();
        const auto world = World(game, 1);
        hits += CountEvents(world, protobuf::RAID_ENEMY_HIT);
        died += CountEvents(world, protobuf::RAID_ENEMY_DIED);
        if (died > 0) EXPECT_EQ(world.removed_enemies_size(), 1);
        game.FinishSend();
    }
    EXPECT_EQ(hits, 2);   // 13 + 13 > 24
    EXPECT_EQ(died, 1);
    EXPECT_EQ(game.GetState().members.at(1).kills, 1u);
}

TEST(RaidGame, SwordHitsOnlyInFrontAndDeflectsShots)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    const uint32_t front = PlaceEnemy(game, 1, "goblin", 50).id;
    PlaceEnemy(game, 1, "goblin", -50);
    RaidState& state = game.GetState();
    const RaidMember& member = state.members.at(1);
    state.enemy_shots.push_back({ 99, &TestData().enemies.at("archer").proj, member.x + 40, member.y, 0, 0, 3, 8, true });
    EXPECT_EQ(game.ApplyInput(1, Input(1, { RIGHT | ATTACK | SWAP }), T0), protobuf::OK);
    const auto world = World(game, 1);
    ASSERT_EQ(CountEvents(world, protobuf::RAID_ENEMY_HIT), 1);
    EXPECT_EQ(world.events(0).target_id(), front);
    ASSERT_EQ(world.ended_shots_size(), 1);
    EXPECT_EQ(world.ended_shots(0), 99u);
    EXPECT_EQ(world.self().weapon_slot(), 1u);
}

// 브라우저(Game/js/combat.js combatStep)로 같은 입력을 돌려 얻은 값. 규칙이나 수치를 바꾸면 두 쪽을 같이 고치고 다시 구함
TEST(RaidAttack, MatchesBrowserRules)
{
    const RaidData data = LoadRaidData("../../Game/data/raid.js");
    for (const auto& [name, expected] : { std::pair{ "sword", 2125151283u }, std::pair{ "dagger", 1742329425u }, std::pair{ "spear", 1265629290u }, std::pair{ "axe", 1013660492u },
                                          std::pair{ "greatsword", 4022978597u }, std::pair{ "crossbow", 3186443565u }, std::pair{ "longbow", 1717716695u }, std::pair{ "knives", 399419511u },
                                          std::pair{ "repeater", 841333814u }, std::pair{ "scatter", 1717716695u }, std::pair{ "flame", 747610928u }, std::pair{ "frost", 2191921275u },
                                          std::pair{ "bomb", 3335188736u }, std::pair{ "lightning", 3783127033u } }) {
        RaidAttackState state;
        uint32_t x = 12345, hash = 2166136261u;
        bool held = false;
        for (int i = 0; i < 4000; ++i) {
            x = x * 1103515245u + 12345u;
            const uint32_t r = (x >> 16) % 100;
            if (r < 14) held = !held;
            if (r >= 97) CancelByDash(state, data.combat, 5);
            const uint32_t kind = StepAttack(state, held, data.weapons.at(name), data.combat);
            for (uint32_t value : { kind, state.slow, state.combo, state.combo_left, state.charge, state.buffer, state.dash_left, state.strong ? 1u : 0u }) hash = (hash ^ value) * 16777619u;
        }
        EXPECT_EQ(hash, expected) << name;
    }
}

TEST(RaidGame, SwordComboLaunchesOnThirdHit)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidEnemy& enemy = PlaceEnemy(game, 1, "knight", 40);
    uint32_t seq = 1;
    EXPECT_EQ(game.ApplyInput(1, Input(seq++, { IDLE | SWAP }), T0), protobuf::OK);
    std::vector<uint32_t> kinds;
    for (uint32_t i = 0; i < 40; ++i) {   // 누르고 떼기를 반복
        EXPECT_EQ(game.ApplyInput(1, Input(seq++, { IDLE | (i % 2 ? 0 : ATTACK) | (1u << 7) }), T0 + i * std::chrono::milliseconds(34)), protobuf::OK);
        for (const auto& event : game.GetState().events) if (event.type() == protobuf::RAID_ENEMY_HIT) kinds.push_back(event.kind());
        game.GetState().events.clear();
        if (kinds.size() == 2) EXPECT_DOUBLE_EQ(enemy.stun, 0);   // 3을 채워야 경직
        if (kinds.size() == 3) break;
    }
    EXPECT_EQ(kinds, (std::vector<uint32_t>{ 1, 2, 3 }));
    EXPECT_TRUE(enemy.launched);
    EXPECT_DOUBLE_EQ(enemy.stun, 0.6);
    EXPECT_DOUBLE_EQ(enemy.hp, 500 - 10 - 10 - 20);
}

TEST(RaidGame, ChargeHitsAllAroundAndStaggerStopsWindup)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    PlaceEnemy(game, 1, "knight", 20).speed = 0;
    PlaceEnemy(game, 1, "knight", -20).speed = 0;
    game.GetState().members.at(1).attack.charge = TestData().combat.charge_steps;
    game.GetState().members.at(1).weapon_slot = 1;
    game.Update();
    for (const RaidEnemy& enemy : game.GetState().enemies) EXPECT_GT(enemy.windup, 0);
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE }), T0), protobuf::OK);   // 뗀 순간
    for (const RaidEnemy& enemy : game.GetState().enemies) {
        EXPECT_TRUE(enemy.launched);
        EXPECT_DOUBLE_EQ(enemy.windup, 0);
        EXPECT_DOUBLE_EQ(enemy.hp, 480);
    }
    for (int i = 0; i < 10; ++i) game.Update();
    EXPECT_DOUBLE_EQ(game.GetState().members.at(1).hp, RAID_PLAYER_HP);   // 끊긴 공격은 나가지 않음
}

TEST(RaidGame, BrokenBossTakesMoreDamageAndIsNotLaunched)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidEnemy& boss = PlaceEnemy(game, 1, "boss1", 40);
    RaidMember& member = game.GetState().members.at(1);
    member.weapon_slot = 1;
    boss.poise = 2;
    const auto charged = [&](uint32_t seq) {
        member.attack = {};
        member.attack.charge = TestData().combat.charge_steps;
        EXPECT_EQ(game.ApplyInput(1, Input(seq, { IDLE }), T0), protobuf::OK);
    };
    charged(1);
    EXPECT_DOUBLE_EQ(boss.hp, 4980);
    EXPECT_DOUBLE_EQ(boss.stun, 2.5);
    EXPECT_FALSE(boss.launched);
    charged(2);
    EXPECT_DOUBLE_EQ(boss.hp, 4950);   // 20 × 1.5
    EXPECT_DOUBLE_EQ(boss.poise, 0);
}

TEST(RaidGame, DashCancelsAttackAndOnlyFiveAttackAtOnce)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidMember& member = game.GetState().members.at(1);
    member.weapon_slot = 1;
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | ATTACK, RIGHT | DASH, IDLE | ATTACK }), T0), protobuf::OK);
    std::vector<uint32_t> kinds;
    for (const auto& event : game.GetState().events) if (event.type() == protobuf::RAID_ATTACK) kinds.push_back(event.kind());
    EXPECT_EQ(kinds, (std::vector<uint32_t>{ 1, RAID_ATTACK_DASH }));

    for (int i = 0; i < 8; ++i) PlaceEnemy(game, 1, "goblin", 0).speed = 0;
    game.Update();
    EXPECT_EQ(std::count_if(game.GetState().enemies.begin(), game.GetState().enemies.end(), [](const RaidEnemy& enemy) { return enemy.windup > 0; }), 5);
}

// 원거리도 1~3타로 이어짐: 2타는 탄이 더 나가고 3타는 관통
TEST(RaidGame, ShotComboAddsCountAndPierce)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    std::vector<uint32_t> kinds;
    for (uint32_t i = 0; i < 24; ++i) {
        EXPECT_EQ(game.ApplyInput(1, Input(i + 1, { IDLE | (i % 2 ? 0 : ATTACK) | (1u << 7) }), T0 + i * std::chrono::milliseconds(34)), protobuf::OK);
    }
    for (const auto& event : game.GetState().events) if (event.type() == protobuf::RAID_ATTACK) kinds.push_back(event.kind());
    EXPECT_EQ(kinds, (std::vector<uint32_t>{ 1, 2, 2, 3 }));

    game.GetState().player_shots.erase(game.GetState().player_shots.begin(), game.GetState().player_shots.end() - 1);
    PlaceEnemy(game, 1, "knight", 60).speed = 0;
    PlaceEnemy(game, 1, "knight", 100).speed = 0;
    for (int i = 0; i < 8; ++i) game.Update();
    for (const RaidEnemy& enemy : game.GetState().enemies) EXPECT_LT(enemy.hp, 500);
}

TEST(RaidGame, RapidWeaponRisesByStageAndStays)
{
    RaidWeaponData weapon = TestData().weapons.at("crossbow");
    weapon.rapid = true;
    weapon.stage_shots = 2;
    weapon.rate = 1.0 / RAID_STEPS_PER_SEC;
    RaidAttackState state;
    std::vector<uint32_t> kinds;
    for (int i = 0; i < 8; ++i) kinds.push_back(StepAttack(state, true, weapon, TestData().combat));
    EXPECT_EQ(kinds, (std::vector<uint32_t>{ 1, 1, 2, 2, 3, 3, 3, 3 }));
    for (uint32_t i = 0; i < TestData().combat.combo_hold_steps + 1; ++i) StepAttack(state, false, weapon, TestData().combat);
    EXPECT_EQ(StepAttack(state, true, weapon, TestData().combat), 1u);   // 쉬면 처음부터
}

TEST(RaidGame, FrostSlowsEnemyForAWhile)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidMember& member = game.GetState().members.at(1);
    member.weapons[0] = &TestData().weapons.at("frost");
    PlaceEnemy(game, 1, "knight", 60);
    EXPECT_EQ(game.ApplyInput(1, Input(1, { IDLE | ATTACK | (1u << 7) }), T0), protobuf::OK);
    for (int i = 0; i < 4; ++i) game.Update();
    RaidEnemy& enemy = game.GetState().enemies.front();
    ASSERT_GT(enemy.chill, 1.5);
    const auto step = [&] {
        enemy.x = member.x + 60;
        enemy.y = member.y;
        enemy.push_x = enemy.push_y = 0;
        game.Update();
        return member.x + 60 - enemy.x;
    };
    const double slow = step();
    enemy.chill = 0;
    EXPECT_NEAR(slow / step(), 0.6, 0.01);
}

TEST(RaidGame, HitGivesShortInvulnerability)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    PlaceEnemy(game, 1, "goblin", 20).speed = 0;
    PlaceEnemy(game, 1, "goblin", -20).speed = 0;
    game.Update();
    EXPECT_DOUBLE_EQ(game.GetState().members.at(1).hp, RAID_PLAYER_HP);   // 준비 동작 중에는 아직 안 맞음
    for (int i = 0; i < 8; ++i) game.Update();
    EXPECT_DOUBLE_EQ(game.GetState().members.at(1).hp, RAID_PLAYER_HP - 9);   // 둘이 동시에 때려도 한 번
}

TEST(RaidGame, FallenPlayerIsRevivedByStayingClose)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    game.AddPlayer(2, "b", T0);
    RaidMember &fallen = game.GetState().members.at(1), &helper = game.GetState().members.at(2);
    helper.invulnerable = 1000;
    fallen.hp = 1;
    PlaceEnemy(game, 1, "goblin", 20).speed = 0;
    for (int i = 0; i < 9; ++i) game.Update();
    ASSERT_TRUE(fallen.down);
    EXPECT_FALSE(game.IsOver());
    game.GetState().enemies.clear();

    const double x = fallen.x;
    EXPECT_EQ(game.ApplyInput(1, Input(1, { RIGHT }), T0), protobuf::OK);   // 누워 있으면 움직이지 않음
    EXPECT_DOUBLE_EQ(fallen.x, x);

    const int ticks = static_cast<int>(RAID_REVIVE_SECONDS / RAID_TICK);
    for (int i = 0; i < ticks / 2; ++i) game.Update();
    helper.x += 200;                                   // 멀어지면 처음부터
    game.Update();
    EXPECT_DOUBLE_EQ(fallen.revive, 0);
    helper.x -= 200;
    for (int i = 0; i < ticks - 2; ++i) game.Update();
    EXPECT_TRUE(fallen.down);
    for (int i = 0; i < 4; ++i) game.Update();
    EXPECT_FALSE(fallen.down);
    EXPECT_DOUBLE_EQ(fallen.hp, RAID_PLAYER_HP * RAID_REVIVE_HP);
}

TEST(RaidGame, TwoHelpersReviveFasterAndKeepProgress)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    for (uint32_t id = 1; id <= 3; ++id) game.AddPlayer(id, "p", T0);
    RaidMember &fallen = game.GetState().members.at(1), &second = game.GetState().members.at(3);
    const auto run = [&](double seconds) {   // 적이 끼어들지 않게 매 틱 비움
        for (int i = 0, ticks = static_cast<int>(std::lround(seconds / RAID_TICK)); i < ticks; ++i) { game.GetState().enemies.clear(); game.Update(); }
    };
    for (uint32_t id = 2; id <= 3; ++id) {
        RaidMember& helper = game.GetState().members.at(id);
        helper.x = fallen.x; helper.y = fallen.y; helper.invulnerable = 1000;
    }

    fallen.down = true;
    run(RAID_REVIVE_SECONDS_TWO - 0.2);
    EXPECT_TRUE(fallen.down);
    run(0.4);
    EXPECT_FALSE(fallen.down);

    fallen.down = true;
    second.x += 200;
    run(RAID_REVIVE_SECONDS / 2);   // 1명으로 절반
    EXPECT_NEAR(fallen.revive, 0.5, 0.03);
    second.x -= 200;
    run(RAID_REVIVE_SECONDS_TWO / 2 - 0.2);   // 나머지 절반은 2명 속도
    EXPECT_TRUE(fallen.down);
    run(0.4);
    EXPECT_FALSE(fallen.down);
}

TEST(RaidGame, EndsWhenNobodyStands)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    game.AddPlayer(2, "b", T0);
    game.GetState().members.at(1).down = true;
    EXPECT_FALSE(game.IsOver());
    game.RemovePlayer(2);   // 서 있던 마지막 사람이 나감
    EXPECT_TRUE(game.Update());
    EXPECT_TRUE(World(game, 1).over());
}

TEST(RaidGame, OnlyNearbyEnemiesAreSentOnceAndForgotten)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    PlaceEnemy(game, 1, "goblin", 100);
    PlaceEnemy(game, 1, "goblin", 900);
    const auto first = World(game, 1);
    ASSERT_EQ(first.enemies_size(), 1);
    EXPECT_EQ(first.enemies(0).kind(), "goblin");
    game.FinishSend();
    protobuf::S_GameWorld none;
    EXPECT_FALSE(game.BuildWorld(1, none));   // 바뀐 것 없음
    game.GetState().enemies[0].x += 2000;
    const auto gone = World(game, 1);
    ASSERT_EQ(gone.removed_enemies_size(), 1);
    EXPECT_EQ(gone.removed_enemies(0), first.enemies(0).id());
}

TEST(RaidMap, DistancesLeadAroundWalls)
{
    std::mt19937 rng(3);
    const RaidMap map = RaidMap::CreateSurvival(rng);
    const double goal_x = (map.GetWidth() / 2 + 0.5) * RAID_TILE, goal_y = (map.GetHeight() / 2 + 0.5) * RAID_TILE;
    std::vector<int16_t> distances;
    map.FillDistances({ { goal_x, goal_y } }, distances);
    double x = 3.5 * RAID_TILE, y = 3.5 * RAID_TILE;
    while (map.DistanceAt(distances, x, y) < 0) x += RAID_TILE;
    for (int i = 0; i < 4000 && map.DistanceAt(distances, x, y) > 0; ++i) {
        const auto [dx, dy] = map.FlowDirection(distances, x, y, { 0, 0 });
        map.Move(x, y, 10, dx * 6, dy * 6);
    }
    EXPECT_EQ(map.DistanceAt(distances, x, y), 0);
}

TEST(RaidGame, EnemyShotIsSentOnceToEveryoneEvenFarAway)
{
    RaidGame game(TestData(), protobuf::ROOM_SURVIVAL, 7);
    game.AddPlayer(1, "a", T0);
    RaidState& state = game.GetState();
    state.enemy_shots.push_back({ 99, &TestData().enemies.at("archer").proj, state.members.at(1).x + 2000, state.members.at(1).y, -230, 0, 3, 8 });
    const auto first = World(game, 1);
    ASSERT_EQ(first.shots_size(), 1);
    EXPECT_EQ(first.shots(0).id(), 99u);
    game.FinishSend();
    protobuf::S_GameWorld none;
    EXPECT_FALSE(game.BuildWorld(1, none));
}

// 협동: 웨이브의 적을 모두 쓰러뜨리면 쉬는 시간 뒤 다음 웨이브(적 수 +countPer), 마지막 웨이브를 막으면 끝
TEST(RaidWave, ClearingAllEnemiesStartsNextWaveThenWins)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidState& state = game.GetState();
    const auto clear = [&] {
        for (int i = 0; i < 400 && (state.coop.left > 0 || (state.coop.need_boss && !state.coop.boss_spawned) || !state.enemies.empty()); ++i) {
            for (RaidEnemy& enemy : state.enemies) enemy.hp = 0;
            game.Update();
        }
    };
    game.Update();
    ASSERT_EQ(state.coop.wave, 1u);
    EXPECT_EQ(state.coop.total, 3u);
    EXPECT_EQ(state.coop.crystal_hp, RAID_CRYSTAL_HP);
    clear();
    game.Update();
    EXPECT_GT(state.coop.rest, 0);
    for (int i = 0; i < 120 && state.coop.wave == 1; ++i) game.Update();
    EXPECT_EQ(state.coop.wave, 2u);
    EXPECT_EQ(state.coop.total, 4u);
    EXPECT_TRUE(state.coop.need_boss);   // bossEvery 2
    EXPECT_FALSE(game.IsOver());
    clear();
    game.Update();
    EXPECT_TRUE(state.coop.won);
    EXPECT_TRUE(game.IsOver());
}

// 협동: 수호석 옆의 적은 수호석을 치고, 부서지면 판이 끝남
TEST(RaidWave, EnemyHitsCrystalAndBrokenCrystalEndsGame)
{
    RaidGame game(TestData(), protobuf::ROOM_COOP, 7);
    game.AddPlayer(1, "a", T0);
    RaidState& state = game.GetState();
    game.Update();
    state.members.at(1).x += 600;   // 참가자는 멀리
    RaidEnemy& enemy = game.GetAi().AddEnemy(TestData().enemies.at("goblin"), state.coop.crystal_x + 30, state.coop.crystal_y);
    const uint32_t id = enemy.id;
    const double before = state.coop.crystal_hp;
    for (int i = 0; i < 40 && state.coop.crystal_hp == before; ++i) game.Update();
    EXPECT_LT(state.coop.crystal_hp, before);
    for (const RaidEnemy& e : state.enemies) if (e.id == id) EXPECT_TRUE(e.at_crystal);
    state.coop.crystal_hp = 1;
    for (int i = 0; i < 80 && !game.IsOver(); ++i) game.Update();
    EXPECT_TRUE(game.IsOver());
    protobuf::S_GameWorld world;
    ASSERT_TRUE(game.BuildWorld(1, world));
    EXPECT_TRUE(world.over());
    EXPECT_EQ(world.coop().crystal_hp(), 0u);
}
