// 단계적 종료 판정(ShouldFinishShutdown): 10초 대기 + 처리 중 작업 없음, 60초 상한
#include <gtest/gtest.h>
#include "Common/ShutdownPolicy.h"

using namespace std::chrono_literals;

TEST(ShutdownPolicy, WaitsGraceEvenWhenIdle)
{
    EXPECT_FALSE(ShouldFinishShutdown(0s, false));
    EXPECT_FALSE(ShouldFinishShutdown(SHUTDOWN_GRACE - 1ms, false));
    EXPECT_TRUE(ShouldFinishShutdown(SHUTDOWN_GRACE, false));
}

TEST(ShutdownPolicy, WaitsForPendingWorkUntilMaxWait)
{
    EXPECT_FALSE(ShouldFinishShutdown(SHUTDOWN_GRACE, true));
    EXPECT_FALSE(ShouldFinishShutdown(SHUTDOWN_MAX_WAIT - 1ms, true));
    EXPECT_TRUE(ShouldFinishShutdown(SHUTDOWN_MAX_WAIT, true));   // 상한: 작업이 남아도 종료
    EXPECT_TRUE(SHUTDOWN_GRACE < SHUTDOWN_MAX_WAIT);
}
