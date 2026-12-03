using System.Globalization;
using System.Text;

namespace ChatServer.Moderation;

// 비교용 문장. 글자마다 원문 위치를 기억해 원문의 해당 부분을 가릴 수 있다
public sealed class NormalizedText
{
    private readonly List<(int Start, int End, int Token)> _map = [];

    public string Original { get; }
    public string Value { get; }

    public NormalizedText(string text)
    {
        Original = ToValidNfc(text);
        var value = new StringBuilder(Original.Length);
        var token = 0;
        var separated = false;
        for (var i = 0; i < Original.Length; i++)
        {
            var c = Fold(Original[i]);
            if (!char.IsLetter(c))
            {
                // 보이지 않는 문자는 단어를 나누지 않는다
                separated |= char.GetUnicodeCategory(c) != UnicodeCategory.Format;
                continue;
            }
            if (separated && value.Length > 0) token++;
            if (!separated && value.Length > 0 && value[^1] == c)
            {
                _map[^1] = _map[^1] with { End = i + 1 };   // 반복 글자는 하나로
                continue;
            }
            separated = false;
            value.Append(c);
            _map.Add((i, i + 1, token));
        }
        Value = value.ToString();
    }

    public static bool IsJamo(char c) => c is >= 'ㄱ' and <= 'ㅣ';

    // 단어 경계를 넘는 일치("시 발")는 단어 전체일 때만 인정한다("2시 발표"는 제외)
    public bool IsValidMatch(Span span)
    {
        var end = span.Start + span.Length;
        if (_map[span.Start].Token != _map[end - 1].Token) return StartsToken(span.Start) && EndsToken(end - 1);
        // 초성 욕설은 앞뒤에 다른 자모가 없을 때만("ㅋㅅㅂ" 제외)
        if (!IsJamo(Value[span.Start]) || !IsJamo(Value[end - 1])) return true;
        return (StartsToken(span.Start) || !IsJamo(Value[span.Start - 1])) && (EndsToken(end - 1) || !IsJamo(Value[end]));
    }

    public string Mask(IEnumerable<Span> spans)
    {
        var result = new StringBuilder();
        var position = 0;
        foreach (var span in spans.OrderBy(s => s.Start))
        {
            var start = Math.Max(_map[span.Start].Start, position);
            var end = _map[span.Start + span.Length - 1].End;
            if (end <= position) continue;
            if (start > position || position == 0) result.Append(Original, position, start - position).Append("**");
            position = end;
        }
        return result.Append(Original, position, Original.Length - position).ToString();
    }

    private bool StartsToken(int index) => index == 0 || _map[index - 1].Token != _map[index].Token;

    private bool EndsToken(int index) => index == Value.Length - 1 || _map[index + 1].Token != _map[index].Token;

    private static char Fold(char c) => char.ToLowerInvariant(c is >= '\uFF01' and <= '\uFF5E' ? (char)(c - 0xFEE0) : c);

    // 짝이 맞지 않는 서러게이트가 있으면 Normalize가 예외를 낸다
    private static string ToValidNfc(string text) => Encoding.UTF8.GetString(Encoding.UTF8.GetBytes(text)).Normalize(NormalizationForm.FormC);
}
