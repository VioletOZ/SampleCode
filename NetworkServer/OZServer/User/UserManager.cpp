#include "stdafx.h"
#include "User/UserManager.h"
#include "Session/Session.h"
#include "Common/ServerCommon.h"
#include "Common/Log.h"
#include "Data/UserTable.h"
#include "Data/UserAuthTable.h"
#include "Data/UserLoginTokenTable.h"
#include "Auth/Crypto.h"
#include <mysqlx/xdevapi.h>   // 구글 계정 생성 + 연결을 한 트랜잭션으로(SQL은 DAO에)
#include "User/NicknameRules.h"

namespace {

// 로그인 중(LoggingIn)이던 요청이 실패: 다시 로그인할 수 있도록 Unauthenticated로 되돌리고 실패 응답
void FailLogin(const SessionPtr& session, protobuf::StatusCode code)
{
    session->SetState(SessionState::Unauthenticated);
    SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, code);
}

void SetUserInfo(protobuf::UserInfo& info, const Session& session)
{
    info.set_id(std::to_string(session.GetDbUserId()));
    info.set_name(session.GetUserName());
}

void SendUserInfo(const SessionPtr& session)
{
    protobuf::S_UserInfoUpdate response;
    response.set_status_code(protobuf::OK);
    SetUserInfo(*response.mutable_user_info(), *session);
    session->SendPacket(PacketUtils::Serialize(protobuf::USER_INFO_UPDATE, response));
}

void SendQueuePosition(const SessionPtr& session, uint32_t position, uint32_t waiting)
{
    protobuf::S_LoginQueue notice;
    notice.set_position(position);
    notice.set_waiting(waiting);
    session->SendPacket(PacketUtils::Serialize(protobuf::LOGIN_QUEUE, notice));
}

// 게스트(ID) 로그인 ID: 영문은 소문자로 바꾸고 소문자·숫자·'_'·'-'만 허용. DB 비교가 대소문자·악센트를 구분하지 않아
// (utf8mb4_0900_ai_ci) 다른 표기로 같은 계정에 들어오는 것을 막음(예: GG_… -> 구글 계정, 대소문자만 다른 중복 로그인)
std::optional<std::string> NormalizeLoginId(const std::string& id)
{
    std::string out = id;
    for (char& c : out) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
        else if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-')) return std::nullopt;
    }
    return out;
}

}

UserManager::UserManager(DbJobQueue& job_queue, DbResultQueue& result_queue, LobbyManager& lobby, UserCache& cache,
                         RankCache& ranks, DbWriteBuffer& write_buffer, GoogleAuth& google, uint32_t max_inflight)
    : _job_queue(job_queue), _result_queue(result_queue), _lobby(lobby), _cache(cache), _ranks(ranks), _write_buffer(write_buffer),
      _google(google), _max_inflight(std::max(1u, max_inflight))
{
}

bool UserManager::CheckLoginRateLimit(const SessionPtr& session, const std::string& uuid, std::chrono::steady_clock::time_point now)
{
    const ClientAddress& address = session->GetClientAddress();
    const bool ip_ok = IsIpLimitExempt(address) || _login_ip_limiter.TryTake(address.ip, now);
    if (ip_ok && _login_fail_limiter.HasToken(uuid, now)) return true;

    ++_login_rate_limited;
    SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_RATE_LIMITED);
    return false;
}

