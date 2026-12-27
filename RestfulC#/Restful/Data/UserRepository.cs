using MySqlConnector;
using Restful.Models;

namespace Restful.Data;

public sealed record UserCredential(int Id, string PasswordHash);

public sealed class UserRepository(MySqlDataSource db)
{
    public const int PageSize = 20;
    private const int DuplicateKeyError = 1062;
    private const string SelectColumns = "id, login_id, nickname, created_date, login_date";

    // 아이디·닉네임 중복이면 null
    public async Task<int?> CreateAsync(string loginId, string passwordHash, string nickname)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            "INSERT INTO web_user (login_id, password_hash, nickname) VALUES (@login_id, @hash, @nickname)", conn);
        cmd.Parameters.AddWithValue("@login_id", loginId);
        cmd.Parameters.AddWithValue("@hash", passwordHash);
        cmd.Parameters.AddWithValue("@nickname", nickname);
        try
        {
            await cmd.ExecuteNonQueryAsync();
            return (int)cmd.LastInsertedId;
        }
        catch (MySqlException ex) when (ex.Number == DuplicateKeyError)
        {
            return null;
        }
    }

    public async Task<UserCredential?> FindCredentialAsync(string loginId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand("SELECT id, password_hash FROM web_user WHERE login_id = @login_id", conn);
        cmd.Parameters.AddWithValue("@login_id", loginId);
        await using var reader = await cmd.ExecuteReaderAsync();
        return await reader.ReadAsync() ? new UserCredential(reader.GetInt32(0), reader.GetString(1)) : null;
    }

    public async Task UpdateLoginDateAsync(int id)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand("UPDATE web_user SET login_date = NOW() WHERE id = @id", conn);
        cmd.Parameters.AddWithValue("@id", id);
        await cmd.ExecuteNonQueryAsync();
    }

    public async Task<UserInfo?> GetAsync(int id)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand($"SELECT {SelectColumns} FROM web_user WHERE id = @id", conn);
        cmd.Parameters.AddWithValue("@id", id);
        await using var reader = await cmd.ExecuteReaderAsync();
        return await reader.ReadAsync() ? ReadUser(reader) : null;
    }

    // 아이디 일치를 닉네임 일치보다 우선
    public async Task<UserInfo?> FindByLoginIdOrNicknameAsync(string key)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            $"SELECT {SelectColumns} FROM web_user WHERE login_id = @key OR nickname = @key ORDER BY login_id = @key DESC LIMIT 1", conn);
        cmd.Parameters.AddWithValue("@key", key);
        await using var reader = await cmd.ExecuteReaderAsync();
        return await reader.ReadAsync() ? ReadUser(reader) : null;
    }

    // 아이디·닉네임 부분 일치. query가 비면 전체
    public async Task<PageResult<UserInfo>> SearchAsync(string? query, int page)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            $"SELECT {SelectColumns} FROM web_user " +
            "WHERE @pattern IS NULL OR login_id LIKE @pattern OR nickname LIKE @pattern " +
            "ORDER BY id LIMIT @limit OFFSET @offset", conn);
        cmd.Parameters.AddWithValue("@pattern", string.IsNullOrWhiteSpace(query) ? null : $"%{EscapeLike(query.Trim())}%");
        cmd.Parameters.AddWithValue("@limit", PageSize + 1);
        cmd.Parameters.AddWithValue("@offset", (page - 1) * PageSize);

        var items = new List<UserInfo>();
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            items.Add(ReadUser(reader));

        var hasNext = items.Count > PageSize;
        if (hasNext) items.RemoveAt(PageSize);
        return new PageResult<UserInfo>(items, page, hasNext);
    }

    private static string EscapeLike(string s) => s.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_");

    private static UserInfo ReadUser(MySqlDataReader r) => new(
        r.GetInt32(0), r.GetString(1), r.GetString(2), r.GetDateTime(3), r.IsDBNull(4) ? null : r.GetDateTime(4));
}
