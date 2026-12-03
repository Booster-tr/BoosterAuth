namespace Booster.Labs.Site;

/// <summary>
/// Sitenin sayfa kaydi, dilleri ve ortak (chrome) metinleri. Site YALNIZCA Block Boosters'in sitesidir.
/// Sayfa GOVDE metinleri dile ozel gorunumlerdedir (Views/Site/{dil}/{View}.cshtml); burada menu/footer/dugme
/// gibi ortak yazilar ve SEO basligi/aciklamasi ("page.{View}.title|desc") tutulur.
/// Icerik kurali: bolum/dunya/atici SAYISI yazilmaz (oyun buyudukce site degismesin): "yuzlerce bolum", "bircok dunya".
/// Yeni sayfa: All listesine kayit + metin anahtarlari + dillerde gorunum.
/// Yeni dil: Languages + Locales + Strings sozlugu + Views/Site/{dil}/ (eksik gorunum Ingilizceye duser).
/// </summary>
public static class SiteCatalog
{
    public const string GameName = "Block Boosters";
    public const string DefaultLanguage = "tr";

    /// <summary>Metin bulunamazsa ve gorunum yoksa dusulecek dil.</summary>
    public const string FallbackLanguage = "en";

    public static readonly string[] Languages = ["tr", "en"];

    /// <summary>Dil -> OpenGraph yerel kodu ve dil secicide gorunen ad.</summary>
    public static readonly IReadOnlyDictionary<string, (string Locale, string Name)> Locales =
        new Dictionary<string, (string, string)>
        {
            ["tr"] = ("tr_TR", "Türkçe"),
            ["en"] = ("en_US", "English"),
        };

    /// <summary>Sozlesme metinlerinin son guncelleme tarihi (metin degisince guncelle).</summary>
    public static readonly DateOnly LegalUpdated = new(2026, 12, 3);

    /// <param name="Indexable">false: arama motoruna kapali (noindex; canonical/hreflang yazilmaz, sitemap'e girmez).</param>
    public sealed record Page(string Slug, string View, bool Legal = false, bool Indexable = true)
    {
        public string SeoTitle(string lang) => T(lang, $"page.{View}.title");
        public string Description(string lang) => T(lang, $"page.{View}.desc");

        /// <summary>meta keywords (Google kullanmaz; kisa ve alakali). Yoksa bos.</summary>
        public string Keywords(string lang) => TryT(lang, $"page.{View}.keywords") ?? "";
        public string Path(string lang) => Slug.Length == 0 ? $"/{lang}" : $"/{lang}/{Slug}";
    }

    public static readonly Page Home = new("", "home");

    /// <summary>404 sayfasi: kendi adresi yok (istenen adreste gosterilir); dil secicisi ana sayfaya gider.</summary>
    public static readonly Page NotFound = new("", "notfound", Indexable: false);

    // Sozlesme adresleri SABIT: oyunun icinden bu adreslere baglanilir; degistirmeyin.
    public static readonly Page Legal = new("legal", "legal", Legal: true);
    public static readonly Page Privacy = new("legal/privacy", "privacy", Legal: true);
    public static readonly Page Terms = new("legal/terms", "terms", Legal: true);
    public static readonly Page Kvkk = new("legal/kvkk", "kvkk", Legal: true);
    public static readonly Page DeleteAccount = new("legal/delete-account", "delete-account", Legal: true);
    public static readonly Page Cookies = new("legal/cookies", "cookies", Legal: true);

    public static readonly IReadOnlyList<Page> LegalPages = [Privacy, Terms, Kvkk, DeleteAccount, Cookies];

    public static readonly IReadOnlyList<Page> All = [Home, Legal, Privacy, Terms, Kvkk, DeleteAccount, Cookies];

