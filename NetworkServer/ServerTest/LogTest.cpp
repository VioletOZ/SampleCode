// 비동기 로거 (Common/Log.h)
#include <gtest/gtest.h>
#include <algorithm>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <vector>

#include "Common/Log.h"

namespace {

// 테스트용 출력 대상: 받은 줄을 메모리에 모음(로그 스레드에서 호출되므로 뮤텍스)
struct MemorySink {
    std::mutex mutex;
    std::vector<LogEntry> entries;

    Logger::Sink Make() {
        return [this](const std::vector<LogEntry>& batch) {
            std::lock_guard<std::mutex> lock(mutex);
            entries.insert(entries.end(), batch.begin(), batch.end());
        };
    }
};

// "[...] [LEVEL] message"에서 message 부분
std::string MessageOf(const std::string& line)
{
    const size_t pos = line.find("] ", line.find("] ") + 2);
    return pos == std::string::npos ? "" : line.substr(pos + 2);
}

}

TEST(Log, ParseLogLevel)
{
    LogLevel level = LogLevel::Info;
    EXPECT_TRUE(ParseLogLevel("debug", level));
    EXPECT_EQ(level, LogLevel::Debug);
    EXPECT_TRUE(ParseLogLevel("WARN", level));
    EXPECT_EQ(level, LogLevel::Warn);
    EXPECT_TRUE(ParseLogLevel("Error", level));
    EXPECT_EQ(level, LogLevel::Error);
    EXPECT_FALSE(ParseLogLevel("verbose", level));   // 잘못된 값이면 변경 없음
    EXPECT_EQ(level, LogLevel::Error);
}

TEST(Log, LevelFilter)
{
    EXPECT_TRUE(IsLogEnabled(LogLevel::Info, LogLevel::Info));
    EXPECT_TRUE(IsLogEnabled(LogLevel::Info, LogLevel::Error));
    EXPECT_FALSE(IsLogEnabled(LogLevel::Info, LogLevel::Debug));
    EXPECT_TRUE(IsLogEnabled(LogLevel::Debug, LogLevel::Debug));
    EXPECT_FALSE(IsLogEnabled(LogLevel::Error, LogLevel::Warn));
}

TEST(Log, FormatLine)
{
    const auto time = std::chrono::system_clock::time_point(std::chrono::milliseconds(7));  // 밀리초 7 → ".007"
    const std::string line = FormatLogLine(LogLevel::Warn, time, "hello");
    ASSERT_GE(line.size(), 34u);
    EXPECT_EQ(line.front(), '[');
    EXPECT_EQ(line.substr(20, 4), ".007");                  // [YYYY-MM-DD HH:MM:SS.mmm]
    EXPECT_EQ(line.substr(24), "] [WARN ] hello");
}

TEST(Log, DisabledLevelIsNotWritten)
{
    MemorySink sink;
    Logger logger(sink.Make());
    logger.SetLevel(LogLevel::Warn);
    EXPECT_FALSE(logger.IsEnabled(LogLevel::Info));
    EXPECT_TRUE(logger.IsEnabled(LogLevel::Error));
}

// 여러 스레드가 동시에 기록 → Stop 후 유실/중복 없이 전부, 각 줄이 온전히 기록됨
TEST(Log, ConcurrentWritesAreAllFlushedOnStop)
{
    constexpr int THREADS = 4;
    constexpr int PER_THREAD = 2000;
    MemorySink sink;
    Logger logger(sink.Make());
    logger.Start();

    std::vector<std::thread> threads;
    for (int t = 0; t < THREADS; ++t) {
        threads.emplace_back([&logger, t] {
            for (int i = 0; i < PER_THREAD; ++i) logger.Write(LogLevel::Info, std::to_string(t) + ":" + std::to_string(i));
        });
    }
    for (auto& th : threads) th.join();
    logger.Stop();

    ASSERT_EQ(sink.entries.size(), static_cast<size_t>(THREADS * PER_THREAD));
    std::set<std::string> messages;
    for (const auto& e : sink.entries) messages.insert(MessageOf(e.line));
    EXPECT_EQ(messages.size(), static_cast<size_t>(THREADS * PER_THREAD));   // 중복 없음
    EXPECT_TRUE(messages.count("3:1999"));
}

