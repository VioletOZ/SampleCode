// 방 게임 규칙 (Room/RoomGame.h, Room/GameMap.h): 단계 전환, 이동 검증, 격자 맵, 델타 스냅샷, 코인·결과, 몬스터·스테이지
#include <gtest/gtest.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <limits>
#include <map>
#include <queue>
#include <string>
#include <vector>
#include "Room/RoomGame.h"

using namespace std::chrono_literals;
using Clock = RoomGame::Clock;

namespace {

// 플레이어 1..count 입장 + 전원 준비 -> 카운트다운 -> 진행. 진행 시작 시각 반환
Clock::time_point StartGame(RoomGame& game, Clock::time_point t0, uint32_t count = 2)
{
    for (uint32_t id = 1; id <= count; ++id) {
        game.AddPlayer(id, "p" + std::to_string(id));
        game.SetReady(id, true);
    }
    game.Update(t0);
    const Clock::time_point start = t0 + GAME_COUNTDOWN_TIME;
    game.Update(start);
    return start;
}

protobuf::S_GameSnapshot TakeSnapshot(RoomGame& game)
{
    protobuf::S_GameSnapshot snapshot;
    game.BuildSnapshot(snapshot);
    return snapshot;
}

const protobuf::PlayerState* FindPlayer(const protobuf::S_GameSnapshot& snapshot, uint32_t id)
{
    for (const auto& player : snapshot.players()) {
        if (player.player_id() == id) return &player;
    }
    return nullptr;
}

uint32_t ReadyCount(const RoomGame& game, Clock::time_point now)
{
    protobuf::S_GameState state;
    game.BuildState(now, state);
    return state.ready_count();
}

constexpr int N = GameMap::SIZE;

// from 칸에서 상하좌우로 갈 수 있는 칸(BFS). 결과[칸] = 이전 칸 번호(시작 칸은 자기 자신), 못 가면 -1
std::vector<int> ReachFrom(GameMap::Cell from)
{
    constexpr int DX[] = { 1, -1, 0, 0 };
    constexpr int DY[] = { 0, 0, 1, -1 };
    std::vector<int> prev(N * N, -1);
    std::queue<int> open;
    prev[from.y * N + from.x] = from.y * N + from.x;
    open.push(from.y * N + from.x);
    while (!open.empty()) {
        const int cur = open.front();
        open.pop();
        for (int d = 0; d < 4; ++d) {
            const int nx = cur % N + DX[d];
            const int ny = cur / N + DY[d];
            if (GameMap::Default().IsWall(nx, ny) || prev[ny * N + nx] != -1) continue;
            prev[ny * N + nx] = cur;
            open.push(ny * N + nx);
        }
    }
    return prev;
}

// (x, y)에서 (tx, ty) 칸까지 칸 가운데를 따라가는 경유점(시작 칸 제외) + 마지막 (tx, ty)
std::vector<std::pair<float, float>> PathTo(float x, float y, float tx, float ty)
{
    const GameMap::Cell from{ static_cast<int>(x), static_cast<int>(y) };
    const std::vector<int> prev = ReachFrom(from);
    std::vector<std::pair<float, float>> points{ { tx, ty } };
    for (int cur = static_cast<int>(ty) * N + static_cast<int>(tx); prev[cur] != cur; cur = prev[cur]) {
        points.emplace_back(cur % N + 0.5f, cur / N + 0.5f);
    }
    std::reverse(points.begin(), points.end());
    return points;
}

// 플레이어 1이 경유점을 따라 0.1초마다 최대 속도로 이동(전부 받아들여져야 함). stop(스냅샷)이 true면 멈춤
template <typename Stop>
void Walk(RoomGame& game, float& x, float& y, const std::vector<std::pair<float, float>>& points,
          Clock::time_point& t, uint32_t& seq, Stop stop)
{
    for (const auto& [px, py] : points) {
        while (x != px || y != py) {
            t += 100ms;
            const float distance = std::hypot(px - x, py - y);
            const float step = GAME_MAX_SPEED * 0.1f;
            if (distance <= step) {
                x = px;
                y = py;
            }
            else {
                x += (px - x) / distance * step;
                y += (py - y) / distance * step;
            }
            ASSERT_EQ(game.TryMove(1, x, y, ++seq, t).status, protobuf::OK) << "(" << x << ", " << y << ")";
            if (stop(TakeSnapshot(game))) return;
        }
    }
}

}

