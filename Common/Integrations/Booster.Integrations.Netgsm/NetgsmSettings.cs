namespace Booster.Integrations.Netgsm;

/// <summary>
/// Netgsm SMS API v3 ayarlari (bolum: <c>NetgsmSettings</c>). API anahtari ve gonderici adi bossa
/// istemci istek atmaz; <see cref="IsConfigured"/> false doner.
/// </summary>
public sealed class NetgsmSettings
{
    public const string SectionName = "NetgsmSettings";

    /// <summary>Canli: <c>https://ext-api.netgsm.com.tr</c>; sandbox: <c>https://ext-sandbox.netgsm.com.tr</c>. Token ve SMS adresi buradan turer.</summary>
    public string BaseUrl { get; set; } = "https://ext-api.netgsm.com.tr";

    /// <summary>
    /// API alt kullanicisinin API anahtari (UUID). Ana hesap portalda alir: Abonelik Islemleri -> Alt Kullanici
    /// Hesaplari -> API Anahtari. Alt kullanicinin sifresi degisirse ya da anahtar iptal edilirse gecersiz olur.
    /// </summary>
    public string ApiKey { get; set; } = string.Empty;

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
        !string.IsNullOrWhiteSpace(ApiKey)
        && !string.IsNullOrWhiteSpace(Sender)
        // API anahtari govdede gider: yalnizca https (Netgsm de http'yi reddeder).
        && Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps;
}
