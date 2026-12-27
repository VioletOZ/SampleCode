#include "stdafx.h"
#include "Data/UserLoginTokenTable.h"
#include <mysqlx/xdevapi.h>

void UserLoginTokenTable::Issue(int64_t user_id, const std::string& token_hash)
{
    _session.sql("DELETE FROM `user_login_token` WHERE user_id = ? AND expires_date <= NOW()").bind(user_id).execute();
    // 새 것까지 MAX_PER_USER개: 최근 MAX_PER_USER - 1개만 남김(LIMIT 서브쿼리는 한 번 더 감싸야 함)
    _session.sql("DELETE FROM `user_login_token` WHERE user_id = ? AND token_hash NOT IN "
                 "(SELECT token_hash FROM (SELECT token_hash FROM `user_login_token` WHERE user_id = ? "
                 "ORDER BY created_date DESC, expires_date DESC LIMIT ?) AS keep_rows)")
        .bind(user_id, user_id, MAX_PER_USER - 1).execute();
    _session.sql("INSERT INTO `user_login_token` (token_hash, user_id, expires_date) VALUES (?, ?, NOW() + INTERVAL ? DAY)")
        .bind(token_hash, user_id, VALID_DAYS).execute();
}

std::optional<int64_t> UserLoginTokenTable::Use(const std::string& token_hash)
{
    auto found = _session.sql("SELECT user_id FROM `user_login_token` WHERE token_hash = ? AND expires_date > NOW()").bind(token_hash).execute();
    mysqlx::Row row = found.fetchOne();
    if (!row) return std::nullopt;
    const int64_t user_id = row[0].get<int64_t>();
    _session.sql("UPDATE `user_login_token` SET expires_date = NOW() + INTERVAL ? DAY WHERE token_hash = ?").bind(VALID_DAYS, token_hash).execute();
    return user_id;
}

void UserLoginTokenTable::Remove(const std::string& token_hash, int64_t user_id)
{
    _session.sql("DELETE FROM `user_login_token` WHERE token_hash = ? AND user_id = ?").bind(token_hash, user_id).execute();
}
