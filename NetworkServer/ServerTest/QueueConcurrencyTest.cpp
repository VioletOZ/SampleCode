// 스레드 간 큐 동시성: MessageQueue(I/O → GameLoop), DbJobQueue(GameLoop → DB 워커), DbResultQueue(DB 워커 → GameLoop)
#include <gtest/gtest.h>
#include <atomic>
#include <chrono>
#include <future>
#include <string>
#include <thread>
#include <vector>

#include "Message/MessageQueue.h"
#include "Db/DbJobQueue.h"
#include "Db/DbResultQueue.h"

using namespace std::chrono_literals;

namespace {

constexpr int kProducers = 4;
constexpr int kPerProducer = 10000;
constexpr int kTotal = kProducers * kPerProducer;
constexpr auto kTimeout = 10s;

// DbJob에 넣을 작업. 실행하지 않고 std::function::target으로 꺼내 생산자/순번을 확인함
// (테스트에서는 mysqlx::Session을 만들 수 없으므로 실행하지 않음)
struct TaggedWork {
    int producer;
    int seq;
    void operator()(mysqlx::Session&) const {}
};

// 생산자별로 seq가 0,1,2... 순서로 도착했는지 집계
struct OrderChecker {
    std::vector<int> next = std::vector<int>(kProducers, 0);
    int received = 0;
    int violations = 0;

    void Record(int producer, int seq)
    {
        if (producer < 0 || producer >= kProducers || seq != next[producer]) {
            ++violations;
            return;
        }
        ++next[producer];
        ++received;
    }
};

template<typename PushFn>
std::vector<std::thread> StartProducers(PushFn push)
{
    std::vector<std::thread> producers;
    for (int p = 0; p < kProducers; ++p) {
        producers.emplace_back([p, push] {
            for (int i = 0; i < kPerProducer; ++i) push(p, i);
        });
    }
    return producers;
}

void JoinAll(std::vector<std::thread>& threads)
{
    for (auto& t : threads) t.join();
}

}

TEST(MessageQueueConcurrency, NoLossNoDuplicateAndPerProducerOrder)
{
    MessageQueue queue;
    auto producers = StartProducers([&queue](int p, int i) {
        queue.Push(nullptr, RawPacket{ static_cast<uint16_t>(p), std::to_string(i) });
    });

    // GameLoop처럼 단일 소비자가 PopAll을 반복
    OrderChecker checker;
    const auto deadline = std::chrono::steady_clock::now() + kTimeout;
    while (checker.received + checker.violations < kTotal && std::chrono::steady_clock::now() < deadline) {
        auto batch = queue.PopAll();
        while (!batch.empty()) {
            const auto& item = batch.front();
            if (item.is_disconnect) ++checker.violations;
            else checker.Record(item.packet.type, std::stoi(item.packet.body));
            batch.pop();
        }
        std::this_thread::yield();
    }
    JoinAll(producers);

    EXPECT_EQ(checker.violations, 0);
    EXPECT_EQ(checker.received, kTotal);
    EXPECT_TRUE(queue.PopAll().empty());
}

TEST(MessageQueueConcurrency, DisconnectEventIsFlagged)
{
    MessageQueue queue;
    queue.Push(nullptr, RawPacket{ 1, "body" });
    queue.PushDisconnect(nullptr);

    auto items = queue.PopAll();
    ASSERT_EQ(items.size(), 2u);
    EXPECT_FALSE(items.front().is_disconnect);
    items.pop();
    EXPECT_TRUE(items.front().is_disconnect);
}

TEST(DbJobQueueConcurrency, SingleWorkerReceivesAllJobsInOrder)
{
    DbJobQueue queue;
    std::atomic<bool> running{ true };
    OrderChecker checker;

    std::thread worker([&] {
        DbJob job;
        while (queue.WaitAndPop(job, running)) {
            const auto* work = job.work.target<TaggedWork>();
            if (work) checker.Record(work->producer, work->seq);
            else ++checker.violations;
        }
    });

    auto producers = StartProducers([&queue](int p, int i) {
        queue.Push(DbJob{ TaggedWork{ p, i } });
    });
    JoinAll(producers);

    // 정지 신호를 보내도 큐에 남은 작업은 모두 처리한 뒤 종료해야 함
    running = false;
    queue.NotifyStop();
    worker.join();

    EXPECT_EQ(checker.violations, 0);
    EXPECT_EQ(checker.received, kTotal);
}

