using ChatServer.Moderation;
using StackExchange.Redis;

namespace ChatServer;

// 값: 판정|분류|시작,길이;시작,길이 (채팅 원문은 저장하지 않음)
public sealed class RedisVerdictCache(RedisManager redis) : IVerdictCache
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromDays(1);

    public async Task<Verdict?> GetAsync(string key)
    {
        try
        {
            var value = await redis.ChatDatabase.StringGetAsync("Moderation:" + key);
            return value.IsNullOrEmpty ? null : Parse(value.ToString());
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException or FormatException or OverflowException)
        {
            return null;
        }
    }

    public async Task SetAsync(string key, Verdict verdict)
    {
        try
        {
            var spans = string.Join(';', verdict.Spans.Select(s => $"{s.Start},{s.Length}"));
            await redis.ChatDatabase.StringSetAsync("Moderation:" + key, $"{verdict.Action}|{verdict.Category}|{spans}", Lifetime);
        }
        catch (Exception ex) when (ex is RedisException or TimeoutException)
        {
        }
    }

    private static Verdict Parse(string value)
    {
        var parts = value.Split('|');
        if (parts.Length != 3 || !Enum.TryParse<ModerationAction>(parts[0], out var action) || !Enum.IsDefined(action)) throw new FormatException();
        var spans = parts[2].Split(';', StringSplitOptions.RemoveEmptyEntries).Select(s => s.Split(','))
            .Select(p => p.Length == 2 ? new Span(int.Parse(p[0]), int.Parse(p[1])) : throw new FormatException()).ToList();
        return new Verdict(action, parts[1], spans);
    }
}
