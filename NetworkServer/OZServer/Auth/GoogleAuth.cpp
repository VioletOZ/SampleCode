#include "stdafx.h"
#include "Auth/GoogleAuth.h"
#include <cstring>
#include <ctime>
#include <Windows.h>
#include <bcrypt.h>
#include <winhttp.h>
#include <google/protobuf/struct.pb.h>
#include <google/protobuf/util/json_util.h>
#include "Common/Log.h"
#include "Auth/Crypto.h"

#pragma comment(lib, "bcrypt.lib")
#pragma comment(lib, "winhttp.lib")

using google::protobuf::Struct;

namespace {
constexpr int64_t CLOCK_SKEW_SECONDS = 60;
constexpr size_t  MAX_SUBJECT_LENGTH = 64;   // user_auth.subject
constexpr const wchar_t* KEYS_HOST = L"www.googleapis.com";
constexpr const wchar_t* KEYS_PATH = L"/oauth2/v3/certs";
constexpr size_t MAX_KEYS_RESPONSE = 64 * 1024;

std::optional<std::string> Base64UrlDecode(std::string_view text)
{
    std::string out;
    out.reserve(text.size() * 3 / 4);
    uint32_t bits = 0;
    int count = 0;
    for (char c : text) {
        int v = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52
              : c == '-' ? 62 : c == '_' ? 63 : c == '=' ? -2 : -1;
        if (v == -2) break;   // 패딩
        if (v < 0) return std::nullopt;
        bits = (bits << 6) | static_cast<uint32_t>(v);
        if ((count += 6) >= 8) out.push_back(static_cast<char>((bits >> (count -= 8)) & 0xFF));
    }
    return out;
}

std::optional<Struct> ParseJson(const std::string& json)
{
    Struct root;
    if (!google::protobuf::util::JsonStringToMessage(json, &root).ok()) return std::nullopt;
    return root;
}

std::string TextField(const Struct& object, const char* key)
{
    auto it = object.fields().find(key);
    return it != object.fields().end() && it->second.has_string_value() ? it->second.string_value() : std::string();
}

// RSA 공개키(n, e 큰 수, 빅엔디언) -> BCRYPT_RSAPUBLIC_BLOB
std::vector<unsigned char> MakeRsaBlob(std::string n, const std::string& e)
{
    n.erase(0, n.find_first_not_of('\0'));
    BCRYPT_RSAKEY_BLOB header{ BCRYPT_RSAPUBLIC_MAGIC, static_cast<ULONG>(n.size() * 8), static_cast<ULONG>(e.size()),
                               static_cast<ULONG>(n.size()), 0, 0 };
    std::vector<unsigned char> blob(sizeof(header));
    std::memcpy(blob.data(), &header, sizeof(header));
    blob.insert(blob.end(), e.begin(), e.end());
    blob.insert(blob.end(), n.begin(), n.end());
    return blob;
}

// 알고리즘 제공자는 한 번 열어 모든 스레드가 같이 씀(CNG 제공자 핸들은 여러 스레드에서 써도 됨)
BCRYPT_ALG_HANDLE Provider(const wchar_t* algorithm)
{
    BCRYPT_ALG_HANDLE handle = nullptr;
    return BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&handle, algorithm, nullptr, 0)) ? handle : nullptr;
}

bool VerifyRs256(const std::vector<unsigned char>& blob, std::string_view signed_part, const std::string& signature)
{
    static const BCRYPT_ALG_HANDLE rsa = Provider(BCRYPT_RSA_ALGORITHM);
    std::optional<std::string> digest = Sha256(signed_part);
    if (!rsa || !digest) return false;
    BCRYPT_KEY_HANDLE key = nullptr;
    if (!BCRYPT_SUCCESS(BCryptImportKeyPair(rsa, nullptr, BCRYPT_RSAPUBLIC_BLOB, &key, const_cast<PUCHAR>(blob.data()),
                                            static_cast<ULONG>(blob.size()), 0))) return false;
    BCRYPT_PKCS1_PADDING_INFO padding{ BCRYPT_SHA256_ALGORITHM };
    const NTSTATUS status = BCryptVerifySignature(key, &padding, reinterpret_cast<PUCHAR>(digest->data()), static_cast<ULONG>(digest->size()),
                                                  reinterpret_cast<PUCHAR>(const_cast<char*>(signature.data())),
                                                  static_cast<ULONG>(signature.size()), BCRYPT_PAD_PKCS1);
    BCryptDestroyKey(key);
    return BCRYPT_SUCCESS(status);
}