// ---- 단계 전환 ----

TEST(RoomGame, FullCycleWaitingCountdownPlayingResultWaiting)
{
    RoomGame game(1);
    const auto t0 = Clock::now();
    game.AddPlayer(1, "a");
    game.AddPlayer(2, "b");
    EXPECT_EQ(game.SetReady(1, true), protobuf::OK);
    EXPECT_EQ(game.SetReady(2, true), protobuf::OK);

    EXPECT_TRUE(game.Update(t0));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_COUNTDOWN);
    EXPECT_FALSE(game.Update(t0 + 1s));   // 변화 없음 -> 알림 없음
    EXPECT_TRUE(game.Update(t0 + GAME_COUNTDOWN_TIME));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_PLAYING);

    const auto start = t0 + GAME_COUNTDOWN_TIME;
    EXPECT_TRUE(game.Update(start + GAME_PLAY_TIME));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_RESULT);
    EXPECT_TRUE(game.Update(start + GAME_PLAY_TIME + GAME_RESULT_TIME));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_WAITING);
    EXPECT_EQ(ReadyCount(game, start + GAME_PLAY_TIME + GAME_RESULT_TIME), 0u);   // 다음 판은 다시 준비부터
}

TEST(RoomGame, OnePlayerDoesNotStart)
{
    RoomGame game(1);
    const auto t0 = Clock::now();
    game.AddPlayer(1, "a");
    game.SetReady(1, true);
    game.Update(t0);
    game.Update(t0 + 10s);
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_WAITING);
}

TEST(RoomGame, NotEveryoneReadyDoesNotStart)
{
    RoomGame game(1);
    const auto t0 = Clock::now();
    game.AddPlayer(1, "a");
    game.AddPlayer(2, "b");
    game.AddPlayer(3, "c");
    game.SetReady(1, true);
    game.SetReady(2, true);
    game.Update(t0);
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_WAITING);
    EXPECT_EQ(ReadyCount(game, t0), 2u);
}

TEST(RoomGame, CancelReadyDuringCountdownReturnsToWaiting)
{
    RoomGame game(1);
    const auto t0 = Clock::now();
    game.AddPlayer(1, "a");
    game.AddPlayer(2, "b");
    game.SetReady(1, true);
    game.SetReady(2, true);
    game.Update(t0);
    ASSERT_EQ(game.GetPhase(), protobuf::GAME_COUNTDOWN);

    EXPECT_EQ(game.SetReady(2, false), protobuf::OK);
    EXPECT_TRUE(game.Update(t0 + 1s));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_WAITING);
}

TEST(RoomGame, JoinableOnlyWhileWaitingOrResult)
{
    RoomGame game(1);
    const auto t0 = Clock::now();
    EXPECT_TRUE(game.IsJoinable());
    game.AddPlayer(1, "a");
    game.AddPlayer(2, "b");
    game.SetReady(1, true);
    game.SetReady(2, true);
    game.Update(t0);
    EXPECT_FALSE(game.IsJoinable());   // 카운트다운
    const auto start = t0 + GAME_COUNTDOWN_TIME;
    game.Update(start);
    EXPECT_FALSE(game.IsJoinable());   // 진행
    game.Update(start + GAME_PLAY_TIME);
    EXPECT_TRUE(game.IsJoinable());    // 결과(다음 판에 참가)
}

TEST(RoomGame, ReadyRejectedWhilePlaying)
{
    RoomGame game(1);
    StartGame(game, Clock::now());
    EXPECT_EQ(game.SetReady(1, false), protobuf::ERR_INVALID_STATE);
    EXPECT_EQ(game.SetReady(99, true), protobuf::ERR_INVALID_STATE);   // 없는 플레이어
}

