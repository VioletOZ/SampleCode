#include "stdafx.h"
#include "Redis/RankCache.h"
#include <iterator>
#include <memory>
#include <utility>
#include <sw/redis++/redis++.h>
#include "Redis/RedisWorker.h"

namespace {
constexpr size_t REBUILD_CHUNK = 1000;   // 재구성 시 명령 1개에 넣는 멤버 수
const std::string NICK_KEY = std::string(RedisWorker::KEY_PREFIX) + "rank:nick";
}

std::string RankCache::ZsetKey(int mode)
{
    return std::string(RedisWorker::KEY_PREFIX) + "rank:" + std::to_string(mode);
}

std::string RankCache::ReadyKey(int mode)
{
    return ZsetKey(mode) + ":ready";
}

void RankCache::InvalidateAll()
{
    _job_queue.Push({ [](sw::redis::Redis& redis) {
        for (int mode = 1; mode < static_cast<int>(RECORD_MODE_SLOTS); ++mode) redis.del(ReadyKey(mode));
    }, nullptr });
}

void RankCache::Update(int mode, int64_t user_id, std::string nickname, uint32_t best)
{
    _job_queue.Push({
        [mode, member = std::to_string(user_id), nickname = std::move(nickname), best](sw::redis::Redis& redis) {
            redis.command("ZADD", ZsetKey(mode), "GT", std::to_string(best), member);
            redis.hset(NICK_KEY, member, nickname);
        },
        [this, mode] { _result_queue.Push({ [this, mode] { ++_failed_gen[mode]; } }); }
    });
}

void RankCache::UpdateNickname(int64_t user_id, std::string nickname)
{
    _job_queue.Push({
        [member = std::to_string(user_id), nickname = std::move(nickname)](sw::redis::Redis& redis) {
            redis.hset(NICK_KEY, member, nickname);
        },
        [this] { _result_queue.Push({ [this] { for (auto& gen : _failed_gen) ++gen; } }); }
    });
}

void RankCache::Get(int mode, int64_t user_id, uint32_t limit, GetCallback callback)
{
    auto shared_callback = std::make_shared<GetCallback>(std::move(callback));
    _job_queue.Push({
        [this, mode, member = std::to_string(user_id), limit, shared_callback](sw::redis::Redis& redis) {
            std::optional<RankingView> view;
            if (redis.exists(ReadyKey(mode))) {
                const std::string key = ZsetKey(mode);
                std::vector<std::pair<std::string, double>> top;
                redis.zrevrange(key, 0, static_cast<long long>(limit) - 1, std::back_inserter(top));
                std::vector<std::string> ids;
                for (const auto& [id, score] : top) ids.push_back(id);
                std::vector<sw::redis::OptionalString> names;
                if (!ids.empty()) redis.hmget(NICK_KEY, ids.begin(), ids.end(), std::back_inserter(names));

                RankingView found;
                bool complete = names.size() == ids.size();
                for (size_t i = 0; complete && i < top.size(); ++i) {
                    if (!names[i]) { complete = false; break; }   // 닉네임이 빠졌으면 재구성 대상
                    found.top.push_back({ std::stoll(top[i].first), std::move(*names[i]), static_cast<uint32_t>(top[i].second) });
                }
                if (const auto mine = redis.zscore(key, member)) {
                    found.my_best = static_cast<uint32_t>(*mine);
                    found.my_rank = static_cast<uint32_t>(
                        redis.zcount(key, sw::redis::LeftBoundedInterval<double>(*mine, sw::redis::BoundType::OPEN))) + 1;
                }
                if (complete) view = std::move(found);
            }
            _result_queue.Push({ [shared_callback, view = std::move(view)]() mutable { (*shared_callback)(std::move(view)); } });
        },
        [this, shared_callback] { _result_queue.Push({ [shared_callback] { (*shared_callback)(std::nullopt); } }); }
    });
}

bool RankCache::BeginRebuild(int mode)
{
    if (_rebuilding[mode]) return false;
    _rebuilding[mode] = true;
    _rebuild_gen[mode] = _failed_gen[mode];   // 이 시점 이후의 갱신 실패는 이번 재구성이 덮지 못할 수 있음
    return true;
}

void RankCache::Rebuild(int mode, std::vector<RecordRow> rows)
{
    _job_queue.Push({
        [this, mode, rows = std::move(rows)](sw::redis::Redis& redis) {
            // MULTI/EXEC 한 번: 도중에 Redis가 재시작돼도 일부만 쓰인 채 ready가 붙지 않음.
            // 기존 값은 지우지 않고 GT로 합침 — 그 사이 들어온 제출(ZADD GT)을 덮어 낮추지 않게
            const std::string key = ZsetKey(mode);
            auto tx = redis.transaction();
            for (size_t begin = 0; begin < rows.size(); begin += REBUILD_CHUNK) {
                const size_t end = std::min(rows.size(), begin + REBUILD_CHUNK);
                std::vector<std::string> zadd{ "ZADD", key, "GT" };
                std::vector<std::string> hset{ "HSET", NICK_KEY };
                for (size_t i = begin; i < end; ++i) {
                    std::string member = std::to_string(rows[i].user_id);
                    zadd.push_back(std::to_string(rows[i].value));
                    zadd.push_back(member);
                    hset.push_back(std::move(member));
                    hset.push_back(rows[i].nickname);
                }
                tx.command(zadd.begin(), zadd.end());
                tx.command(hset.begin(), hset.end());
            }
            tx.set(ReadyKey(mode), "1");
            tx.exec();
            _result_queue.Push({ [this, mode] {
                _rebuilding[mode] = false;
                _clean_gen[mode] = _rebuild_gen[mode];
            } });
        },
        [this, mode] { _result_queue.Push({ [this, mode] { _rebuilding[mode] = false; } }); }
    });
}
