namespace Booster.Labs.Site;

/// <summary>
/// Site ayarlari. PublicUrl canonical / hreflang / sitemap adreslerinde kullanilir (SEO).
/// Dagitimda SiteOptions__PublicUrl ile verilir; verilmezse yerel varsayilan.
/// </summary>
public sealed class SiteOptions
{
    public string PublicUrl { get; set; } = "https://www.boosterslabs.com";

    /// <summary>Iletisim formu / footer icin e-posta (gizli degil).</summary>
    public string ContactEmail { get; set; } = "info@boosterslabs.com";

    /// <summary>Magaza baglantilari (tek yer). Bos ise dugme "Yakinda" rozetiyle, baglantisiz gosterilir.</summary>
    public StoreLinks Stores { get; set; } = new();

    /// <summary>Sozlesmelerdeki veri sorumlusu bilgileri (tek yer). "[[...]]" = henuz doldurulmadi.</summary>
    public LegalInfo Legal { get; set; } = new();
}

public sealed class StoreLinks
{
    public string GooglePlay { get; set; } = "";
    public string AppStore { get; set; } = "";
}

public sealed class LegalInfo
{
    /// <summary>Veri sorumlusu: sahis gelistirici (sirket yok; "Boosters Labs" marka adi).</summary>
    public string ControllerName { get; set; } = "[[VERI_SORUMLUSU_AD_SOYAD]]";
    public string Address { get; set; } = "[[ADRES]]";
    public string Email { get; set; } = "[[ILETISIM_EPOSTA]]";
    public string Kep { get; set; } = "[[KEP_VARSA]]";

    /// <summary>Sunucularin bulundugu saglayici ve ulke, dilden bagimsiz yazim (ornek: "Hetzner (DE)").</summary>
    public string HostingLocation { get; set; } = "[[SUNUCU_SAGLAYICI_VE_ULKE]]";

    /// <summary>Sunucu/hata kayitlarinin (IP icerebilir) saklama suresi, GUN (sayi); kodda tanimli degil, isletimde belirlenir.</summary>
    public string LogRetentionDays { get; set; } = "[[LOG_SAKLAMA_GUN]]";

    /// <summary>Doldurulmamis yer tutucu mu (sayfada vurgulanir; yayindan once doldurulmali).</summary>
    public static bool IsPlaceholder(string? v) =>
        string.IsNullOrWhiteSpace(v) || v.StartsWith("[[", StringComparison.Ordinal);
}