// 시작 전/종료 후에는 호출 스레드에서 바로 출력(유실 없음)
TEST(Log, WritesBeforeStartAndAfterStopGoDirectly)
{
    MemorySink sink;
    Logger logger(sink.Make());
    logger.Write(LogLevel::Error, "before start");
    EXPECT_EQ(sink.entries.size(), 1u);
    logger.Start();
    logger.Stop();
    logger.Write(LogLevel::Error, "after stop");
    ASSERT_EQ(sink.entries.size(), 2u);
    EXPECT_EQ(MessageOf(sink.entries[1].line), "after stop");
}

// 큐 상한 초과분은 버리고, 버린 수를 WARN 한 줄로 남김
TEST(Log, DropsLinesOverQueueLimitAndReportsCount)
{
    std::mutex gate;          // 출력 대상을 막아 두어 큐가 차게 만듦
    std::vector<LogEntry> written;
    std::unique_lock<std::mutex> hold(gate);
    Logger logger([&](const std::vector<LogEntry>& batch) {
        std::lock_guard<std::mutex> lock(gate);
        written.insert(written.end(), batch.begin(), batch.end());
    }, 10);
    logger.Start();

    logger.Write(LogLevel::Info, "first");                      // 로그 스레드가 꺼내 출력하다 gate에서 멈춤
    std::this_thread::sleep_for(std::chrono::milliseconds(50));
    for (int i = 0; i < 30; ++i) logger.Write(LogLevel::Info, "x" + std::to_string(i));
    hold.unlock();
    logger.Stop();

    size_t normal = 0;
    std::string drop_line;
    for (const auto& e : written) {
        if (e.level == LogLevel::Warn) drop_line = MessageOf(e.line);
        else ++normal;
    }
    ASSERT_FALSE(drop_line.empty());
    const size_t dropped = std::stoul(drop_line.substr(drop_line.find(", ") + 2));
    EXPECT_EQ(normal + dropped, 31u);   // first + x0..x29 = 기록 + 버림(유실 없이 모두 집계)
    EXPECT_GE(dropped, 20u);            // 상한 10 → 30줄 중 최소 20줄 버림
}

// ---- 날짜별 로그 파일 ----

TEST(LogFiles, DateOfLine)
{
    EXPECT_EQ(LogDateOf("[2026-11-18 12:34:56.789] [INFO ] hi"), "2026-11-18");
    EXPECT_EQ(LogDateOf("no date"), "");
    EXPECT_EQ(LogDateOf("[2026"), "");
}

TEST(LogFiles, DateMinusDaysCrossesMonthYearAndLeapDay)
{
    EXPECT_EQ(LogDateMinusDays("2026-11-18", 30), "2026-10-19");
    EXPECT_EQ(LogDateMinusDays("2026-03-01", 1), "2026-02-28");
    EXPECT_EQ(LogDateMinusDays("2024-03-01", 1), "2024-02-29");   // 윤년
    EXPECT_EQ(LogDateMinusDays("2026-01-05", 10), "2025-12-26");
    EXPECT_EQ(LogDateMinusDays("2026-13-01", 1), "");               // 없는 날짜
    EXPECT_EQ(LogDateMinusDays("abc", 1), "");
}

TEST(LogFiles, ExpiredOnlyForDatedLogNamesBeforeCutoff)
{
    EXPECT_TRUE(IsExpiredLogFile("server_2026-10-18.log", "2026-10-19"));
    EXPECT_TRUE(IsExpiredLogFile("error_2025-01-01.log", "2026-10-19"));
    EXPECT_FALSE(IsExpiredLogFile("server_2026-10-19.log", "2026-10-19"));   // 경계일은 보관
    EXPECT_FALSE(IsExpiredLogFile("server.log", "2026-10-19"));             // 예전 형식은 건드리지 않음
    EXPECT_FALSE(IsExpiredLogFile("server_0000-00-0x.log", "2026-10-19"));
    EXPECT_FALSE(IsExpiredLogFile("other_2020-01-01.log", "2026-10-19"));
    EXPECT_FALSE(IsExpiredLogFile("server_2020-01-01.txt", "2026-10-19"));
}

