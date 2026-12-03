using System.Diagnostics;
using System.Text;
using ChatServer.Moderation;
using ModerationEval;

Console.OutputEncoding = Encoding.UTF8;
if (args is ["faults"]) return await FaultTest.RunAsync();
if (args is ["split", var source, var folder])
{
    Splitter.Run(source, folder);
    return 0;
}
var judgements = args is [_, _, _, _, "--judgements", var file] ? file : null;
if (args.Length != 4 && judgements == null)
{
    Console.WriteLine("ModerationEval faults");
    Console.WriteLine("ModerationEval split <문장.csv> <폴더>");
    Console.WriteLine("ModerationEval <문장.csv> <금칙어.txt> <예외.txt> <결과 폴더> [--judgements <판정.csv>]");
    return 1;
}

var rules = RuleModerator.Load(args[1], args[2]);
var (samples, unlabeled) = Dataset.Load(args[0]);
var judge = judgements == null ? null : new FileJudge(judgements, samples);
var service = new ModerationService(rules, new ModerationOptions(), judge);
await service.CheckAsync("준비");

var outcomes = new List<Outcome>();
foreach (var sample in samples)
{
    var watch = Stopwatch.StartNew();
    var result = await service.CheckAsync(sample.Text);
    var elapsed = watch.Elapsed.TotalMilliseconds;
    outcomes.Add(new Outcome(sample, result, !rules.Check(new NormalizedText(sample.Text)).Final, elapsed));
}

var title = $"규칙 {rules.Version}{(judge == null ? "" : " + " + judge.Version)}, {Path.GetFileName(args[0])}";
var report = Report.Build($"금칙어 검사 ({title})", outcomes, unlabeled);
if (judge != null)
{
    // LLM 판정만 썼을 때(규칙 없이)와 비교
    var alone = outcomes.Select(o => (o, j: judge.Get(o.Sample.Text)))
        .Select(x => x.o with { Result = new ModerationResult(x.j.Action, x.o.Sample.Text, x.j.Category, "llm"), NeedsLlm = true }).ToList();
    report += Environment.NewLine + Report.Build($"LLM 단독 ({judge.Version})", alone, unlabeled);
}
Console.WriteLine(report);
Directory.CreateDirectory(args[3]);
var name = Path.Combine(args[3], $"{DateTime.Now:yyyyMMdd-HHmmss}-{rules.Version}{(judge == null ? "" : "-" + judge.Version.Replace(':', '-'))}");
var utf8 = new UTF8Encoding(true);
File.WriteAllText(name + ".md", report, utf8);
File.WriteAllText(name + "-mistakes.csv", Report.Mistakes(outcomes), utf8);
return 0;
