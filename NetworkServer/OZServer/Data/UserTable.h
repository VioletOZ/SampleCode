#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include <utility>
#include "Db/DbWriteBuffer.h"   // DbWriteEntries, mysqlx::Session 전방 선언

// user 테이블 1행에서 로그인에 필요한 컬럼(전체 스키마는 NetworkServer/db/schema.sql)
struct UserRow {
    int64_t     id = 0;
    std::string nickname;
    uint32_t    avatar = 0;   // 프로필 사진 번호
};

// user 테이블 쿼리와 행 -> 구조체 매핑을 모은 곳(DAO). 게임 로직은 SQL을 직접 쓰지 않는다.
// DB 워커 스레드의 작업 안에서 잠깐 만들어 쓴다(세션은 워커 소유, 참조만). 실패는 예외(mysqlx::Error) — 호출 측이 처리.
// 쿼리 결과 객체는 각 함수 안에서 해제되어 같은 세션에 읽지 않은 결과가 남지 않는다.
class UserTable {
public:
    explicit UserTable(mysqlx::Session& session) : _session(session) {}

    std::optional<UserRow> FindByUuid(const std::string& uuid);
    // 외부 계정 로그인: 연결된 유저의 정보와 로그인 ID(uuid)
    std::optional<std::pair<UserRow, std::string>> FindById(int64_t id);
    // 가입(login_date = NOW() 포함). 닉네임·로그인 ID가 이미 쓰이면(UNIQUE 충돌) 만들지 않고 nullopt
    std::optional<UserRow> InsertIfFree(const std::string& uuid, const std::string& nickname);
    void UpdateAvatar(int64_t id, uint32_t avatar);
    void UpdateUuid(int64_t id, const std::string& uuid);   // 구글 연동 때 로그인 ID 교체
    void Delete(int64_t id);   // 가입을 취소한 계정(연결된 user_auth·토큰·기록은 FK로 함께 삭제)
    // 다른 유저가 쓰는 이름이면(UNIQUE 충돌) 바꾸지 않고 false. 동시에 같은 이름을 골라도 한 명만 성공
    bool UpdateNickname(int64_t id, const std::string& nickname);
    // 지연 쓰기 묶음 1건(키 = user.id): login_date = NOW() — 시각은 내보낼 때 기준(오차 <= 주기)
    void UpdateLoginDates(const DbWriteEntries& entries);

private:
    mysqlx::Session& _session;
};
