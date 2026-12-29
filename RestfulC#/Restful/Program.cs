using System.Threading.RateLimiting;
using MySqlConnector;
using Restful.Auth;
using Restful.Data;
using StackExchange.Redis;

var builder = WebApplication.CreateBuilder(args);

// MySql 비밀번호는 user-secrets(ConnectionStrings:MySql)로 덮어쓴다
builder.Services.AddSingleton(_ => new MySqlDataSource(
    builder.Configuration.GetConnectionString("MySql") ?? throw new InvalidOperationException("ConnectionStrings:MySql 없음")));
builder.Services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(
    builder.Configuration.GetConnectionString("Redis") ?? throw new InvalidOperationException("ConnectionStrings:Redis 없음")));

builder.Services.AddSingleton<TokenStore>();
builder.Services.AddSingleton<UserRepository>();
builder.Services.AddSingleton<MailRepository>();
builder.Services.AddSingleton<ItemRepository>();

builder.Services.AddAuthentication(TokenAuthenticationHandler.SchemeName)
    .AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, TokenAuthenticationHandler>(
        TokenAuthenticationHandler.SchemeName, null);
builder.Services.AddAuthorization();

// 로그인·가입: 클라이언트 IP마다 1분에 10번(비밀번호 대입 방지), 넘으면 429
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(AuthLimit.Policy, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
