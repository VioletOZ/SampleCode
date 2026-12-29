// GameLoop 틱 지표 (Common/TickStats.h)
#include <gtest/gtest.h>
#include "Common/TickStats.h"

using std::chrono::microseconds;

TEST(TickStats, SummarizesAverageMaxAndOverruns)
{
    TickStats stats(microseconds(50000));  // 예산 50ms
    stats.Record(microseconds(1000), 3);
    stats.Record(microseconds(3000), 10);
    stats.Record(microseconds(50000), 1);  // 예산과 같으면 초과로 셈

    const TickSummary s = stats.TakeSummary();
    EXPECT_EQ(s.ticks, 3u);
    EXPECT_DOUBLE_EQ(s.avg_ms, 18.0);
    EXPECT_DOUBLE_EQ(s.max_ms, 50.0);
    EXPECT_EQ(s.overruns, 1u);
    EXPECT_EQ(s.messages, 14u);
    EXPECT_EQ(s.max_messages, 10u);
}

TEST(TickStats, TakeSummaryResetsForNextInterval)
{
    TickStats stats(microseconds(50000));
    stats.Record(microseconds(60000), 5);
    stats.TakeSummary();

    const TickSummary s = stats.TakeSummary();
    EXPECT_EQ(s.ticks, 0u);
    EXPECT_DOUBLE_EQ(s.avg_ms, 0.0);
    EXPECT_DOUBLE_EQ(s.max_ms, 0.0);
    EXPECT_EQ(s.overruns, 0u);
    EXPECT_EQ(s.messages, 0u);

    // 초기화 후에도 같은 예산으로 판정
    stats.Record(microseconds(50000), 0);
    EXPECT_EQ(stats.TakeSummary().overruns, 1u);
}

// ---- NextTickTime: 밀린 틱 몰아서 실행 방지 ----

namespace {
using std::chrono::milliseconds;
constexpr auto TICK = milliseconds(50);
constexpr auto MAX_LAG = milliseconds(250);
}

TEST(NextTickTime, OnTimeAdvancesByOneTick)
{
    const auto t0 = std::chrono::steady_clock::now();
    const TickSchedule s = NextTickTime(t0, t0 + milliseconds(10), TICK, MAX_LAG);
    EXPECT_EQ(s.next, t0 + TICK);
    EXPECT_EQ(s.skipped, 0u);
}

TEST(NextTickTime, SmallLagIsCaughtUp)
{
    const auto t0 = std::chrono::steady_clock::now();
    // 다음 예정 시각(t0+50)보다 정확히 한도(250ms)만큼 늦음 → 예정대로(따라잡기)
    const TickSchedule s = NextTickTime(t0, t0 + TICK + MAX_LAG, TICK, MAX_LAG);
    EXPECT_EQ(s.next, t0 + TICK);
    EXPECT_EQ(s.skipped, 0u);
}

TEST(NextTickTime, LagBeyondLimitResetsToNow)
{
    const auto t0 = std::chrono::steady_clock::now();
    const auto now = t0 + TICK + MAX_LAG + milliseconds(1);
    const TickSchedule s = NextTickTime(t0, now, TICK, MAX_LAG);
    EXPECT_EQ(s.next, now);          // 몰아서 실행하지 않고 지금 바로 다음 틱
    EXPECT_EQ(s.skipped, 5u);        // 251ms / 50ms
}

TEST(NextTickTime, LongStallSkipsManyTicks)
{
    const auto t0 = std::chrono::steady_clock::now();
    const auto now = t0 + TICK + std::chrono::seconds(5);
    const TickSchedule s = NextTickTime(t0, now, TICK, MAX_LAG);
    EXPECT_EQ(s.next, now);
    EXPECT_EQ(s.skipped, 100u);
}

TEST(TickStats, SkippedTicksAreSummarizedAndReset)
{
    TickStats stats(microseconds(50000));
    stats.RecordSkipped(3);
    stats.RecordSkipped(4);
    EXPECT_EQ(stats.TakeSummary().skipped, 7u);
    EXPECT_EQ(stats.TakeSummary().skipped, 0u);
}