struct InternetHandle {
    HINTERNET handle;
    ~InternetHandle() { if (handle) WinHttpCloseHandle(handle); }
};

// HTTPS GET(인증서는 Windows가 확인). 200이 아니거나 실패하면 nullopt
std::optional<std::string> HttpsGet(const wchar_t* host, const wchar_t* path)
{
    InternetHandle session{ WinHttpOpen(L"OZServer", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0) };
    if (!session.handle) return std::nullopt;
    WinHttpSetTimeouts(session.handle, 5000, 5000, 5000, 5000);
    InternetHandle connection{ WinHttpConnect(session.handle, host, INTERNET_DEFAULT_HTTPS_PORT, 0) };
    if (!connection.handle) return std::nullopt;
    InternetHandle request{ WinHttpOpenRequest(connection.handle, L"GET", path, nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, WINHTTP_FLAG_SECURE) };
    if (!request.handle || !WinHttpSendRequest(request.handle, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) ||
        !WinHttpReceiveResponse(request.handle, nullptr)) return std::nullopt;
    DWORD status = 0, size = sizeof(status);
    if (!WinHttpQueryHeaders(request.handle, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX) ||
        status != 200) return std::nullopt;
    std::string body;
    char buffer[4096];
    DWORD read = 0;
    while (WinHttpReadData(request.handle, buffer, sizeof(buffer), &read) && read > 0) {
        body.append(buffer, read);
        if (body.size() > MAX_KEYS_RESPONSE) return std::nullopt;
    }
    return body;
}
}

std::optional<GoogleKeys> ParseGoogleKeys(const std::string& jwks_json)
{
    const std::optional<Struct> root = ParseJson(jwks_json);
    if (!root) return std::nullopt;
    auto list = root->fields().find("keys");
    if (list == root->fields().end() || !list->second.has_list_value()) return std::nullopt;
    GoogleKeys keys;
    for (const auto& value : list->second.list_value().values()) {
        if (!value.has_struct_value()) continue;
        const Struct& jwk = value.struct_value();
        if (TextField(jwk, "kty") != "RSA") continue;
        const std::string kid = TextField(jwk, "kid");
        const std::optional<std::string> n = Base64UrlDecode(TextField(jwk, "n")), e = Base64UrlDecode(TextField(jwk, "e"));
        if (kid.empty() || !n || !e || n->empty() || e->empty()) continue;
        keys.emplace(kid, MakeRsaBlob(*n, *e));
    }
    return keys;
}

GoogleTokenCheck CheckGoogleToken(const std::string& token, const GoogleKeys& keys, const std::string& client_id,
                                  int64_t now_seconds, std::string& subject)
{
    const size_t dot1 = token.find('.'), dot2 = dot1 == std::string::npos ? dot1 : token.find('.', dot1 + 1);
    if (dot2 == std::string::npos || token.find('.', dot2 + 1) != std::string::npos) return GoogleTokenCheck::Malformed;
    const std::string_view text(token);
    const std::optional<std::string> header_json = Base64UrlDecode(text.substr(0, dot1));
    const std::optional<std::string> payload_json = Base64UrlDecode(text.substr(dot1 + 1, dot2 - dot1 - 1));
    const std::optional<std::string> signature = Base64UrlDecode(text.substr(dot2 + 1));
    if (!header_json || !payload_json || !signature) return GoogleTokenCheck::Malformed;
    const std::optional<Struct> header = ParseJson(*header_json), payload = ParseJson(*payload_json);
    if (!header || !payload || TextField(*header, "alg") != "RS256") return GoogleTokenCheck::Malformed;

    auto key = keys.find(TextField(*header, "kid"));
    if (key == keys.end()) return GoogleTokenCheck::UnknownKey;
    if (!VerifyRs256(key->second, text.substr(0, dot2), *signature)) return GoogleTokenCheck::BadSignature;

    // 서명이 맞은 뒤에만 내용을 믿음
    if (TextField(*payload, "aud") != client_id) return GoogleTokenCheck::WrongAudience;
    const std::string issuer = TextField(*payload, "iss");
    if (issuer != "accounts.google.com" && issuer != "https://accounts.google.com") return GoogleTokenCheck::WrongIssuer;
    auto exp = payload->fields().find("exp");
    if (exp == payload->fields().end() || !exp->second.has_number_value()) return GoogleTokenCheck::Malformed;
    if (static_cast<int64_t>(exp->second.number_value()) + CLOCK_SKEW_SECONDS < now_seconds) return GoogleTokenCheck::Expired;
    subject = TextField(*payload, "sub");
    if (subject.empty() || subject.size() > MAX_SUBJECT_LENGTH) return GoogleTokenCheck::Malformed;
    return GoogleTokenCheck::Ok;
}

