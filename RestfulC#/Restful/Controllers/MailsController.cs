using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Restful.Auth;
using Restful.Data;
using Restful.Models;

namespace Restful.Controllers;

[ApiController]
[Authorize]
[Route("api/mails")]
public sealed class MailsController(MailRepository mails, UserRepository users) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Send(SendMailRequest req)
    {
        var items = req.Items ?? [];
        if (items.Select(i => i.ItemId).Distinct().Count() != items.Count)
            return BadRequest(new ErrorResponse("같은 아이템은 한 칸에만 넣을 수 있습니다."));

        var me = User.GetUserId();
        var receiver = await users.FindByLoginIdOrNicknameAsync(req.To.Trim());
        if (receiver is null)
            return NotFound(new ErrorResponse("받는 사람이 없습니다."));
        if (receiver.Id == me)
            return BadRequest(new ErrorResponse("자기 자신에게는 보낼 수 없습니다."));

        var result = await mails.SendAsync(me, receiver.Id, req.Title.Trim(), req.Body, items);
        if (result.Error == MailError.NotEnoughItems)
            return Conflict(new ErrorResponse($"아이템이 부족합니다. (아이템 {result.ShortItemId})"));

        return CreatedAtAction(nameof(Read), new { id = result.MailId },
            new { id = result.MailId, receiverId = receiver.Id, receiverNickname = receiver.Nickname });
    }

    [HttpGet]
    public async Task<MailListResponse> List([FromQuery, Range(1, 10000)] int page = 1)
    {
        var me = User.GetUserId();
        await mails.ReturnExpiredAsync(me);
        return await mails.ListAsync(me, page);
    }

    [HttpGet("{id:long}")]
    public async Task<ActionResult<MailDetail>> Read(long id)
    {
        var mail = await mails.ReadAsync(User.GetUserId(), id);
        return mail is null ? NotFound(new ErrorResponse("메일이 없습니다.")) : mail;
    }

    // 이미 받은 메일이면 409(인벤토리 변화 없음)
    [HttpPost("{id:long}/claim")]
    public async Task<IActionResult> Claim(long id) => await mails.ClaimAsync(User.GetUserId(), id) switch
    {
        MailError.None => NoContent(),
        MailError.NoItems => BadRequest(new ErrorResponse("첨부 아이템이 없는 메일입니다.")),
        MailError.AlreadyClaimed => Conflict(new ErrorResponse("이미 받은 아이템입니다.")),
        _ => NotFound(new ErrorResponse("메일이 없습니다.")),
    };

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id) => await mails.DeleteAsync(User.GetUserId(), id) switch
    {
        MailError.None => NoContent(),
        MailError.ItemsPending => Conflict(new ErrorResponse("받지 않은 아이템이 있어 삭제할 수 없습니다.")),
        _ => NotFound(new ErrorResponse("메일이 없습니다.")),
    };
}
