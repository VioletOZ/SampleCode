using System.Text;
using ChatServer.Moderation;

namespace ModerationEval;

// 미리 받아 둔 LLM 판정(id,판정,분류,가릴단어)을 문장별로 돌려준다
public sealed class FileJudge : ILlmJudge
{
    private static readonly Dictionary<string, ModerationAction> Actions = new()
    {
        ["통과"] = ModerationAction.Allow, ["가림"] = ModerationAction.Mask, ["차단"] = ModerationAction.Block
    };

    private readonly Dictionary<string, LlmJudgement> _byText = [];

    public FileJudge(string path, IEnumerable<Sample> samples)
    {
        Version = "file:" + Path.GetFileNameWithoutExtension(path);
        var texts = samples.ToDictionary(s => s.Id, s => s.Text);
        foreach (var row in Dataset.Parse(File.ReadAllText(path, Encoding.UTF8)).Skip(1).Where(r => r.Count >= 4))
        {
            if (!texts.TryGetValue(row[0], out var text)) throw new FormatException($"{row[0]}: 문장 파일에 없는 id");
            if (!Actions.TryGetValue(row[1].Trim(), out var action)) throw new FormatException($"{row[0]}: 알 수 없는 판정 '{row[1]}'");
            var targets = row[3].Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            _byText[text] = new LlmJudgement(action, row[2].Trim(), targets);
        }
        if (_byText.Count != texts.Count) throw new FormatException($"판정 {_byText.Count}개 / 문장 {texts.Count}개");
    }

    public string Version { get; }

    public LlmJudgement Get(string text) => _byText[text];

    public Task<LlmJudgement> JudgeAsync(string text, CancellationToken cancellation) => Task.FromResult(_byText[text]);
}
