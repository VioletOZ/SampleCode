using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace ChatServer.Moderation;

public sealed partial class RuleModerator
{
    private sealed record Word(string Value, string Category, ModerationAction Action);

    private readonly List<Word> _words;
    private readonly List<string> _allowed;

    public string Version { get; }

    // 형식: 분류<TAB>mask|block<TAB>단어
    public RuleModerator(IEnumerable<string> banned, IEnumerable<string> allowed)
    {
        _words = Lines(banned).Select(Parse).ToList();
        _allowed = Lines(allowed).Select(w => new NormalizedText(w).Value).Where(w => w.Length > 0).ToList();

        var source = string.Join('\n', _words) + "\n--\n" + string.Join('\n', _allowed);
        Version = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(source)))[..8];
    }

    public static RuleModerator Load(string bannedPath, string allowedPath) =>
        new(File.ReadLines(bannedPath), File.ReadLines(allowedPath));

    public RuleVerdict Check(NormalizedText text)
    {
        if (IsTradeAd(text)) return new RuleVerdict(new Verdict(ModerationAction.Block, "광고", []), true);
        if (text.Value.Length == 0 || text.Value.All(NormalizedText.IsJamo) && text.Value.Distinct().Count() == 1)
            return new RuleVerdict(new Verdict(ModerationAction.Allow, "정상", []), true);

        var exceptions = _allowed.SelectMany(w => Find(text.Value, w)).ToList();
        var spans = new List<Span>();
        var category = "정상";
        foreach (var word in _words)
        {
            foreach (var span in Find(text.Value, word.Value))
            {
                if (!text.IsValidMatch(span) || exceptions.Any(e => Contains(e, span))) continue;
                if (word.Action == ModerationAction.Block)
                    return new RuleVerdict(new Verdict(ModerationAction.Block, word.Category, []), true);
                if (spans.Count == 0) category = word.Category;
                spans.Add(span);
            }
        }
        return new RuleVerdict(new Verdict(spans.Count > 0 ? ModerationAction.Mask : ModerationAction.Allow, category, spans), false);
    }

    private static bool IsTradeAd(NormalizedText text) =>
        TradeWords().IsMatch(text.Value) && (ContactWords().IsMatch(text.Value) || ContactPatterns().IsMatch(text.Original));

    public static IEnumerable<Span> Find(string text, string word)
    {
        for (var i = text.IndexOf(word, StringComparison.Ordinal); i >= 0; i = text.IndexOf(word, i + 1, StringComparison.Ordinal))
            yield return new Span(i, word.Length);
    }

    private static bool Contains(Span outer, Span inner) =>
        outer.Start <= inner.Start && inner.Start + inner.Length <= outer.Start + outer.Length;

    private static IEnumerable<string> Lines(IEnumerable<string> lines) =>
        lines.Select(l => l.Trim()).Where(l => l.Length > 0 && !l.StartsWith('#'));

    private static Word Parse(string line)
    {
        var parts = line.Split('\t');
        if (parts.Length != 3 || !Enum.TryParse<ModerationAction>(parts[1], true, out var action) || action == ModerationAction.Allow)
            throw new FormatException($"Invalid banned word line: {parts.Length} columns");
        var value = new NormalizedText(parts[2]).Value;
        if (value.Length == 0) throw new FormatException("Empty banned word");
        return new Word(value, parts[0], action);
    }

    [GeneratedRegex("팝니다|팔아요|삽니다|삽니당|현금거래|현거래|계정판매|계정거래|대리해드|대리합니다|쌀먹|무통장|싸게드려")]
    private static partial Regex TradeWords();

    [GeneratedRegex("카톡|카카오톡|오픈채팅|텔레그램|텔레|디스코드|디코|라인아이디|문자주세|연락주세")]
    private static partial Regex ContactWords();

    [GeneratedRegex(@"https?://|www\.|\.(com|net|kr|gg|me)\b|01[016789][-. ]?\d{3,4}[-. ]?\d{4}", RegexOptions.IgnoreCase)]
    private static partial Regex ContactPatterns();
}
