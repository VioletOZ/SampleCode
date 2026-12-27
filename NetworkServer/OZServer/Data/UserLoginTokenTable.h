#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include "Db/DbWriteBuffer.h"   // mysqlx::Session 전방 선언

// user_login_token 테이블: 로그인 유지 토큰(브라우저가 저장, 다음 접속 때 구글 없이 로그인). 토큰 원문이 아닌 SHA-256(16진수)만 저장
class UserLoginTokenTable {
public:
    static constexpr int VALID_DAYS = 30;         // 쓸 때마다 다시 30일
    static constexpr int MAX_PER_USER = 5;        // 기기별. 넘으면 오래된 것부터 지움

    explicit UserLoginTokenTable(mysqlx::Session& session) : _session(session) {}

    void Issue(int64_t user_id, const std::string& token_hash);         // 만료분·초과분 정리 후 추가
    std::optional<int64_t> Use(const std::string& token_hash);         // 유효하면 기한 연장 후 user_id
    void Remove(const std::string& token_hash, int64_t user_id);

private:
    mysqlx::Session& _session;
};