void UserManager::HandleLogin(SessionPtr session, const protobuf::C_Login& request)
{
    if (!request.resume_token().empty()) {
        HandleResumeLogin(std::move(session), request);
        return;
    }
    if (!request.google_token().empty()) {
        HandleGoogleLogin(std::move(session), request);
        return;
    }
    const std::optional<std::string> normalized = NormalizeLoginId(request.uuid());
    const std::string uuid = normalized.value_or(std::string());
    const auto now = std::chrono::steady_clock::now();
    if (!CheckLoginRateLimit(session, uuid, now)) return;   // DB 작업 전에 차단
    // 구글 계정 ID(gg_)는 구글 로그인으로만(게스트 경로로 ID만 알고 들어오는 것 차단)
    if (uuid.empty() || uuid.size() > MAX_UUID_LENGTH || uuid.starts_with(GOOGLE_UUID_PREFIX)) {
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_INVALID_ARGUMENT);
        return;
    }
    if (_online.count(uuid) || _pending_logins.count(uuid)) {
        _login_fail_limiter.TryTake(uuid, now);   // ID별 실패 누적(한도 소진 시 이 ID는 잠시 ERR_RATE_LIMITED)
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_ALREADY_LOGGED_IN);
        return;
    }

    // 접수되면 LoggingIn: 결과가 나올 때까지 이 세션의 추가 요청(C_Login 포함)은 FSM에서 거부됨.
    // _pending_logins는 캐시 적중 / 대기열에서 끊김 / DB 결과(OnLoginResult) 중 하나에서 제거
    _pending_logins.insert(uuid);
    session->SetState(SessionState::LoggingIn);
    _cache.Get(uuid, [this, session = std::move(session), uuid](std::optional<UserRow> cached) mutable {
        OnCacheResult(std::move(session), std::move(uuid), std::move(cached));
    });
}

void UserManager::OnCacheResult(SessionPtr session, std::string uuid, std::optional<UserRow> cached)
{
    if (session->IsDisconnected()) {   // online 등록 전이라 끊김 처리에서 정리할 것은 없음
        _pending_logins.erase(uuid);
        return;
    }
    if (cached) {
        _pending_logins.erase(uuid);
        _write_buffer.Put(WriteKind::LoginDate, cached->id);
        CompleteLogin(session, uuid, cached->id, std::move(cached->nickname), "cache");
        return;
    }

    if (_shutdown_code != protobuf::OK) {   // 종료 중: 새 DB 작업을 만들지 않음
        _pending_logins.erase(uuid);
        FailLogin(session, _shutdown_code);
        return;
    }

    // 미적중 / Redis 오류: 평상시(빈 자리 있고 대기자 없음)에는 바로 DB로 -> 지연 증가 없음. 몰릴 때만 대기열(FIFO)
    if (_inflight < _max_inflight && _waiting.Empty()) {
        StartLogin(std::move(session), std::move(uuid));
        return;
    }
    if (!_waiting.TryPush({ session, uuid })) {
        _pending_logins.erase(uuid);
        FailLogin(session, protobuf::ERR_SERVER_BUSY);
        return;
    }
    const uint32_t waiting = static_cast<uint32_t>(_waiting.Size());
    SendQueuePosition(session, waiting, waiting);
}

void UserManager::Update()
{
    AdmitWaiting();

    const auto now = std::chrono::steady_clock::now();
    if (now >= _next_limiter_prune) {
        _next_limiter_prune = now + LIMITER_PRUNE_INTERVAL;
        _login_ip_limiter.Prune(now);
        _login_fail_limiter.Prune(now);
    }
    if (_waiting.Empty() || now < _next_queue_notice) return;
    _next_queue_notice = now + QUEUE_NOTICE_INTERVAL;
    NotifyQueuePositions();
}

void UserManager::BeginShutdown(protobuf::StatusCode code)
{
    _shutdown_code = code;
    WaitingLogin entry;
    while (_waiting.TryPop(entry)) {
        _pending_logins.erase(entry.uuid);
        if (!entry.session->IsDisconnected()) FailLogin(entry.session, code);
    }
}

// 빈 자리만큼 대기열 앞에서 꺼내 DB로 넘김. 대기 중에 끊긴 세션은 DB 작업 없이 버림
void UserManager::AdmitWaiting()
{
    WaitingLogin entry;
    while (_inflight < _max_inflight && _waiting.TryPop(entry)) {
        if (entry.session->IsDisconnected()) {
            _pending_logins.erase(entry.uuid);
            continue;
        }
        StartLogin(std::move(entry.session), std::move(entry.uuid));
    }
}

// 끊긴 대기자를 정리하고(재접속 시 같은 ID로 바로 다시 줄 설 수 있게) 남은 대기자에게 새 순번 알림
void UserManager::NotifyQueuePositions()
{
    _waiting.PruneAndNumber(
        [](const WaitingLogin& e) { return !e.session->IsDisconnected(); },
        [this](const WaitingLogin& e) { _pending_logins.erase(e.uuid); },
        [](const WaitingLogin& e, uint32_t position, uint32_t waiting) { SendQueuePosition(e.session, position, waiting); });
}