    /// <summary>Eski adresler -> yeni (301). Eski kurumsal sayfalar kaldirildi; hepsi ana sayfaya.</summary>
    public static readonly IReadOnlyDictionary<string, string> Moved = new Dictionary<string, string>
    {
        ["games/block-boosters"] = "",
        ["games"] = "",
        ["about"] = "",
        ["products"] = "",
        ["products/boosters-auth"] = "",
        ["contact"] = "",
    };

    public static Page? Find(string slug) => All.FirstOrDefault(p => p.Slug == slug);

    public static bool IsLanguage(string? lang) => lang is not null && Languages.Contains(lang);

    /// <summary>Accept-Language'daki ilk desteklenen dil; yoksa Ingilizce (kok "/" yonlendirmesi).</summary>
    public static string PreferredLanguage(string? acceptLanguage)
    {
        if (!string.IsNullOrEmpty(acceptLanguage))
            foreach (var part in acceptLanguage.Split(','))
            {
                var code = part.Split(';')[0].Trim();
                if (code.Length >= 2 && IsLanguage(code[..2].ToLowerInvariant()))
                    return code[..2].ToLowerInvariant();
            }
        return FallbackLanguage;
    }

    // ---------------------------------------------------------------- ortak (chrome) metinler
    public static string T(string lang, string key) =>
        Strings.TryGetValue(lang, out var d) && d.TryGetValue(key, out var v) ? v
        : Strings[FallbackLanguage].TryGetValue(key, out var e) ? e : key;

    private static string? TryT(string lang, string key) =>
        Strings.TryGetValue(lang, out var d) && d.TryGetValue(key, out var v) ? v : null;

