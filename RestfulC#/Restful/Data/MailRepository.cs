using MySqlConnector;
using Restful.Models;

namespace Restful.Data;

public enum MailError { None, NotFound, NoItems, AlreadyClaimed, ItemsPending, NotEnoughItems }

public sealed record SendResult(MailError Error, long MailId = 0, int ShortItemId = 0);

// 본인(receiver_id) 메일만, 만료 메일 제외.
// 첨부 상태(item_status)는 조건부 UPDATE 한 번으로만 바꿔서 받기·반환이 한 번만 일어나게 한다.
public sealed class MailRepository(MySqlDataSource db)
{
    public const int PageSize = 20;
    public const int KeepDays = 30;

    private const string DetailSelect =
        "SELECT m.id, m.sender_id, IFNULL(u.login_id, ''), IFNULL(u.nickname, ''), m.title, m.body, " +
        "m.created_date, m.read_date, m.item_status, m.item_date, m.expire_date " +
        "FROM web_mail m LEFT JOIN web_user u ON u.id = m.sender_id " +
        "WHERE m.id = @id AND m.receiver_id = @me AND m.expire_date > NOW()";

    // 보낸 사람 인벤토리에서 차감 → 메일 + 첨부 저장. 하나라도 모자라면 전부 롤백
    public Task<SendResult> SendAsync(int senderId, int receiverId, string title, string body, IReadOnlyList<MailItemRequest> items) =>
        Transaction.RunAsync(db, async (conn, tx) =>
        {
            foreach (var item in items.OrderBy(i => i.ItemId))   // 같은 순서로 잠가 데드락 방지
            {
                await using var deduct = conn.Command(tx,
                    "UPDATE web_inventory SET count = count - @count WHERE user_id = @user AND item_id = @item AND count >= @count",
                    ("@count", item.Count), ("@user", senderId), ("@item", item.ItemId));
                if (await deduct.ExecuteNonQueryAsync() == 0)
                    return (new SendResult(MailError.NotEnoughItems, ShortItemId: item.ItemId), false);
            }

            await using var insert = conn.Command(tx,
                "INSERT INTO web_mail (sender_id, receiver_id, title, body, item_status, expire_date) " +
                "VALUES (@sender, @receiver, @title, @body, @status, NOW() + INTERVAL @days DAY)",
                ("@sender", senderId), ("@receiver", receiverId), ("@title", title), ("@body", body),
                ("@status", items.Count > 0 ? "pending" : "none"), ("@days", KeepDays));
            await insert.ExecuteNonQueryAsync();
            var mailId = insert.LastInsertedId;

            for (var i = 0; i < items.Count; i++)
            {
                await using var attach = conn.Command(tx,
                    "INSERT INTO web_mail_item (mail_id, slot, item_id, count) VALUES (@mail, @slot, @item, @count)",
                    ("@mail", mailId), ("@slot", i + 1), ("@item", items[i].ItemId), ("@count", items[i].Count));
                await attach.ExecuteNonQueryAsync();
            }
            return (new SendResult(MailError.None, mailId), true);
        });

    public async Task<MailListResponse> ListAsync(int me, int page)
    {
        await using var conn = await db.OpenConnectionAsync();

        var items = new List<MailSummary>();
        await using (var cmd = new MySqlCommand(
            "SELECT m.id, m.sender_id, IFNULL(u.nickname, ''), m.title, m.created_date, m.read_date, m.item_status, m.expire_date " +
            "FROM web_mail m LEFT JOIN web_user u ON u.id = m.sender_id " +
            "WHERE m.receiver_id = @me AND m.expire_date > NOW() ORDER BY m.id DESC LIMIT @limit OFFSET @offset", conn))
        {
            cmd.Parameters.AddWithValue("@me", me);
            cmd.Parameters.AddWithValue("@limit", PageSize + 1);
            cmd.Parameters.AddWithValue("@offset", (page - 1) * PageSize);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                items.Add(new MailSummary(r.GetInt64(0), r.GetInt32(1), r.GetString(2), r.GetString(3),
                    r.GetDateTime(4), r.IsDBNull(5) ? null : r.GetDateTime(5), r.GetString(6), r.GetDateTime(7)));
        }

        await using var countCmd = new MySqlCommand(
            "SELECT COUNT(*) FROM web_mail WHERE receiver_id = @me AND expire_date > NOW() AND read_date IS NULL", conn);
        countCmd.Parameters.AddWithValue("@me", me);
        var unread = Convert.ToInt32(await countCmd.ExecuteScalarAsync());

        var hasNext = items.Count > PageSize;
        if (hasNext) items.RemoveAt(PageSize);
        return new MailListResponse(items, page, hasNext, unread);
    }

