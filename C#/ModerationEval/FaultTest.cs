using System.Diagnostics;
using ChatServer.Moderation;

namespace ModerationEval;

// 가짜 LLM은 장애만 흉내 낸다. 품질 측정에는 쓰지 않는다
public sealed class FakeJudge(Func<string, CancellationToken, Task<LlmJudgement>> behavior) : ILlmJudge
{
    private int _calls, _running, _peak;

    public string Version => "fake";
    public int Calls => _calls;
    public int Peak => _peak;

    public async Task<LlmJudgement> JudgeAsync(string text, CancellationToken cancellation)
    {
        Interlocked.Increment(ref _calls);
        var running = Interlocked.Increment(ref _running);
        for (var peak = _peak; running > peak; peak = _peak) Interlocked.CompareExchange(ref _peak, running, peak);
        try
        {
            return await behavior(text, cancellation);
        }
        finally
        {
            Interlocked.Decrement(ref _running);
        }
    }
}

public sealed class MemoryCache : IVerdictCache
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, Verdict> _items = new();

    public int Count => _items.Count;
    public Task<Verdict?> GetAsync(string key) => Task.FromResult(_items.GetValueOrDefault(key));

    public Task SetAsync(string key, Verdict verdict)
    {
        _items[key] = verdict;
        return Task.CompletedTask;
    }
}

public static class FaultTest
{
    private static int _total, _failed;

    private static readonly RuleModerator Rules = new(
        ["욕설\tmask\t나쁜말", "욕설\tmask\t나쁨", "욕설\tmask\tㄴㅂ", "혐오\tblock\t금지단어"], ["나쁜말씀"]);

    public static async Task<int> RunAsync()
    {
        CheckRules();
        await CheckAnswersAsync();
        await CheckFaultsAsync();
        Console.WriteLine($"{_total}항목, 실패 {_failed}");
        return _failed == 0 ? 0 : 1;
    }

    private static void CheckRules()
    {
        Masks("가림", "이 나쁜말 뭐야", "이 ** 뭐야");
        Masks("띄어쓰기", "나 쁜 말 진짜", "** 진짜");
        Masks("기호", "나.쁜-말", "**");
        Masks("숫자", "나1쁜2말", "**");
        Masks("보이지 않는 문자", "나\u200B쁜말", "**");
        Masks("반복", "나나쁜쁜말말말", "**");
        Masks("여러 번", "나쁜말 a 나쁜말", "** a **");
        Masks("붙어 있으면 하나로", "나쁜말나쁨", "**");
        Masks("초성", "ㄴㅂ 졌다", "** 졌다");
        Masks("초성 붙여쓰기", "ㄴㅂ또졌네", "**또졌네");
        Masks("전각", "ＡＢ나쁨ＣＤ", "ＡＢ**ＣＤ");
        Masks("분해된 한글", "나쁜말".Normalize(System.Text.NormalizationForm.FormD), "**");
        Masks("이모지 사이", "😀나쁜말😀", "😀**😀");
        foreach (var text in new[] { "나쁜말씀", "하나 쁜말투", "ㅋㄴㅂㅋ", "ㅋㅋㅋㅋ", "123 !!", "", "\uD800 깨진 문자" }) Allows(text);
        Check("차단", Run("금 지 단 어").Action == ModerationAction.Block);
        Check("거래 광고", Run("계정 팝니다 카톡 주세요").Action == ModerationAction.Block);
        Check("거래만", Run("이 검 팝니다").Action == ModerationAction.Allow);
        Check("링크만", Run("공략 https://example.com").Action == ModerationAction.Allow);
        Check("형식 오류", Throws(() => new RuleModerator(["욕설 mask 단어"], [])));
        Check("규칙 버전", new RuleModerator(["욕설\tmask\t가"], []).Version != new RuleModerator(["욕설\tblock\t가"], []).Version);
        for (var seed = 0; seed < 20000; seed++) RandomText(seed);
        Check("무작위 문장 2만 개 예외 없음", true);
    }

    private static async Task CheckAnswersAsync()
    {
        Check("LLM 차단", (await Ask(Answer(ModerationAction.Block), "안녕")).Action == ModerationAction.Block);
        Check("LLM 가림", (await Ask(Answer(ModerationAction.Mask, "안녕"), "안녕 하세요")).Text == "** 하세요");
        Check("금칙어는 풀 수 없음", (await Ask(Answer(ModerationAction.Allow), "나쁜말")).Text == "**");
        Check("가림 합침", (await Ask(Answer(ModerationAction.Mask, "안녕"), "나쁜말 안녕")).Text == "** **");
        Check("없는 단어 가림은 실패 처리", (await Ask(Answer(ModerationAction.Mask, "없는말"), "나쁜말")) is { Source: "fallback", Text: "**" });
        Check("잘못된 판정값은 실패 처리", (await Ask(Answer((ModerationAction)9), "안녕")).Source == "fallback");

        var judge = Fake(Answer(ModerationAction.Block));
        var cache = new MemoryCache();
        var service = new ModerationService(Rules, new ModerationOptions(), judge, cache);
        Check("처음은 LLM", (await service.CheckAsync("안녕")).Source == "llm");
        Check("두 번째는 캐시", await service.CheckAsync("안녕") is { Source: "cache", Action: ModerationAction.Block } && judge.Calls == 1);
        await service.CheckAsync("금지단어");
        await service.CheckAsync("ㅋㅋㅋ");
        Check("확실하면 LLM 호출 없음", judge.Calls == 1);
    }

