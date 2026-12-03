namespace Booster.Labs.Site;

/// <summary>
/// Sitenin sayfa kaydi, dilleri ve ortak (chrome) metinleri. Sayfa GOVDE metinleri dile ozel
/// gorunumlerdedir (Views/Site/{dil}/{View}.cshtml); burada menu/footer/dugme gibi ortak yazilar
/// ve SEO basligi/aciklamasi ("page.{View}.title|desc") tutulur.
/// Yeni sayfa: All listesine kayit + metin anahtarlari + dillerde gorunum.
/// Yeni dil: Languages + Locales + Strings sozlugu + Views/Site/{dil}/ (eksik gorunum Ingilizceye duser).
/// </summary>
public static class SiteCatalog
{
    public const string CompanyName = "Boosters Labs";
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

    public sealed record Page(string Slug, string View, bool Legal = false)
    {
        public string SeoTitle(string lang) => T(lang, $"page.{View}.title");
        public string Description(string lang) => T(lang, $"page.{View}.desc");
        public string Path(string lang) => Slug.Length == 0 ? $"/{lang}" : $"/{lang}/{Slug}";
    }

    // Ana sayfa = Block Boosters tanitimi (www simdilik oyunun sitesi). Kurumsal sayfalar ikincil.
    public static readonly Page Home = new("", "home");
    public static readonly Page Products = new("products", "products");
    public static readonly Page BoostersAuth = new("products/boosters-auth", "boosters-auth");
    public static readonly Page Games = new("games", "games");
    public static readonly Page About = new("about", "about");
    public static readonly Page Contact = new("contact", "contact");

    public static readonly Page Legal = new("legal", "legal", Legal: true);
    public static readonly Page Privacy = new("legal/privacy", "privacy", Legal: true);
    public static readonly Page Terms = new("legal/terms", "terms", Legal: true);
    public static readonly Page Kvkk = new("legal/kvkk", "kvkk", Legal: true);
    public static readonly Page DeleteAccount = new("legal/delete-account", "delete-account", Legal: true);
    public static readonly Page Cookies = new("legal/cookies", "cookies", Legal: true);

    public static readonly IReadOnlyList<Page> LegalPages = [Privacy, Terms, Kvkk, DeleteAccount, Cookies];

    public static readonly IReadOnlyList<Page> All =
        [Home, Legal, Privacy, Terms, Kvkk, DeleteAccount, Cookies, Products, BoostersAuth, Games, About, Contact];

