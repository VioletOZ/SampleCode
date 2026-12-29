#pragma once
#include <algorithm>
#include <array>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <string>
#include <string_view>

// WS 포트로 들어온 일반 HTTP 요청에 웹게임 파일(web_root 아래)을 돌려줄 때의 판정. 소켓 없는 순수 함수(단위 테스트 대상).
// 실제 서비스라면 정적 파일은 CDN·웹서버가 맡는다 — 데모 실행을 서버 하나로 끝내려고 둔 기능.
struct StaticFileTarget {
    unsigned              status = 404;   // 200 / 404 / 405
    std::string_view      content_type;   // status 200일 때만
    std::filesystem::path path;           // status 200일 때만(존재 여부·크기는 읽는 쪽이 확인)
};

constexpr size_t MAX_STATIC_FILE_SIZE = 4 * 1024 * 1024;

// GET/HEAD만. 경로는 '/'로 시작하고 영문·숫자·'_'·'-'·'.'·'/'만 허용('..'·'//'·역슬래시·'%' 인코딩·':' 거부 -> web_root 밖 접근 차단).
// "/" -> index.html, 쿼리(?...)는 무시, 확장자가 표에 없으면 404
inline StaticFileTarget ResolveStaticFile(std::string_view method, std::string_view target, const std::filesystem::path& root)
{
    if (method != "GET" && method != "HEAD") return { 405 };
    if (root.empty()) return {};
    target = target.substr(0, target.find('?'));
    if (target == "/") target = "/index.html";
    if (target.size() < 2 || target.front() != '/' || target.back() == '/') return {};
    if (target.find("..") != std::string_view::npos || target.find("//") != std::string_view::npos) return {};
    for (const char c : target) {
        const bool allowed = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') ||
                             c == '_' || c == '-' || c == '.' || c == '/';
        if (!allowed) return {};
    }

    static constexpr std::array<std::pair<std::string_view, std::string_view>, 9> MIME_TYPES{ {
        { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" },
        { ".css", "text/css; charset=utf-8" },   { ".json", "application/json" },
        { ".png", "image/png" },                 { ".ico", "image/x-icon" },
        { ".svg", "image/svg+xml" },           { ".ogg", "audio/ogg" },
        { ".mp3", "audio/mpeg" },
    } };
    const size_t dot = target.rfind('.');
    if (dot == std::string_view::npos || target.find('/', dot) != std::string_view::npos) return {};
    for (const auto& [extension, type] : MIME_TYPES) {
        if (target.substr(dot) == extension) return { 200, type, root / std::filesystem::path(target.substr(1)) };
    }
    return {};
}

// 링크(심볼릭·junction)를 풀어낸 실제 경로가 root 안인지
inline bool IsInsideRoot(const std::filesystem::path& path, const std::filesystem::path& root)
{
    std::error_code ec;
    const auto real_root = std::filesystem::canonical(root, ec);
    if (ec) return false;
    const auto real_path = std::filesystem::canonical(path, ec);
    if (ec) return false;
    const auto [root_end, unused] = std::mismatch(real_root.begin(), real_root.end(), real_path.begin(), real_path.end());
    return root_end == real_root.end();
}

// 판정 결과로 HTTP/1.1 응답 전체(헤더 + 본문)를 만든다. 파일이 없거나 root 밖(링크)이거나 상한을 넘으면 404. 연결은 응답 후 닫음.
// 파일은 I/O 스레드에서 동기로 읽음(데모용 작은 파일 전제 — 알려진 한계)
inline std::string BuildStaticResponse(const StaticFileTarget& target, const std::filesystem::path& root, bool head_only)
{
    std::string body;
    unsigned status = target.status;
    uintmax_t length = 0;
    if (status == 200) {
        std::error_code ec;
        length = std::filesystem::file_size(target.path, ec);
        std::ifstream file(target.path, std::ios::binary);
        if (ec || length > MAX_STATIC_FILE_SIZE || !file || !IsInsideRoot(target.path, root)) { status = 404; length = 0; }
        else if (!head_only) body.assign(std::istreambuf_iterator<char>(file), std::istreambuf_iterator<char>());
    }
    const char* reason = status == 200 ? "OK" : status == 405 ? "Method Not Allowed" : "Not Found";
    std::string response = "HTTP/1.1 " + std::to_string(status) + " " + reason + "\r\n";
    if (status == 200) response += "Content-Type: " + std::string(target.content_type) + "\r\n";
    if (status == 405) response += "Allow: GET, HEAD\r\n";
    response += "Content-Length: " + std::to_string(length) + "\r\n"   // HEAD도 실제 크기
                "Cache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
    return response + body;
}
