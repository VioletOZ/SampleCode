using MySqlConnector;

namespace Restful.Data;

public static class Transaction
{
    private const int MaxAttempts = 3;

    // work가 Commit=false를 돌려주면 롤백. 데드락이면 처음부터 다시 실행(롤백된 상태라 재실행해도 안전)
    public static async Task<T> RunAsync<T>(MySqlDataSource db, Func<MySqlConnection, MySqlTransaction, Task<(T Result, bool Commit)>> work)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                await using var conn = await db.OpenConnectionAsync();
                await using var tx = await conn.BeginTransactionAsync();
                var (result, commit) = await work(conn, tx);
                if (commit) await tx.CommitAsync();
                else await tx.RollbackAsync();
                return result;
            }
            catch (MySqlException ex) when (ex.ErrorCode == MySqlErrorCode.LockDeadlock && attempt < MaxAttempts)
            {
            }
        }
    }

    public static MySqlCommand Command(this MySqlConnection conn, MySqlTransaction tx, string sql, params (string Name, object? Value)[] args)
    {
        var cmd = new MySqlCommand(sql, conn, tx);
        foreach (var (name, value) in args)
            cmd.Parameters.AddWithValue(name, value);
        return cmd;
    }
}
