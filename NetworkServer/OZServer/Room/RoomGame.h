#pragma once
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <map>
#include <random>
#include <string>
#include <utility>
#include <vector>
#include "Room/GameComponents.h"
#include "Room/GameMap.h"
#include "Room/GameRules.h"
#include "proto/GamePacket.pb.h"

// 방 게임(코인 줍기 + 몬스터 피하기) 규칙 — 소켓/세션을 모르는 순수 로직(단위 테스트: ServerTest/RoomGameTest.cpp).
// Room이 하나씩 소유하고 GameLoop 스레드에서만 호출한다. 플레이어 키는 Room이 입장 때 발급하는 player_id.
// 단계 전환은 Update(now) 한 곳에서만 일어난다: 준비/퇴장은 값만 바꾸고, 다음 틱 Update가 조건을 보고 전환.
//   대기 --(GAME_MIN_PLAYERS 이상 전원 준비)--> 카운트다운 --> 진행 --(시간 종료 또는 인원 부족)--> 결과 --> 대기
//   카운트다운 중 준비 취소/퇴장으로 조건이 깨지면 대기로 돌아감
// 이동·코인 판정·점수·몬스터는 모두 서버가 결정(클라이언트는 목표 위치만 보냄). 진행 중 20초마다 스테이지가 올라 몬스터가 빨라짐
class RoomGame {
public:
    using Clock = std::chrono::steady_clock;

    struct MoveResult {
        protobuf::StatusCode status;
        float x;   // 거부(ERR_INVALID_MOVE) 시 서버가 가진 위치 — 클라이언트 보정용
        float y;
    };

    explicit RoomGame(uint32_t seed) : _rng(seed) {}

    protobuf::GamePhase GetPhase() const { return _phase; }
    // 대기/결과 단계에서만 입장 가능(카운트다운·진행 중 입장은 ERR_GAME_IN_PROGRESS)
    bool IsJoinable() const { return _phase == protobuf::GAME_WAITING || _phase == protobuf::GAME_RESULT; }
    size_t GetPlayerCount() const { return _players.size(); }

    void AddPlayer(uint32_t player_id, std::string name)
    {
        _players.try_emplace(player_id, std::move(name));
        _state_changed = true;
    }

    void RemovePlayer(uint32_t player_id)
    {
        if (_players.erase(player_id) == 0) return;
        if (_phase == protobuf::GAME_PLAYING) _removed_players.push_back(player_id);
        _state_changed = true;
    }

    // 대기/카운트다운 단계에서만(그 외 ERR_INVALID_STATE). 같은 값이면 변화 없음
    protobuf::StatusCode SetReady(uint32_t player_id, bool ready)
    {
        auto it = _players.find(player_id);
        if (it == _players.end() || (_phase != protobuf::GAME_WAITING && _phase != protobuf::GAME_COUNTDOWN)) {
            return protobuf::ERR_INVALID_STATE;
        }
        if (it->second.info.ready != ready) {
            it->second.info.ready = ready;
            _state_changed = true;
        }
        return protobuf::OK;
    }

    // 목표 위치로 이동. 진행 중에만(그 외 ERR_INVALID_STATE).
    // NaN·무한대 / 맵 밖·벽(경로 포함) / 이동 예산(거리 버킷) 초과 -> ERR_INVALID_MOVE, 위치는 그대로(예산도 쓰지 않음)
    MoveResult TryMove(uint32_t player_id, float x, float y, uint32_t seq, Clock::time_point now)
    {
        auto it = _players.find(player_id);
        if (it == _players.end() || _phase != protobuf::GAME_PLAYING) return { protobuf::ERR_INVALID_STATE, 0.0f, 0.0f };

        Player& player = it->second;
        Transform& at = player.transform;
        const bool open = std::isfinite(x) && std::isfinite(y) && GameMap::Default().IsPathOpen(at.x, at.y, x, y);
        if (!open || !player.input.budget.TryTake(now, std::hypot(x - at.x, y - at.y))) {
            return { protobuf::ERR_INVALID_MOVE, at.x, at.y };
        }
        MoveTo(at, player.replicated, x, y);
        player.input.last_seq = seq;

        // 이동한 위치에서 반경 안의 코인 획득(코인은 최대 GAME_MAX_COINS개라 전부 확인)
        std::erase_if(_coins, [&](const protobuf::Coin& coin) {
            if (std::hypot(coin.x() - x, coin.y() - y) > GAME_COIN_RADIUS) return false;
            ++player.score.value;
            _removed_coins.push_back(coin.coin_id());
            return true;
        });
        return { protobuf::OK, x, y };
    }

