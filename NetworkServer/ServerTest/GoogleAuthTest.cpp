// 구글 로그인 ID 토큰 검증 (Auth/GoogleAuth.h). 테스트용 RSA 키로 만든 토큰으로 확인 — 네트워크 없음
#include <gtest/gtest.h>
#include <Windows.h>
#include <bcrypt.h>
#include "Auth/GoogleAuth.h"
#include "Auth/Crypto.h"

#pragma comment(lib, "bcrypt.lib")

namespace {
constexpr const char* CLIENT_ID = "test-client.apps.googleusercontent.com";
constexpr int64_t NOW = 1'800'000'000;

std::string Base64Url(const std::string& bytes)
{
    static const char* table = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    std::string out;
    uint32_t bits = 0;
    int count = 0;
    for (unsigned char c : bytes) {
        bits = (bits << 8) | c;
        for (count += 8; count >= 6; count -= 6) out.push_back(table[(bits >> (count - 6)) & 63]);
    }
    if (count > 0) out.push_back(table[(bits << (6 - count)) & 63]);
    return out;
}

// 테스트마다 새 RSA 2048 키. JWKS(공개키 JSON)와 서명 토큰을 만듦
class TestSigner {
public:
    TestSigner()
    {
        BCryptOpenAlgorithmProvider(&_rsa, BCRYPT_RSA_ALGORITHM, nullptr, 0);
        BCryptOpenAlgorithmProvider(&_sha, BCRYPT_SHA256_ALGORITHM, nullptr, 0);
        BCryptGenerateKeyPair(_rsa, &_key, 2048, 0);
        BCryptFinalizeKeyPair(_key, 0);
    }
    ~TestSigner()
    {
        BCryptDestroyKey(_key);
        BCryptCloseAlgorithmProvider(_sha, 0);
        BCryptCloseAlgorithmProvider(_rsa, 0);
    }

    std::string Jwks(const std::string& kid) const
    {
        ULONG size = 0;
        BCryptExportKey(_key, nullptr, BCRYPT_RSAPUBLIC_BLOB, nullptr, 0, &size, 0);
        std::string blob(size, '\0');
        BCryptExportKey(_key, nullptr, BCRYPT_RSAPUBLIC_BLOB, reinterpret_cast<PUCHAR>(blob.data()), size, &size, 0);
        BCRYPT_RSAKEY_BLOB header;
        std::memcpy(&header, blob.data(), sizeof(header));
        const std::string e = blob.substr(sizeof(header), header.cbPublicExp), n = blob.substr(sizeof(header) + header.cbPublicExp, header.cbModulus);
        return R"({"keys":[{"kty":"EC","kid":"ec"},{"kty":"RSA","alg":"RS256","use":"sig","kid":")" + kid + R"(","n":")" + Base64Url(n) +
               R"(","e":")" + Base64Url(e) + R"("}]})";
    }

    std::string Token(const std::string& kid, const std::string& payload) const
    {
        const std::string signed_part = Base64Url(R"({"alg":"RS256","kid":")" + kid + R"(","typ":"JWT"})") + "." + Base64Url(payload);
        unsigned char digest[32];
        BCRYPT_HASH_HANDLE hash = nullptr;
        BCryptCreateHash(_sha, &hash, nullptr, 0, nullptr, 0, 0);
        BCryptHashData(hash, reinterpret_cast<PUCHAR>(const_cast<char*>(signed_part.data())), static_cast<ULONG>(signed_part.size()), 0);
        BCryptFinishHash(hash, digest, sizeof(digest), 0);
        BCryptDestroyHash(hash);
        BCRYPT_PKCS1_PADDING_INFO padding{ BCRYPT_SHA256_ALGORITHM };
        ULONG size = 0;
        BCryptSignHash(_key, &padding, digest, sizeof(digest), nullptr, 0, &size, BCRYPT_PAD_PKCS1);
        std::string signature(size, '\0');
        BCryptSignHash(_key, &padding, digest, sizeof(digest), reinterpret_cast<PUCHAR>(signature.data()), size, &size, BCRYPT_PAD_PKCS1);
        return signed_part + "." + Base64Url(signature);
    }

private:
    BCRYPT_ALG_HANDLE _rsa = nullptr, _sha = nullptr;
    BCRYPT_KEY_HANDLE _key = nullptr;
};

std::string Payload(const std::string& aud = CLIENT_ID, const std::string& iss = "https://accounts.google.com", int64_t exp = NOW + 3600,
                    const std::string& sub = "109876543210")
{
    return R"({"iss":")" + iss + R"(","aud":")" + aud + R"(","sub":")" + sub + R"(","email":"a@b.c","exp":)" + std::to_string(exp) + "}";
}