void UserManager::StartLogin(SessionPtr session, std::string uuid)
{
    ++_inflight;   // OnLoginResult에서 감소

    // 워커 스레드에서 실행: 조회 후 없으면 생성. 결과만 GameLoop 스레드로 넘김(기존 유저의 login_date는 지연 쓰기 큐).
    // 쿼리는 UserTable(DAO), 닉네임 생성 규칙은 여기
    _job_queue.Push({
        [uuid = std::move(uuid), session = std::move(session), this](mysqlx::Session& sess) {
            LoginRecord record;
            try {
                UserTable users(sess);
                if (std::optional<UserRow> found = users.FindByUuid(uuid)) record.user = std::move(*found);
                else CreateUser(users, uuid, record);
            }
            catch (const std::exception& e) {   // mysqlx::Error 포함 — 어떤 예외든 실패 결과를 돌려줘 세션이 LoggingIn에 멈추지 않게
                LogError("UserManager: login query failed: ", e.what());
                record = LoginRecord{};
                record.code = protobuf::ERR_UNKNOWN;
            }

            _result_queue.Push({
                [this, session, uuid, record = std::move(record)]() mutable {
                    OnLoginResult(session, uuid, std::move(record));
                }
            });
        }
    });
}

void UserManager::CreateUser(UserTable& users, const std::string& uuid, LoginRecord& record)
{
    // 닉네임은 uuid(로그인 ID)와 무관한 랜덤 숫자로 생성 — 다른 유저 닉네임과의 충돌 방지 + uuid 비노출
    std::string nickname;
    for (int attempt = 0; attempt < MAX_NICKNAME_ATTEMPTS && nickname.empty(); ++attempt) {
        std::string candidate = GENERATED_NICKNAME_PREFIX + GenerateNumericString(GENERATED_NICKNAME_LENGTH);
        if (!users.NicknameExists(candidate)) nickname = std::move(candidate);
    }
    if (nickname.empty()) {
        LogError("UserManager: failed to generate a unique nickname for uuid=", uuid);
        record.code = protobuf::ERR_UNKNOWN;
        return;
    }
    record.user = users.Insert(uuid, std::move(nickname));
    record.created = true;
    record.uuid = uuid;
}

void UserManager::HandleGoogleLogin(SessionPtr session, const protobuf::C_Login& request)
{
    // 게스트 계정과는 별개(uuid는 무시). IP 제한만 적용 — ID별 실패 제한은 계정을 알게 된 뒤 CompleteLogin에서
    if (!CheckLoginRateLimit(session, std::string(), std::chrono::steady_clock::now())) return;
    if (!_google.Enabled()) {
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_AUTH_FAILED);
        return;
    }
    if (request.google_token().size() > MAX_GOOGLE_TOKEN_LENGTH) {
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_INVALID_ARGUMENT);
        return;
    }

    StartAccountLogin(std::move(session), [this, token = request.google_token()](mysqlx::Session& sess) { return ResolveGoogleUser(sess, token); });
}

namespace {
bool IsResumeTokenFormat(const std::string& token, size_t bytes)
{
    return token.size() == bytes * 2 && token.find_first_not_of("0123456789abcdef") == std::string::npos;
}
// 저장 값: 토큰 원문의 SHA-256(16진수). 원문은 DB에 두지 않음
std::string HashResumeToken(const std::string& token)
{
    std::optional<std::string> digest = Sha256(token);
    if (!digest) throw std::runtime_error("sha256 failed");
    return ToHex(*digest);
}
}

void UserManager::HandleResumeLogin(SessionPtr session, const protobuf::C_Login& request)
{
    if (!CheckLoginRateLimit(session, std::string(), std::chrono::steady_clock::now())) return;
    if (!IsResumeTokenFormat(request.resume_token(), RESUME_TOKEN_BYTES)) {
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_INVALID_ARGUMENT);
        return;
    }
    StartAccountLogin(std::move(session), [this, token = request.resume_token()](mysqlx::Session& sess) { return ResolveResumeUser(sess, token); });
}

