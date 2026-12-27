#pragma once
#include <array>
#include <cstdint>
#include <functional>
#include <optional>
#include <string>
#include <vector>
#include "Redis/RedisJobQueue.h"
#include "Db/DbResultQueue.h"
#include "Data/RecordTable.h"     // RecordRow, RankingView
#include "Record/RecordRules.h"   // RECORD_MODE_SLOTS

// 웹게임 순위 Redis 캐시(원본은 DB game_record). 키 형식과 Redis 명령은 여기에만 둔다. GameLoop 스레드에서 호출.
//   oz:rank:{mode}       ZSET  멤버 = user.id, 점수 = 최고 기록(ZADD GT — 늦게 도착해도 큰 값만 남음)
//   oz:rank:{mode}:ready 문자열 = DB 전체로 채워짐(없으면 조회하지 않음 -> 호출 측이 DB로 응답 + 재구성)
//   oz:rank:nick         HASH  user.id -> 닉네임
// 갱신이 실패하면 그 모드를 stale로 표시 -> 재구성이 끝날 때까지 DB로 응답(Redis가 DB보다 낮게 남지 않게)
class RankCache {
public:
    using GetCallback = std::function<void(std::optional<RankingView> view)>;

    RankCache(RedisJobQueue& job_queue, DbResultQueue& result_queue) : _job_queue(job_queue), _result_queue(result_queue) {}

    // 서버 시작 시: 이전 실행이 갱신 도중 끝났을 수 있으므로 ready 표시를 지워 첫 조회 때 DB로 다시 채움
    void InvalidateAll();
    void Update(int mode, int64_t user_id, std::string nickname, uint32_t best);
    // 닉네임 변경 반영(순위표 이름). 실패하면 모든 모드를 stale로 -> 재구성 때 DB 이름으로 덮음
    void UpdateNickname(int64_t user_id, std::string nickname);
    // stale이 아닐 때만 호출. 준비 안 됨/Redis 오류면 nullopt(호출 측은 DB로)
    void Get(int mode, int64_t user_id, uint32_t limit, GetCallback callback);
    bool IsFresh(int mode) const { return _failed_gen[mode] == _clean_gen[mode]; }

    // 재구성: 진행 중이 아니면 true(호출 측이 DB 전체를 읽어 Rebuild 또는 실패 시 CancelRebuild)
    bool BeginRebuild(int mode);
    void Rebuild(int mode, std::vector<RecordRow> rows);
    void CancelRebuild(int mode) { _rebuilding[mode] = false; }

private:
    static std::string ZsetKey(int mode);
    static std::string ReadyKey(int mode);

    RedisJobQueue& _job_queue;
    DbResultQueue& _result_queue;
    // GameLoop 스레드 전용. 갱신 실패마다 _failed_gen 증가, 재구성 시작 때의 값으로 성공하면 _clean_gen에 반영
    std::array<uint32_t, RECORD_MODE_SLOTS> _failed_gen{};
    std::array<uint32_t, RECORD_MODE_SLOTS> _clean_gen{};
    std::array<uint32_t, RECORD_MODE_SLOTS> _rebuild_gen{};
    std::array<bool, RECORD_MODE_SLOTS>     _rebuilding{};
};
