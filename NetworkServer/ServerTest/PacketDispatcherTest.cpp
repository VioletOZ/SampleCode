// PacketDispatcher: 타입별 핸들러 등록/역직렬화/라우팅
#include <gtest/gtest.h>
#include <string>

#include "Network/PacketDispatcher.h"

TEST(PacketDispatcher, RoutesRegisteredTypeWithParsedMessage)
{
    PacketDispatcher dispatcher;
    int calls = 0;
    std::string received_uuid;
    dispatcher.Register<protobuf::C_Login, protobuf::S_Login>(protobuf::USER_LOGIN, { SessionState::Unauthenticated },
        [&](SessionPtr, const protobuf::C_Login& p) {
            ++calls;
            received_uuid = p.uuid();
        });

    protobuf::C_Login request;
    request.set_uuid("tester01");

    EXPECT_EQ(dispatcher.Dispatch(nullptr, protobuf::USER_LOGIN, request.SerializeAsString()), DispatchResult::Ok);
    EXPECT_EQ(calls, 1);
    EXPECT_EQ(received_uuid, "tester01");
}

TEST(PacketDispatcher, RejectsUnregisteredType)
{
    PacketDispatcher dispatcher;
    EXPECT_EQ(dispatcher.Dispatch(nullptr, protobuf::ROOM_CREATE, std::string()), DispatchResult::UnknownType);
}

TEST(PacketDispatcher, RejectsCorruptedBodyWithoutCallingHandler)
{
    PacketDispatcher dispatcher;
    int calls = 0;
    dispatcher.Register<protobuf::C_Login, protobuf::S_Login>(protobuf::USER_LOGIN, { SessionState::Unauthenticated },
        [&](SessionPtr, const protobuf::C_Login&) { ++calls; });

    // field 1(length-delimited) 길이를 5로 선언했지만 실제 데이터는 2바이트 → 파싱 실패
    const std::string corrupted("\x0A\x05" "ab", 4);

    EXPECT_EQ(dispatcher.Dispatch(nullptr, protobuf::USER_LOGIN, corrupted), DispatchResult::ParseError);
    EXPECT_EQ(calls, 0);
}

// 미등록 여부는 Dispatch 전에 확인할 수 있어야 함(GameLoop: 미등록 → 프로토콜 오류, 등록 → FSM 확인)
TEST(PacketDispatcher, IsRegisteredOnlyForRegisteredTypes)
{
    PacketDispatcher dispatcher;
    dispatcher.Register<protobuf::C_Login, protobuf::S_Login>(protobuf::USER_LOGIN, { SessionState::Unauthenticated }, [](SessionPtr, const protobuf::C_Login&) {});
    EXPECT_TRUE(dispatcher.IsRegistered(protobuf::USER_LOGIN));
    EXPECT_FALSE(dispatcher.IsRegistered(protobuf::ROOM_CREATE));
}

// 거부 응답은 등록 시 함께 받은 응답 메시지 타입으로, 요청과 같은 PacketType 헤더에 status_code만 담김
TEST(PacketDispatcher, SerializeStatusUsesRegisteredResponseType)
{
    PacketDispatcher dispatcher;
    dispatcher.Register<protobuf::C_RoomJoin, protobuf::S_RoomJoin>(protobuf::ROOM_JOIN, { SessionState::Lobby }, [](SessionPtr, const protobuf::C_RoomJoin&) {});

    const std::string packet = dispatcher.SerializeStatus(protobuf::ROOM_JOIN, protobuf::ERR_INVALID_STATE);
    ASSERT_GE(packet.size(), HEADER_SIZE);
    const PacketHeader header = PacketUtils::ParseHeader(packet.data());
    EXPECT_EQ(header.type, protobuf::ROOM_JOIN);
    EXPECT_EQ(header.body_size, packet.size() - HEADER_SIZE);

    protobuf::S_RoomJoin response;
    ASSERT_TRUE(response.ParseFromArray(packet.data() + HEADER_SIZE, static_cast<int>(header.body_size)));
    EXPECT_EQ(response.status_code(), protobuf::ERR_INVALID_STATE);

    EXPECT_TRUE(dispatcher.SerializeStatus(protobuf::ROOM_CREATE, protobuf::ERR_INVALID_STATE).empty());   // 미등록
}

// 허용 상태는 등록 때 함께 지정(FSM 가드). 등록한 상태만 허용, 미등록 타입은 모든 상태에서 거부(기본 거부)
TEST(PacketDispatcher, IsAllowedOnlyInRegisteredStates)
{
    PacketDispatcher dispatcher;
    dispatcher.Register<protobuf::C_ChatPacket, protobuf::S_ChatPacket>(protobuf::CHAT_MESSAGE,
        { SessionState::Lobby, SessionState::InRoom }, [](SessionPtr, const protobuf::C_ChatPacket&) {});

    EXPECT_FALSE(dispatcher.IsAllowed(SessionState::Unauthenticated, protobuf::CHAT_MESSAGE));
    EXPECT_FALSE(dispatcher.IsAllowed(SessionState::LoggingIn, protobuf::CHAT_MESSAGE));
    EXPECT_TRUE(dispatcher.IsAllowed(SessionState::Lobby, protobuf::CHAT_MESSAGE));
    EXPECT_TRUE(dispatcher.IsAllowed(SessionState::InRoom, protobuf::CHAT_MESSAGE));

    for (SessionState state : { SessionState::Unauthenticated, SessionState::LoggingIn, SessionState::Lobby, SessionState::InRoom }) {
        EXPECT_FALSE(dispatcher.IsAllowed(state, protobuf::ROOM_CREATE)) << static_cast<int>(state);   // 미등록
    }
}

// 빈도 제한 종류는 등록 때 선택(생략 = None). 미등록 타입도 None
TEST(PacketDispatcher, RequestLimitIsRegisteredPerType)
{
    PacketDispatcher dispatcher;
    dispatcher.Register<protobuf::C_RoomList, protobuf::S_RoomList>(protobuf::ROOM_LIST, { SessionState::Lobby },
        [](SessionPtr, const protobuf::C_RoomList&) {}, RequestLimit::List);
    dispatcher.Register<protobuf::C_RoomJoin, protobuf::S_RoomJoin>(protobuf::ROOM_JOIN, { SessionState::Lobby },
        [](SessionPtr, const protobuf::C_RoomJoin&) {});

    EXPECT_EQ(dispatcher.GetRequestLimit(protobuf::ROOM_LIST), RequestLimit::List);
    EXPECT_EQ(dispatcher.GetRequestLimit(protobuf::ROOM_JOIN), RequestLimit::None);
    EXPECT_EQ(dispatcher.GetRequestLimit(protobuf::ROOM_CREATE), RequestLimit::None);
}