void UserManager::StartAccountLogin(SessionPtr session, std::function<LoginRecord(mysqlx::Session&)> resolve)
{
    // 계정은 DB 작업 뒤에야 알 수 있으므로 세션 기준으로 처리 중 표시(종료 대기 판정용). 같은 계정 중복은 마무리에서 거부
    std::string pending_key = "@" + session->GetSessionId();
    _pending_logins.insert(pending_key);
    ++_inflight;
    session->SetState(SessionState::LoggingIn);
    _job_queue.Push({
        [this, session = std::move(session), pending_key = std::move(pending_key), resolve = std::move(resolve)](mysqlx::Session& sess) mutable {
            LoginRecord record = resolve(sess);
            _result_queue.Push({
                [this, session = std::move(session), pending_key = std::move(pending_key), record = std::move(record)]() mutable {
                    OnAccountLoginResult(session, pending_key, std::move(record));
                }
            });
        }
    });
}

UserManager::LoginRecord UserManager::ResolveResumeUser(mysqlx::Session& sess, const std::string& token)
{
    LoginRecord record;
    try {
        UserTable users(sess);
        UserLoginTokenTable tokens(sess);
        const std::optional<int64_t> user_id = tokens.Use(HashResumeToken(token));
        auto found = user_id ? users.FindById(*user_id) : std::nullopt;
        if (!found) {   // 없음·만료·삭제된 토큰
            record.code = protobuf::ERR_AUTH_FAILED;
            return record;
        }
        record.user = std::move(found->first);
        record.uuid = std::move(found->second);
    }
    catch (const std::exception& e) {
        LogError("UserManager: resume login query failed: ", e.what());
        record = LoginRecord{};
        record.code = protobuf::ERR_UNKNOWN;
    }
    return record;
}

UserManager::LoginRecord UserManager::ResolveGoogleUser(mysqlx::Session& sess, const std::string& token)
{
    LoginRecord record;
    try {
        const std::optional<std::string> subject = _google.Verify(token);
        if (!subject) {
            record.code = protobuf::ERR_AUTH_FAILED;
            return record;
        }
        UserTable users(sess);
        UserAuthTable auth(sess);
        std::optional<int64_t> user_id = auth.FindUserId(UserAuthTable::GOOGLE, *subject);
        if (!user_id) {   // 처음: 새 계정(게스트 계정과 별개) + 연결을 한 번에. 같은 구글 계정이 동시에 가입하면 진 쪽은 되돌리고 이긴 쪽 계정으로
            const std::optional<std::string> digits = RandomDigits(GOOGLE_UUID_DIGITS);   // 예측할 수 없게 시스템 난수로
            if (!digits) {
                record.code = protobuf::ERR_UNKNOWN;
                return record;
            }
            sess.startTransaction();
            CreateUser(users, std::string(GOOGLE_UUID_PREFIX) + *digits, record);
            if (record.code == protobuf::OK && auth.Link(UserAuthTable::GOOGLE, *subject, record.user.id)) {
                sess.commit();
                user_id = record.user.id;
            }
            else {
                sess.rollback();
                if (record.code != protobuf::OK) return record;
                record = LoginRecord{};
                user_id = auth.FindUserId(UserAuthTable::GOOGLE, *subject);
            }
        }
        if (!record.created) {
            auto found = user_id ? users.FindById(*user_id) : std::nullopt;
            if (!found) {
                record.code = protobuf::ERR_UNKNOWN;
                return record;
            }
            record.user = std::move(found->first);
            record.uuid = std::move(found->second);
        }
        std::optional<std::string> resume = RandomHex(RESUME_TOKEN_BYTES);   // DB 저장은 로그인이 성공한 뒤(OnAccountLoginResult)
        if (!resume) throw std::runtime_error("random failed");
        record.resume_token = std::move(*resume);
    }
    catch (const std::exception& e) {   // 트랜잭션 중이었으면 되돌림(워커 커넥션은 계속 쓰므로)
        LogError("UserManager: google login query failed: ", e.what());
        try { sess.rollback(); } catch (const std::exception&) {}
        record = LoginRecord{};
        record.code = protobuf::ERR_UNKNOWN;
    }
    return record;
}