    private static readonly Dictionary<string, Dictionary<string, string>> Strings = new()
    {
        ["tr"] = new(StringComparer.Ordinal)
        {
            // SEO: baslik <= ~60, aciklama ~140-160 karakter, her sayfaya ozgun. Anahtar kelimeler (Google otomatik tamamlama ile
            // dogrulandi): kule/blok/kale yikma oyunu, fizik oyunu, top atma oyunu, bulmaca oyunu, ucretsiz mobil oyunlar. Doldurma yok.
            ["page.home.title"] = "Block Boosters: Ücretsiz Kule ve Blok Yıkma Oyunu",
            ["page.home.desc"] = "Block Boosters, ücretsiz fizik tabanlı kule ve blok yıkma oyunu. Bloğa dokun, topu fırlat, kaleleri yık! Güçlendiriciler, ligler ve turnuvalar seni bekliyor.",
            ["page.home.keywords"] = "kule yıkma oyunu, blok yıkma oyunu, kale yıkma oyunu, fizik oyunu, fizik tabanlı oyunlar, top atma oyunu, bulmaca oyunu, ücretsiz mobil oyunlar",
            ["page.legal.title"] = "Yasal metinler",
            ["page.legal.desc"] = "Block Boosters yasal metinleri: gizlilik politikası, kullanım koşulları (EULA), KVKK aydınlatma metni, hesap ve veri silme adımları ile çerez bilgisi.",
            ["page.privacy.title"] = "Gizlilik Politikası",
            ["page.privacy.desc"] = "Block Boosters oyununda hangi kişisel verilerin, neden ve ne kadar süre işlendiği; reklam, uygulama içi satın alma ve bildirim hizmetleri ve haklarınız.",
            ["page.terms.title"] = "Kullanım Koşulları (EULA)",
            ["page.terms.desc"] = "Block Boosters son kullanıcı lisans sözleşmesi ve kullanım koşulları: hesap, sanal para ve öğeler, uygulama içi satın almalar ve davranış kuralları.",
            ["page.kvkk.title"] = "KVKK Aydınlatma Metni",
            ["page.kvkk.desc"] = "6698 sayılı KVKK kapsamında Block Boosters aydınlatma metni: veri sorumlusu, işleme amaçları, hukuki sebepler, aktarım ve başvuru hakları.",
            ["page.delete-account.title"] = "Hesap ve veri silme",
            ["page.delete-account.desc"] = "Block Boosters hesabınızı ve oyun verilerinizi oyunun içinden ya da e-postayla nasıl sildirirsiniz; hangi veriler silinir, hangileri yasal süre saklanır.",
            ["page.cookies.title"] = "Çerez bilgisi",
            ["page.cookies.desc"] = "Block Boosters web sitesi çerez kullanmaz: analiz, reklam ya da sosyal medya izleyicisi yoktur. Oyundaki tanımlayıcılar gizlilik politikasında anlatılır.",
            ["page.notfound.title"] = "Sayfa bulunamadı",
            ["page.notfound.desc"] = "Aradığınız sayfa bulunamadı.",
            ["og.alt"] = "Block Boosters logosu, yeşil tepeler ve uzakta bir kale",

            ["skip"] = "Ana içeriğe atla",
            ["home"] = "Block Boosters ana sayfa",
            ["menu"] = "Menü",
            ["nav.main"] = "Ana menü",
            ["nav.mobile"] = "Mobil menü",
            ["nav.play"] = "Oynanış",
            ["nav.worlds"] = "Dünyalar",
            ["nav.castle"] = "Kale",
            ["nav.boosters"] = "Güçlendiriciler",
            ["nav.faq"] = "Sorular",
            ["nav.lang"] = "Dil seçimi",
            ["cta.soon"] = "Yakında",
            ["store.google"] = "Google Play",
            ["store.apple"] = "App Store",
            ["store.on"] = "İndir:",
            ["store.soon"] = "Yakında",
            ["footer.tagline"] = "Dokun, fırlat, yık. Blokların düştüğü yer.",
            ["footer.game"] = "Oyun",
            ["footer.legal"] = "Yasal",
            ["footer.contact"] = "İletişim",
            ["footer.rights"] = "Tüm hakları saklıdır.",
            ["footer.trademarks"] = "Google Play, Google LLC'nin; App Store, Apple Inc.'in ticari markasıdır.",
            ["legal.updated"] = "Son güncelleme",
            ["legal.toc"] = "Yasal metinler",
            ["legal.draft"] = "Taslak: işaretli alanlar yayından önce doldurulacak.",
            ["notfound.title"] = "Bu blok yerinde yok",
            ["notfound.lead"] = "Aradığınız sayfa taşınmış ya da hiç var olmamış olabilir.",
            ["notfound.home"] = "Ana sayfaya dön",
            ["month.1"] = "Ocak", ["month.2"] = "Şubat", ["month.3"] = "Mart", ["month.4"] = "Nisan",
            ["month.5"] = "Mayıs", ["month.6"] = "Haziran", ["month.7"] = "Temmuz", ["month.8"] = "Ağustos",
            ["month.9"] = "Eylül", ["month.10"] = "Ekim", ["month.11"] = "Kasım", ["month.12"] = "Aralık",
        },
        ["en"] = new(StringComparer.Ordinal)
        {
            ["page.home.title"] = "Block Boosters: Free Physics Game to Knock Down Towers",
            ["page.home.desc"] = "Block Boosters is a free physics puzzle game: tap a block, launch the ball and knock down towers and castles. Boosters, leagues and weekly tournaments await.",
            ["page.home.keywords"] = "knock down tower games, physics puzzle games, block smash game, castle destruction game, physics games android, destruction games mobile, cannon ball game, free mobile games",
            ["page.legal.title"] = "Legal documents",
            ["page.legal.desc"] = "Block Boosters legal documents: privacy policy, terms of use (EULA), privacy notice under Turkish law (KVKK), account and data deletion, cookie information.",
            ["page.privacy.title"] = "Privacy Policy",
            ["page.privacy.desc"] = "Which personal data the Block Boosters mobile game processes, why and for how long; advertising, in-app purchase and notification services, and your rights.",
            ["page.terms.title"] = "Terms of Use (EULA)",
            ["page.terms.desc"] = "Block Boosters end-user licence agreement and terms of use: your account, virtual currency and items, in-app purchases and rules of conduct.",
            ["page.kvkk.title"] = "Privacy notice under Turkish law (KVKK)",
            ["page.kvkk.desc"] = "Short English summary of the Block Boosters privacy notice under Turkish data protection law No. 6698 (KVKK): purposes, legal bases, transfers and your rights.",
            ["page.delete-account.title"] = "Account and data deletion",
            ["page.delete-account.desc"] = "How to have your Block Boosters account and game data deleted, in the game or by email; what gets deleted and what is kept for legally required periods.",
            ["page.cookies.title"] = "Cookie information",
            ["page.cookies.desc"] = "The Block Boosters website uses no cookies: no analytics, advertising or social media trackers. Identifiers used in the game are covered in the privacy policy.",
            ["page.notfound.title"] = "Page not found",
            ["page.notfound.desc"] = "The page you are looking for was not found.",
            ["og.alt"] = "Block Boosters logo over green hills with a castle in the distance",

            ["skip"] = "Skip to main content",
            ["home"] = "Block Boosters home",
            ["menu"] = "Menu",
            ["nav.main"] = "Main menu",
            ["nav.mobile"] = "Mobile menu",
            ["nav.play"] = "Gameplay",
            ["nav.worlds"] = "Worlds",
            ["nav.castle"] = "Castle",
            ["nav.boosters"] = "Boosters",
            ["nav.faq"] = "Questions",
            ["nav.lang"] = "Language",
            ["cta.soon"] = "Coming soon",
            ["store.google"] = "Google Play",
            ["store.apple"] = "App Store",
            ["store.on"] = "Get it on",
            ["store.soon"] = "Soon",
            ["footer.tagline"] = "Tap, launch, smash. Where blocks come tumbling down.",
            ["footer.game"] = "Game",
            ["footer.legal"] = "Legal",
            ["footer.contact"] = "Contact",
            ["footer.rights"] = "All rights reserved.",
            ["footer.trademarks"] = "Google Play is a trademark of Google LLC. App Store is a trademark of Apple Inc.",
            ["legal.updated"] = "Last updated",
            ["legal.toc"] = "Legal documents",
            ["legal.draft"] = "Draft: highlighted fields will be filled in before publication.",
            ["notfound.title"] = "This block is missing",
            ["notfound.lead"] = "The page you are looking for may have moved or never existed.",
            ["notfound.home"] = "Back to home",
            ["month.1"] = "January", ["month.2"] = "February", ["month.3"] = "March", ["month.4"] = "April",
            ["month.5"] = "May", ["month.6"] = "June", ["month.7"] = "July", ["month.8"] = "August",
            ["month.9"] = "September", ["month.10"] = "October", ["month.11"] = "November", ["month.12"] = "December",
        },
    };
}

/// <summary>Gorunumlere giden ortak model.</summary>
public sealed record SitePageModel(string Lang, SiteCatalog.Page Page)
{
    public string T(string key) => SiteCatalog.T(Lang, key);
    public string Href(string slug) => slug.Length == 0 ? $"/{Lang}" : $"/{Lang}/{slug}";

    /// <summary>Tarihi sayfa dilinde yazar (3 Aralık 2026 / 3 December 2026). Ay adlari metinlerden
    /// gelir: imaj ICU'suz (invariant) calissa da dogru yazilsin.</summary>
    public string Date(DateOnly d) => $"{d.Day} {T($"month.{d.Month}")} {d.Year}";
}

/// <summary>/{lang} rota kisiti: yalnizca SiteCatalog.Languages (yeni dil eklemek icin rota degismez).</summary>
public sealed class LangRouteConstraint : IRouteConstraint
{
    public bool Match(HttpContext? httpContext, IRouter? route, string routeKey, RouteValueDictionary values, RouteDirection routeDirection) =>
        values.TryGetValue(routeKey, out var v) && SiteCatalog.IsLanguage(v as string);
}
