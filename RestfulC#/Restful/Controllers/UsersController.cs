using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Restful.Auth;
using Restful.Data;
using Restful.Models;

namespace Restful.Controllers;

[ApiController]
[Route("api/users")]
public sealed class UsersController(UserRepository users) : ControllerBase
{
    [EnableRateLimiting(AuthLimit.Policy)]
    [HttpPost]
    public async Task<ActionResult<UserInfo>> SignUp(SignUpRequest req)
    {
        var nickname = req.Nickname.Trim();
        if (nickname.Length < 2)
            return BadRequest(new ErrorResponse("닉네임은 2~12자"));

        var id = await users.CreateAsync(req.LoginId, PasswordHasher.Hash(req.Password), nickname);
        if (id is null)
            return Conflict(new ErrorResponse("이미 사용 중인 아이디 또는 닉네임입니다."));

        var user = await users.GetAsync(id.Value);
        return CreatedAtAction(nameof(Get), new { id = id.Value }, user);
    }

    [Authorize]
    [HttpGet("me")]
    public Task<ActionResult<UserInfo>> Me() => Get(User.GetUserId());

    [Authorize]
    [HttpGet("{id:int}")]
    public async Task<ActionResult<UserInfo>> Get(int id)
    {
        var user = await users.GetAsync(id);
        return user is null ? NotFound(new ErrorResponse("유저가 없습니다.")) : user;
    }

    [Authorize]
    [HttpGet]
    public Task<PageResult<UserInfo>> Search(
        [FromQuery, StringLength(20)] string? q,
        [FromQuery, Range(1, 10000)] int page = 1)
        => users.SearchAsync(q, page);
}
