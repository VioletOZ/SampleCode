using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Restful.Auth;
using Restful.Data;
using Restful.Models;

namespace Restful.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(UserRepository users, TokenStore tokens) : ControllerBase
{
    // 없는 아이디도 같은 시간만큼 해시 계산(아이디 존재 여부 노출 방지)
    private static readonly string DummyHash = PasswordHasher.Hash("dummy-password");

    [EnableRateLimiting(AuthLimit.Policy)]
    [HttpPost("login")]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest req)
    {
        var cred = await users.FindCredentialAsync(req.LoginId);
        var ok = PasswordHasher.Verify(req.Password, cred?.PasswordHash ?? DummyHash);
        if (cred is null || !ok)
            return Unauthorized(new ErrorResponse("아이디 또는 비밀번호가 올바르지 않습니다."));

        await users.UpdateLoginDateAsync(cred.Id);
        var token = await tokens.CreateAsync(cred.Id);
        var user = await users.GetAsync(cred.Id);
        return new LoginResponse(token, (int)TokenStore.Lifetime.TotalSeconds, user!);
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await tokens.DeleteAsync(User.GetToken());
        return NoContent();
    }
}
