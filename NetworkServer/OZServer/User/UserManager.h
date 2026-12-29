#pragma once
#include "stdafx.h"
#include <chrono>
#include <cstdint>
#include <functional>
#include <unordered_map>
#include <unordered_set>
#include "Common/Common.h"
#include "Db/DbJobQueue.h"
#include "Db/DbResultQueue.h"
#include "User/LoginQueue.h"
#include "Common/KeyedRateLimiter.h"
#include "Network/PacketPolicy.h"
#include "Lobby/LobbyManager.h"
#include "Redis/UserCache.h"
#include "Redis/RankCache.h"
#include "Db/DbWriteBuffer.h"
#include "Auth/GoogleAuth.h"

// 로그인(ID만) 처리. DB 조회/생성은 DbWorker 스레드에서, 상태 변경은 GameLoop 스레드에서만 수행.
// 로그인 순서: 유저 정보 캐시(Redis) 조회 -> 적중이면 DB 없이 완료 / 미적중·Redis 오류면 DB 조회 후 캐시 저장.
// DB에 없는 계정(게스트 ID·구글 모두)은 만들지 않고 가입 대기(SigningUp) -> 닉네임 저장 때 계정 생성(그 전에 나가면 남는 것 없음).
// login_date는 지연 쓰기 큐(DbWriteBuffer)로 모아서 갱신(신규 유저는 INSERT에 포함).
// 로그인 대기열: DB에 동시에 넘기는 로그인은 max_inflight개까지만, 나머지는 FIFO 대기열에서 순번 알림(S_LoginQueue)을 받으며 대기.
// 같은 ID 동시 접속: 먼저 로그인한 쪽 유지, 나중 요청은 ERR_ALREADY_LOGGED_IN(반복 시 ERR_RATE_LIMITED).
// 닉네임 변경: DB(UNIQUE로 중복 판정) -> 유저 캐시 삭제 + 순위표 이름 갱신 -> 세션 이름 변경.
// 구글 로그인: DB 작업 안에서 토큰 검증(GoogleAuth) -> user_auth로 계정 찾기(처음이면 가입 대기 — 게스트 계정과 별개) -> 이후 같은 마무리.
// 게스트 -> 구글 연동: user_auth 연결 + 로그인 ID를 gg_로 교체(이전 게스트 ID로는 못 들어옴).
// 계정을 토큰 검증 뒤에야 알 수 있어 캐시·대기열을 거치지 않음. 구글 로그인 성공 때 로그인 유지 토큰을 발급(S_Login.resume_token),
// 다음 접속은 그 토큰으로(C_Login.resume_token -> user_login_token) 구글 없이 로그인. 로그아웃 때 토큰 삭제.
class UserManager {
public:
    UserManager(DbJobQueue& job_queue, DbResultQueue& result_queue, LobbyManager& lobby, UserCache& cache,
                RankCache& ranks, DbWriteBuffer& write_buffer, GoogleAuth& google, uint32_t max_inflight);

    void HandleLogin(SessionPtr session, const protobuf::C_Login& request);
    void HandleLogout(SessionPtr session, const protobuf::C_Logout& request);
    // 연결 종료 정리(online 해제, 로비 채널 반환). 방 퇴장(RoomManager)과 순서 무관
    void HandleSessionDisconnected(SessionPtr session);
    // 전체 접속자 요약(/all): 로그인 인원 / 로비 인원 / 방 인원(유저별 목록 없음 — 응답 크기가 인원과 무관)
    void HandleOnlineList(SessionPtr session, const protobuf::C_UserList& request) const;
    // 로비: 닉네임 변경 / 가입 대기: 닉네임으로 계정 생성
    void HandleNicknameChange(SessionPtr session, const protobuf::C_UserInfoUpdate& request);
    void HandleAvatarSet(SessionPtr session, const protobuf::C_AvatarSet& request);
    void HandleAccountLink(SessionPtr session, const protobuf::C_AccountLink& request);

    // 종료 시작: 대기열(아직 DB로 넘기지 않은 요청)을 code로 모두 거부하고, 이후 캐시 미적중도 DB로 넘기지 않고 거부.
    // 이미 캐시 조회/DB 처리 중인 로그인은 끝까지 처리
    void BeginShutdown(protobuf::StatusCode code);
    // 캐시 조회 중이거나 DB 처리 중인 로그인이 남았는지(종료 대기 판정)
    bool HasPendingLogins() const { return !_pending_logins.empty(); }
    size_t GetPendingLoginCount() const { return _pending_logins.size(); }