TEST(RoomGame, LeavingBelowMinimumEndsGame)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    game.RemovePlayer(2);
    EXPECT_TRUE(game.Update(start + 1s));
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_RESULT);
}

TEST(RoomGame, LeavingPlayerIsReportedInSnapshot)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now(), 3);
    TakeSnapshot(game);   // 전체
    game.RemovePlayer(3);
    game.Update(start + 100ms);
    EXPECT_EQ(game.GetPhase(), protobuf::GAME_PLAYING);   // 2명 남음 -> 계속
    const auto snapshot = TakeSnapshot(game);
    ASSERT_EQ(snapshot.removed_players_size(), 1);
    EXPECT_EQ(snapshot.removed_players(0), 3u);
}

// ---- 이동 검증 ----

TEST(RoomGame, MoveRejectedWhenNotPlaying)
{
    RoomGame game(1);
    game.AddPlayer(1, "a");
    EXPECT_EQ(game.TryMove(1, 10.0f, 10.0f, 1, Clock::now()).status, protobuf::ERR_INVALID_STATE);
}

TEST(RoomGame, TooFastMoveRejectedWithServerPosition)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    const auto full = TakeSnapshot(game);   // 포인터가 가리키는 스냅샷을 유지
    const auto* p1 = FindPlayer(full, 1);
    ASSERT_NE(p1, nullptr);
    const float x = p1->x();
    const float y = p1->y();

    const float burst = GAME_MAX_SPEED * 0.5f;   // 0.5초분

    // 버스트의 80%: 통과
    EXPECT_EQ(game.TryMove(1, x + burst * 0.8f, y, 1, start).status, protobuf::OK);
    // 같은 순간 80% 더: 예산 20%만 남음 -> 거부, 위치는 그대로(서버 위치로 보정)
    const RoomGame::MoveResult rejected = game.TryMove(1, x + burst * 1.6f, y, 2, start);
    EXPECT_EQ(rejected.status, protobuf::ERR_INVALID_MOVE);
    EXPECT_FLOAT_EQ(rejected.x, x + burst * 0.8f);
    EXPECT_FLOAT_EQ(rejected.y, y);
    // 0.5초 뒤에는 다시 버스트만큼 가능
    EXPECT_EQ(game.TryMove(1, x + burst * 1.6f, y, 3, start + 500ms).status, protobuf::OK);
}

TEST(RoomGame, MoveOutsideMapOrNotFiniteRejected)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    // 플레이어 1은 (0, 0) 칸 가운데에서 시작
    EXPECT_EQ(game.TryMove(1, -0.1f, 0.5f, 1, start).status, protobuf::ERR_INVALID_MOVE);
    EXPECT_EQ(game.TryMove(1, 0.5f, -0.1f, 2, start).status, protobuf::ERR_INVALID_MOVE);
    EXPECT_EQ(game.TryMove(1, std::numeric_limits<float>::quiet_NaN(), 0.5f, 3, start).status, protobuf::ERR_INVALID_MOVE);
    EXPECT_EQ(game.TryMove(1, 0.5f, std::numeric_limits<float>::infinity(), 4, start).status, protobuf::ERR_INVALID_MOVE);
    // 정수 범위를 넘는 유한값(정수 변환 전에 거부)
    EXPECT_EQ(game.TryMove(1, std::numeric_limits<float>::max(), 0.5f, 5, start).status, protobuf::ERR_INVALID_MOVE);
    EXPECT_EQ(game.TryMove(1, 0.5f, -1e30f, 6, start).status, protobuf::ERR_INVALID_MOVE);
}