class GoogleAuthTest : public ::testing::Test {
protected:
    GoogleTokenCheck Check(const std::string& token)
    {
        subject.clear();
        return CheckGoogleToken(token, keys, CLIENT_ID, NOW, subject);
    }
    void SetUp() override
    {
        auto parsed = ParseGoogleKeys(signer.Jwks("k1"));
        ASSERT_TRUE(parsed.has_value());
        keys = std::move(*parsed);
    }
    TestSigner signer;
    GoogleKeys keys;
    std::string subject;
};
}

TEST_F(GoogleAuthTest, ParseKeepsOnlyRsaKeys)
{
    EXPECT_EQ(keys.size(), 1u);
    EXPECT_TRUE(keys.count("k1"));
    EXPECT_FALSE(ParseGoogleKeys("not json").has_value());
    EXPECT_FALSE(ParseGoogleKeys(R"({"nokeys":1})").has_value());
}

TEST_F(GoogleAuthTest, ValidTokenGivesSubject)
{
    EXPECT_EQ(Check(signer.Token("k1", Payload())), GoogleTokenCheck::Ok);
    EXPECT_EQ(subject, "109876543210");
    EXPECT_EQ(Check(signer.Token("k1", Payload(CLIENT_ID, "accounts.google.com"))), GoogleTokenCheck::Ok);   // iss 두 형식 모두
}

TEST_F(GoogleAuthTest, RejectsWrongAudienceIssuerAndExpiry)
{
    EXPECT_EQ(Check(signer.Token("k1", Payload("other-client"))), GoogleTokenCheck::WrongAudience);
    EXPECT_EQ(Check(signer.Token("k1", Payload(CLIENT_ID, "https://evil.example.com"))), GoogleTokenCheck::WrongIssuer);
    EXPECT_EQ(Check(signer.Token("k1", Payload(CLIENT_ID, "accounts.google.com", NOW - 61))), GoogleTokenCheck::Expired);
    EXPECT_EQ(Check(signer.Token("k1", Payload(CLIENT_ID, "accounts.google.com", NOW - 59))), GoogleTokenCheck::Ok);   // 시계 오차 60초 허용
    EXPECT_EQ(Check(signer.Token("k1", Payload(CLIENT_ID, "accounts.google.com", NOW + 3600, ""))), GoogleTokenCheck::Malformed);
}

TEST_F(GoogleAuthTest, RejectsBadSignatureAndUnknownKey)
{
    const std::string token = signer.Token("k1", Payload());
    const size_t dot = token.find('.');
    const std::string forged = token.substr(0, dot + 1) + Base64Url(Payload(CLIENT_ID, "accounts.google.com", NOW + 3600, "999")) +
                               token.substr(token.rfind('.'));
    EXPECT_EQ(Check(forged), GoogleTokenCheck::BadSignature);   // 내용을 바꾸면 서명이 안 맞음

    TestSigner other;
    EXPECT_EQ(Check(other.Token("k1", Payload())), GoogleTokenCheck::BadSignature);   // 다른 키로 서명
    EXPECT_EQ(Check(signer.Token("k2", Payload())), GoogleTokenCheck::UnknownKey);
}

TEST_F(GoogleAuthTest, RejectsMalformedTokens)
{
    EXPECT_EQ(Check(""), GoogleTokenCheck::Malformed);
    EXPECT_EQ(Check("a.b"), GoogleTokenCheck::Malformed);
    EXPECT_EQ(Check("a.b.c.d"), GoogleTokenCheck::Malformed);
    EXPECT_EQ(Check("!!.@@.##"), GoogleTokenCheck::Malformed);
    const std::string none = Base64Url(R"({"alg":"none","kid":"k1"})") + "." + Base64Url(Payload()) + ".";
    EXPECT_EQ(Check(none), GoogleTokenCheck::Malformed);   // 서명 없는 토큰
}

TEST(Crypto, Sha256MatchesStandardVectorAndRandomHexIsHex)
{
    EXPECT_EQ(ToHex(Sha256("abc").value()), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    EXPECT_EQ(ToHex(Sha256("").value()), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    const std::string a = RandomHex(32).value(), b = RandomHex(32).value();
    EXPECT_EQ(a.size(), 64u);
    EXPECT_EQ(a.find_first_not_of("0123456789abcdef"), std::string::npos);
    EXPECT_NE(a, b);
}

TEST(Crypto, RandomDigitsAreDigitsOfRequestedLength)
{
    const std::string a = RandomDigits(17).value(), b = RandomDigits(17).value();
    EXPECT_EQ(a.size(), 17u);
    EXPECT_EQ(a.find_first_not_of("0123456789"), std::string::npos);
    EXPECT_NE(a, b);
    EXPECT_TRUE(RandomDigits(0).value().empty());
}
