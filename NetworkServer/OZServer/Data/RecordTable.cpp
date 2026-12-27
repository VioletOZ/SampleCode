#include "stdafx.h"
#include "Data/RecordTable.h"
#include <mysqlx/xdevapi.h>

uint32_t RecordTable::Submit(int64_t user_id, int mode, uint32_t value)
{
    // updated_date는 기록이 올랐을 때만(대입은 왼쪽부터 — best를 바꾸기 전에 비교)
    _session.sql("INSERT INTO `game_record` (user_id, mode, best, updated_date) VALUES (?, ?, ?, NOW()) AS new "
                 "ON DUPLICATE KEY UPDATE updated_date = IF(new.best > game_record.best, NOW(), game_record.updated_date), "
                 "best = GREATEST(game_record.best, new.best)")
        .bind(user_id, mode, value).execute();
    auto found = _session.sql("SELECT best FROM `game_record` WHERE user_id = ? AND mode = ?").bind(user_id, mode).execute();
    mysqlx::Row row = found.fetchOne();
    return row ? static_cast<uint32_t>(row[0].get<uint64_t>()) : 0;
}

uint32_t RecordTable::RankOf(int mode, uint32_t best)
{
    auto higher = _session.sql("SELECT COUNT(*) FROM `game_record` WHERE mode = ? AND best > ?").bind(mode, best).execute();
    return static_cast<uint32_t>(higher.fetchOne()[0].get<uint64_t>()) + 1;
}

RankingView RecordTable::Ranking(int mode, int64_t user_id, uint32_t limit)
{
    RankingView view;
    view.top = Rows(mode, limit);
    auto mine = _session.sql("SELECT best FROM `game_record` WHERE user_id = ? AND mode = ?").bind(user_id, mode).execute();
    if (mysqlx::Row row = mine.fetchOne()) {
        view.my_best = static_cast<uint32_t>(row[0].get<uint64_t>());
        view.my_rank = RankOf(mode, view.my_best);
    }
    return view;
}

std::vector<RecordRow> RecordTable::All(int mode)
{
    return Rows(mode, 0);
}

std::vector<RecordRow> RecordTable::Rows(int mode, uint32_t limit)
{
    std::string sql = "SELECT r.user_id, u.nickname, r.best FROM `game_record` r JOIN `user` u ON u.id = r.user_id "
                      "WHERE r.mode = ? ORDER BY r.best DESC, r.user_id DESC";
    if (limit > 0) sql += " LIMIT " + std::to_string(limit);
    auto result = _session.sql(sql).bind(mode).execute();

    std::vector<RecordRow> rows;
    for (mysqlx::Row row : result) {   // SELECT 컬럼 순서와 같게
        rows.push_back({ row[0].get<int64_t>(), row[1].get<std::string>(), static_cast<uint32_t>(row[2].get<uint64_t>()) });
    }
    return rows;
}
