using System.Text;
using ChatServer.Moderation;

namespace ModerationEval;

// 정답·작성자 비율을 유지하며 반으로 나눈다. 시드를 고정해 다시 나눠도 같다
public static class Splitter
{
    private static readonly string[] Names = ["통과", "가림", "차단"];

    public static void Run(string path, string folder)
    {
        var (samples, unlabeled) = Dataset.Load(path);
        if (unlabeled > 0) throw new InvalidOperationException($"정답이 없는 문장이 {unlabeled}개 있습니다");

        var random = new Random(20261125);
        List<Sample> dev = [], test = [];
        foreach (var group in samples.GroupBy(s => (s.Label, s.Author)).OrderBy(g => g.Key.Label).ThenBy(g => g.Key.Author))
        {
            var shuffled = group.OrderBy(s => s.Id, StringComparer.Ordinal).ToArray();
            random.Shuffle(shuffled);
            foreach (var sample in shuffled) (dev.Count <= test.Count ? dev : test).Add(sample);
        }
        Directory.CreateDirectory(folder);
        Save(Path.Combine(folder, "dev.csv"), dev);
        Save(Path.Combine(folder, "test.csv"), test);
        Console.WriteLine($"조정용 {dev.Count}개, 최종 평가용 {test.Count}개");
    }

    private static void Save(string path, List<Sample> samples)
    {
        if (File.Exists(path)) throw new InvalidOperationException($"이미 있습니다: {path}");
        var text = new StringBuilder("id,text,label,category,author,note\r\n");
        foreach (var s in samples)
            text.Append($"{s.Id},\"{s.Text.Replace("\"", "\"\"")}\",{Names[(int)s.Label]},{s.Category},{s.Author},\r\n");
        File.WriteAllText(path, text.ToString(), new UTF8Encoding(true));
    }
}
