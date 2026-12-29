// 공용 유틸: 자동 생성 닉네임용 숫자 문자열 (Common/ServerCommon.h)
#include <gtest/gtest.h>
#include <algorithm>
#include <cctype>
#include <set>
#include <string>

#include "Common/ServerCommon.h"

TEST(ServerCommon, NumericStringHasRequestedLengthAndDigitsOnly)
{
    const std::string value = GenerateNumericString(15);
    ASSERT_EQ(value.size(), 15u);
    EXPECT_TRUE(std::all_of(value.begin(), value.end(), [](char c) { return std::isdigit(static_cast<unsigned char>(c)) != 0; }))
        << value;
    EXPECT_NE(value.front(), '0') << "첫 자리는 0이 아니어야 함: " << value;
}

TEST(ServerCommon, NumericStringsAreNotRepeated)
{
    // 9x10^14 가지 중 1000개 — 중복이 나오면 난수 엔진 사용이 잘못된 것
    std::set<std::string> generated;
    for (int i = 0; i < 1000; ++i) generated.insert(GenerateNumericString(15));
    EXPECT_EQ(generated.size(), 1000u);
}

TEST(ServerCommon, NumericStringOfZeroLengthIsEmpty)
{
    EXPECT_TRUE(GenerateNumericString(0).empty());
}
