// 패킷 프레이밍: [PacketHeader(body_size 4B + type 2B, network byte order)] + [protobuf body]
#include <gtest/gtest.h>
#include <cstdint>
#include <limits>
#include <string>

#include "Network/PacketUtils.h"
#include "proto/UserPacket.pb.h"
#include "proto/RoomPacket.pb.h"

namespace {

std::string BodyOf(const std::string& packet)
{
    return packet.substr(HEADER_SIZE);
}

}

TEST(PacketFraming, HeaderIsSixBytes)
{
    EXPECT_EQ(HEADER_SIZE, 6u);
}

TEST(PacketFraming, SerializeThenParseHeaderRoundTrip)
{
    protobuf::C_Login request;
    request.set_uuid("tester01");

    const std::string packet = PacketUtils::Serialize(protobuf::USER_LOGIN, request);
    ASSERT_GE(packet.size(), HEADER_SIZE);

    const PacketHeader header = PacketUtils::ParseHeader(packet.data());
    EXPECT_EQ(header.type, static_cast<uint16_t>(protobuf::USER_LOGIN));
    EXPECT_EQ(header.body_size, packet.size() - HEADER_SIZE);

    protobuf::C_Login parsed;
    ASSERT_TRUE(parsed.ParseFromString(BodyOf(packet)));
    EXPECT_EQ(parsed.uuid(), "tester01");
}

TEST(PacketFraming, NestedMessageRoundTrip)
{
    protobuf::S_RoomCreate response;
    response.set_status_code(protobuf::OK);
    response.mutable_room_info()->set_room_id(1234);
    response.mutable_room_info()->set_room_name("tester01_1234");

    const std::string packet = PacketUtils::Serialize(protobuf::ROOM_CREATE, response);
    const PacketHeader header = PacketUtils::ParseHeader(packet.data());
    EXPECT_EQ(header.type, static_cast<uint16_t>(protobuf::ROOM_CREATE));

    protobuf::S_RoomCreate parsed;
    ASSERT_TRUE(parsed.ParseFromString(BodyOf(packet)));
    EXPECT_EQ(parsed.status_code(), protobuf::OK);
    EXPECT_EQ(parsed.room_info().room_id(), 1234u);
    EXPECT_EQ(parsed.room_info().room_name(), "tester01_1234");
}

TEST(PacketFraming, EmptyMessageHasZeroBody)
{
    const std::string packet = PacketUtils::Serialize(protobuf::ROOM_LIST, protobuf::C_RoomList{});

    EXPECT_EQ(packet.size(), HEADER_SIZE);
    EXPECT_EQ(PacketUtils::ParseHeader(packet.data()).body_size, 0u);
}

TEST(PacketFraming, HeaderUsesNetworkByteOrder)
{
    // uuid "abc" -> body = [0x0A(field 1, length-delimited), 0x03, 'a', 'b', 'c'] = 5 bytes
    protobuf::C_Login request;
    request.set_uuid("abc");

    const std::string packet = PacketUtils::Serialize(protobuf::USER_LOGIN, request);
    ASSERT_EQ(packet.size(), HEADER_SIZE + 5);

    const auto byte = [&](size_t i) { return static_cast<uint8_t>(packet[i]); };
    // body_size = 5 (빅엔디언)
    EXPECT_EQ(byte(0), 0x00);
    EXPECT_EQ(byte(1), 0x00);
    EXPECT_EQ(byte(2), 0x00);
    EXPECT_EQ(byte(3), 0x05);
    // type = USER_LOGIN(100 = 0x0064) (빅엔디언)
    static_assert(protobuf::USER_LOGIN == 100, "PacketType 번호가 바뀌면 아래 바이트 기대값도 바꿔야 함");
    EXPECT_EQ(byte(4), 0x00);
    EXPECT_EQ(byte(5), 0x64);
}

TEST(PacketFraming, BodySizeLimit)
{
    EXPECT_TRUE(PacketUtils::IsValidBodySize(0));
    EXPECT_TRUE(PacketUtils::IsValidBodySize(static_cast<uint32_t>(MAX_PACKET_SIZE)));
    EXPECT_FALSE(PacketUtils::IsValidBodySize(static_cast<uint32_t>(MAX_PACKET_SIZE) + 1));
    EXPECT_FALSE(PacketUtils::IsValidBodySize(std::numeric_limits<uint32_t>::max()));
}

// 클라→서버 요청 상한(4KB): 서버가 수신 시 사용, 서버→클라 상한(1MB)과 별개
TEST(PacketFraming, RequestBodySizeLimit)
{
    EXPECT_TRUE(PacketUtils::IsValidRequestBodySize(0));
    EXPECT_TRUE(PacketUtils::IsValidRequestBodySize(PacketUtils::MAX_REQUEST_SIZE));
    EXPECT_FALSE(PacketUtils::IsValidRequestBodySize(PacketUtils::MAX_REQUEST_SIZE + 1));
    EXPECT_LT(PacketUtils::MAX_REQUEST_SIZE, static_cast<uint32_t>(MAX_PACKET_SIZE));
}
