// 로비 채널 배정 (Lobby/ChannelAllocator.h)
#include <gtest/gtest.h>
#include "Lobby/ChannelAllocator.h"

TEST(ChannelAllocator, FillsChannelsInOrder)
{
    ChannelAllocator allocator(2);
    EXPECT_EQ(allocator.Assign(), 1u);
    EXPECT_EQ(allocator.Assign(), 1u);
    EXPECT_EQ(allocator.Assign(), 2u);   // 1번 정원 도달 → 새 채널
    EXPECT_EQ(allocator.GetChannelCount(), 2u);
    EXPECT_EQ(allocator.GetMemberCount(1), 2u);
    EXPECT_EQ(allocator.GetMemberCount(2), 1u);
}

TEST(ChannelAllocator, ReusesFreedSlotInLowerChannelFirst)
{
    ChannelAllocator allocator(2);
    allocator.Assign();   // 1
    allocator.Assign();   // 1
    allocator.Assign();   // 2
    allocator.Release(1);
    EXPECT_EQ(allocator.Assign(), 1u);   // 앞 채널의 빈 자리부터
}

TEST(ChannelAllocator, TrailingEmptyChannelsAreRemoved)
{
    ChannelAllocator allocator(1);
    allocator.Assign();   // 1
    allocator.Assign();   // 2
    allocator.Assign();   // 3
    allocator.Release(2);
    EXPECT_EQ(allocator.GetChannelCount(), 3u);   // 중간의 빈 채널은 유지
    allocator.Release(3);
    EXPECT_EQ(allocator.GetChannelCount(), 1u);   // 맨 뒤 빈 채널(3, 2) 삭제
    EXPECT_EQ(allocator.Assign(), 2u);
}

TEST(ChannelAllocator, InvalidReleaseIsIgnored)
{
    ChannelAllocator allocator(2);
    allocator.Assign();
    allocator.Release(0);
    allocator.Release(5);
    EXPECT_EQ(allocator.GetMemberCount(1), 1u);
    allocator.Release(1);
    allocator.Release(1);   // 두 번째 반환은 무시
    EXPECT_EQ(allocator.GetChannelCount(), 0u);
    EXPECT_EQ(allocator.GetMemberCount(1), 0u);
}

TEST(ChannelAllocator, ZeroCapacityIsTreatedAsOne)
{
    ChannelAllocator allocator(0);
    EXPECT_EQ(allocator.Assign(), 1u);
    EXPECT_EQ(allocator.Assign(), 2u);
}

TEST(ChannelAllocator, TryAssignOnlyToExistingChannelWithRoom)
{
    ChannelAllocator allocator(2);
    allocator.Assign();   // 1
    allocator.Assign();   // 1 (가득 참)
    allocator.Assign();   // 2
    EXPECT_EQ(allocator.TryAssign(0), ChannelAssignResult::NotFound);
    EXPECT_EQ(allocator.TryAssign(3), ChannelAssignResult::NotFound);   // 새 채널은 만들지 않음
    EXPECT_EQ(allocator.TryAssign(1), ChannelAssignResult::Full);
    EXPECT_EQ(allocator.TryAssign(2), ChannelAssignResult::Ok);
    EXPECT_EQ(allocator.GetMemberCount(2), 2u);
    EXPECT_EQ(allocator.TryAssign(2), ChannelAssignResult::Full);
    EXPECT_EQ(allocator.GetChannelCount(), 2u);
}

// 채널 이동 순서(대상 TryAssign 먼저 → 이전 채널 Release): 맨 뒤 채널에서 앞 채널로 옮겨도 대상 번호 유지
TEST(ChannelAllocator, MoveFromLastChannelKeepsTarget)
{
    ChannelAllocator allocator(1);
    allocator.Assign();   // 1
    allocator.Assign();   // 2
    allocator.Release(1); // 1번 비었지만 중간이라 유지
    ASSERT_EQ(allocator.TryAssign(1), ChannelAssignResult::Ok);
    allocator.Release(2); // 맨 뒤 2번이 비어 삭제
    EXPECT_EQ(allocator.GetChannelCount(), 1u);
    EXPECT_EQ(allocator.GetMemberCount(1), 1u);
}
