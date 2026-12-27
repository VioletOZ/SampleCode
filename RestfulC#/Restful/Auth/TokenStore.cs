using System.Buffers.Text;
using System.Security.Cryptography;
using StackExchange.Redis;

namespace Restful.Auth;

// Redis web:token:{토큰} = 유저 id. 인증된 요청마다 TTL을 다시 30분으로 연장
public sealed class TokenStore(IConnectionMultiplexer redis)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);
    private const string KeyPrefix = "web:token:";

    private IDatabase Db => redis.GetDatabase();

    public async Task<string> CreateAsync(int userId)
    {
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        await Db.StringSetAsync(KeyPrefix + token, userId, Lifetime);
        return token;
    }

    public async Task<int?> ValidateAndExtendAsync(string token)
    {
        var value = await Db.StringGetSetExpiryAsync(KeyPrefix + token, Lifetime);
        return value.HasValue && int.TryParse(value.ToString(), out var userId) ? userId : null;
    }

    public Task DeleteAsync(string token) => Db.KeyDeleteAsync(KeyPrefix + token);
}
