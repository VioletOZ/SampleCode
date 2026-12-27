using MySqlConnector;
using Restful.Models;

namespace Restful.Data;

public sealed class ItemRepository(MySqlDataSource db)
{
    public async Task<IReadOnlyList<ItemInfo>> ListAsync()
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand("SELECT id, name FROM web_item ORDER BY id", conn);
        await using var reader = await cmd.ExecuteReaderAsync();
        var items = new List<ItemInfo>();
        while (await reader.ReadAsync())
            items.Add(new ItemInfo(reader.GetInt32(0), reader.GetString(1)));
        return items;
    }

    public async Task<IReadOnlyList<InventoryItem>> GetInventoryAsync(int userId)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            "SELECT i.id, i.name, inv.count FROM web_inventory inv JOIN web_item i ON i.id = inv.item_id " +
            "WHERE inv.user_id = @user AND inv.count > 0 ORDER BY inv.item_id", conn);
        cmd.Parameters.AddWithValue("@user", userId);
        await using var reader = await cmd.ExecuteReaderAsync();
        var items = new List<InventoryItem>();
        while (await reader.ReadAsync())
            items.Add(new InventoryItem(reader.GetInt32(0), reader.GetString(1), reader.GetUInt64(2)));
        return items;
    }

    // 없는 아이템이면 false
    public async Task<bool> GrantAsync(int userId, int itemId, int count)
    {
        await using var conn = await db.OpenConnectionAsync();
        await using var cmd = new MySqlCommand(
            "INSERT INTO web_inventory (user_id, item_id, count) SELECT @user, id, @count FROM web_item WHERE id = @item " +
            "ON DUPLICATE KEY UPDATE count = web_inventory.count + @count", conn);
        cmd.Parameters.AddWithValue("@user", userId);
        cmd.Parameters.AddWithValue("@item", itemId);
        cmd.Parameters.AddWithValue("@count", count);
        return await cmd.ExecuteNonQueryAsync() > 0;
    }
}
