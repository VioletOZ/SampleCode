#include "stdafx.h"
#include "Auth/Crypto.h"
#include <Windows.h>
#include <bcrypt.h>

#pragma comment(lib, "bcrypt.lib")

std::optional<std::string> Sha256(std::string_view data)
{
    // 알고리즘 제공자는 한 번 열어 모든 스레드가 같이 씀(CNG 제공자 핸들은 여러 스레드에서 써도 됨)
    static const BCRYPT_ALG_HANDLE provider = [] {
        BCRYPT_ALG_HANDLE handle = nullptr;
        return BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&handle, BCRYPT_SHA256_ALGORITHM, nullptr, 0)) ? handle : nullptr;
    }();
    BCRYPT_HASH_HANDLE hash = nullptr;
    if (!provider || !BCRYPT_SUCCESS(BCryptCreateHash(provider, &hash, nullptr, 0, nullptr, 0, 0))) return std::nullopt;
    std::string digest(32, '\0');
    const bool ok = BCRYPT_SUCCESS(BCryptHashData(hash, reinterpret_cast<PUCHAR>(const_cast<char*>(data.data())), static_cast<ULONG>(data.size()), 0)) &&
                    BCRYPT_SUCCESS(BCryptFinishHash(hash, reinterpret_cast<PUCHAR>(digest.data()), static_cast<ULONG>(digest.size()), 0));
    BCryptDestroyHash(hash);
    if (!ok) return std::nullopt;
    return digest;
}

std::string ToHex(std::string_view bytes)
{
    static constexpr char DIGITS[] = "0123456789abcdef";
    std::string out;
    out.reserve(bytes.size() * 2);
    for (unsigned char c : bytes) {
        out.push_back(DIGITS[c >> 4]);
        out.push_back(DIGITS[c & 15]);
    }
    return out;
}

std::optional<std::string> RandomHex(size_t bytes)
{
    std::string raw(bytes, '\0');
    if (!BCRYPT_SUCCESS(BCryptGenRandom(nullptr, reinterpret_cast<PUCHAR>(raw.data()), static_cast<ULONG>(raw.size()),
                                        BCRYPT_USE_SYSTEM_PREFERRED_RNG))) return std::nullopt;
    return ToHex(raw);
}