    // 매 틱(GameLoop): ① 다음 단계 판정 ② 단계가 바뀌었으면 진입 처리 ③ 진행 중 코인 생성.
    // 반환: 방 인원에게 알릴 상태 변화(단계 전환, 인원/준비 수 변화)가 있었는지 -> RoomManager가 S_GameState 브로드캐스트
    bool Update(Clock::time_point now)
    {
        const bool enough_players = _players.size() >= GAME_MIN_PLAYERS;
        const bool everyone_ready = enough_players &&
            std::all_of(_players.begin(), _players.end(), [](const auto& p) { return p.second.info.ready; });
        const bool time_up = now >= _phase_end;   // 대기 단계에는 쓰지 않음

        protobuf::GamePhase next = _phase;
        switch (_phase) {
        case protobuf::GAME_WAITING:   if (everyone_ready) next = protobuf::GAME_COUNTDOWN; break;
        case protobuf::GAME_COUNTDOWN: if (!everyone_ready) next = protobuf::GAME_WAITING;
                                       else if (time_up) next = protobuf::GAME_PLAYING; break;
        case protobuf::GAME_PLAYING:   if (!enough_players || time_up) next = protobuf::GAME_RESULT; break;
        default:                       if (time_up) next = protobuf::GAME_WAITING; break;   // GAME_RESULT
        }

        if (next != _phase) {
            _phase = next;
            _state_changed = true;
            switch (next) {
            case protobuf::GAME_COUNTDOWN:
                _phase_end = now + GAME_COUNTDOWN_TIME;
                break;
            case protobuf::GAME_PLAYING: {
                // 시작 위치: 시작 칸 가운데(player_id 순). 점수·이동 번호·이동 예산·코인 초기화, 다음 스냅샷은 전체
                _phase_end = now + GAME_PLAY_TIME;
                size_t index = 0;
                for (auto& [id, player] : _players) {
                    const GameMap::Cell cell = GameMap::PLAYER_STARTS[index++ % GameMap::PLAYER_STARTS.size()];
                    player.transform = { cell.x + 0.5f, cell.y + 0.5f };
                    player.score = {};
                    player.input = { TokenBucket(GAME_MOVE_BUDGET, now), 0 };
                    player.replicated = {};
                }
                // 몬스터: 인원 × 2.5(반올림)마리를 중앙 칸들에 고르게
                _monsters.clear();
                const auto count = std::lround(static_cast<float>(_players.size()) * GAME_MONSTERS_PER_PLAYER);
                for (long i = 0; i < count; ++i) {
                    const int spot = static_cast<int>(i % (GameMap::MONSTER_SPAWN_SIZE * GameMap::MONSTER_SPAWN_SIZE));
                    Monster& monster = _monsters.emplace_back();
                    monster.id = static_cast<uint32_t>(i + 1);
                    monster.transform = { GameMap::MONSTER_SPAWN_MIN.x + spot % GameMap::MONSTER_SPAWN_SIZE + 0.5f,
                                          GameMap::MONSTER_SPAWN_MIN.y + spot / GameMap::MONSTER_SPAWN_SIZE + 0.5f };
                }
                _play_start = now;
                _last_monster_update = now;
                _stage = 1;
                _coins.clear();
                _new_coins.clear();
                _removed_coins.clear();
                _removed_players.clear();
                _full_snapshot = true;
                _next_coin_spawn = now;   // 아래 코인 생성에서 바로 채움
                break;
            }
            case protobuf::GAME_RESULT:
                // 점수 높은 순(같으면 이름 순). 게임 중 나간 플레이어는 제외
                _phase_end = now + GAME_RESULT_TIME;
                _monsters.clear();
                _results.Clear();
                for (const auto& [id, player] : _players) {
                    protobuf::GameResult* result = _results.Add();
                    result->set_name(player.info.name);
                    result->set_score(player.score.value);
                }
                std::sort(_results.begin(), _results.end(), [](const protobuf::GameResult& a, const protobuf::GameResult& b) {
                    return a.score() != b.score() ? a.score() > b.score() : a.name() < b.name();
                });
                break;
            default:   // GAME_WAITING: 다음 판은 다시 준비부터
                for (auto& [id, player] : _players) player.info.ready = false;
                break;
            }
        }

        // 생성 주기가 됐으면 GAME_MAX_COINS개까지 채움(무작위 빈칸, 칸 가운데 근처)
        if (_phase == protobuf::GAME_PLAYING && now >= _next_coin_spawn) {
            _next_coin_spawn = now + GAME_COIN_SPAWN_INTERVAL;
            const std::vector<GameMap::Cell>& cells = GameMap::Default().GetOpenCells();
            std::uniform_int_distribution<size_t> pick(0, cells.size() - 1);
            std::uniform_real_distribution<float> offset(0.2f, 0.8f);
            while (_coins.size() < GAME_MAX_COINS) {
                const GameMap::Cell cell = cells[pick(_rng)];
                protobuf::Coin coin;
                coin.set_coin_id(++_next_coin_id);
                coin.set_x(cell.x + offset(_rng));
                coin.set_y(cell.y + offset(_rng));
                _new_coins.push_back(coin);
                _coins.push_back(std::move(coin));
            }
        }
        if (_phase == protobuf::GAME_PLAYING) {
            const auto stage = std::min<uint32_t>(GAME_STAGE_COUNT, 1 + static_cast<uint32_t>((now - _play_start) / GAME_STAGE_TIME));
            if (stage != _stage) {
                _stage = stage;
                _state_changed = true;
            }
            UpdateMonsters(now);
        }
        return std::exchange(_state_changed, false);
    }