    // 처음 읽을 때 read_date 기록
    public async Task<MailDetail?> ReadAsync(int me, long id)
    {
        await using var conn = await db.OpenConnectionAsync();

        await using (var update = new MySqlCommand(
            "UPDATE web_mail SET read_date = NOW() WHERE id = @id AND receiver_id = @me AND read_date IS NULL AND expire_date > NOW()", conn))
        {
            update.Parameters.AddWithValue("@id", id);
            update.Parameters.AddWithValue("@me", me);
            await update.ExecuteNonQueryAsync();
        }

        MailDetail? mail;
        await using (var cmd = new MySqlCommand(DetailSelect, conn))
        {
            cmd.Parameters.AddWithValue("@me", me);
            cmd.Parameters.AddWithValue("@id", id);
            await using var r = await cmd.ExecuteReaderAsync();
            if (!await r.ReadAsync()) return null;
            mail = new MailDetail(r.GetInt64(0), r.GetInt32(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                r.GetDateTime(6), r.IsDBNull(7) ? null : r.GetDateTime(7), r.GetString(8), r.IsDBNull(9) ? null : r.GetDateTime(9),
                r.GetDateTime(10), []);
        }

        return mail with { Items = await GetItemsAsync(conn, id) };
    }

    // 첨부 전체를 받는 사람 인벤토리로. 두 번 호출해도 두 번째는 AlreadyClaimed(아이템 변화 없음)
    public Task<MailError> ClaimAsync(int me, long id) =>
        Transaction.RunAsync(db, async (conn, tx) =>
        {
            await using var mark = conn.Command(tx,
                "UPDATE web_mail SET item_status = 'claimed', item_date = NOW() " +
                "WHERE id = @id AND receiver_id = @me AND item_status = 'pending' AND expire_date > NOW()",
                ("@id", id), ("@me", me));
            if (await mark.ExecuteNonQueryAsync() == 0)
            {
                await using var check = conn.Command(tx,
                    "SELECT item_status FROM web_mail WHERE id = @id AND receiver_id = @me AND expire_date > NOW()",
                    ("@id", id), ("@me", me));
                var status = await check.ExecuteScalarAsync() as string;
                var error = status switch { null => MailError.NotFound, "none" => MailError.NoItems, _ => MailError.AlreadyClaimed };
                return (error, false);
            }

            await AddMailItemsToInventoryAsync(conn, tx, id, "@me", me);
            return (MailError.None, true);
        });

    // 만료됐는데 받지 않은 첨부를 보낸 사람에게 반환. 보낸 사람·받는 사람이 우편함/인벤토리를 조회할 때 호출
    public async Task ReturnExpiredAsync(int me)
    {
        var ids = new List<(long Id, int SenderId)>();
        await using (var conn = await db.OpenConnectionAsync())
        await using (var cmd = new MySqlCommand(
            "SELECT id, sender_id FROM web_mail WHERE receiver_id = @me AND item_status = 'pending' AND expire_date <= NOW() " +
            "UNION SELECT id, sender_id FROM web_mail WHERE sender_id = @me AND item_status = 'pending' AND expire_date <= NOW()", conn))
        {
            cmd.Parameters.AddWithValue("@me", me);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                ids.Add((r.GetInt64(0), r.GetInt32(1)));
        }

        foreach (var (id, senderId) in ids)
        {
            await Transaction.RunAsync(db, async (conn, tx) =>
            {
                await using var mark = conn.Command(tx,
                    "UPDATE web_mail SET item_status = 'returned', item_date = NOW() " +
                    "WHERE id = @id AND item_status = 'pending' AND expire_date <= NOW()",
                    ("@id", id));
                if (await mark.ExecuteNonQueryAsync() == 0)
                    return (false, false);   // 그 사이 받았거나 다른 요청이 이미 반환함

                await AddMailItemsToInventoryAsync(conn, tx, id, "@sender", senderId);
                return (true, true);
            });
        }
    }

    public async Task<MailError> DeleteAsync(int me, long id)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            "DELETE FROM web_mail WHERE id = @id AND receiver_id = @me AND expire_date > NOW() AND item_status <> 'pending'", conn);
        cmd.Parameters.AddWithValue("@id", id);
        cmd.Parameters.AddWithValue("@me", me);
        if (await cmd.ExecuteNonQueryAsync() > 0)
            return MailError.None;

        await using var check = new MySqlCommand(
            "SELECT 1 FROM web_mail WHERE id = @id AND receiver_id = @me AND expire_date > NOW() AND item_status = 'pending'", conn);
        check.Parameters.AddWithValue("@id", id);
        check.Parameters.AddWithValue("@me", me);
        return await check.ExecuteScalarAsync() is null ? MailError.NotFound : MailError.ItemsPending;
    }

    private static async Task AddMailItemsToInventoryAsync(MySqlConnection conn, MySqlTransaction tx, long mailId, string userParam, int userId)
    {
        await using var add = conn.Command(tx,
            $"INSERT INTO web_inventory (user_id, item_id, count) " +
            $"SELECT {userParam}, src.item_id, src.add_count FROM (SELECT item_id, count AS add_count FROM web_mail_item WHERE mail_id = @mail) AS src " +
            "ORDER BY src.item_id " +
            "ON DUPLICATE KEY UPDATE count = web_inventory.count + src.add_count",
            (userParam, userId), ("@mail", mailId));
        await add.ExecuteNonQueryAsync();
    }

    private static async Task<IReadOnlyList<MailItem>> GetItemsAsync(MySqlConnection conn, long mailId)
    {
        await using var cmd = new MySqlCommand(
            "SELECT mi.slot, mi.item_id, i.name, mi.count FROM web_mail_item mi JOIN web_item i ON i.id = mi.item_id " +
            "WHERE mi.mail_id = @mail ORDER BY mi.slot", conn);
        cmd.Parameters.AddWithValue("@mail", mailId);
        await using var r = await cmd.ExecuteReaderAsync();
        var items = new List<MailItem>();
        while (await r.ReadAsync())
            items.Add(new MailItem(r.GetInt32(0), r.GetInt32(1), r.GetString(2), Convert.ToInt32(r.GetValue(3))));
        return items;
    }
}