    // 매 틱(DB 결과 콜백 다음) 호출: 빈 자리만큼 대기열에서 꺼내 DB로 넘기고, QUEUE_NOTICE_INTERVAL마다 순번 알림
    void Update();

    size_t   GetLoginWaitingCount() const { return _waiting.Size(); }
    uint32_t GetLoginInflightCount() const { return _inflight; }
    // 로그인 빈도 초과로 거부한 수를 가져가며 0으로 초기화([Stats] 출력용)
    uint64_t TakeLoginRateLimitedCount() { return std::exchange(_login_rate_limited, 0); }

private:
    // user.uuid 컬럼이 varchar(20)
    static constexpr size_t MAX_UUID_LENGTH = 20;
    // 구글로 새로 만든 계정의 로그인 ID: "gg_" + 17자리 숫자 = 20자
    static constexpr const char* GOOGLE_UUID_PREFIX = "gg_";
    static constexpr size_t GOOGLE_UUID_DIGITS = 17;
    static constexpr size_t MAX_GOOGLE_TOKEN_LENGTH = 3000;   // 구글 ID 토큰은 1~1.5KB(요청 패킷 상한 4KB 안)
    static constexpr size_t RESUME_TOKEN_BYTES = 32;          // 로그인 유지 토큰(16진수 64자)
    static constexpr uint32_t AVATAR_COUNT = 10;              // 프로필 사진 수(Game/js/profile.js AVATARS와 같게)
    // 로그인 대기열 상한. 넘으면 ERR_SERVER_BUSY로 즉시 거절(서버 메모리 보호)
    static constexpr size_t MAX_LOGIN_WAITING = 10000;
    static constexpr auto   QUEUE_NOTICE_INTERVAL = std::chrono::seconds(1);
    // 로그인 레이트리밋 키 정리 주기(다시 가득 찬 = 최근 쓰지 않은 IP/ID 항목 삭제)
    static constexpr auto   LIMITER_PRUNE_INTERVAL = std::chrono::seconds(60);

    struct WaitingLogin {
        SessionPtr  session;
        std::string uuid;
    };

    struct LoginRecord {
        protobuf::StatusCode code = protobuf::OK;
        UserRow              user;
        bool                 signup = false;    // DB에 계정 없음 -> 가입 대기
        std::string          google_subject;    // 구글 가입 대기: 토큰에서 확인한 구글 계정
        std::string          uuid;              // 구글·유지 토큰 로그인 / 가입: 계정의 로그인 ID
        std::string          resume_token;      // 구글 로그인·가입: 새로 발급한 로그인 유지 토큰
    };

    // 가입 대기 세션(키 = 게스트 ID 또는 "@세션ID", 세션의 user id와 같음). 구글이면 subject
    struct Signup {
        SessionPtr  session;
        std::string google_subject;
    };