// 벽 칸으로 들어가거나 벽을 건너뛰는 이동은 거부, 서버 위치 그대로
TEST(RoomGame, MoveIntoWallRejected)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    float x = 0.5f;
    float y = 0.5f;
    auto t = start;
    uint32_t seq = 0;
    Walk(game, x, y, { { 2.5f, 3.5f } }, t, seq, [](const auto&) { return false; });   // (3, 3)~(6, 3)·(3, 4)~(3, 6)이 벽
    ASSERT_FLOAT_EQ(x, 2.5f);

    const RoomGame::MoveResult rejected = game.TryMove(1, 3.2f, 3.5f, ++seq, t + 1s);
    EXPECT_EQ(rejected.status, protobuf::ERR_INVALID_MOVE);
    EXPECT_FLOAT_EQ(rejected.x, 2.5f);
    EXPECT_FLOAT_EQ(rejected.y, 3.5f);
    EXPECT_EQ(game.TryMove(1, 2.5f, 2.5f, ++seq, t + 1s).status, protobuf::OK);   // 빈칸은 통과
}

// 최대 속도로 0.1초마다 보낸 이동이 네트워크에서 2개씩 몰려 도착해도 전부 통과, 속도를 1.5배 넘기면 결국 거부
TEST(RoomGame, BunchedMovesAtMaxSpeedPassButSustainedSpeedingFails)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    const auto full = TakeSnapshot(game);   // 포인터가 가리키는 스냅샷을 유지
    const auto* p1 = FindPlayer(full, 1);
    ASSERT_NE(p1, nullptr);
    float x = p1->x();
    const float y = p1->y();
    const float step = GAME_MAX_SPEED * 0.1f;   // 0.1초 거리
    const float dir = (x < GAME_MAP_SIZE / 2) ? 1.0f : -1.0f;

    uint32_t seq = 0;
    for (int pair = 1; pair <= 10; ++pair) {    // 2초 동안 0.2초마다 2개씩
        const auto arrive = start + pair * 200ms;
        for (int i = 0; i < 2; ++i) {
            x += dir * step;
            ASSERT_EQ(game.TryMove(1, x, y, ++seq, arrive).status, protobuf::OK) << "seq " << seq;
        }
    }

    bool rejected = false;
    auto t = start + 2s;
    for (int i = 0; i < 30 && !rejected; ++i) {  // 최대 속도의 1.5배로 3초
        t += 100ms;
        x += dir * step * 1.5f;
        rejected = game.TryMove(1, x, y, ++seq, t).status == protobuf::ERR_INVALID_MOVE;
    }
    EXPECT_TRUE(rejected);
}

// ---- 스냅샷 ----

TEST(RoomGame, FirstSnapshotIsFullThenOnlyChanges)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());

    const auto full = TakeSnapshot(game);
    EXPECT_TRUE(full.full());
    EXPECT_EQ(full.players_size(), 2);
    EXPECT_EQ(full.coins_size(), static_cast<int>(GAME_MAX_COINS));
    EXPECT_EQ(full.players(0).name(), "p1");
    EXPECT_EQ(full.map().width(), static_cast<uint32_t>(GameMap::SIZE));
    EXPECT_EQ(full.map().cells(), GameMap::Default().GetCells());

    protobuf::S_GameSnapshot empty;
    EXPECT_FALSE(game.BuildSnapshot(empty));   // 바뀐 것 없음 -> 보내지 않음

    const auto* p1 = FindPlayer(full, 1);
    ASSERT_NE(p1, nullptr);
    ASSERT_EQ(game.TryMove(1, p1->x() + 0.5f, p1->y(), 7, start).status, protobuf::OK);
    const auto delta = TakeSnapshot(game);
    EXPECT_FALSE(delta.full());
    ASSERT_EQ(delta.players_size(), 1);        // 움직인 1명만
    EXPECT_EQ(delta.players(0).player_id(), 1u);
    EXPECT_EQ(delta.players(0).last_seq(), 7u);
    EXPECT_TRUE(delta.players(0).name().empty());   // 이름·맵은 전체 스냅샷에만
    EXPECT_FALSE(delta.has_map());
    EXPECT_GT(delta.snapshot_seq(), full.snapshot_seq());
}

// ---- 코인 / 결과 ----