    void BuildState(Clock::time_point now, protobuf::S_GameState& out) const
    {
        out.set_phase(_phase);
        if (_phase != protobuf::GAME_WAITING && now < _phase_end) {
            out.set_remaining_ms(static_cast<uint32_t>(std::chrono::duration_cast<std::chrono::milliseconds>(_phase_end - now).count()));
        }
        out.set_player_count(static_cast<uint32_t>(_players.size()));
        out.set_ready_count(static_cast<uint32_t>(std::count_if(_players.begin(), _players.end(),
                                                                [](const auto& p) { return p.second.info.ready; })));
        if (_phase == protobuf::GAME_PLAYING) out.set_stage(_stage);
        if (_phase == protobuf::GAME_RESULT) *out.mutable_results() = _results;
    }

    // 진행 중 스냅샷: 시작 후 첫 번째는 전체(이름·맵 포함), 이후는 지난 스냅샷 뒤로 바뀐 것만(델타).
    // 바뀐 것이 없으면 false(보내지 않음)
    bool BuildSnapshot(protobuf::S_GameSnapshot& out)
    {
        if (_phase != protobuf::GAME_PLAYING) return false;
        const bool full = std::exchange(_full_snapshot, false);
        for (auto& [id, player] : _players) {
            if (!full && !player.replicated.dirty) continue;
            player.replicated.dirty = false;
            protobuf::PlayerState* state = out.add_players();
            state->set_player_id(id);
            if (full) state->set_name(player.info.name);
            state->set_x(player.transform.x);
            state->set_y(player.transform.y);
            state->set_score(player.score.value);
            state->set_hit_count(player.score.hits);
            state->set_last_seq(player.input.last_seq);
        }
        if (full) {
            protobuf::MapData* map = out.mutable_map();
            map->set_width(GameMap::SIZE);
            map->set_height(GameMap::SIZE);
            map->set_cells(GameMap::Default().GetCells());
        }
        for (Monster& monster : _monsters) {
            if (!full && !monster.replicated.dirty) continue;
            monster.replicated.dirty = false;
            protobuf::MonsterState* state = out.add_monsters();
            state->set_monster_id(monster.id);
            state->set_x(monster.transform.x);
            state->set_y(monster.transform.y);
        }
        const std::vector<protobuf::Coin>& coins = full ? _coins : _new_coins;
        out.mutable_coins()->Add(coins.begin(), coins.end());
        out.mutable_removed_coins()->Add(_removed_coins.begin(), _removed_coins.end());
        out.mutable_removed_players()->Add(_removed_players.begin(), _removed_players.end());
        _new_coins.clear();
        _removed_coins.clear();
        _removed_players.clear();

        if (out.players_size() == 0 && out.monsters_size() == 0 && out.coins_size() == 0 && out.removed_coins_size() == 0 &&
            out.removed_players_size() == 0) {
            return false;
        }
        out.set_snapshot_seq(++_snapshot_seq);
        out.set_full(full);
        return true;
    }

private:
    // 몬스터: 거리 지도(플레이어 칸에서 BFS, 방당 틱마다 1번)를 따라 가장 가까운 플레이어 쪽으로 스테이지 속도만큼 이동
    // -> 몬스터 반경 안의 플레이어(무적 아님)는 점수 -1(0 아래 없음) + 무적
    void UpdateMonsters(Clock::time_point now)
    {
        // 밀린 틱 뒤에 한 번에 멀리 가지 않게 최대 0.1초분
        const float dt = std::clamp(std::chrono::duration<float>(now - _last_monster_update).count(), 0.0f, 0.1f);
        _last_monster_update = now;
        const float step = GAME_MONSTER_SPEEDS[_stage - 1] * dt;
        const GameMap& map = GameMap::Default();
        _chase_sources.clear();
        for (const auto& [id, player] : _players) _chase_sources.push_back(GameMap::CellAt(player.transform.x, player.transform.y));
        map.FillDistances(_chase_sources, _distances, _bfs_queue);

        for (Monster& monster : _monsters) {
            Transform& at = monster.transform;
            const GameMap::Cell cell = GameMap::CellAt(at.x, at.y);
            const uint16_t distance = _distances[cell.y * GameMap::SIZE + cell.x];
            monster.ai.state = distance == GameMap::UNREACHABLE ? ChaseAi::State::Idle : ChaseAi::State::Chase;
            if (monster.ai.state == ChaseAi::State::Idle || step <= 0.0f) continue;

            // 같은 칸이면 그 칸의 가장 가까운 플레이어에게 직접, 아니면 거리가 줄어드는 이웃 칸 가운데로(지나는 칸은 지금 칸과 그 칸뿐)
            float tx = at.x;
            float ty = at.y;
            if (distance == 0) {
                float best = INFINITY;
                for (const auto& [id, player] : _players) {
                    const GameMap::Cell player_cell = GameMap::CellAt(player.transform.x, player.transform.y);
                    const float gap = std::hypot(player.transform.x - at.x, player.transform.y - at.y);
                    if (player_cell.x != cell.x || player_cell.y != cell.y || gap >= best) continue;
                    best = gap;
                    tx = player.transform.x;
                    ty = player.transform.y;
                }
            }
            else {
                const GameMap::Cell next = map.Downhill(cell, _distances);
                tx = next.x + 0.5f;
                ty = next.y + 0.5f;
            }
            const float gap = std::hypot(tx - at.x, ty - at.y);
            if (gap <= 0.0f) continue;
            const float move = std::min(step, gap);
            MoveTo(at, monster.replicated, at.x + (tx - at.x) / gap * move, at.y + (ty - at.y) / gap * move);
        }

        for (auto& [id, player] : _players) {
            const Transform& p = player.transform;
            if (now < player.score.invulnerable_until) continue;
            const bool hit = std::any_of(_monsters.begin(), _monsters.end(), [&](const Monster& m) {
                return std::hypot(m.transform.x - p.x, m.transform.y - p.y) <= GAME_MONSTER_HIT_RADIUS;
            });
            if (!hit) continue;
            if (player.score.value > 0) --player.score.value;
            ++player.score.hits;
            player.score.invulnerable_until = now + GAME_HIT_INVULNERABLE;
            player.replicated.dirty = true;
        }
    }

