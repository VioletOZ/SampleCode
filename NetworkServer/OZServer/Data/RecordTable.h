#pragma once
#include <cstdint>
#include <string>
#include <vector>
#include "Db/DbJob.h"   // mysqlx::Session 전방 선언

// game_record 1행 + 닉네임(user 조인)
struct RecordRow {
    int64_t     user_id = 0;
    std::string nickname;
    uint32_t    value = 0;
};

// 순위표 한 번 분량: 상위(기록 내림차순) + 내 기록·순위(기록 없으면 0)
struct RankingView {
    std::vector<RecordRow> top;
    uint32_t my_best = 0;
    uint32_t my_rank = 0;
};

// game_record 테이블 DAO(웹게임 모드별 최고 기록). DB 워커 작업 안에서 잠깐 만들어 쓰고, 실패는 예외.
// 순위 = 나보다 높은 기록 수 + 1(같은 기록은 같은 순위) — Redis 순위(RankCache)와 같은 기준
class RecordTable {
public:
    explicit RecordTable(mysqlx::Session& session) : _session(session) {}

    // 최고 기록 갱신(더 낮으면 그대로) 후 최고 기록 반환
    uint32_t Submit(int64_t user_id, int mode, uint32_t value);
    uint32_t RankOf(int mode, uint32_t best);
    RankingView Ranking(int mode, int64_t user_id, uint32_t limit);
    // 모드 전체(Redis 순위 재구성용)
    std::vector<RecordRow> All(int mode);

private:
    std::vector<RecordRow> Rows(int mode, uint32_t limit);   // limit 0 = 전체

    mysqlx::Session& _session;
};