void UserManager::OnAccountLoginResult(const SessionPtr& session, const std::string& pending_key, LoginRecord record)
{
    --_inflight;
    _pending_logins.erase(pending_key);
    if (session->IsDisconnected()) return;
    if (record.code != protobuf::OK) {
        FailLogin(session, record.code);
        return;
    }
    if (_pending_logins.count(record.uuid)) {   // 같은 계정이 게스트 ID로 로그인 처리 중
        FailLogin(session, protobuf::ERR_ALREADY_LOGGED_IN);
        return;
    }
    _cache.Set(record.uuid, record.user.id, record.user.nickname);
    if (!record.created) _write_buffer.Put(WriteKind::LoginDate, record.user.id);
    const int64_t user_id = record.user.id;
    if (!CompleteLogin(session, record.uuid, user_id, std::move(record.user.nickname), record.resume_token.empty() ? "resume" : "google", true,
                       record.resume_token) || record.resume_token.empty()) return;
    // 성공한 구글 로그인만 유지 토큰 저장(거부된 로그인이 다른 기기의 토큰을 밀어내지 않게)
    _job_queue.Push({
        [user_id, token = std::move(record.resume_token)](mysqlx::Session& sess) {
            try { UserLoginTokenTable(sess).Issue(user_id, HashResumeToken(token)); }
            catch (const std::exception& e) { LogError("UserManager: login token save failed: ", e.what()); }
        }
    });
}

void UserManager::OnLoginResult(const SessionPtr& session, const std::string& uuid, LoginRecord record)
{
    --_inflight;
    _pending_logins.erase(uuid);
    if (session->IsDisconnected()) return;

    if (record.code != protobuf::OK) {
        FailLogin(session, record.code);
        return;
    }

    _cache.Set(uuid, record.user.id, record.user.nickname);   // 다음 로그인부터 DB 조회 생략
    if (!record.created) _write_buffer.Put(WriteKind::LoginDate, record.user.id);
    CompleteLogin(session, uuid, record.user.id, std::move(record.user.nickname), "db");
}

bool UserManager::CompleteLogin(const SessionPtr& session, const std::string& uuid, int64_t user_id, std::string nickname,
                                const char* source, bool google, const std::string& resume_token)
{
    // 방어적 최종 판정: LoggingIn 중에는 다른 요청이 거부되고 같은 uuid는 _pending_logins로 막히므로 정상 흐름에서는 걸리지 않음
    if (session->GetState() != SessionState::LoggingIn) {
        SendStatus<protobuf::S_Login>(session, protobuf::USER_LOGIN, protobuf::ERR_INVALID_STATE);
        return false;
    }
    if (_online.count(uuid)) {
        _login_fail_limiter.TryTake(uuid, std::chrono::steady_clock::now());
        FailLogin(session, protobuf::ERR_ALREADY_LOGGED_IN);
        return false;
    }

    _online.emplace(uuid, session);
    session->SetUserId(uuid);
    session->SetUserName(std::move(nickname));
    session->SetDbUserId(user_id);
    session->SetState(SessionState::Lobby);
    const uint32_t channel = _lobby.Enter(session);

    protobuf::S_Login response;
    response.set_status_code(protobuf::OK);
    response.set_channel(channel);
    response.set_nickname_required(IsGeneratedNickname(session->GetUserName()));
    response.set_google(google);
    response.set_resume_token(resume_token);
    SetUserInfo(*response.mutable_user_info(), *session);
    session->SendPacket(PacketUtils::Serialize(protobuf::USER_LOGIN, response));
    LogDebug("Login: uuid=", uuid, " nickname=", session->GetUserName(), " (", source, ")");
    return true;
}

void UserManager::HandleLogout(SessionPtr session, const protobuf::C_Logout& request)
{
    if (IsResumeTokenFormat(request.resume_token(), RESUME_TOKEN_BYTES) && session->GetDbUserId() > 0) {   // 이 브라우저의 유지 토큰 삭제(그 유저 것만)
        _job_queue.Push({
            [token = request.resume_token(), user_id = session->GetDbUserId()](mysqlx::Session& sess) {
                try { UserLoginTokenTable(sess).Remove(HashResumeToken(token), user_id); }
                catch (const std::exception& e) { LogError("UserManager: login token delete failed: ", e.what()); }
            }
        });
    }
    // 방 퇴장은 호출 측(GameLoop)이 먼저 처리. 연결은 유지하므로 다른 ID로 다시 로그인 가능
    LogDebug("Logout: uuid=", session->GetUserId());
    RemoveOnline(session);
    _lobby.Exit(session);
    session->SetUserId("");
    session->SetUserName("");
    session->SetDbUserId(0);
    session->SetState(SessionState::Unauthenticated);

    SendStatus<protobuf::S_Logout>(session, protobuf::USER_LOGOUT, protobuf::OK);
}