    private static async Task CheckFaultsAsync()
    {
        await Fault("응답 5초 지연", async (_, token) => { await Task.Delay(5000, token); return Pass(); });
        await Fault("취소를 무시하는 지연", async (_, _) => { await Task.Delay(1500); return Pass(); });
        await Fault("스레드를 막는 지연", (_, _) => { Thread.Sleep(1500); return Task.FromResult(Pass()); });
        await Fault("연결 실패", (_, _) => throw new HttpRequestException());
        await Fault("호출 제한", (_, _) => Task.FromException<LlmJudgement>(new InvalidOperationException("429")));
        await Fault("응답 없음(null)", (_, _) => Task.FromResult<LlmJudgement>(null!));

        var cache = new MemoryCache();
        var failing = new ModerationService(Rules, new ModerationOptions(), Fake((_, _) => throw new HttpRequestException()), cache);
        await failing.CheckAsync("안녕");
        Check("실패는 캐시하지 않음", cache.Count == 0);

        var healthy = false;
        var judge = Fake((_, _) => healthy ? Task.FromResult(Pass()) : throw new HttpRequestException());
        var service = new ModerationService(Rules, new ModerationOptions { BreakerSeconds = 1 }, judge);
        for (var i = 0; i < 20; i++) await service.CheckAsync("문장" + i);
        Check("연속 5회 실패 후 호출 중단", judge.Calls == 5);
        await Task.Delay(1100);
        await Task.WhenAll(Enumerable.Range(0, 20).Select(i => service.CheckAsync("확인" + i)));
        Check("복구 확인은 1건만", judge.Calls == 6);
        healthy = true;
        await Task.Delay(1100);
        Check("복구되면 다시 사용", (await service.CheckAsync("복구")).Source == "llm" && (await service.CheckAsync("정상")).Source == "llm");

        var slow = Fake(async (_, _) => { await Task.Delay(400); return Pass(); });
        var limited = new ModerationService(Rules, new ModerationOptions(), slow);
        var results = await Task.WhenAll(Enumerable.Range(0, 100).Select(i => limited.CheckAsync("동시" + i)));
        Check("동시 100건에서 호출 20 이하", slow.Peak <= 20 && results.Length == 100);
        await Task.Delay(600);
        Check("자리 반환", (await limited.CheckAsync("다음")).Source == "llm");

        var stuck = Fake(async (_, _) => { await Task.Delay(1500); return Pass(); });
        var held = new ModerationService(Rules, new ModerationOptions { TimeoutMs = 100, MaxConcurrency = 2, BreakerFailures = 100 }, stuck);
        for (var i = 0; i < 6; i++) await held.CheckAsync("걸림" + i);
        Check("끝나지 않은 호출도 상한에 포함", stuck.Peak <= 2);
    }

    private static async Task Fault(string name, Func<string, CancellationToken, Task<LlmJudgement>> behavior)
    {
        var watch = Stopwatch.StartNew();
        var service = new ModerationService(Rules, new ModerationOptions(), Fake(behavior));
        var masked = await service.CheckAsync("나쁜말 안녕");
        var first = watch.ElapsedMilliseconds;
        var allowed = await service.CheckAsync("안녕");
        Check($"{name}: 금칙어는 가리고 나머지는 통과 ({first}ms)",
            masked is { Source: "fallback", Text: "** 안녕" } && allowed is { Source: "fallback", Action: ModerationAction.Allow } && first < 1200);
    }

    private static void RandomText(int seed)
    {
        var random = new Random(seed);
        const string alphabet = "나쁜말씀쁨ㄴㅂㅋa1 .\u200B\uD83D\uDE00\uD800금지단어";
        Run(new string(Enumerable.Range(0, random.Next(0, 30)).Select(_ => alphabet[random.Next(alphabet.Length)]).ToArray()));
    }

    private static ModerationResult Run(string text) => new ModerationService(Rules, new ModerationOptions()).CheckAsync(text).Result;
    private static Task<ModerationResult> Ask(LlmJudgement answer, string text) => new ModerationService(Rules, new ModerationOptions(), Fake(answer)).CheckAsync(text);
    private static FakeJudge Fake(LlmJudgement answer) => new((_, _) => Task.FromResult(answer));
    private static FakeJudge Fake(Func<string, CancellationToken, Task<LlmJudgement>> behavior) => new(behavior);
    private static LlmJudgement Answer(ModerationAction action, params string[] targets) => new(action, "시험", targets);
    private static LlmJudgement Pass() => Answer(ModerationAction.Allow);
    private static void Masks(string name, string text, string expected) => Check($"{name}: {expected}", Run(text) is { Action: ModerationAction.Mask } r && r.Text == expected);
    private static void Allows(string text) => Check($"통과: {text.Length}자", Run(text).Action == ModerationAction.Allow);

    private static bool Throws(Action action)
    {
        try
        {
            action();
            return false;
        }
        catch (FormatException)
        {
            return true;
        }
    }

    private static void Check(string name, bool ok)
    {
        _total++;
        if (ok) return;
        _failed++;
        Console.WriteLine($"실패: {name}");
    }
}
