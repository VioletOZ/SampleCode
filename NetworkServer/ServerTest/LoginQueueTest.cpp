// 로그인 대기열 (User/LoginQueue.h)
#include <gtest/gtest.h>
#include <string>
#include <vector>
#include "User/LoginQueue.h"

TEST(LoginQueue, PopsInFifoOrder)
{
    LoginQueue<int> queue(10);
    for (int i = 1; i <= 3; ++i) EXPECT_TRUE(queue.TryPush(int(i)));

    int out = 0;
    for (int expected = 1; expected <= 3; ++expected) {
        ASSERT_TRUE(queue.TryPop(out));
        EXPECT_EQ(out, expected);
    }
    EXPECT_TRUE(queue.Empty());
}

TEST(LoginQueue, RejectsPushWhenFull)
{
    LoginQueue<int> queue(2);
    EXPECT_TRUE(queue.TryPush(1));
    EXPECT_TRUE(queue.TryPush(2));
    EXPECT_FALSE(queue.TryPush(3));   // 상한 도달
    EXPECT_EQ(queue.Size(), 2u);

    int out = 0;
    ASSERT_TRUE(queue.TryPop(out));
    EXPECT_TRUE(queue.TryPush(3));    // 자리가 나면 다시 들어감
}

TEST(LoginQueue, PopOnEmptyFails)
{
    LoginQueue<std::string> queue(1);
    std::string out = "unchanged";
    EXPECT_FALSE(queue.TryPop(out));
    EXPECT_EQ(out, "unchanged");
}

// 끊긴 대기자(홀수)를 제거하고, 남은 대기자에게 순서를 유지한 채 1..n 순번과 전체 인원을 매김
TEST(LoginQueue, PruneRemovesDeadAndRenumbers)
{
    LoginQueue<std::string> queue(10);
    for (const char* id : { "a1", "b2", "c3", "d4", "e5" }) queue.TryPush(std::string(id));

    std::vector<std::string> removed;
    std::vector<std::pair<std::string, uint32_t>> positions;
    uint32_t total_seen = 0;
    queue.PruneAndNumber(
        [](const std::string& id) { return (id.back() - '0') % 2 == 0; },
        [&](const std::string& id) { removed.push_back(id); },
        [&](const std::string& id, uint32_t position, uint32_t total) {
            positions.emplace_back(id, position);
            total_seen = total;
        });

    EXPECT_EQ(removed, (std::vector<std::string>{ "a1", "c3", "e5" }));
    EXPECT_EQ(positions, (std::vector<std::pair<std::string, uint32_t>>{ { "b2", 1 }, { "d4", 2 } }));
    EXPECT_EQ(total_seen, 2u);
    EXPECT_EQ(queue.Size(), 2u);

    std::string out;
    ASSERT_TRUE(queue.TryPop(out));
    EXPECT_EQ(out, "b2");
}
