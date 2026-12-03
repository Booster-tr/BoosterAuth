using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Unicode;
using Microsoft.AspNetCore.Html;

namespace Booster.Labs.Site;

/// <summary>
/// SEO: sayfadaki SSS ve JSON-LD (schema.org) verisi. SSS TEK yerde: ana sayfa bu listeyi basar, FAQPage ayni metni yazar
/// (Google, isaretlenen SSS'nin sayfada birebir gorunmesini ister). JSON-LD bir veri blogudur (calistirilmaz), bu yuzden
/// CSP'deki script-src 'self' onu engellemez.
/// Icerik kurali SiteCatalog ile ayni: bolum/dunya SAYISI yazilmaz; puan/yorum (aggregateRating) UYDURULMAZ.
/// </summary>
public static class SiteSeo
{
    /// <summary>Ana sayfa metninin son anlamli degisikligi (sitemap lastmod). Ana sayfa metni degisince guncelle.</summary>
    public static readonly DateOnly HomeUpdated = new(2026, 12, 3);

    public static DateOnly LastModified(SiteCatalog.Page page) => page.Legal ? SiteCatalog.LegalUpdated : HomeUpdated;

    /// <summary>SSS: soru + HTML cevap. Cevapta "{home}" = dilin ana adresi ("/tr"; JSON-LD'de mutlak adres).</summary>
    public sealed record Faq(string Question, string AnswerHtml);

    private static readonly Dictionary<string, Faq[]> Faqs = new()
    {
        ["tr"] =
        [
            new("Block Boosters nasıl bir oyun?",
                "Block Boosters, ücretsiz ve fizik tabanlı bir kule ve blok yıkma oyunu. Masadaki bloklara dokunup top fırlatır, kuleleri ve kaleleri yıkarsın. Cam ve buz tek vuruşta kırılır; tahta, taş ve metali masadan itip düşürmen gerekir. Hangi bloğa, hangi sırayla vuracağını düşündükçe her bölüm küçük bir bulmacaya döner."),
            new("Block Boosters ücretsiz mi?",
                "Evet, ücretsiz indirilip oynanır. İsteğe bağlı uygulama içi satın almalar ve reklamlar vardır; ödüllü reklam izlemek tamamen senin seçimin."),
            new("Nasıl oynanıyor?",
                "Masadaki bir bloğa dokunursun, top atıcıdan dümdüz oraya uçar. Sürükleyip nişan almak yok. Masadaki bütün blokları kırınca ya da düşürünce bölüm biter; az atışla bitirirsen daha çok yıldız kaparsın."),
            new("Hangi telefonlarda oynanır?",
                "Android ve iOS (iPhone) telefonlarda. Google Play ve App Store'da yakında."),
            new("İnternetsiz oynanır mı?",
                "Hayır. İlerlemen ve satın aldıkların oyun hesabında, sunucuda saklanır; telefon değiştirsen de kaybolmaz. Bu yüzden giriş yapman ve internete bağlı olman gerekir."),
            new("Kale modu nedir?",
                "Kendi kaleni blok blok kurarsın, diğer oyuncuların kalelerine saldırıp yıkmaya çalışırsın. Haftalık turnuvada grubunla yarışır, ligde Bronz'dan Şampiyon'a tırmanırsın."),
            new("Canlar nasıl doluyor?",
                "Kaybettiğin canlar zamanla kendiliğinden dolar. Beklemek istemezsen sınırsız can güçlendiricisi var."),
            new("Hesabımı nasıl silerim?",
                "Adımlar <a href=\"{home}/legal/delete-account\">Hesap ve veri silme</a> sayfasında. Hangi verileri neden işlediğimiz <a href=\"{home}/legal/privacy\">Gizlilik Politikası</a>'nda."),
        ],
        ["en"] =
        [
            new("What kind of game is Block Boosters?",
                "Block Boosters is a free physics-based game about knocking down towers and smashing blocks. Tap the blocks on the table to launch the ball and bring towers and castles down. Glass and ice shatter in one hit; wood, stone and metal have to be pushed off the table. Working out which block to hit, and in what order, turns every level into a small physics puzzle."),
            new("Is Block Boosters free?",
                "Yes, it's free to download and play. There are optional in-app purchases and ads; watching rewarded ads is entirely your call."),
            new("How do you play?",
                "Tap a block on the table and the ball flies straight there from your launcher. No dragging, no aiming. The level ends when every block is broken or knocked off the table; finish in fewer shots for more stars."),
            new("Which phones can I play on?",
                "Android and iOS (iPhone) phones. Coming soon to Google Play and the App Store."),
            new("Can I play offline?",
                "No. Your progress and purchases are stored on the server in your game account, so they're safe even if you switch phones. That's why you need to sign in and be online."),
            new("What is Castle mode?",
                "Build your own castle block by block and attack other players' castles to knock them down. Compete with your group in the weekly tournament and climb the leagues from Bronze to Champion."),
            new("How do lives refill?",
                "Lost lives refill on their own over time. If you don't want to wait, there's an unlimited lives booster."),
            new("How do I delete my account?",
                "The steps are on the <a href=\"{home}/legal/delete-account\">Account and data deletion</a> page. Which data we process and why is in the <a href=\"{home}/legal/privacy\">Privacy Policy</a>."),
        ],
    };