void UserManager::HandleOnlineList(SessionPtr session, const protobuf::C_UserList& request) const
{
    // 로그인한 유저는 로비 아니면 방 -> 방 인원 = 전체 - 로비(유저 순회 없음, 채널 수만큼만 합산)
    const uint32_t total = static_cast<uint32_t>(_online.size());
    const uint32_t lobby = static_cast<uint32_t>(_lobby.GetLobbyUserCount());

    protobuf::S_UserList response;
    response.set_total(total);
    response.set_lobby(lobby);
    response.set_in_room(total - lobby);
    response.set_status_code(protobuf::OK);
    session->SendPacket(PacketUtils::Serialize(protobuf::USER_LIST, response));
}

void UserManager::HandleNicknameChange(SessionPtr session, const protobuf::C_UserInfoUpdate& request)
{
    const std::string& nickname = request.nickname();
    if (!IsValidNickname(nickname)) {
        SendStatus<protobuf::S_UserInfoUpdate>(session, protobuf::USER_INFO_UPDATE, protobuf::ERR_INVALID_ARGUMENT);
        return;
    }
    if (nickname == session->GetUserName()) {   // 바뀔 것 없음(DB UPDATE가 0행이라 중복으로 오판하지 않게)
        SendUserInfo(session);
        return;
    }
    std::string uuid = session->GetUserId();
    if (!_pending_logins.insert(uuid).second) {   // 이전 변경 요청 처리 중
        SendStatus<protobuf::S_UserInfoUpdate>(session, protobuf::USER_INFO_UPDATE, protobuf::ERR_RATE_LIMITED);
        return;
    }

    const int64_t user_id = session->GetDbUserId();
    _job_queue.Push({
        [this, session = std::move(session), uuid = std::move(uuid), user_id, nickname](mysqlx::Session& sess) mutable {
            protobuf::StatusCode code = protobuf::OK;
            try {
                if (!UserTable(sess).UpdateNickname(user_id, nickname)) code = protobuf::ERR_NICKNAME_TAKEN;
            }
            catch (const std::exception& e) {
                LogError("UserManager: nickname update failed: ", e.what());
                code = protobuf::ERR_UNKNOWN;
            }
            _result_queue.Push({
                [this, session = std::move(session), uuid = std::move(uuid), user_id, nickname = std::move(nickname), code]() mutable {
                    OnNicknameResult(session, uuid, user_id, std::move(nickname), code);
                }
            });
        }
    });
}

void UserManager::OnNicknameResult(const SessionPtr& session, const std::string& uuid, int64_t user_id, std::string nickname,
                                   protobuf::StatusCode code)
{
    _pending_logins.erase(uuid);
    if (code == protobuf::OK) {   // DB는 이미 바뀜: 세션이 끊겼어도 캐시·순위 이름은 맞춤
        _cache.Invalidate(uuid);
        _ranks.UpdateNickname(user_id, nickname);
    }
    if (session->IsDisconnected() || session->GetDbUserId() != user_id) return;   // 그 사이 로그아웃
    if (code != protobuf::OK) {
        SendStatus<protobuf::S_UserInfoUpdate>(session, protobuf::USER_INFO_UPDATE, code);
        return;
    }
    LogDebug("Nickname: uuid=", uuid, " ", session->GetUserName(), " -> ", nickname);
    session->SetUserName(std::move(nickname));
    SendUserInfo(session);
}

void UserManager::RemoveOnline(const SessionPtr& session)
{
    auto it = _online.find(session->GetUserId());
    if (it != _online.end() && it->second == session) {
        _online.erase(it);
    }
}

void UserManager::HandleSessionDisconnected(SessionPtr session)
{
    RemoveOnline(session);
    _lobby.Exit(session);   // RoomManager의 방 퇴장보다 먼저 호출되어도 안전(채널 0이면 로비 집합에 다시 넣지 않음)
}