    void RemoveOnline(const SessionPtr& session);
    // IP별 시도 / ID별 실패 한도 확인. 넘었으면 ERR_RATE_LIMITED 응답 후 false
    bool CheckLoginRateLimit(const SessionPtr& session, const std::string& uuid, std::chrono::steady_clock::time_point now);
    // 캐시 조회 결과: 적중이면 완료, 아니면 DB로(빈 자리 있으면 바로, 없으면 대기열)
    void OnCacheResult(SessionPtr session, std::string uuid, std::optional<UserRow> cached);
    void StartLogin(SessionPtr session, std::string uuid);   // DB 작업 투입(_inflight 증가)
    void HandleGoogleLogin(SessionPtr session, const protobuf::C_Login& request);
    void HandleResumeLogin(SessionPtr session, const protobuf::C_Login& request);
    // 구글·유지 토큰 로그인 공통: 세션 기준 처리 중 표시 + DB 작업에서 resolve -> OnAccountLoginResult
    void StartAccountLogin(SessionPtr session, std::function<LoginRecord(mysqlx::Session&)> resolve);
    // DB 워커 스레드: 토큰 검증 -> 계정 찾기(없으면 가입 대기) -> 유지 토큰 발급
    LoginRecord ResolveGoogleUser(mysqlx::Session& sess, const std::string& token);
    // DB 워커 스레드: 유지 토큰으로 계정 찾기(기한 연장)
    LoginRecord ResolveResumeUser(mysqlx::Session& sess, const std::string& token);
    void OnAccountLoginResult(const SessionPtr& session, const std::string& pending_key, LoginRecord record);
    void AdmitWaiting();
    void NotifyQueuePositions();
    void OnLoginResult(const SessionPtr& session, const std::string& uuid, LoginRecord record);
    // 로그인 마무리(캐시 적중 / DB 결과 공통): online 등록 + 로비 채널 배정 + S_Login. source는 로그 구분용(cache/db)
    // 성공하면 true(거부 응답을 보냈으면 false)
    bool CompleteLogin(const SessionPtr& session, const std::string& uuid, UserRow user,
                       const char* source, bool google = false, const std::string& resume_token = {});
    // DB에 계정이 없는 로그인: 가입 대기로 두고 S_Login{nickname_required}
    void BeginSignup(const SessionPtr& session, const std::string& key, std::string google_subject);
    void HandleSignup(const SessionPtr& session, const std::string& nickname);
    // DB 워커 스레드: 닉네임으로 계정 생성(구글이면 user_auth 연결 + 유지 토큰까지 한 트랜잭션)
    static LoginRecord CreateAccount(mysqlx::Session& sess, const std::string& guest_uuid, const std::string& google_subject,
                                     const std::string& nickname);
    void OnSignupResult(const SessionPtr& session, const std::string& key, LoginRecord record);
    // DB 워커 스레드: 토큰 검증 -> 연결 + 로그인 ID 교체. 성공하면 record.uuid = 새 ID
    LoginRecord LinkGoogle(mysqlx::Session& sess, int64_t user_id, const std::string& token);
    void OnLinkResult(const SessionPtr& session, const std::string& old_uuid, int64_t user_id, LoginRecord record);
    void IssueResumeToken(int64_t user_id, std::string token);   // 유지 토큰 저장(응답 기다리지 않음)
    void OnNicknameResult(const SessionPtr& session, const std::string& uuid, int64_t user_id, std::string nickname,
                          protobuf::StatusCode code);

    DbJobQueue&    _job_queue;
    DbResultQueue& _result_queue;
    LobbyManager&  _lobby;            // 로그인 성공 시 채널 배정, 로그아웃/종료 시 반환
    UserCache&     _cache;            // 로그인 시 유저 정보 조회/저장(Redis)
    RankCache&     _ranks;            // 닉네임 변경 시 순위표 이름 갱신
    DbWriteBuffer& _write_buffer;     // login_date 지연 쓰기
    GoogleAuth&    _google;           // 구글 ID 토큰 검증(스레드 안전)

    // uuid -> 접속 중인 세션. GameLoop 스레드에서만 접근(락 불필요)
    std::unordered_map<std::string, SessionPtr> _online;
    std::unordered_map<std::string, Signup> _signups;
    // 캐시 조회 중이거나 대기열에 있거나 DB 처리 중인 uuid(로그인 + 가입·닉네임·사진·연동). 같은 ID 재요청은 즉시 거부 ->
    // DB 워커가 여러 개여도 같은 uuid의 DB 작업이 동시에 돌지 않음(GameLoop 스레드 전용)
    std::unordered_set<std::string> _pending_logins;

    LoginQueue<WaitingLogin> _waiting{ MAX_LOGIN_WAITING };
    const uint32_t _max_inflight;     // DB에 동시에 넘기는 로그인 수 상한(기본: DB 워커 수 × 8, main.cpp)
    uint32_t _inflight = 0;           // DB 처리 중인 로그인 수
    std::chrono::steady_clock::time_point _next_queue_notice{};
    protobuf::StatusCode _shutdown_code = protobuf::OK;   // OK가 아니면 종료 중(새 DB 작업 대신 이 코드로 거부)

    // 로그인 레이트리밋(GameLoop 스레드 전용). IP: 모든 시도(루프백 제외), ID: ERR_ALREADY_LOGGED_IN 실패만 셈
    KeyedRateLimiter _login_ip_limiter{ LOGIN_IP_RATE_LIMIT };
    KeyedRateLimiter _login_fail_limiter{ LOGIN_FAIL_RATE_LIMIT };
    std::chrono::steady_clock::time_point _next_limiter_prune{};
    uint64_t _login_rate_limited = 0;
};