// 플레이어 1이 첫 코인까지 벽을 돌아 최대 속도로 걸어가 줍기 -> 점수, 코인 제거, 재생성, 결과 순위
TEST(RoomGame, CoinPickupScoresAndRanksInResult)
{
    RoomGame game(7);
    const auto start = StartGame(game, Clock::now());
    const auto full = TakeSnapshot(game);
    const auto* p1 = FindPlayer(full, 1);
    ASSERT_NE(p1, nullptr);
    const protobuf::Coin target = full.coins(0);

    float x = p1->x();
    float y = p1->y();
    auto t = start;
    uint32_t seq = 0;
    bool removed = false;
    uint32_t score = 0;
    Walk(game, x, y, PathTo(x, y, target.x(), target.y()), t, seq, [&](const protobuf::S_GameSnapshot& snapshot) {
        for (uint32_t id : snapshot.removed_coins()) removed |= (id == target.coin_id());
        if (const auto* me = FindPlayer(snapshot, 1)) score = me->score();
        return removed;
    });
    ASSERT_TRUE(removed);
    ASSERT_LT(t, start + GAME_PLAY_TIME);
    EXPECT_GE(score, 1u);

    // 생성 주기가 지나면 모자란 코인이 새로 생김
    game.Update(t + GAME_COIN_SPAWN_INTERVAL);
    EXPECT_GE(TakeSnapshot(game).coins_size(), 1);

    game.Update(start + GAME_PLAY_TIME);
    ASSERT_EQ(game.GetPhase(), protobuf::GAME_RESULT);
    protobuf::S_GameState state;
    game.BuildState(start + GAME_PLAY_TIME, state);
    ASSERT_EQ(state.results_size(), 2);
    EXPECT_EQ(state.results(0).name(), "p1");
    EXPECT_EQ(state.results(0).score(), score);
    EXPECT_EQ(state.results(1).score(), 0u);
}

// ---- 몬스터 / 스테이지 ----

namespace {

// 진행 중 매 틱(50ms) Update + 스냅샷. 각 스냅샷마다 on_tick(시각, 스냅샷)이 false를 돌려주면 멈춤
template <typename OnTick>
void RunTicks(RoomGame& game, Clock::time_point& t, int ticks, OnTick on_tick)
{
    for (int i = 0; i < ticks && game.GetPhase() == protobuf::GAME_PLAYING; ++i) {
        t += 50ms;
        game.Update(t);
        if (!on_tick(t, TakeSnapshot(game))) return;
    }
}

uint32_t Stage(const RoomGame& game, Clock::time_point now)
{
    protobuf::S_GameState state;
    game.BuildState(now, state);
    return state.stage();
}

}

TEST(RoomGame, MonsterCountIsPlayersTimesTwoAndHalfRounded)
{
    const std::pair<uint32_t, int> cases[] = { { 2, 5 }, { 3, 8 }, { 5, 13 }, { 10, 25 } };
    for (const auto& [players, monsters] : cases) {
        RoomGame game(1);
        StartGame(game, Clock::now(), players);
        const auto full = TakeSnapshot(game);
        ASSERT_EQ(full.monsters_size(), monsters) << players << "명";
        for (const auto& monster : full.monsters()) {   // 중앙 칸에서 시작
            EXPECT_GE(monster.x(), GameMap::MONSTER_SPAWN_MIN.x);
            EXPECT_LT(monster.x(), GameMap::MONSTER_SPAWN_MIN.x + GameMap::MONSTER_SPAWN_SIZE);
            EXPECT_GE(monster.y(), GameMap::MONSTER_SPAWN_MIN.y);
            EXPECT_LT(monster.y(), GameMap::MONSTER_SPAWN_MIN.y + GameMap::MONSTER_SPAWN_SIZE);
        }
    }
}

