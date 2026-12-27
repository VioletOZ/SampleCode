using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restful.Auth;
using Restful.Data;
using Restful.Models;

namespace Restful.Controllers;

[ApiController]
[Authorize]
[Route("api")]
public sealed class ItemsController(ItemRepository items, MailRepository mails, IWebHostEnvironment env) : ControllerBase
{
    [HttpGet("items")]
    public Task<IReadOnlyList<ItemInfo>> List() => items.ListAsync();

    [HttpGet("inventory")]
    public async Task<IReadOnlyList<InventoryItem>> Inventory()
    {
        var me = User.GetUserId();
        await mails.ReturnExpiredAsync(me);
        return await items.GetInventoryAsync(me);
    }

    // 테스트용 지급. Development 환경에서만 열림
    [HttpPost("inventory/grant")]
    public async Task<IActionResult> Grant(GrantRequest req)
    {
        if (!env.IsDevelopment())
            return NotFound();
        return await items.GrantAsync(User.GetUserId(), req.ItemId, req.Count)
            ? NoContent()
            : NotFound(new ErrorResponse("없는 아이템입니다."));
    }
}