const char* GoogleTokenCheckName(GoogleTokenCheck check)
{
    switch (check) {
    case GoogleTokenCheck::Ok:            return "ok";
    case GoogleTokenCheck::Malformed:     return "malformed";
    case GoogleTokenCheck::UnknownKey:    return "unknown key";
    case GoogleTokenCheck::BadSignature:  return "bad signature";
    case GoogleTokenCheck::WrongAudience: return "wrong audience";
    case GoogleTokenCheck::WrongIssuer:   return "wrong issuer";
    case GoogleTokenCheck::Expired:       return "expired";
    }
    return "?";
}

void GoogleAuth::Start()
{
    if (!Enabled() || _thread.joinable()) return;
    _thread = std::thread([this] { Run(); });
}

void GoogleAuth::Stop()
{
    {
        std::lock_guard lock(_mutex);
        _stop = true;
    }
    _wake.notify_all();
    if (_thread.joinable()) _thread.join();
}

std::optional<std::string> GoogleAuth::Verify(const std::string& token)
{
    std::shared_ptr<const GoogleKeys> keys;
    {
        std::lock_guard lock(_mutex);
        keys = _keys;
    }
    std::string subject;
    const GoogleTokenCheck check = keys ? CheckGoogleToken(token, *keys, _client_id, std::time(nullptr), subject) : GoogleTokenCheck::UnknownKey;
    if (check == GoogleTokenCheck::Ok) return subject;
    if (check == GoogleTokenCheck::UnknownKey) {   // 구글이 키를 바꿨을 수 있음
        {
            std::lock_guard lock(_mutex);
            _refresh = true;
        }
        _wake.notify_all();
    }
    LogDebug("GoogleAuth: token rejected (", GoogleTokenCheckName(check), ")");
    return std::nullopt;
}

bool GoogleAuth::Fetch()
{
    const std::optional<std::string> body = HttpsGet(KEYS_HOST, KEYS_PATH);
    std::optional<GoogleKeys> keys = body ? ParseGoogleKeys(*body) : std::nullopt;
    if (!keys || keys->empty()) return false;
    const size_t count = keys->size();
    {
        std::lock_guard lock(_mutex);
        _keys = std::make_shared<const GoogleKeys>(std::move(*keys));
    }
    LogDebug("GoogleAuth: loaded ", count, " keys");
    return true;
}

void GoogleAuth::Run()
{
    std::optional<bool> last;
    for (;;) {
        const bool ok = Fetch();
        const auto fetched_at = std::chrono::steady_clock::now();
        if (last != ok) {   // 상태가 바뀔 때만 기록(첫 결과·실패·회복)
            if (ok) LogInfo("GoogleAuth: signing keys loaded");
            else LogError("GoogleAuth: cannot load Google signing keys (Google sign-in fails until loaded)");
            last = ok;
        }
        std::unique_lock lock(_mutex);
        // 다음 받기: 성공이면 6시간 뒤 또는 모르는 kid 요청 때(최소 1분 뒤), 실패면 1분 뒤
        _wake.wait_for(lock, ok ? REFRESH_INTERVAL : RETRY_INTERVAL, [this] { return _stop || _refresh; });
        if (_stop) return;
        if (_refresh && _wake.wait_until(lock, fetched_at + RETRY_INTERVAL, [this] { return _stop; })) return;   // 마지막으로 받은 지 1분이 지나면 바로
        _refresh = false;
    }
}
