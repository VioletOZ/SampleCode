#pragma once
#include "stdafx.h"
#include "Db/DbJobQueue.h"
#include "Db/DbResultQueue.h"
#include "Redis/RankCache.h"
#include "Record/RecordRules.h"

// 웹게임 기록 제출·순위표(GameLoop 스레드 전용). 원본은 DB(game_record), 순위 조회는 Redis(RankCache) 우선,
// Redis가 준비 안 됨/오류/stale이면 DB로 응답하고 그 모드를 DB 전체로 다시 채운다.
class RecordManager {
public:
    RecordManager(DbJobQueue& job_queue, DbResultQueue& result_queue, RankCache& ranks)
        : _job_queue(job_queue), _result_queue(result_queue), _ranks(ranks) {}

    void HandleSubmit(SessionPtr session, const protobuf::C_RecordSubmit& request);
    void HandleRanking(SessionPtr session, const protobuf::C_RecordRanking& request);
    // DB/Redis 결과를 기다리는 요청이 남았는지(종료 대기 판정 — 끝나기 전에 워커를 멈추면 순위 갱신이 빠짐)
    bool HasPendingWork() const { return _inflight > 0; }

private:
    void RankingFromDb(const SessionPtr& session, int mode, int64_t user_id);
    static void SendRanking(const SessionPtr& session, protobuf::RecordMode mode, protobuf::StatusCode code, const RankingView& view);

    DbJobQueue&    _job_queue;
    DbResultQueue& _result_queue;
    RankCache&     _ranks;
    uint32_t       _inflight = 0;
};
