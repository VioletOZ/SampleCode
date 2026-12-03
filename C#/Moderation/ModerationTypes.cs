namespace ChatServer.Moderation;

public enum ModerationAction { Allow, Mask, Block }

// 정규화한 문장 기준 위치
public readonly record struct Span(int Start, int Length);

public sealed record Verdict(ModerationAction Action, string Category, IReadOnlyList<Span> Spans);

// Final이면 LLM에 묻지 않는다
public sealed record RuleVerdict(Verdict Verdict, bool Final);

public sealed record ModerationResult(ModerationAction Action, string Text, string Category, string Source);

public sealed record LlmJudgement(ModerationAction Action, string Category, IReadOnlyList<string> MaskTargets);

public interface ILlmJudge
{
    string Version { get; }
    Task<LlmJudgement> JudgeAsync(string text, CancellationToken cancellation);
}

public interface IVerdictCache
{
    Task<Verdict?> GetAsync(string key);
    Task SetAsync(string key, Verdict verdict);
}

public sealed class ModerationOptions
{
    public bool Enabled { get; set; }
    public string BannedPath { get; set; } = "Moderation/banned.example.txt";
    public string AllowedPath { get; set; } = "Moderation/allowed.example.txt";
    public int TimeoutMs { get; set; } = 800;
    public int MaxConcurrency { get; set; } = 20;
    public int BreakerFailures { get; set; } = 5;
    public int BreakerSeconds { get; set; } = 30;
}
