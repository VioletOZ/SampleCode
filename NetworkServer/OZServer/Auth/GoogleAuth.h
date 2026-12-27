#pragma once
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <thread>
#include <vector>

// 구글 공개키: kid -> Windows BCrypt RSA 공개키 blob(BCRYPT_RSAPUBLIC_BLOB)
using GoogleKeys = std::map<std::string, std::vector<unsigned char>>;

enum class GoogleTokenCheck { Ok, Malformed, UnknownKey, BadSignature, WrongAudience, WrongIssuer, Expired };

// JWKS(JSON) -> 키 목록. 형식이 틀리면 nullopt
std::optional<GoogleKeys> ParseGoogleKeys(const std::string& jwks_json);
// ID 토큰(JWT) 검증: RS256 서명, aud = client_id, iss = 구글, exp(now_seconds 기준, 시계 오차 허용). Ok면 subject = sub
GoogleTokenCheck CheckGoogleToken(const std::string& token, const GoogleKeys& keys, const std::string& client_id,
                                  int64_t now_seconds, std::string& subject);
const char* GoogleTokenCheckName(GoogleTokenCheck check);

// 구글 로그인 토큰 검증. 공개키는 전용 스레드 1개가 받아 둠(시작 때, 6시간마다, 모르는 kid가 오면 1분 간격 이상으로).
// 받기 실패해도 서버는 계속 — 키가 없으면 Verify가 실패(구글 로그인만 ERR_AUTH_FAILED).
// Verify는 어느 스레드에서나 호출 가능(로그인 DB 작업 안에서 씀)
class GoogleAuth {
public:
    explicit GoogleAuth(std::string client_id) : _client_id(std::move(client_id)) {}
    ~GoogleAuth() { Stop(); }
    GoogleAuth(const GoogleAuth&) = delete;
    GoogleAuth& operator=(const GoogleAuth&) = delete;

    bool Enabled() const { return !_client_id.empty(); }
    void Start();   // 끈 상태(client_id 없음)면 아무것도 하지 않음
    void Stop();
    // 통과하면 구글 계정 고유값(sub)
    std::optional<std::string> Verify(const std::string& token);

private:
    static constexpr auto REFRESH_INTERVAL = std::chrono::hours(6);
    static constexpr auto RETRY_INTERVAL   = std::chrono::minutes(1);   // 실패 후 / 모르는 kid로 다시 받는 최소 간격

    void Run();
    bool Fetch();   // 받아서 교체. 실패하면 false(이전 키 유지)

    const std::string _client_id;
    std::mutex _mutex;                               // _keys, _stop, _refresh
    std::condition_variable _wake;
    std::shared_ptr<const GoogleKeys> _keys;         // 교체만 함(검증 중인 쪽은 이전 것을 그대로 씀)
    bool _stop = false;
    bool _refresh = false;
    std::thread _thread;
};
