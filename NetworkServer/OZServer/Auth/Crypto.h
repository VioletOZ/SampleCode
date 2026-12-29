#pragma once
#include <optional>
#include <string>
#include <string_view>

// Windows BCrypt 기반 공용 함수(어느 스레드에서나 호출 가능)
std::optional<std::string> Sha256(std::string_view data);   // 32바이트 원본. 실패하면 nullopt
std::string ToHex(std::string_view bytes);                   // 소문자 16진수
std::optional<std::string> RandomHex(size_t bytes);          // 암호학적 난수 bytes개 -> 16진수(길이 2배)
std::optional<std::string> RandomDigits(size_t count);       // 암호학적 난수 숫자 count자리(0~9, 치우침 없음)
