using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Html;

namespace Booster.Labs.Site;

/// <summary>Sozlesme sayfalarinda ayar degerini yazar; doldurulmamis yer tutucuyu ("[[...]]") gozle gorulur isaretler.</summary>
public static class LegalHtml
{
    public static IHtmlContent Value(string? v)
    {
        var text = HtmlEncoder.Default.Encode(string.IsNullOrWhiteSpace(v) ? "[[?]]" : v);
        return new HtmlString(LegalInfo.IsPlaceholder(v) ? $"<mark class=\"ph\">{text}</mark>" : text);
    }

    /// <summary>E-posta: doluysa mailto baglantisi, degilse yer tutucu.</summary>
    public static IHtmlContent Email(string? v)
    {
        if (LegalInfo.IsPlaceholder(v)) return Value(v);
        var e = HtmlEncoder.Default.Encode(v!);
        return new HtmlString($"<a href=\"mailto:{e}\">{e}</a>");
    }
}