// 플레이어가 가만히 있으면 몬스터가 스테이지 속도를 넘지 않고 빈칸으로만 다가옴(벽을 돌아 걸음 수가 줄어듦). 코인은 먹지 않음
TEST(RoomGame, MonstersChasePlayersAtStageSpeedWithoutPickingCoins)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    const auto full = TakeSnapshot(game);
    std::map<uint32_t, std::pair<float, float>> monsters;
    for (const auto& m : full.monsters()) monsters[m.monster_id()] = { m.x(), m.y() };

    std::vector<uint16_t> distances;
    std::vector<int> queue;
    std::vector<GameMap::Cell> players;
    for (const auto& p : full.players()) players.push_back(GameMap::CellAt(p.x(), p.y()));
    GameMap::Default().FillDistances(players, distances, queue);
    const auto steps = [&](float x, float y) { return distances[static_cast<int>(y) * N + static_cast<int>(x)]; };
    int before = 0;
    for (const auto& [id, at] : monsters) before += steps(at.first, at.second);

    auto t = start;
    RunTicks(game, t, 100, [&](Clock::time_point now, const protobuf::S_GameSnapshot& snapshot) {   // 5초
        EXPECT_EQ(snapshot.removed_coins_size(), 0);
        const float limit = GAME_MONSTER_SPEEDS[Stage(game, now) - 1] * 0.05f + 1e-4f;
        for (const auto& m : snapshot.monsters()) {
            auto& at = monsters[m.monster_id()];
            EXPECT_LE(std::hypot(m.x() - at.first, m.y() - at.second), limit);
            EXPECT_TRUE(GameMap::Default().IsOpen(m.x(), m.y()));
            at = { m.x(), m.y() };
        }
        return true;
    });
    int after = 0;
    for (const auto& [id, at] : monsters) after += steps(at.first, at.second);
    EXPECT_LE(after, before - static_cast<int>(monsters.size()) * 7);   // 5초 × 1.8칸 ≈ 9걸음
}

TEST(RoomGame, StageRisesEveryTwentySeconds)
{
    RoomGame game(1);
    const auto start = StartGame(game, Clock::now());
    EXPECT_EQ(Stage(game, start), 1u);
    EXPECT_FALSE(game.Update(start + GAME_STAGE_TIME - 50ms));
    EXPECT_TRUE(game.Update(start + GAME_STAGE_TIME));   // 스테이지 변화 -> 상태 알림
    EXPECT_EQ(Stage(game, start + GAME_STAGE_TIME), 2u);
    EXPECT_TRUE(game.Update(start + GAME_STAGE_TIME * 2));
    EXPECT_EQ(Stage(game, start + GAME_STAGE_TIME * 2), 3u);
}

// 코인 2개로 2점 -> 몬스터 옆으로 가서 맞음: -1, 1초 무적 동안은 그대로, 무적이 끝나면 다시 -1. 점수 0은 그대로(아래로 안 내려감)
TEST(RoomGame, MonsterHitCostsOnePointThenInvulnerableForOneSecond)
{
    RoomGame game(7);
    const auto start = StartGame(game, Clock::now());
    const auto full = TakeSnapshot(game);
    const auto* p1 = FindPlayer(full, 1);
    ASSERT_NE(p1, nullptr);
    float x = p1->x();
    float y = p1->y();
    auto t = start;
    uint32_t seq = 0;
    uint32_t score = 0;
    for (int c = 0; c < 2; ++c) {   // Update를 부르지 않으면 몬스터는 제자리
        const protobuf::Coin coin = full.coins(c);
        Walk(game, x, y, PathTo(x, y, coin.x(), coin.y()), t, seq, [&](const protobuf::S_GameSnapshot& snapshot) {
            if (const auto* me = FindPlayer(snapshot, 1)) score = me->score();
            for (uint32_t id : snapshot.removed_coins()) if (id == coin.coin_id()) return true;
            return false;
        });
    }
    Walk(game, x, y, PathTo(x, y, 12.5f, 14.5f), t, seq, [](const auto&) { return false; });   // 몬스터 칸(13~16) 바로 옆
    ASSERT_LT(t + 5s, start + GAME_PLAY_TIME);
    ASSERT_EQ(score, 2u) << "코인 2개";

    std::vector<std::pair<Clock::time_point, uint32_t>> drops;   // 점수가 떨어진 시각, 떨어진 뒤 점수
    uint32_t hits = 0;
    RunTicks(game, t, 60, [&](Clock::time_point now, const protobuf::S_GameSnapshot& snapshot) {
        if (const auto* me = FindPlayer(snapshot, 1)) hits = me->hit_count();
        if (const auto* me = FindPlayer(snapshot, 1); me && me->score() != score) {
            EXPECT_EQ(me->score() + 1, score);   // 한 번에 1점만
            score = me->score();
            drops.emplace_back(now, score);
            EXPECT_EQ(me->hit_count(), drops.size());
        }
        if (const auto* other = FindPlayer(snapshot, 2)) EXPECT_EQ(other->score(), 0u);   // 0점은 맞아도 0
        return true;
    });
    ASSERT_EQ(drops.size(), 2u);
    EXPECT_EQ(drops[1].second, 0u);
    EXPECT_GE(drops[1].first - drops[0].first, GAME_HIT_INVULNERABLE);
    EXPECT_LE(drops[1].first - drops[0].first, GAME_HIT_INVULNERABLE + 100ms);   // 붙어 있으니 무적이 끝나자마자
    EXPECT_GE(hits, 3u);   // 점수 0이 된 뒤에도 맞으면 횟수는 늘어남(점수는 0 그대로 — drops가 2개뿐)
}

