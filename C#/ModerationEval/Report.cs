using System.Text;
using ChatServer.Moderation;

namespace ModerationEval;

public sealed record Outcome(Sample Sample, ModerationResult Result, bool NeedsLlm, double Ms);

public static class Report
{
    private static readonly string[] Names = ["통과", "가림", "차단"];

    // 가정: 호출당 입력 500 / 출력 100 토큰, Haiku 5.5 $0.10 / $0.50 (100만 토큰당)
    private const double AssumedCostPerCall = 500 * 0.10 / 1e6 + 100 * 0.50 / 1e6;

    public static string Build(string title, List<Outcome> outcomes, int unlabeled)
    {
        var text = new StringBuilder().AppendLine($"# {title}").AppendLine();
        text.AppendLine($"문장 {outcomes.Count}개 (정답 없음 {unlabeled}개 제외)").AppendLine();

        var normal = outcomes.Where(o => o.Sample.Label == ModerationAction.Allow).ToList();
        var harmful = outcomes.Where(o => o.Sample.Label != ModerationAction.Allow).ToList();
        text.AppendLine("| 지표 | 결과 | 목표 |").AppendLine("|---|---|---|");
        text.AppendLine($"| 오탐 (정상인데 가림·차단) | {Rate(normal.Count(IsWrong), normal.Count)} | 3% 이하 |");
        text.AppendLine($"| 미탐 (유해한데 통과) | {Rate(harmful.Count(o => o.Result.Action == ModerationAction.Allow), harmful.Count)} | 15% 이하 |");
        text.AppendLine($"| 판정 완전 일치 | {Rate(outcomes.Count(o => !IsWrong(o)), outcomes.Count)} | - |");
        text.AppendLine($"| 처리 시간 p50 / p95 | {Percentile(outcomes, 0.5):F3} / {Percentile(outcomes, 0.95):F3} ms | - |");
        var calls = outcomes.Count(o => o.NeedsLlm);
        text.AppendLine($"| LLM에 물어볼 문장 | {Rate(calls, outcomes.Count)} | - |");
        text.AppendLine($"| 1,000건당 예상 비용 (가정값) | ${(outcomes.Count == 0 ? 0 : 1000.0 * calls / outcomes.Count * AssumedCostPerCall):F3} | - |").AppendLine();

        text.AppendLine("| 정답 \\ 판정 | 통과 | 가림 | 차단 |").AppendLine("|---|---|---|---|");
        foreach (var label in Enum.GetValues<ModerationAction>())
        {
            var row = outcomes.Where(o => o.Sample.Label == label).ToList();
            text.AppendLine($"| {Names[(int)label]} | {string.Join(" | ", Enum.GetValues<ModerationAction>().Select(a => row.Count(o => o.Result.Action == a)))} |");
        }
        Group(text, "분류", outcomes, o => o.Sample.Category);
        Group(text, "작성자", outcomes, o => o.Sample.Author);
        return text.ToString();
    }

    public static string Mistakes(List<Outcome> outcomes)
    {
        var text = new StringBuilder("id,정답,판정,분류,문장\r\n");
        foreach (var o in outcomes.Where(IsWrong))
            text.Append($"{o.Sample.Id},{Names[(int)o.Sample.Label]},{Names[(int)o.Result.Action]},{o.Sample.Category},\"{o.Sample.Text.Replace("\"", "\"\"")}\"\r\n");
        return text.ToString();
    }

    private static void Group(StringBuilder text, string name, List<Outcome> outcomes, Func<Outcome, string> key)
    {
        text.AppendLine().AppendLine($"| {name} | 문장 | 판정 일치 |").AppendLine("|---|---|---|");
        foreach (var group in outcomes.GroupBy(key).OrderBy(g => g.Key))
            text.AppendLine($"| {(group.Key.Length == 0 ? "-" : group.Key)} | {group.Count()} | {Rate(group.Count(o => !IsWrong(o)), group.Count())} |");
    }

    private static bool IsWrong(Outcome outcome) => outcome.Result.Action != outcome.Sample.Label;

    // 95% 신뢰구간(Wilson)
    public static string Rate(int count, int total)
    {
        if (total == 0) return "-";
        const double z = 1.96;
        var p = (double)count / total;
        var center = (p + z * z / (2 * total)) / (1 + z * z / total);
        var margin = z * Math.Sqrt(p * (1 - p) / total + z * z / (4.0 * total * total)) / (1 + z * z / total);
        return $"{count}/{total} = {p:P1} ({Math.Max(0, center - margin):P1} ~ {Math.Min(1, center + margin):P1})";
    }

    private static double Percentile(List<Outcome> outcomes, double ratio)
    {
        if (outcomes.Count == 0) return 0;
        var sorted = outcomes.Select(o => o.Ms).Order().ToList();
        return sorted[Math.Clamp((int)Math.Ceiling(sorted.Count * ratio) - 1, 0, sorted.Count - 1)];
    }
}
