using System.Text;
using ChatServer.Moderation;

namespace ModerationEval;

public sealed record Sample(string Id, string Text, ModerationAction Label, string Category, string Author);

public static class Dataset
{
    private static readonly Dictionary<string, ModerationAction> Labels = new()
    {
        ["통과"] = ModerationAction.Allow, ["가림"] = ModerationAction.Mask, ["차단"] = ModerationAction.Block
    };

    // 열: id,text,label,category,author,note. 정답이 비어 있는 행은 세기만 하고 제외
    public static (List<Sample> Samples, int Unlabeled) Load(string path)
    {
        var samples = new List<Sample>();
        var unlabeled = 0;
        foreach (var row in Parse(File.ReadAllText(path, Encoding.UTF8)).Skip(1))
        {
            if (row.Count < 5 || row[1].Trim().Length == 0) continue;
            var label = row[2].Trim();
            if (label.Length == 0)
            {
                unlabeled++;
                continue;
            }
            if (!Labels.TryGetValue(label, out var action)) throw new FormatException($"{row[0]}: 알 수 없는 정답 '{label}'");
            samples.Add(new Sample(row[0], row[1], action, row[3].Trim(), row[4].Trim()));
        }
        return (samples, unlabeled);
    }

    internal static IEnumerable<List<string>> Parse(string text)
    {
        var row = new List<string>();
        var field = new StringBuilder();
        var quoted = false;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (quoted)
            {
                if (c != '"') field.Append(c);
                else if (i + 1 < text.Length && text[i + 1] == '"') field.Append(text[i++]);
                else quoted = false;
            }
            else if (c == '"') quoted = true;
            else if (c is ',' or '\n')
            {
                row.Add(field.ToString().TrimEnd('\r'));
                field.Clear();
                if (c == ',') continue;
                yield return row;
                row = [];
            }
            else field.Append(c);
        }
        if (field.Length == 0 && row.Count == 0) yield break;
        row.Add(field.ToString());
        yield return row;
    }
}