    public static IReadOnlyList<Faq> FaqFor(string lang) =>
        Faqs.TryGetValue(lang, out var f) ? f : Faqs[SiteCatalog.FallbackLanguage];

    /// <summary>Sayfada gosterilecek cevap (goreli baglantilar).</summary>
    public static IHtmlContent Answer(Faq faq, string lang) => new HtmlString(faq.AnswerHtml.Replace("{home}", $"/{lang}"));

    // ---------------------------------------------------------------- JSON-LD
    private static readonly string[] Screens = ["play-forest", "play-harbor", "play-volcano", "castle", "tournament"];

    // Turkce harfler kacislanmasin (okunur kalsin); <, >, & yine < gibi kacislanir: </script> ile blok kirilamaz.
    private static readonly JsonSerializerOptions Json = new()
    {
        Encoder = JavaScriptEncoder.Create(UnicodeRanges.All),
        WriteIndented = false,
    };

    /// <summary>Sayfanin JSON-LD blogu (@graph). Ana sayfa: WebSite + VideoGame + FAQPage; sozlesmeler: WebPage + BreadcrumbList.</summary>
    public static IHtmlContent JsonLd(SitePageModel m, SiteOptions options)
    {
        var baseUrl = options.PublicUrl.TrimEnd('/');
        var lang = m.Lang;
        var page = m.Page;
        var home = $"{baseUrl}/{lang}";
        var url = baseUrl + page.Path(lang);
        var siteId = $"{baseUrl}/#website";
        var gameId = $"{baseUrl}/#game";
        var orgId = $"{baseUrl}/#publisher";

        var graph = new JsonArray
        {
            new JsonObject
            {
                ["@type"] = "WebSite",
                ["@id"] = siteId,
                ["url"] = home,
                ["name"] = SiteCatalog.GameName,
                ["description"] = SiteCatalog.Home.Description(lang),
                ["inLanguage"] = lang,
                ["publisher"] = new JsonObject { ["@id"] = orgId },
            },
            new JsonObject
            {
                // Marka (sirket degil): yayinci adi oyunun adi.
                ["@type"] = "Organization",
                ["@id"] = orgId,
                ["name"] = SiteCatalog.GameName,
                ["url"] = home,
                ["logo"] = $"{baseUrl}/img/bb/logo-360.png",
                ["email"] = options.ContactEmail,
            },
        };

        if (page == SiteCatalog.Home)
        {
            graph.Add(new JsonObject
            {
                ["@type"] = "WebPage",
                ["@id"] = url + "#page",
                ["url"] = url,
                ["name"] = page.SeoTitle(lang),
                ["description"] = page.Description(lang),
                ["inLanguage"] = lang,
                ["isPartOf"] = new JsonObject { ["@id"] = siteId },
                ["about"] = new JsonObject { ["@id"] = gameId },
                ["primaryImageOfPage"] = $"{baseUrl}/img/bb/og.jpg",
            });
            graph.Add(Game(lang, url, baseUrl, gameId, orgId));
            graph.Add(FaqPage(lang, url, home));
        }
        else
        {
            graph.Add(new JsonObject
            {
                ["@type"] = "WebPage",
                ["@id"] = url + "#page",
                ["url"] = url,
                ["name"] = page.SeoTitle(lang),
                ["description"] = page.Description(lang),
                ["inLanguage"] = lang,
                ["isPartOf"] = new JsonObject { ["@id"] = siteId },
                ["dateModified"] = LastModified(page).ToString("yyyy-MM-dd"),
                ["breadcrumb"] = new JsonObject { ["@id"] = url + "#breadcrumb" },
            });
            graph.Add(Breadcrumb(lang, page, url, baseUrl));
        }

        var root = new JsonObject { ["@context"] = "https://schema.org", ["@graph"] = graph };
        return new HtmlString($"<script type=\"application/ld+json\">{root.ToJsonString(Json)}</script>");
    }