    // 플레이어 = 컴포넌트 조합(Room/GameComponents.h)
    struct Player {
        explicit Player(std::string name) : info{ std::move(name) } {}

        PlayerInfo info;
        Transform  transform;
        MoveInput  input;
        Score      score;
        Replicated replicated;
    };

    // 몬스터 = 컴포넌트 조합(위치·스냅샷 표시는 플레이어와 같은 컴포넌트, 입력 검증·점수 대신 추적 AI)
    struct Monster {
        uint32_t   id = 0;
        Transform  transform;
        Replicated replicated;
        ChaseAi    ai;
    };

    protobuf::GamePhase           _phase = protobuf::GAME_WAITING;
    Clock::time_point             _phase_end{};
    std::map<uint32_t, Player>    _players;          // player_id 순(시작 위치 배치 순서 고정)
    bool                          _state_changed = false;
    bool                          _full_snapshot = false;
    uint32_t                      _snapshot_seq = 0;

    std::vector<protobuf::Coin>   _coins;            // 맵에 있는 코인(최대 GAME_MAX_COINS)
    std::vector<protobuf::Coin>   _new_coins;        // 지난 스냅샷 뒤로 생긴 코인
    std::vector<uint32_t>         _removed_coins;    // 지난 스냅샷 뒤로 주워진 코인
    std::vector<uint32_t>         _removed_players;  // 지난 스냅샷 뒤로 게임 중 나간 플레이어
    uint32_t                      _next_coin_id = 0;
    Clock::time_point             _next_coin_spawn{};
    std::vector<Monster>          _monsters;         // 진행 중에만
    uint32_t                      _stage = 1;        // 진행 중 스테이지(1 ~ GAME_STAGE_COUNT)
    Clock::time_point             _play_start{};
    Clock::time_point             _last_monster_update{};
    std::vector<GameMap::Cell>    _chase_sources;    // 거리 지도 계산용(매 틱 재사용)
    std::vector<uint16_t>         _distances;
    std::vector<int>              _bfs_queue;
    google::protobuf::RepeatedPtrField<protobuf::GameResult> _results;   // 결과 단계 순위
    std::mt19937                  _rng;              // 코인 위치(방마다 시드 — 테스트에서 고정 가능)
};
