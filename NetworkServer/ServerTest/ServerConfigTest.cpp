// 서버 설정 파일 파싱 (Common/ServerConfig.h)
#include <gtest/gtest.h>
#include <sstream>
#include <string>
#include "Common/ServerConfig.h"

namespace {
// text를 파싱. 실패 이유는 error로
bool Parse(const std::string& text, ServerConfig& config, std::string& error)
{
    std::istringstream in(text);
    return ParseServerConfig(in, config, error);
}
}

TEST(ServerConfig, DefaultsWhenEmpty)
{
    ServerConfig config;
    std::string error;
    ASSERT_TRUE(Parse("", config, error));
    EXPECT_EQ(config.port, 12345);
    EXPECT_EQ(config.ws_port, 0);              // WebSocket 포트는 기본으로 열지 않음
    EXPECT_EQ(config.io_threads, 4u);
    EXPECT_EQ(config.log_level, LogLevel::Info);
    EXPECT_EQ(config.log_retention_days, 30u);
    EXPECT_EQ(config.db.host, "127.0.0.1");
    EXPECT_EQ(config.db.port, 33060u);
    EXPECT_EQ(config.db.database, "account");
    EXPECT_EQ(config.db.worker_count, 8u);
    EXPECT_TRUE(config.db.user.empty());        // 계정은 코드에 기본값 없음
    EXPECT_TRUE(config.db.password.empty());
    EXPECT_EQ(config.redis.host, "127.0.0.1");
    EXPECT_EQ(config.redis.port, 6379u);
    EXPECT_EQ(config.redis.db, 0u);
    EXPECT_TRUE(config.redis.password.empty());
    EXPECT_EQ(config.user_cache_ttl_seconds, 86400u);
}

TEST(ServerConfig, ParsesRedisKeys)
{
    ServerConfig config;
    std::string error;
    const std::string text =
        "redis.host = 10.0.0.7\n"
        "redis.port = 6380\n"
        "redis.password =\n"                       // 빈 비밀번호 = 인증 안 함
        "redis.db = 15\n"
        "user_cache_ttl_seconds = 60\n";
    ASSERT_TRUE(Parse(text, config, error)) << error;
    EXPECT_EQ(config.redis.host, "10.0.0.7");
    EXPECT_EQ(config.redis.port, 6380u);
    EXPECT_TRUE(config.redis.password.empty());
    EXPECT_EQ(config.redis.db, 15u);
    EXPECT_EQ(config.user_cache_ttl_seconds, 60u);
}

TEST(ServerConfig, ParsesAllKeysWithBomCrlfSpacesAndComments)
{
    ServerConfig config;
    std::string error;
    const std::string text =
        "\xEF\xBB\xBF# comment\r\n"
        "\r\n"
        "port=23456\r\n"
        "  io_threads\t=  2  \r\n"
        "log_level = DEBUG\r\n"
        "   # indented comment\r\n"
        "db.host = 10.0.0.5\r\n"
        "db.port = 33061\r\n"
        "db.user = tester\r\n"
        "db.password = p@ss word\r\n"
        "db.database = game\r\n"
        "db.workers = 3";                         // 마지막 줄 줄바꿈 없음
    ASSERT_TRUE(Parse(text, config, error)) << error;
    EXPECT_EQ(config.port, 23456);
    EXPECT_EQ(config.io_threads, 2u);
    EXPECT_EQ(config.log_level, LogLevel::Debug);
    EXPECT_EQ(config.db.host, "10.0.0.5");
    EXPECT_EQ(config.db.port, 33061u);
    EXPECT_EQ(config.db.user, "tester");
    EXPECT_EQ(config.db.password, "p@ss word");   // 값 안 공백 유지
    EXPECT_EQ(config.db.database, "game");
    EXPECT_EQ(config.db.worker_count, 3u);
}

TEST(ServerConfig, ValueKeepsHashAndEqualsAndAllowsEmptyPassword)
{
    ServerConfig config;
    std::string error;
    ASSERT_TRUE(Parse("db.password = a#b=c\n", config, error)) << error;
    EXPECT_EQ(config.db.password, "a#b=c");      // 줄 중간 '#'은 주석이 아님, 첫 '='만 구분자
    ServerConfig empty;
    ASSERT_TRUE(Parse("db.password =\n", empty, error)) << error;
    EXPECT_TRUE(empty.db.password.empty());
}

TEST(ServerConfig, WebSocketPortMustDifferFromPort)
{
    ServerConfig config;
    std::string error;
    ASSERT_TRUE(Parse("port = 12345\nws_port = 12346\n", config, error)) << error;
    EXPECT_EQ(config.ws_port, 12346);

    ServerConfig same;
    EXPECT_FALSE(Parse("port = 12345\nws_port = 12345\n", same, error));
    EXPECT_NE(error.find("ws_port"), std::string::npos);

    ServerConfig off;
    EXPECT_TRUE(Parse("ws_port = 0\n", off, error)) << error;   // 0 = 끔
}

TEST(ServerConfig, RejectsUnknownKeyWithLineNumber)
{
    ServerConfig config;
    std::string error;
    EXPECT_FALSE(Parse("port = 1\n\nprot = 2\n", config, error));
    EXPECT_NE(error.find("line 3"), std::string::npos);
    EXPECT_NE(error.find("prot"), std::string::npos);
}

TEST(ServerConfig, RejectsDuplicateKeyAndMissingEquals)
{
    ServerConfig config;
    std::string error;
    EXPECT_FALSE(Parse("port = 1\nport = 2\n", config, error));
    EXPECT_NE(error.find("duplicate"), std::string::npos);
    EXPECT_FALSE(Parse("port 12345\n", config, error));
    EXPECT_NE(error.find("line 1"), std::string::npos);
    EXPECT_FALSE(Parse("= 5\n", config, error));          // 빈 키
}

TEST(ServerConfig, RejectsOutOfRangeOrNonNumericValues)
{
    for (const char* text : { "port = 0", "port = 65536", "port = 12a", "port = -1", "port =",
                              "db.port = 70000", "io_threads = 0", "io_threads = 257", "db.workers = 0",
                              "log_retention_days = 3651", "log_retention_days = -1",
                              "redis.port = 0", "redis.db = 16", "user_cache_ttl_seconds = 59",
                              "user_cache_ttl_seconds = 2592001", "reconnect_grace_seconds = 60" }) {
        ServerConfig config;
        std::string error;
        EXPECT_FALSE(Parse(text, config, error)) << text;
    }
    ServerConfig config;
    std::string error;
    EXPECT_TRUE(Parse("port = 65535\nio_threads = 256\n", config, error)) << error;   // 경계값 허용
    EXPECT_EQ(config.port, 65535);
    EXPECT_TRUE(Parse("log_retention_days = 0\n", config, error)) << error;          // 0 = 삭제 안 함
    EXPECT_EQ(config.log_retention_days, 0u);
}

TEST(ServerConfig, RejectsInvalidLogLevelAndEmptyRequiredText)
{
    ServerConfig config;
    std::string error;
    EXPECT_FALSE(Parse("log_level = verbose\n", config, error));
    EXPECT_FALSE(Parse("db.host =\n", config, error));
    EXPECT_FALSE(Parse("db.user =\n", config, error));
    EXPECT_FALSE(Parse("db.database =\n", config, error));
    EXPECT_FALSE(Parse("redis.host =\n", config, error));
}