// DB 워커 풀: 소비자 여러 개가 같은 큐에서 꺼낼 때 유실/중복 없이 모든 작업이 정확히 한 번씩 처리되어야 함
// (소비자 간 순서는 보장하지 않으므로 순서 대신 (생산자, 순번)별 처리 횟수를 검사)
TEST(DbJobQueueConcurrency, MultipleWorkersProcessEachJobExactlyOnce)
{
    constexpr int kWorkers = 4;
    DbJobQueue queue;
    std::atomic<bool> running{ true };
    std::vector<std::atomic<int>> processed(kTotal);
    std::atomic<int> invalid{ 0 };

    std::vector<std::thread> workers;
    for (int w = 0; w < kWorkers; ++w) {
        workers.emplace_back([&] {
            DbJob job;
            while (queue.WaitAndPop(job, running)) {
                const auto* work = job.work.target<TaggedWork>();
                const int index = work ? work->producer * kPerProducer + work->seq : -1;
                if (index >= 0 && index < kTotal) processed[index].fetch_add(1);
                else invalid.fetch_add(1);
            }
        });
    }

    auto producers = StartProducers([&queue](int p, int i) {
        queue.Push(DbJob{ TaggedWork{ p, i } });
    });
    JoinAll(producers);

    // 정지 신호 후에도 남은 작업을 모두 처리하고, 대기 중인 워커 전원이 깨어나 종료해야 함
    running = false;
    queue.NotifyStop();
    JoinAll(workers);

    int missing = 0;
    int duplicated = 0;
    for (const auto& count : processed) {
        if (count == 0) ++missing;
        else if (count > 1) ++duplicated;
    }
    EXPECT_EQ(invalid.load(), 0);
    EXPECT_EQ(missing, 0);
    EXPECT_EQ(duplicated, 0);
}

TEST(DbJobQueueConcurrency, StopWakesBlockedWorker)
{
    DbJobQueue queue;
    std::atomic<bool> running{ true };

    auto waiting = std::async(std::launch::async, [&] {
        DbJob job;
        return queue.WaitAndPop(job, running);  // 빈 큐에서 블로킹
    });

    std::this_thread::sleep_for(50ms);
    running = false;
    queue.NotifyStop();

    if (waiting.wait_for(2s) != std::future_status::ready) {
        ADD_FAILURE() << "WaitAndPop did not wake up on NotifyStop";
        queue.Push(DbJob{ TaggedWork{ 0, 0 } });  // 테스트가 멈추지 않도록 강제로 깨움
    }
    EXPECT_FALSE(waiting.get());
}

TEST(DbJobQueueConcurrency, DrainsPendingJobsBeforeStopping)
{
    DbJobQueue queue;
    std::atomic<bool> running{ false };  // 이미 정지 요청된 상태
    for (int i = 0; i < 3; ++i) queue.Push(DbJob{ TaggedWork{ 0, i } });

    DbJob job;
    for (int i = 0; i < 3; ++i) {
        ASSERT_TRUE(queue.WaitAndPop(job, running));
        const auto* work = job.work.target<TaggedWork>();
        ASSERT_NE(work, nullptr);
        EXPECT_EQ(work->seq, i);
    }
    EXPECT_FALSE(queue.WaitAndPop(job, running));
}

TEST(DbResultQueue, PopAllTakesEverythingAndLeavesQueueEmpty)
{
    DbResultQueue queue;
    int executed = 0;
    for (int i = 0; i < 3; ++i) queue.Push(DbResult{ [&executed] { ++executed; } });

    auto results = queue.PopAll();
    EXPECT_EQ(results.size(), 3u);
    while (!results.empty()) {
        results.front().callback();
        results.pop();
    }
    EXPECT_EQ(executed, 3);
    EXPECT_TRUE(queue.PopAll().empty());
}