// ---- 격자 맵 ----

TEST(GameMap, DistanceMapAndDownhill)
{
    const GameMap& map = GameMap::Default();
    std::vector<uint16_t> distances;
    std::vector<int> queue;
    map.FillDistances({ { 0, 0 } }, distances, queue);
    EXPECT_EQ(distances[0], 0u);
    EXPECT_EQ(distances[1], 1u);                                 // (1, 0)
    EXPECT_EQ(distances[1 * N + 1], 2u);                         // (1, 1)
    EXPECT_EQ(distances[3 * N + 9], GameMap::UNREACHABLE);       // 벽 (9, 3)
    EXPECT_EQ(distances[3 * N + 10], 13u);                       // 벽 (9, 2~6) 뒤 (10, 3): 위로 돌아감
    const GameMap::Cell next = map.Downhill({ 2, 0 }, distances);
    EXPECT_EQ(next.x, 1);
    EXPECT_EQ(next.y, 0);
}

TEST(GameMap, StartCellsAreOpenAndDistinct)
{
    const auto& starts = GameMap::PLAYER_STARTS;
    for (size_t i = 0; i < starts.size(); ++i) {
        EXPECT_FALSE(GameMap::Default().IsWall(starts[i].x, starts[i].y)) << i;
        for (size_t j = 0; j < i; ++j) EXPECT_FALSE(starts[i].x == starts[j].x && starts[i].y == starts[j].y) << i;
    }
}

TEST(GameMap, AllOpenCellsAreConnected)
{
    const std::vector<int> prev = ReachFrom({ 0, 0 });
    const auto reached = std::count_if(prev.begin(), prev.end(), [](int p) { return p != -1; });
    EXPECT_EQ(static_cast<size_t>(reached), GameMap::Default().GetOpenCells().size());
}

TEST(GameMap, WallsAndPaths)
{
    const GameMap& map = GameMap::Default();
    EXPECT_FALSE(map.IsOpen(9.5f, 3.5f));                       // 벽 (9, 2)~(9, 6)
    EXPECT_TRUE(map.IsOpen(8.5f, 3.5f));
    EXPECT_FALSE(map.IsOpen(-0.1f, 1.0f));                      // 맵 밖
    EXPECT_FALSE(map.IsOpen(GAME_MAP_SIZE, 1.0f));
    EXPECT_FALSE(map.IsPathOpen(8.5f, 3.5f, 10.5f, 3.5f));      // 양 끝은 빈칸이지만 벽을 건너뜀
    EXPECT_TRUE(map.IsPathOpen(8.5f, 1.5f, 10.5f, 1.5f));
    EXPECT_FALSE(map.IsPathOpen(2.5f, 3.5f, 3.5f, 2.5f));       // 벽 (3, 3)의 모서리를 정확히 지남
    EXPECT_TRUE(map.IsPathOpen(2.5f, 2.5f, 2.9f, 2.9f));        // 같은 칸 안
}
