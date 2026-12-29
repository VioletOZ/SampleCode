// 닉네임 규칙 (User/NicknameRules.h)
#include <gtest/gtest.h>
#include "User/NicknameRules.h"

TEST(NicknameRules, LengthAndAllowedCharacters)
{
    EXPECT_TRUE(IsValidNickname("ab"));
    EXPECT_TRUE(IsValidNickname("Player1"));
    EXPECT_TRUE(IsValidNickname("\xED\x99\x8D\xEA\xB8\xB8\xEB\x8F\x99"));          // 홍길동
    EXPECT_TRUE(IsValidNickname("\xEA\xB0\x80" "abc12"));                                   // 한글+영문+숫자
    EXPECT_TRUE(IsValidNickname("abcdefghijklmnopqrst"));                                  // 영문 20자
    EXPECT_FALSE(IsValidNickname(""));
    EXPECT_FALSE(IsValidNickname("a"));                                                    // 1자
    EXPECT_FALSE(IsValidNickname("abcdefghijklmnopqrstu"));                                // 21자
    EXPECT_FALSE(IsValidNickname("ab cd"));                                                // 공백
    EXPECT_FALSE(IsValidNickname("ab_cd"));                                                // 기호
    EXPECT_FALSE(IsValidNickname("\xE3\x84\xB1\xE3\x84\xB4"));                          // 자모(ㄱㄴ)는 완성형 아님
}

TEST(NicknameRules, KoreanCountsAsWidthTwo)
{
    const std::string ten_korean = [] { std::string s; for (int i = 0; i < 10; ++i) s += "\xEA\xB0\x80"; return s; }();
    EXPECT_TRUE(IsValidNickname(ten_korean));              // 30바이트, 폭 20
    EXPECT_FALSE(IsValidNickname(ten_korean + "a"));
}

TEST(NicknameRules, RejectsBrokenUtf8)
{
    EXPECT_FALSE(IsValidNickname("ab\xEA\xB0"));          // 잘린 글자
    EXPECT_FALSE(IsValidNickname("ab\xC1\x81"));          // 'A'를 2바이트로 늘려 쓴 것
    EXPECT_FALSE(IsValidNickname("ab\xF0\x9F\x98\x80"));  // 이모지
}

TEST(NicknameRules, GeneratedNicknameStartsWithHash)
{
    EXPECT_TRUE(IsGeneratedNickname("#123456789012345"));  // 서버 자동 닉네임
    EXPECT_FALSE(IsValidNickname("#123456789012345"));     // 유저는 '#'을 쓸 수 없음
    EXPECT_TRUE(IsValidNickname("1234"));                  // 숫자로만 된 이름 가능
    EXPECT_FALSE(IsGeneratedNickname("1234"));
    EXPECT_FALSE(IsGeneratedNickname(""));
}