    private static JsonObject Game(string lang, string url, string baseUrl, string gameId, string orgId)
    {
        var tr = lang == "tr";
        var screenshots = new JsonArray();
        foreach (var s in Screens) screenshots.Add($"{baseUrl}/img/bb/shots/{s}.webp");

        return new JsonObject
        {
            // VideoGame, SoftwareApplication'in alt turudur; MobileApplication ile birlikte isletim sistemi/kategori alanlari gecerli.
            ["@type"] = new JsonArray("VideoGame", "MobileApplication"),
            ["@id"] = gameId,
            ["name"] = SiteCatalog.GameName,
            ["url"] = url,
            ["description"] = SiteCatalog.Home.Description(lang),
            ["image"] = $"{baseUrl}/img/bb/og.jpg",
            ["screenshot"] = screenshots,
            ["genre"] = tr
                ? new JsonArray("Fizik", "Bulmaca", "Gündelik", "Aksiyon")
                : new JsonArray("Physics", "Puzzle", "Casual", "Action"),
            ["keywords"] = SiteCatalog.T(lang, "page.home.keywords"),
            ["gamePlatform"] = new JsonArray("Android", "iOS"),
            ["operatingSystem"] = "Android, iOS",
            ["applicationCategory"] = "GameApplication",
            ["applicationSubCategory"] = tr ? "Fizik bulmaca oyunu" : "Physics puzzle game",
            ["playMode"] = new JsonArray("https://schema.org/SinglePlayer", "https://schema.org/MultiPlayer"),
            ["inLanguage"] = new JsonArray("tr", "en"),
            ["isAccessibleForFree"] = true,
            ["offers"] = new JsonObject
            {
                ["@type"] = "Offer",
                ["price"] = "0",
                ["priceCurrency"] = "TRY",
                ["category"] = "free",
                ["description"] = tr
                    ? "Ücretsiz; uygulama içi satın alma ve reklam içerir."
                    : "Free to play; contains in-app purchases and ads.",
            },
            ["publisher"] = new JsonObject { ["@id"] = orgId },
            ["author"] = new JsonObject { ["@id"] = orgId },
        };
    }

    private static JsonObject FaqPage(string lang, string url, string home)
    {
        var items = new JsonArray();
        foreach (var f in FaqFor(lang))
            items.Add(new JsonObject
            {
                ["@type"] = "Question",
                ["name"] = f.Question,
                ["acceptedAnswer"] = new JsonObject
                {
                    ["@type"] = "Answer",
                    ["text"] = f.AnswerHtml.Replace("{home}", home),
                },
            });
        return new JsonObject
        {
            ["@type"] = "FAQPage",
            ["@id"] = url + "#faq",
            ["url"] = url + "#faq",
            ["inLanguage"] = lang,
            ["mainEntity"] = items,
        };
    }

    private static JsonObject Breadcrumb(string lang, SiteCatalog.Page page, string url, string baseUrl)
    {
        var items = new JsonArray
        {
            Crumb(1, SiteCatalog.GameName, baseUrl + SiteCatalog.Home.Path(lang)),
            Crumb(2, SiteCatalog.Legal.SeoTitle(lang), baseUrl + SiteCatalog.Legal.Path(lang)),
        };
        if (page != SiteCatalog.Legal)
            items.Add(Crumb(3, page.SeoTitle(lang), url));
        return new JsonObject { ["@type"] = "BreadcrumbList", ["@id"] = url + "#breadcrumb", ["itemListElement"] = items };
    }

    private static JsonObject Crumb(int pos, string name, string item) =>
        new() { ["@type"] = "ListItem", ["position"] = pos, ["name"] = name, ["item"] = item };
}
