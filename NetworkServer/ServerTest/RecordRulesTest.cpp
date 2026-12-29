// 웹게임 기록 규칙 (Record/RecordRules.h)
#include <gtest/gtest.h>
#include "Record/RecordRules.h"

TEST(RecordRules, ModesAndUpperLimits)
{
    EXPECT_TRUE(IsValidRecordMode(protobuf::RECORD_SURVIVAL_DAYS));
    EXPECT_TRUE(IsValidRecordMode(protobuf::RECORD_COOP_WAVE));
    EXPECT_FALSE(IsValidRecordMode(protobuf::RECORD_MODE_UNKNOWN));
    EXPECT_FALSE(IsValidRecordMode(static_cast<protobuf::RecordMode>(99)));

    EXPECT_FALSE(IsValidRecord(protobuf::RECORD_SURVIVAL_DAYS, 0));                          // 0은 기록 아님
    EXPECT_TRUE(IsValidRecord(protobuf::RECORD_SURVIVAL_DAYS, 1));
    EXPECT_TRUE(IsValidRecord(protobuf::RECORD_SURVIVAL_DAYS, RECORD_MAX_SURVIVAL_DAYS));    // 10일
    EXPECT_FALSE(IsValidRecord(protobuf::RECORD_SURVIVAL_DAYS, RECORD_MAX_SURVIVAL_DAYS + 1));
    EXPECT_TRUE(IsValidRecord(protobuf::RECORD_COOP_WAVE, RECORD_MAX_COOP_WAVE));            // 30웨이브
    EXPECT_FALSE(IsValidRecord(protobuf::RECORD_COOP_WAVE, RECORD_MAX_COOP_WAVE + 1));
    EXPECT_FALSE(IsValidRecord(protobuf::RECORD_MODE_UNKNOWN, 1));
}
