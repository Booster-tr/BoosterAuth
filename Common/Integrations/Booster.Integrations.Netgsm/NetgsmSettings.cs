namespace Booster.Integrations.Netgsm;

/// <summary>
/// Netgsm SMS API v3 ayarlari (bolum: <c>NetgsmSettings</c>). Kullanici adi, sifre ve gonderici adi bossa
/// istemci istek atmaz; <see cref="IsConfigured"/> false doner.
/// </summary>
public sealed class NetgsmSettings
{
    public const string SectionName = "NetgsmSettings";

    /// <summary>Canli: <c>https://ext-api.netgsm.com.tr</c>; sandbox: <c>https://ext-sandbox.netgsm.com.tr</c>. Token ve SMS adresi buradan turer.</summary>
    public string BaseUrl { get; set; } = "https://ext-api.netgsm.com.tr";

    /// <summary>Abone numarasi (or. 850XXXXXXX).</summary>
    public string UserName { get; set; } = string.Empty;

    /// <summary>"API Kullanicisi" turundeki alt kullanicinin sifresi.</summary>
    public string Password { get; set; } = string.Empty;

    /// <summary>Netgsm'de kayitli gonderici adi; Netgsm buyuk/kucuk harf dahil birebir karsilastirir.</summary>
    public string Sender { get; set; } = string.Empty;

    /// <summary>DEFAULT, TURKISH ya da UNICODE (buyuk harf). TURKISH: c, g, i, s harfleri korunur.</summary>
    public string Encoding { get; set; } = "TURKISH";

    /// <summary>Netgsm kayitlarinda gorunur; zorunlu degil.</summary>
    public string? AppName { get; set; }

    /// <summary>
    /// Tek HTTP isteginin zaman asimi (1-15 sn). Toplam sure sinirini cagiran CancellationToken ile verir.
    /// </summary>
    public int TimeoutSeconds { get; set; } = 10;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(UserName)
        && !string.IsNullOrWhiteSpace(Password)
        && !string.IsNullOrWhiteSpace(Sender)
        // Kimlik bilgisi govdede gider: yalnizca https (Netgsm de http'yi reddeder).
        && Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps;
}
