#pragma once
#include <cstddef>
#include <cstdint>
#include <string_view>

// 닉네임 규칙(사용자 결정 2026-12-19): 2자 이상, 폭 합계 20 이하(한글 2, 영문·숫자 1 -> 한글 10자 / 영문 20자).
// 한글 완성형·영문·숫자만(특수문자·공백 금지), 숫자로만 된 이름도 가능.
// 서버가 신규 가입 때 만든 이름(UserManager)은 유저가 쓸 수 없는 '#'으로 시작 -> 아직 닉네임을 정하지 않은 상태로 본다.
constexpr size_t NICKNAME_MIN_CHARS = 2;
constexpr size_t NICKNAME_MAX_WIDTH = 20;   // user.nickname varchar(20) 이내
constexpr char   GENERATED_NICKNAME_PREFIX = '#';

// UTF-8 한 글자를 읽어 code_point에 넣고 다음 위치를 돌려줌. 잘못된 바이트열이면 npos
inline size_t NextUtf8CodePoint(std::string_view text, size_t pos, uint32_t& code_point)
{
    const auto lead = static_cast<unsigned char>(text[pos]);
    size_t length = 0;
    if (lead < 0x80) { code_point = lead; return pos + 1; }
    if ((lead & 0xE0) == 0xC0) { code_point = lead & 0x1F; length = 2; }
    else if ((lead & 0xF0) == 0xE0) { code_point = lead & 0x0F; length = 3; }
    else return std::string_view::npos;   // 4바이트 글자는 허용 문자에 없음
    if (pos + length > text.size()) return std::string_view::npos;
    for (size_t i = 1; i < length; ++i) {
        const auto next = static_cast<unsigned char>(text[pos + i]);
        if ((next & 0xC0) != 0x80) return std::string_view::npos;
        code_point = (code_point << 6) | (next & 0x3F);
    }
    if (code_point < (length == 2 ? 0x80u : 0x800u)) return std::string_view::npos;   // 같은 글자를 길게 쓴 바이트열
    return pos + length;
}

inline bool IsNicknameChar(uint32_t c)
{
    return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= 0xAC00 && c <= 0xD7A3);
}

inline bool IsGeneratedNickname(std::string_view nickname)
{
    return nickname.starts_with(GENERATED_NICKNAME_PREFIX);
}

inline bool IsValidNickname(std::string_view nickname)
{
    size_t chars = 0, width = 0;
    for (size_t pos = 0; pos < nickname.size(); ++chars) {
        uint32_t code_point = 0;
        pos = NextUtf8CodePoint(nickname, pos, code_point);
        if (pos == std::string_view::npos || !IsNicknameChar(code_point)) return false;
        width += code_point < 0x80 ? 1 : 2;
    }
    return chars >= NICKNAME_MIN_CHARS && width <= NICKNAME_MAX_WIDTH;
}
