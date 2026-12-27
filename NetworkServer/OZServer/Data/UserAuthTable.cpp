#include "stdafx.h"
#include "Data/UserAuthTable.h"
#include <mysqlx/xdevapi.h>

std::optional<int64_t> UserAuthTable::FindUserId(const std::string& provider, const std::string& subject)
{
    auto found = _session.sql("SELECT user_id FROM `user_auth` WHERE provider = ? AND subject = ?").bind(provider, subject).execute();
    mysqlx::Row row = found.fetchOne();
    if (!row) return std::nullopt;
    return row[0].get<int64_t>();
}

// IGNORE: 키 충돌은 경고만. 영향 행 수는 X 프로토콜에서 믿을 수 없어(UserTable::UpdateNickname) 다시 읽어 확인
bool UserAuthTable::Link(const std::string& provider, const std::string& subject, int64_t user_id)
{
    _session.sql("INSERT IGNORE INTO `user_auth` (provider, subject, user_id) VALUES (?, ?, ?)").bind(provider, subject, user_id).execute();
    return FindUserId(provider, subject) == user_id;
}
