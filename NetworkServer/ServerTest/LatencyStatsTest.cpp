// 부하 테스트 도구의 지연 시간 백분위 계산 (LoadTest/LatencyStats.h)
#include <gtest/gtest.h>
#include "LatencyStats.h"

TEST(LatencyStats, EmptyHasZeroSummary)
{
    LatencyStats stats;
    const LatencySummary s = stats.Summarize();
    EXPECT_EQ(s.count, 0u);
    EXPECT_DOUBLE_EQ(s.p99_ms, 0.0);
}

TEST(LatencyStats, NearestRankPercentiles)
{
    // 1ms ~ 100ms 100개를 역순으로 넣음 → 정렬 후 nearest-rank: p50=50, p95=95, p99=99, max=100
    LatencyStats stats;
    for (uint32_t ms = 100; ms >= 1; --ms) stats.Add(ms * 1000);

    const LatencySummary s = stats.Summarize();
    EXPECT_EQ(s.count, 100u);
    EXPECT_DOUBLE_EQ(s.p50_ms, 50.0);
    EXPECT_DOUBLE_EQ(s.p95_ms, 95.0);
    EXPECT_DOUBLE_EQ(s.p99_ms, 99.0);
    EXPECT_DOUBLE_EQ(s.max_ms, 100.0);
}

TEST(LatencyStats, SingleSampleIsEveryPercentile)
{
    LatencyStats stats;
    stats.Add(2500);
    const LatencySummary s = stats.Summarize();
    EXPECT_DOUBLE_EQ(s.p50_ms, 2.5);
    EXPECT_DOUBLE_EQ(s.p99_ms, 2.5);
    EXPECT_DOUBLE_EQ(s.max_ms, 2.5);
}

TEST(LatencyStats, MergeMovesAllSamples)
{
    LatencyStats a;
    LatencyStats b;
    a.Add(1000);
    b.Add(3000);
    b.Add(2000);

    a.Merge(std::move(b));
    EXPECT_EQ(a.Count(), 3u);
    EXPECT_EQ(b.Count(), 0u);
    EXPECT_DOUBLE_EQ(a.Summarize().max_ms, 3.0);
}
