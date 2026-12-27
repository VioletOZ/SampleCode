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

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