    /// <summary>Eski adresler -> yeni (301). Block Boosters sayfasi artik ana sayfa.</summary>
    public static readonly IReadOnlyDictionary<string, string> Moved = new Dictionary<string, string>
    {
        ["games/block-boosters"] = "",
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

    private static readonly Dictionary<string, Dictionary<string, string>> Strings = new()
    {
        ["tr"] = new(StringComparer.Ordinal)
        {
            ["page.home.title"] = "Block Boosters — Çek, bırak, yık! Fizik tabanlı yıkım oyunu",
            ["page.home.desc"] = "Block Boosters: topu fırlat, kuleleri gerçek fizikle yık. 7 dünya, 700 bölüm, boss bölümleri, 10 atıcı, güçlendiriciler, Kale düelloları ve haftalık turnuvalar. Android ve iOS için yakında.",
            ["page.legal.title"] = "Yasal metinler",
            ["page.legal.desc"] = "Block Boosters gizlilik politikası, kullanım koşulları, KVKK aydınlatma metni, hesap silme ve çerez bilgisi.",
            ["page.privacy.title"] = "Gizlilik Politikası — Block Boosters",
            ["page.privacy.desc"] = "Block Boosters oyununda hangi kişisel verilerin, neden ve ne kadar süre işlendiği; reklam, satın alma ve bildirim hizmetleri; haklarınız.",
            ["page.terms.title"] = "Kullanım Koşulları (EULA) — Block Boosters",
            ["page.terms.desc"] = "Block Boosters son kullanıcı lisans sözleşmesi ve kullanım koşulları: hesap, sanal para ve öğeler, satın almalar, davranış kuralları.",
            ["page.kvkk.title"] = "KVKK Aydınlatma Metni — Block Boosters",
            ["page.kvkk.desc"] = "6698 sayılı KVKK kapsamında Block Boosters aydınlatma metni: veri sorumlusu, amaçlar, hukuki sebepler, aktarım ve başvuru hakları.",
            ["page.delete-account.title"] = "Hesap ve veri silme — Block Boosters",
            ["page.delete-account.desc"] = "Block Boosters hesabınızı ve oyun verilerinizi nasıl sildirebilirsiniz; hangi veriler silinir, hangileri yasal süre boyunca saklanır.",
            ["page.cookies.title"] = "Çerez bilgisi",
            ["page.cookies.desc"] = "boosterslabs.com çerez kullanmaz; analiz veya reklam izleyicisi yoktur. Ayrıntılar.",
            ["page.products.title"] = "Ürünlerimiz",
            ["page.products.desc"] = "Boosters Labs ürünleri: çok kiracılı kimlik ve yetki platformu Boosters Auth. Kurumsal güvenlik, on-prem ve çevrimdışı lisans.",
            ["page.boosters-auth.title"] = "Boosters Auth — Kimlik ve Yetki Platformu",
            ["page.boosters-auth.desc"] = "Boosters Auth: OIDC/OAuth2 kimlik sağlayıcı ve OpenFGA tabanlı yetki. Çok kiracılı, on-prem, çevrimdışı lisanslı. SSO, MFA, federasyon, LDAP.",
            ["page.games.title"] = "Oyunlarımız",
            ["page.games.desc"] = "Boosters Labs oyunları: Block Boosters.",
            ["page.about.title"] = "Hakkımızda",
            ["page.about.desc"] = "Boosters Labs; kimlik, yetki ve oyun teknolojileri geliştiren bir yazılım ekibi. Misyonumuz, vizyonumuz ve değerlerimiz.",
            ["page.contact.title"] = "İletişim",
            ["page.contact.desc"] = "Boosters Labs ile iletişime geçin. Sorularınız, iş birliği ve destek talepleriniz için buradayız.",
            ["page.notfound.title"] = "Sayfa bulunamadı",
            ["page.notfound.desc"] = "Aradığınız sayfa bulunamadı.",

            ["skip"] = "Ana içeriğe atla",
            ["home"] = "Block Boosters ana sayfa",
            ["menu"] = "Menü",
            ["nav.main"] = "Ana menü",
            ["nav.mobile"] = "Mobil menü",
            ["nav.home"] = "Anasayfa",
            ["nav.play"] = "Nasıl oynanır",
            ["nav.worlds"] = "Dünyalar",
            ["nav.launchers"] = "Atıcılar",
            ["nav.castle"] = "Kale & Turnuva",
            ["nav.faq"] = "SSS",
            ["nav.labs"] = "Boosters Labs",
            ["nav.products"] = "Ürünlerimiz",
            ["nav.games"] = "Oyunlarımız",
            ["nav.about"] = "Hakkımızda",
            ["nav.contact"] = "İletişim",
            ["nav.lang"] = "Dil seçimi",
            ["cta.contact"] = "Bize ulaşın",
            ["cta.soon"] = "Yakında",
            ["cta.explore"] = "Keşfedin",
            ["cta.details"] = "Detaylar",
            ["cta.back.products"] = "Tüm ürünler",
            ["cta.back.games"] = "Tüm oyunlar",
            ["store.google"] = "Google Play",
            ["store.apple"] = "App Store",
            ["store.on"] = "Şuradan indir",
            ["store.soon"] = "Yakında",
            ["footer.tagline"] = "Block Boosters, Boosters Labs'in fizik tabanlı yıkım oyunudur.",
            ["footer.game"] = "Block Boosters",
            ["footer.legal"] = "Yasal",
            ["footer.labs"] = "Boosters Labs",
            ["footer.rights"] = "Tüm hakları saklıdır.",
            ["footer.toTop"] = "Yukarı dön",
            ["footer.trademarks"] = "Google Play, Google LLC'nin; App Store, Apple Inc.'in ticari markasıdır.",
            ["legal.updated"] = "Son güncelleme",
            ["legal.toc"] = "Yasal metinler",
            ["legal.draft"] = "Taslak: işaretli alanlar yayından önce doldurulacak.",
            ["notfound.title"] = "Sayfa bulunamadı",
            ["notfound.lead"] = "Aradığınız sayfa taşınmış ya da hiç var olmamış olabilir.",
            ["notfound.home"] = "Anasayfaya dön",
            ["month.1"] = "Ocak",
            ["month.2"] = "Şubat",
            ["month.3"] = "Mart",
            ["month.4"] = "Nisan",
            ["month.5"] = "Mayıs",
            ["month.6"] = "Haziran",
            ["month.7"] = "Temmuz",
            ["month.8"] = "Ağustos",
            ["month.9"] = "Eylül",
            ["month.10"] = "Ekim",
            ["month.11"] = "Kasım",
            ["month.12"] = "Aralık",
        },
        ["en"] = new(StringComparer.Ordinal)
        {
            ["page.home.title"] = "Block Boosters — Pull, release, smash! A physics demolition game",
            ["page.home.desc"] = "Block Boosters: launch the ball and topple towers with real physics. 7 worlds, 700 levels, boss levels, 10 launchers, boosters, Castle duels and weekly tournaments. Coming soon to Android and iOS.",
            ["page.legal.title"] = "Legal",
            ["page.legal.desc"] = "Block Boosters privacy policy, terms of use, privacy notice under Turkish law, account deletion and cookie information.",
            ["page.privacy.title"] = "Privacy Policy — Block Boosters",
            ["page.privacy.desc"] = "Which personal data Block Boosters processes, why and for how long; advertising, purchase and notification services; your rights.",
            ["page.terms.title"] = "Terms of Use (EULA) — Block Boosters",
            ["page.terms.desc"] = "Block Boosters end-user licence agreement and terms of use: account, virtual currency and items, purchases, rules of conduct.",
            ["page.kvkk.title"] = "Privacy notice under Turkish law (KVKK) — Block Boosters",
            ["page.kvkk.desc"] = "Short English summary of the Block Boosters notice under Turkish Personal Data Protection Law No. 6698 (KVKK).",
            ["page.delete-account.title"] = "Account and data deletion — Block Boosters",
            ["page.delete-account.desc"] = "How to have your Block Boosters account and game data deleted; what is deleted and what is kept for legally required periods.",
            ["page.cookies.title"] = "Cookie information",
            ["page.cookies.desc"] = "boosterslabs.com does not use cookies and has no analytics or advertising trackers. Details.",
            ["page.products.title"] = "Our Products",
            ["page.products.desc"] = "Boosters Labs products: Boosters Auth, a multi-tenant identity and authorization platform. Enterprise security, on-prem and offline licensing.",
            ["page.boosters-auth.title"] = "Boosters Auth — Identity & Authorization Platform",
            ["page.boosters-auth.desc"] = "Boosters Auth: an OIDC/OAuth2 identity provider with OpenFGA authorization. Multi-tenant, on-prem, offline-licensed. SSO, MFA, federation, LDAP.",
            ["page.games.title"] = "Our Games",
            ["page.games.desc"] = "Boosters Labs games: Block Boosters.",
            ["page.about.title"] = "About Us",
            ["page.about.desc"] = "Boosters Labs is a software team building identity, authorization and game technology. Our mission, vision and values.",
            ["page.contact.title"] = "Contact",
            ["page.contact.desc"] = "Get in touch with Boosters Labs. We are here for your questions, partnerships and support requests.",
            ["page.notfound.title"] = "Page not found",
            ["page.notfound.desc"] = "The page you are looking for was not found.",

            ["skip"] = "Skip to main content",
            ["home"] = "Block Boosters home",
            ["menu"] = "Menu",
            ["nav.main"] = "Main menu",
            ["nav.mobile"] = "Mobile menu",
            ["nav.home"] = "Home",
            ["nav.play"] = "How to play",
            ["nav.worlds"] = "Worlds",
            ["nav.launchers"] = "Launchers",
            ["nav.castle"] = "Castle & Tournament",
            ["nav.faq"] = "FAQ",
            ["nav.labs"] = "Boosters Labs",
            ["nav.products"] = "Products",
            ["nav.games"] = "Games",
            ["nav.about"] = "About",
            ["nav.contact"] = "Contact",
            ["nav.lang"] = "Language",
            ["cta.contact"] = "Get in touch",
            ["cta.soon"] = "Coming soon",
            ["cta.explore"] = "Explore",
            ["cta.details"] = "Details",
            ["cta.back.products"] = "All products",
            ["cta.back.games"] = "All games",
            ["store.google"] = "Google Play",
            ["store.apple"] = "App Store",
            ["store.on"] = "Get it on",
            ["store.soon"] = "Soon",
            ["footer.tagline"] = "Block Boosters is a physics demolition game by Boosters Labs.",
            ["footer.game"] = "Block Boosters",
            ["footer.legal"] = "Legal",
            ["footer.labs"] = "Boosters Labs",
            ["footer.rights"] = "All rights reserved.",
            ["footer.toTop"] = "Back to top",
            ["footer.trademarks"] = "Google Play is a trademark of Google LLC. App Store is a trademark of Apple Inc.",
            ["legal.updated"] = "Last updated",
            ["legal.toc"] = "Legal documents",
            ["legal.draft"] = "Draft: highlighted fields will be filled in before publication.",
            ["notfound.title"] = "Page not found",
            ["notfound.lead"] = "The page you are looking for may have moved or never existed.",
            ["notfound.home"] = "Back to home",
            ["month.1"] = "January",
            ["month.2"] = "February",
            ["month.3"] = "March",
            ["month.4"] = "April",
            ["month.5"] = "May",
            ["month.6"] = "June",
            ["month.7"] = "July",
            ["month.8"] = "August",
            ["month.9"] = "September",
            ["month.10"] = "October",
            ["month.11"] = "November",
            ["month.12"] = "December",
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
