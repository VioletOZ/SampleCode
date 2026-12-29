// 웹게임 방의 방장·준비·시작 규칙 (Room/WebMatch.h)
#include <gtest/gtest.h>
#include "Room/WebMatch.h"

TEST(WebMatch, HostAloneStartsImmediately)
{
    WebMatch match;
    EXPECT_EQ(match.GetHostId(), 0u);
    match.AddPlayer(1);
    EXPECT_EQ(match.GetHostId(), 1u);
    EXPECT_EQ(match.Start(1), protobuf::OK);
    EXPECT_TRUE(match.IsPlaying());
    EXPECT_EQ(match.Start(1), protobuf::ERR_INVALID_STATE);   // 이미 진행 중
}

TEST(WebMatch, StartNeedsHostAndEveryoneReady)
{
    WebMatch match;
    match.AddPlayer(1);
    match.AddPlayer(2);
    match.AddPlayer(3);
    EXPECT_EQ(match.SetReady(1, true), protobuf::ERR_INVALID_STATE);   // 방장은 준비 없음
    EXPECT_EQ(match.SetReady(2, true), protobuf::OK);
    EXPECT_EQ(match.Start(1), protobuf::ERR_NOT_READY);
    EXPECT_EQ(match.SetReady(3, true), protobuf::OK);
    EXPECT_EQ(match.Start(2), protobuf::ERR_NOT_HOST);
    EXPECT_EQ(match.Start(1), protobuf::OK);
}

TEST(WebMatch, HostPassesToEarliestRemainingMember)
{
    WebMatch match;
    match.AddPlayer(1);
    match.AddPlayer(2);
    match.AddPlayer(3);
    match.SetReady(3, true);
    match.RemovePlayer(1);
    EXPECT_EQ(match.GetHostId(), 2u);
    EXPECT_EQ(match.Start(2), protobuf::OK);
}

TEST(WebMatch, ReadyResetsAfterEveryoneFinishes)
{
    WebMatch match;
    match.AddPlayer(1);
    match.AddPlayer(2);
    match.SetReady(2, true);
    match.Start(1);
    EXPECT_EQ(match.Finish(1), protobuf::OK);
    EXPECT_EQ(match.Finish(1), protobuf::ERR_INVALID_STATE);
    EXPECT_TRUE(match.IsPlaying());
    match.RemovePlayer(2);   // 마지막 진행자가 나가도 대기로
    EXPECT_FALSE(match.IsPlaying());
    match.AddPlayer(3);
    EXPECT_EQ(match.Start(1), protobuf::ERR_NOT_READY);
}

TEST(WebMatch, JobChangesOnlyWhileWaiting)
{
    WebMatch match;
    match.AddPlayer(1);
    EXPECT_EQ(match.GetMembers().at(1).job, protobuf::JOB_SWORDSMAN);
    EXPECT_EQ(match.SetJob(1, protobuf::JOB_MAGE), protobuf::OK);
    EXPECT_EQ(match.GetMembers().at(1).job, protobuf::JOB_MAGE);
    EXPECT_EQ(match.SetJob(1, static_cast<protobuf::RoomJob>(9)), protobuf::ERR_INVALID_ARGUMENT);
    EXPECT_EQ(match.SetJob(2, protobuf::JOB_ARCHER), protobuf::ERR_INVALID_STATE);
    match.Start(1);
    EXPECT_EQ(match.SetJob(1, protobuf::JOB_ARCHER), protobuf::ERR_INVALID_STATE);
    match.AddPlayer(3, protobuf::JOB_ARCHER);   // 로비에서 정한 직업으로 들어옴
    EXPECT_EQ(match.GetMembers().at(3).job, protobuf::JOB_ARCHER);
}
