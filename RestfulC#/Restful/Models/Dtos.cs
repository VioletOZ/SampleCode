using System.ComponentModel.DataAnnotations;

namespace Restful.Models;

public sealed record SignUpRequest(
    [Required, RegularExpression("^[A-Za-z0-9_]{4,20}$", ErrorMessage = "아이디는 영문/숫자/_ 4~20자")] string LoginId,
    [Required, StringLength(64, MinimumLength = 8, ErrorMessage = "비밀번호는 8~64자")] string Password,
    [Required, StringLength(12, MinimumLength = 2, ErrorMessage = "닉네임은 2~12자")] string Nickname);

public sealed record LoginRequest(
    [Required] string LoginId,
    [Required] string Password);

public sealed record LoginResponse(string Token, int ExpiresInSeconds, UserInfo User);

public sealed record UserInfo(int Id, string LoginId, string Nickname, DateTime CreatedDate, DateTime? LoginDate);

public sealed record MailItemRequest(
    [Range(1, int.MaxValue)] int ItemId,
    [Range(1, 1_000_000_000, ErrorMessage = "아이템 개수는 1~1,000,000,000")] int Count)
{
    public const int MaxSlots = 5;
}

public sealed record SendMailRequest(
    [Required, StringLength(20, MinimumLength = 2)] string To,
    [Required, StringLength(50, MinimumLength = 1, ErrorMessage = "제목은 1~50자")] string Title,
    [Required, StringLength(1000, MinimumLength = 1, ErrorMessage = "본문은 1~1000자")] string Body,
    [MaxLength(MailItemRequest.MaxSlots, ErrorMessage = "첨부 아이템은 최대 5개")] IReadOnlyList<MailItemRequest>? Items = null);

public sealed record GrantRequest(
    [Range(1, int.MaxValue)] int ItemId,
    [Range(1, 1_000_000, ErrorMessage = "지급 개수는 1~1,000,000")] int Count);

public sealed record ItemInfo(int Id, string Name);

public sealed record InventoryItem(int ItemId, string Name, ulong Count);

public sealed record MailItem(int Slot, int ItemId, string Name, int Count);

// ItemStatus: none / pending(받기 전) / claimed(받음) / returned(만료되어 보낸 사람에게 반환)
public sealed record MailSummary(long Id, int SenderId, string SenderNickname, string Title, DateTime CreatedDate, DateTime? ReadDate, string ItemStatus, DateTime ExpireDate);

public sealed record MailDetail(long Id, int SenderId, string SenderLoginId, string SenderNickname, string Title, string Body,
    DateTime CreatedDate, DateTime? ReadDate, string ItemStatus, DateTime? ItemDate, DateTime ExpireDate, IReadOnlyList<MailItem> Items);

public sealed record PageResult<T>(IReadOnlyList<T> Items, int Page, bool HasNext);

public sealed record MailListResponse(IReadOnlyList<MailSummary> Items, int Page, bool HasNext, int UnreadCount);

public sealed record ErrorResponse(string Message);
