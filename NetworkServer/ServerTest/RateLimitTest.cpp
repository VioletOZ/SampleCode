// 레이트리밋 부품 (Common/TokenBucket.h, Common/KeyedRateLimiter.h, Network/ConnectionLimiter.h)
#include <gtest/gtest.h>
#include <chrono>
#include "Common/TokenBucket.h"
#include "Common/KeyedRateLimiter.h"
#include "Network/ConnectionLimiter.h"

using namespace std::chrono_literals;
using Clock = TokenBucket::Clock;

// ---- TokenBucket ----

TEST(TokenBucket, AllowsBurstThenRejects)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 3, 1 }, t0);
    for (int i = 0; i < 3; ++i) EXPECT_TRUE(bucket.TryTake(t0));
    EXPECT_FALSE(bucket.TryTake(t0));   // 버스트 소진
}

// 양 지정 꺼내기(방 게임 이동 거리): 모자라면 꺼내지 않음 -> 거부된 요청은 예산을 쓰지 않는다
TEST(TokenBucket, TakesAmountOnlyWhenEnough)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 5, 10 }, t0);
    EXPECT_TRUE(bucket.TryTake(t0, 3.0));
    EXPECT_FALSE(bucket.TryTake(t0, 2.5));        // 남은 2
    EXPECT_TRUE(bucket.TryTake(t0, 2.0));         // 거부된 2.5는 빠지지 않았음
    EXPECT_TRUE(bucket.TryTake(t0 + 100ms, 1.0)); // 0.1초에 1 회복
    EXPECT_FALSE(bucket.TryTake(t0 + 100ms, 0.5));
}

TEST(TokenBucket, RefillsAtRate)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 2, 10 }, t0);   // 초당 10개 = 100ms에 1개
    EXPECT_TRUE(bucket.TryTake(t0));
    EXPECT_TRUE(bucket.TryTake(t0));
    EXPECT_FALSE(bucket.TryTake(t0 + 50ms));      // 0.5개
    EXPECT_TRUE(bucket.TryTake(t0 + 100ms));      // 1개 회복
    EXPECT_FALSE(bucket.TryTake(t0 + 100ms));
}

TEST(TokenBucket, RefillIsCappedAtBurst)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 2, 10 }, t0);
    EXPECT_TRUE(bucket.TryTake(t0));
    const auto later = t0 + 1h;                   // 오래 지나도 burst까지만 참
    EXPECT_TRUE(bucket.IsFull(later));
    EXPECT_TRUE(bucket.TryTake(later));
    EXPECT_TRUE(bucket.TryTake(later));
    EXPECT_FALSE(bucket.TryTake(later));
}

TEST(TokenBucket, TimeGoingBackwardsDoesNotRefill)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 1, 1 }, t0);
    EXPECT_TRUE(bucket.TryTake(t0));
    EXPECT_FALSE(bucket.TryTake(t0 - 10s));
    EXPECT_FALSE(bucket.HasToken(t0));
}

TEST(TokenBucket, DisabledLimitAlwaysAllows)
{
    const auto t0 = Clock::now();
    TokenBucket bucket(RateLimit{ 0, 0 }, t0);
    for (int i = 0; i < 1000; ++i) EXPECT_TRUE(bucket.TryTake(t0));
}

// ---- KeyedRateLimiter ----

TEST(KeyedRateLimiter, KeysAreIndependent)
{
    const auto t0 = Clock::now();
    KeyedRateLimiter limiter(RateLimit{ 1, 1 });
    EXPECT_TRUE(limiter.TryTake("a", t0));
    EXPECT_FALSE(limiter.TryTake("a", t0));
    EXPECT_TRUE(limiter.TryTake("b", t0));        // 다른 키는 영향 없음
}

TEST(KeyedRateLimiter, HasTokenDoesNotCreateEntry)
{
    const auto t0 = Clock::now();
    KeyedRateLimiter limiter(RateLimit{ 1, 1 });
    EXPECT_TRUE(limiter.HasToken("new", t0));
    EXPECT_EQ(limiter.Size(), 0u);
    limiter.TryTake("new", t0);
    EXPECT_FALSE(limiter.HasToken("new", t0));
}

TEST(KeyedRateLimiter, PruneRemovesOnlyRefilledKeys)
{
    const auto t0 = Clock::now();
    KeyedRateLimiter limiter(RateLimit{ 2, 1 });  // 2초면 가득 참
    limiter.TryTake("old", t0);
    limiter.TryTake("recent", t0 + 2s);
    EXPECT_EQ(limiter.Size(), 2u);

    limiter.Prune(t0 + 2500ms);                   // old는 가득 참, recent는 아직
    EXPECT_EQ(limiter.Size(), 1u);
    limiter.Prune(t0 + 10s);
    EXPECT_EQ(limiter.Size(), 0u);
}

// ---- ConnectionLimiter ----

namespace {
const ClientAddress REMOTE_A{ "10.0.0.1", false };
const ClientAddress REMOTE_B{ "10.0.0.2", false };
const ClientAddress LOOPBACK{ "127.0.0.1", true };
}

TEST(ConnectionLimiter, EnforcesPerIpLimit)
{
    ConnectionLimiter limiter(100, 2);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::IpLimit);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_B), AcquireResult::Ok);     // 다른 IP는 별도
    EXPECT_EQ(limiter.GetSessionCount(), 3u);
}

TEST(ConnectionLimiter, EnforcesServerLimit)
{
    ConnectionLimiter limiter(2, 0);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
    EXPECT_EQ(limiter.TryAcquire(LOOPBACK), AcquireResult::Ok);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_B), AcquireResult::ServerFull);
    EXPECT_EQ(limiter.TryAcquire(LOOPBACK), AcquireResult::ServerFull);   // 루프백도 서버 전체 상한은 적용
}

TEST(ConnectionLimiter, LoopbackIsExemptFromPerIpLimit)
{
    ConnectionLimiter limiter(100, 1);
    for (int i = 0; i < 10; ++i) EXPECT_EQ(limiter.TryAcquire(LOOPBACK), AcquireResult::Ok);
    EXPECT_EQ(limiter.GetTrackedIpCount(), 0u);
}

TEST(ConnectionLimiter, ZeroPerIpLimitDisablesIpCheck)
{
    ConnectionLimiter limiter(100, 0);
    for (int i = 0; i < 10; ++i) EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
    EXPECT_EQ(limiter.GetTrackedIpCount(), 0u);
}

TEST(ConnectionLimiter, ReleaseFreesSlotAndRemovesEmptyIp)
{
    ConnectionLimiter limiter(100, 1);
    ASSERT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::IpLimit);
    limiter.Release(REMOTE_A);
    EXPECT_EQ(limiter.GetSessionCount(), 0u);
    EXPECT_EQ(limiter.GetTrackedIpCount(), 0u);     // 0이 된 IP 항목 삭제
    EXPECT_EQ(limiter.TryAcquire(REMOTE_A), AcquireResult::Ok);
}

TEST(ConnectionLimiter, TakeCountersResets)
{
    ConnectionLimiter limiter(1, 0);
    limiter.CountRejected();
    limiter.CountPacketDropped();
    limiter.CountPacketDropped();
    limiter.CountRateDisconnected();
    const ConnectionLimitCounters first = limiter.TakeCounters();
    EXPECT_EQ(first.rejected, 1u);
    EXPECT_EQ(first.packet_dropped, 2u);
    EXPECT_EQ(first.rate_disconnected, 1u);
    const ConnectionLimitCounters second = limiter.TakeCounters();
    EXPECT_EQ(second.rejected + second.packet_dropped + second.rate_disconnected, 0u);
}
