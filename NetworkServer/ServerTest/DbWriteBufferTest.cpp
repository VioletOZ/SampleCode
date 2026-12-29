// 지연 쓰기 큐(DbWriteBuffer): 같은 키 합치기, 주기/개수 도달 시 내보냄, Flush/FlushAll/WriteNow 순서.
// DB 없이 확인 — 내보낸 작업은 큐에서 꺼내 개수/종류만 보고 실행하지 않음
#include <gtest/gtest.h>
#include <atomic>
#include <chrono>
#include "Db/DbWriteBuffer.h"

namespace {

using Clock = DbWriteBuffer::Clock;

void NoWrite(mysqlx::Session&, const DbWriteEntries&) {}

DbWriteKindSpecs MakeSpecs(size_t max_items)
{
    return { { { "test", std::chrono::seconds(1), max_items, &NoWrite } } };
}

// 큐에 쌓인 작업 수(꺼내서 버림)
size_t DrainCount(DbJobQueue& queue)
{
    std::atomic<bool> running{ false };   // false: 남은 작업만 내주고 대기하지 않음
    DbJob job;
    size_t count = 0;
    while (queue.WaitAndPop(job, running)) ++count;
    return count;
}

}

TEST(DbWriteBuffer, SameKeyKeepsOneEntryAndFlushesAfterInterval)
{
    DbJobQueue queue;
    DbWriteBuffer buffer(queue, MakeSpecs(1000));
    buffer.Put(WriteKind::LoginDate, 7, 1);
    buffer.Put(WriteKind::LoginDate, 7, 2);   // 같은 키 -> 덮어씀
    buffer.Put(WriteKind::LoginDate, 8);
    EXPECT_EQ(buffer.GetPendingCount(WriteKind::LoginDate), 2u);

    buffer.Update(Clock::now());   // 주기 전
    EXPECT_EQ(DrainCount(queue), 0u);
    EXPECT_EQ(buffer.GetPendingCount(WriteKind::LoginDate), 2u);

    buffer.Update(Clock::now() + std::chrono::seconds(2));
    EXPECT_EQ(DrainCount(queue), 1u);   // 묶음 1건
    EXPECT_EQ(buffer.GetPendingCount(WriteKind::LoginDate), 0u);

    const DbWriteStats stats = buffer.TakeStats();
    EXPECT_EQ(stats.batches, 1u);
    EXPECT_EQ(stats.rows, 2u);
    EXPECT_EQ(buffer.TakeStats().batches, 0u);   // 가져가면 초기화
}

TEST(DbWriteBuffer, FlushesImmediatelyWhenMaxItemsReached)
{
    DbJobQueue queue;
    DbWriteBuffer buffer(queue, MakeSpecs(3));
    buffer.Put(WriteKind::LoginDate, 1);
    buffer.Put(WriteKind::LoginDate, 2);
    EXPECT_EQ(DrainCount(queue), 0u);
    buffer.Put(WriteKind::LoginDate, 3);
    EXPECT_EQ(DrainCount(queue), 1u);
    EXPECT_EQ(buffer.GetPendingCount(WriteKind::LoginDate), 0u);
}

TEST(DbWriteBuffer, FlushAllAndEmptyFlushPushNothingExtra)
{
    DbJobQueue queue;
    DbWriteBuffer buffer(queue, MakeSpecs(1000));
    buffer.FlushAll();   // 빈 버퍼 -> 작업 없음
    EXPECT_EQ(DrainCount(queue), 0u);

    buffer.Put(WriteKind::LoginDate, 1);
    buffer.FlushAll();
    buffer.FlushAll();
    EXPECT_EQ(DrainCount(queue), 1u);

    // 내보낸 뒤 새로 들어온 항목은 새 주기로 시작
    buffer.Put(WriteKind::LoginDate, 2);
    buffer.Update(Clock::now());
    EXPECT_EQ(DrainCount(queue), 0u);
}

TEST(DbWriteBuffer, WriteNowFlushesPendingFirst)
{
    DbJobQueue queue;
    DbWriteBuffer buffer(queue, MakeSpecs(1000));
    buffer.Put(WriteKind::LoginDate, 1);

    auto marker = [](mysqlx::Session&) {};
    buffer.WriteNow(WriteKind::LoginDate, DbJob{ marker });
    EXPECT_EQ(buffer.GetPendingCount(WriteKind::LoginDate), 0u);

    // 순서: 모여 있던 묶음 -> WriteNow 작업
    std::atomic<bool> running{ false };
    DbJob first, second, none;
    ASSERT_TRUE(queue.WaitAndPop(first, running));
    ASSERT_TRUE(queue.WaitAndPop(second, running));
    EXPECT_FALSE(queue.WaitAndPop(none, running));
    EXPECT_EQ(first.work.target<decltype(marker)>(), nullptr);
    EXPECT_NE(second.work.target<decltype(marker)>(), nullptr);
}
