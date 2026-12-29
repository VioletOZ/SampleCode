// Network/PacketPolicy.h: 허용 상태 집합, 요청 빈도 한도, 프로토콜 위반/송신 대기열 한도
#include <gtest/gtest.h>
#include <string>

#include "Network/PacketPolicy.h"

// 허용 상태 집합(등록 때 PacketDispatcher::Register에 함께 지정). 패킷별 허용 여부는 PacketDispatcherTest
TEST(PacketPolicy, AllowedStatesHasOnlyListedStates)
{
    constexpr AllowedStates lobby_or_room{ SessionState::Lobby, SessionState::InRoom };
    static_assert(lobby_or_room.Has(SessionState::Lobby) && lobby_or_room.Has(SessionState::InRoom));
    EXPECT_FALSE(lobby_or_room.Has(SessionState::Unauthenticated));
    EXPECT_FALSE(lobby_or_room.Has(SessionState::LoggingIn));

    constexpr AllowedStates none{};
    for (SessionState state : { SessionState::Unauthenticated, SessionState::LoggingIn, SessionState::Lobby, SessionState::InRoom }) {
        EXPECT_FALSE(none.Has(state)) << static_cast<int>(state);
    }
}

// 요청 종류별 한도 표는 기존 상수와 같아야 함(클라이언트가 같은 값으로 미리 막음 — client.md)
TEST(PacketPolicy, RequestRateLimitsMatchConstants)
{
    const RateLimit& chat = REQUEST_RATE_LIMITS[static_cast<size_t>(RequestLimit::Chat)];
    const RateLimit& list = REQUEST_RATE_LIMITS[static_cast<size_t>(RequestLimit::List)];
    EXPECT_EQ(chat.burst, CHAT_RATE_LIMIT.burst);
    EXPECT_EQ(chat.per_sec, CHAT_RATE_LIMIT.per_sec);
    EXPECT_EQ(list.burst, LIST_RATE_LIMIT.burst);
    EXPECT_EQ(list.per_sec, LIST_RATE_LIMIT.per_sec);
    const RateLimit& move = REQUEST_RATE_LIMITS[static_cast<size_t>(RequestLimit::Move)];
    EXPECT_EQ(move.burst, MOVE_RATE_LIMIT.burst);
    EXPECT_EQ(move.per_sec, MOVE_RATE_LIMIT.per_sec);
    EXPECT_FALSE(REQUEST_RATE_LIMITS[static_cast<size_t>(RequestLimit::None)].Enabled());
}

// 프로토콜 위반은 한도(3회) 전까지는 응답만, 한도에 도달하면 연결 종료
TEST(PacketPolicy, ProtocolViolationLimit)
{
    EXPECT_EQ(MAX_PROTOCOL_VIOLATIONS, 3u);
    EXPECT_FALSE(IsProtocolViolationLimitReached(0));
    EXPECT_FALSE(IsProtocolViolationLimitReached(MAX_PROTOCOL_VIOLATIONS - 1));
    EXPECT_TRUE(IsProtocolViolationLimitReached(MAX_PROTOCOL_VIOLATIONS));
    EXPECT_TRUE(IsProtocolViolationLimitReached(MAX_PROTOCOL_VIOLATIONS + 1));
}

// 송신 대기열 상한: 한도 이하는 허용, 1바이트라도 넘으면 거부, 빈 대기열에는 크기와 무관하게 1개 허용
TEST(PacketPolicy, SendQueueLimitBoundary)
{
    EXPECT_FALSE(IsSendQueueOverLimit(0, 100));
    EXPECT_FALSE(IsSendQueueOverLimit(MAX_SEND_QUEUE_BYTES - 100, 100));  // 정확히 한도
    EXPECT_TRUE(IsSendQueueOverLimit(MAX_SEND_QUEUE_BYTES - 100, 101));   // 1바이트 초과
    EXPECT_TRUE(IsSendQueueOverLimit(MAX_SEND_QUEUE_BYTES, 1));
}

TEST(PacketPolicy, EmptySendQueueAcceptsMaxSizePacket)
{
    EXPECT_FALSE(IsSendQueueOverLimit(0, MAX_SEND_QUEUE_BYTES + 6));  // 최대 body + 헤더
}

// 채팅 길이: 한글 기준 50자 = UTF-8 150바이트
TEST(PacketPolicy, ChatMessageLength)
{
    std::string korean_50;
    for (int i = 0; i < 50; ++i) korean_50 += "\xEA\xB0\x80";  // '가'(UTF-8 3바이트)
    EXPECT_EQ(korean_50.size(), MAX_CHAT_BYTES);
    EXPECT_TRUE(IsValidChatMessage(korean_50));
    EXPECT_FALSE(IsValidChatMessage(korean_50 + "a"));                      // 151바이트
    EXPECT_FALSE(IsValidChatMessage(""));                                    // 빈 메시지
    EXPECT_TRUE(IsValidChatMessage(std::string(MAX_CHAT_BYTES, 'a')));       // 영문은 150자
}

// 연결 유지 점검: 무응답 60초, 로그인 지연 30초(Unauthenticated에서만)
TEST(PacketPolicy, ConnectionTimeoutIdle)
{
    using namespace std::chrono;
    const auto almost = IDLE_TIMEOUT - milliseconds(1);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::Lobby, almost, seconds(0)), ConnectionTimeout::None);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::Lobby, IDLE_TIMEOUT, seconds(0)), ConnectionTimeout::Idle);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::LoggingIn, IDLE_TIMEOUT, seconds(0)), ConnectionTimeout::Idle);
    EXPECT_LT(HEARTBEAT_INTERVAL, IDLE_TIMEOUT);   // 하트비트가 무응답 기준보다 짧아야 정상 연결이 유지됨
}

TEST(PacketPolicy, ConnectionTimeoutLoginDeadline)
{
    using namespace std::chrono;
    const auto almost = LOGIN_DEADLINE - milliseconds(1);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::Unauthenticated, seconds(0), almost), ConnectionTimeout::None);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::Unauthenticated, seconds(0), LOGIN_DEADLINE), ConnectionTimeout::Login);
    // 로그인 중(대기열 대기 포함)/로그인 완료는 로그인 지연으로 끊지 않음
    EXPECT_EQ(CheckConnectionTimeout(SessionState::LoggingIn, seconds(0), minutes(10)), ConnectionTimeout::None);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::InRoom, seconds(0), minutes(10)), ConnectionTimeout::None);
}

TEST(PacketPolicy, ConnectionTimeoutIncompletePacket)
{
    using namespace std::chrono;
    const auto almost = PACKET_COMPLETE_TIMEOUT - milliseconds(1);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::InGame, seconds(1), seconds(0), almost), ConnectionTimeout::None);
    EXPECT_EQ(CheckConnectionTimeout(SessionState::InGame, seconds(1), seconds(0), PACKET_COMPLETE_TIMEOUT), ConnectionTimeout::Incomplete);
    // 로그인 전에도 본문을 끝내지 못하면 로그인 제한보다 먼저 끊음
    EXPECT_EQ(CheckConnectionTimeout(SessionState::Unauthenticated, seconds(1), seconds(15), PACKET_COMPLETE_TIMEOUT), ConnectionTimeout::Incomplete);
}