namespace {
// 테스트마다 비어 있는 임시 폴더(끝나면 삭제)
struct TempDir {
    std::filesystem::path path;
    explicit TempDir(const char* name)
        : path(std::filesystem::temp_directory_path() / name) {
        std::filesystem::remove_all(path);
        std::filesystem::create_directories(path);
    }
    ~TempDir() { std::error_code ec; std::filesystem::remove_all(path, ec); }
};

void Touch(const std::filesystem::path& file) { std::ofstream(file) << "x"; }

std::string ReadAll(const std::filesystem::path& file)
{
    std::ifstream in(file);
    return std::string(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>());
}
}

TEST(LogFiles, RemoveExpiredKeepsRecentAndOtherFiles)
{
    TempDir dir("ozserver_logtest_retention");
    for (const char* name : { "server_2026-10-18.log", "error_2026-01-01.log", "server_2026-10-19.log",
                              "server_2026-11-18.log", "server.log", "notes.txt" }) {
        Touch(dir.path / name);
    }
    RemoveExpiredLogFiles(dir.path, "2026-11-18", 30);   // 기준일 2026-10-19
    EXPECT_FALSE(std::filesystem::exists(dir.path / "server_2026-10-18.log"));
    EXPECT_FALSE(std::filesystem::exists(dir.path / "error_2026-01-01.log"));
    EXPECT_TRUE(std::filesystem::exists(dir.path / "server_2026-10-19.log"));
    EXPECT_TRUE(std::filesystem::exists(dir.path / "server_2026-11-18.log"));
    EXPECT_TRUE(std::filesystem::exists(dir.path / "server.log"));
    EXPECT_TRUE(std::filesystem::exists(dir.path / "notes.txt"));

    RemoveExpiredLogFiles(dir.path, "2030-01-01", 0);    // 0 = 삭제 안 함
    EXPECT_TRUE(std::filesystem::exists(dir.path / "server_2026-10-19.log"));
}

TEST(LogFiles, SinkSplitsByLineDateAndWritesWarnToErrorFile)
{
    TempDir dir("ozserver_logtest_sink");
    Touch(dir.path / "server_2000-01-01.log");           // 보관 기간(30일) 지난 파일 -> 첫 파일을 열 때 삭제
    Logger::Sink sink = MakeConsoleFileSink(dir.path, 30);
    sink({ { LogLevel::Info, "[2026-11-17 23:59:59.999] [INFO ] a" },
           { LogLevel::Warn, "[2026-11-17 23:59:59.999] [WARN ] b" },
           { LogLevel::Info, "[2026-11-18 00:00:00.000] [INFO ] c" } });   // 한 묶음 안에서 날짜 바뀜
    sink({ { LogLevel::Info, "[2026-11-18 00:00:01.000] [INFO ] d" } });

    EXPECT_EQ(ReadAll(dir.path / "server_2026-11-17.log"),
              "[2026-11-17 23:59:59.999] [INFO ] a\n[2026-11-17 23:59:59.999] [WARN ] b\n");
    EXPECT_EQ(ReadAll(dir.path / "error_2026-11-17.log"), "[2026-11-17 23:59:59.999] [WARN ] b\n");
    EXPECT_EQ(ReadAll(dir.path / "server_2026-11-18.log"),
              "[2026-11-18 00:00:00.000] [INFO ] c\n[2026-11-18 00:00:01.000] [INFO ] d\n");
    EXPECT_FALSE(std::filesystem::exists(dir.path / "error_2026-11-18.log"));   // Warn 없는 날은 error 파일 없음
    EXPECT_FALSE(std::filesystem::exists(dir.path / "server_2000-01-01.log"));
}
