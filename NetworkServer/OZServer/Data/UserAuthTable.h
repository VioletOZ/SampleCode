#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include "Db/DbWriteBuffer.h"   // mysqlx::Session 전방 선언

// user_auth 테이블: 외부 계정(구글 등) → user.id 연결. 연동 종류(provider)마다 한 유저에 1개(스키마 NetworkServer/db/schema.sql)
class UserAuthTable {
public:
    static constexpr const char* GOOGLE = "google";

    explicit UserAuthTable(mysqlx::Session& session) : _session(session) {}

    std::optional<int64_t> FindUserId(const std::string& provider, const std::string& subject);
    // 새 계정 연결. 그 외부 계정이 이미 다른 유저에 연결됐으면(동시 가입, 키 충돌) 바꾸지 않고 false
    bool Link(const std::string& provider, const std::string& subject, int64_t user_id);

private:
    mysqlx::Session& _session;
};
