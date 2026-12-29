#include "stdafx.h"
#include "Data/UserTable.h"
#include <utility>
#include <mysqlx/xdevapi.h>

std::optional<UserRow> UserTable::FindByUuid(const std::string& uuid)
{
    auto found = _session.sql("SELECT id, nickname, avatar FROM `user` WHERE uuid = ?").bind(uuid).execute();
    mysqlx::Row row = found.fetchOne();
    if (!row) return std::nullopt;
    return UserRow{ row[0].get<int64_t>(), row[1].get<std::string>(), row[2].get<uint32_t>() };   // 위 SELECT 컬럼 순서와 같게 유지(X DevAPI는 이름으로 못 꺼냄)
}

std::optional<std::pair<UserRow, std::string>> UserTable::FindById(int64_t id)
{
    auto found = _session.sql("SELECT nickname, uuid, avatar FROM `user` WHERE id = ?").bind(id).execute();
    mysqlx::Row row = found.fetchOne();
    if (!row) return std::nullopt;
    return std::pair{ UserRow{ id, row[0].get<std::string>(), row[2].get<uint32_t>() }, row[1].get<std::string>() };
}

// IGNORE: 키 충돌은 경고만. 무시됐는지는 다시 읽어 확인(UpdateNickname과 같은 이유)
std::optional<UserRow> UserTable::InsertIfFree(const std::string& uuid, const std::string& nickname)
{
    _session.sql("INSERT IGNORE INTO `user` (uuid, nickname, login_date) VALUES (?, ?, NOW())").bind(uuid, nickname).execute();
    std::optional<UserRow> row = FindByUuid(uuid);
    if (!row || row->nickname != nickname) return std::nullopt;   // 같은 ID가 이미 있던 경우(다른 닉네임)
    return row;
}

void UserTable::UpdateAvatar(int64_t id, uint32_t avatar)
{
    _session.sql("UPDATE `user` SET avatar = ? WHERE id = ?").bind(avatar, id).execute();
}

void UserTable::Delete(int64_t id)
{
    _session.sql("DELETE FROM `user` WHERE id = ?").bind(id).execute();
}

void UserTable::UpdateUuid(int64_t id, const std::string& uuid)
{
    _session.sql("UPDATE `user` SET uuid = ? WHERE id = ?").bind(uuid, id).execute();
}

// IGNORE: 중복 키 오류 대신 경고만. X 프로토콜의 영향 행 수는 조건에 맞은 행 수라(중복이어도 1)
// 실제로 바뀌었는지는 다시 읽어 확인한다(UNIQUE와 같은 콜레이션 — 대소문자만 다른 이름도 중복)
bool UserTable::UpdateNickname(int64_t id, const std::string& nickname)
{
    _session.sql("UPDATE IGNORE `user` SET nickname = ? WHERE id = ?").bind(nickname, id).execute();
    return _session.sql("SELECT 1 FROM `user` WHERE id = ? AND nickname = ?").bind(id, nickname).execute().count() > 0;
}

// UPDATE ... WHERE id IN (?, ?, ...) 1건으로 묶음 전체 갱신
void UserTable::UpdateLoginDates(const DbWriteEntries& entries)
{
    std::string sql = "UPDATE `user` SET login_date = NOW() WHERE id IN (";
    sql.reserve(sql.size() + entries.size() * 2 + 1);
    for (size_t i = 0; i < entries.size(); ++i) sql += (i == 0) ? "?" : ",?";
    sql += ')';

    mysqlx::SqlStatement statement = _session.sql(sql);
    for (const auto& entry : entries) statement.bind(entry.first);
    statement.execute();
}
