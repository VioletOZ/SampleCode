// 웹게임 파일 제공 경로 판정 (Network/StaticFiles.h)
#include <gtest/gtest.h>
#include <fstream>
#include "Network/StaticFiles.h"

namespace {
const std::filesystem::path ROOT = "web";
}

TEST(StaticFiles, ServesKnownFilesUnderRoot)
{
    const StaticFileTarget index = ResolveStaticFile("GET", "/", ROOT);
    EXPECT_EQ(index.status, 200u);
    EXPECT_EQ(index.path, ROOT / "index.html");
    EXPECT_EQ(index.content_type, "text/html; charset=utf-8");

    const StaticFileTarget script = ResolveStaticFile("HEAD", "/js/game.js?v=2", ROOT);   // 쿼리 무시
    EXPECT_EQ(script.status, 200u);
    EXPECT_EQ(script.path, ROOT / "js/game.js");
    EXPECT_EQ(script.content_type, "text/javascript; charset=utf-8");
}

TEST(StaticFiles, RejectsMethodsTraversalAndUnknownTypes)
{
    EXPECT_EQ(ResolveStaticFile("POST", "/index.html", ROOT).status, 405u);
    for (const char* bad : { "/../server.conf", "/js/../../x.js", "/%2e%2e/a.js", "/js\\a.js", "//etc/a.js",
                             "/C:/a.js", "index.html", "/js/", "/server.conf", "/a.exe", "/noext", "/a.js/x" }) {
        EXPECT_EQ(ResolveStaticFile("GET", bad, ROOT).status, 404u) << bad;
    }
    EXPECT_EQ(ResolveStaticFile("GET", "/index.html", {}).status, 404u);   // web_root 비면 제공 안 함
}

TEST(StaticFiles, ResponseHasRealLengthAndStaysInsideRoot)
{
    const auto dir = std::filesystem::temp_directory_path() / "oz_static_test";
    std::filesystem::create_directories(dir / "web");
    { std::ofstream(dir / "web" / "a.js", std::ios::binary) << "abcde"; }
    { std::ofstream(dir / "secret.js", std::ios::binary) << "x"; }

    const StaticFileTarget ok = ResolveStaticFile("GET", "/a.js", dir / "web");
    const std::string get = BuildStaticResponse(ok, dir / "web", false);
    EXPECT_EQ(get.rfind("HTTP/1.1 200 OK\r\n", 0), 0u);
    EXPECT_NE(get.find("Content-Length: 5\r\n"), std::string::npos);
    EXPECT_EQ(get.substr(get.size() - 5), "abcde");

    const std::string head = BuildStaticResponse(ok, dir / "web", true);   // HEAD: 본문 없이 실제 크기
    EXPECT_NE(head.find("Content-Length: 5\r\n"), std::string::npos);
    EXPECT_EQ(head.substr(head.size() - 4), "\r\n\r\n");

    StaticFileTarget outside = ok;   // 링크를 따라 root 밖으로 나간 경우와 같은 결과
    outside.path = dir / "secret.js";
    EXPECT_EQ(BuildStaticResponse(outside, dir / "web", false).rfind("HTTP/1.1 404", 0), 0u);
    EXPECT_EQ(BuildStaticResponse(ResolveStaticFile("GET", "/missing.js", dir / "web"), dir / "web", false).rfind("HTTP/1.1 404", 0), 0u);

    std::filesystem::remove_all(dir);
}
