namespace Booster.Auth.Idp.Options;

public class IdpOptions
{
    public string Issuer { get; set; } = default!;

    public string SigningKeyId { get; set; } = string.Empty;

    public string PrivateKeyPem { get; set; } = string.Empty;

    public string ApplicationPeper { get; set; } = string.Empty;

    /// <summary>
    /// Yenileme token'i dondurme hosgoru penceresi (sn). Dondurulmus token bu sure icinde yeniden gelirse ve yerine
    /// verilen token hic kullanilmamissa mesru yeniden deneme sayilir (yanit istemciye ulasmamistir); oturum
    /// kapatilmaz. 0 = kapali (her yeniden kullanim oturumu kapatir). Guvenlik odunu: <c>RefreshReuseRules</c>.
    /// </summary>
    public int RefreshTokenReuseGraceSeconds { get; set; } = 60;
}