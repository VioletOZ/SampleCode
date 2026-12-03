using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;

namespace ChatServer.Moderation;

public sealed class ModerationService(RuleModerator rules, ModerationOptions options, ILlmJudge? judge = null, IVerdictCache? cache = null)
{
    private readonly SemaphoreSlim _slots = new(options.MaxConcurrency);
    private int _failures;
    private long _openUntil;
    private int _llm, _cached, _fallback, _masked, _blocked;

    public object Stats => new { llm = _llm, cache = _cached, fallback = _fallback, masked = _masked, blocked = _blocked };

    public async Task<ModerationResult> CheckAsync(string message)
    {
        var text = new NormalizedText(message);
        var rule = rules.Check(text);
        var (verdict, source) = rule.Final || judge == null ? (rule.Verdict, "rule") : await AskAsync(text, rule.Verdict, judge);

        if (verdict.Action == ModerationAction.Block) Interlocked.Increment(ref _blocked);
        if (verdict.Action == ModerationAction.Mask) Interlocked.Increment(ref _masked);
        var output = verdict.Action == ModerationAction.Mask ? text.Mask(verdict.Spans) : text.Original;
        return new ModerationResult(verdict.Action, output, verdict.Category, source);
    }

    private async Task<(Verdict, string)> AskAsync(NormalizedText text, Verdict rule, ILlmJudge llm)
    {
        // 정규화하면 같아도 원문이 다르면 뜻이 다를 수 있어 원문으로 구분한다
        var key = $"{rules.Version}:{llm.Version}:{Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text.Original)))}";
        if (cache != null && await cache.GetAsync(key) is { } hit && IsValid(hit, text))
        {
            Interlocked.Increment(ref _cached);
            return (Merge(rule, hit), "cache");
        }

        if (await CallAsync(llm, text.Original) is not { } judgement || ToVerdict(judgement, text) is not { } answer)
        {
            Interlocked.Increment(ref _fallback);
            return (rule, "fallback");
        }
        Interlocked.Increment(ref _llm);
        if (cache != null) await cache.SetAsync(key, answer);
        return (Merge(rule, answer), "llm");
    }

    private async Task<LlmJudgement?> CallAsync(ILlmJudge llm, string text)
    {
        if (!TryEnter()) return null;
        if (!_slots.Wait(0)) return null;

        var cancellation = new CancellationTokenSource(options.TimeoutMs);
        var call = Task.Run(() => llm.JudgeAsync(text, cancellation.Token));
        // 시간이 지나도 호출이 실제로 끝나야 자리를 돌려준다
        _ = call.ContinueWith(task =>
        {
            _ = task.Exception;
            _slots.Release();
            cancellation.Dispose();
        }, TaskScheduler.Default);

        try
        {
            var judgement = await call.WaitAsync(TimeSpan.FromMilliseconds(options.TimeoutMs));
            Volatile.Write(ref _failures, 0);
            return judgement;
        }
        catch (Exception)
        {
            if (Interlocked.Increment(ref _failures) >= options.BreakerFailures)
                Volatile.Write(ref _openUntil, Stopwatch.GetTimestamp() + options.BreakerSeconds * Stopwatch.Frequency);
            return null;
        }
    }

    // 연속 실패로 멈춘 뒤에는 하나만 보내 복구를 확인한다
    private bool TryEnter()
    {
        if (Volatile.Read(ref _failures) < options.BreakerFailures) return true;
        var until = Volatile.Read(ref _openUntil);
        var now = Stopwatch.GetTimestamp();
        return now >= until && Interlocked.CompareExchange(ref _openUntil, now + options.BreakerSeconds * Stopwatch.Frequency, until) == until;
    }

    private static Verdict? ToVerdict(LlmJudgement judgement, NormalizedText text)
    {
        if (!Enum.IsDefined(judgement.Action)) return null;
        if (judgement.Action != ModerationAction.Mask) return new Verdict(judgement.Action, judgement.Category, []);

        var spans = judgement.MaskTargets.Select(t => new NormalizedText(t).Value).Where(v => v.Length > 0)
            .SelectMany(v => RuleModerator.Find(text.Value, v)).Distinct().ToList();
        return spans.Count > 0 ? new Verdict(ModerationAction.Mask, judgement.Category, spans) : null;
    }

    // LLM은 더 엄격하게만 바꿀 수 있다(채팅 속 지시문으로 금칙어를 풀 수 없음)
    private static Verdict Merge(Verdict rule, Verdict answer)
    {
        if (answer.Action == ModerationAction.Mask && rule.Action == ModerationAction.Mask)
            return answer with { Spans = [.. rule.Spans, .. answer.Spans] };
        return answer.Action > rule.Action ? answer : rule;
    }

    private static bool IsValid(Verdict verdict, NormalizedText text) =>
        verdict.Spans.All(s => s.Start >= 0 && s.Length > 0 && s.Length <= text.Value.Length - s.Start);
}
