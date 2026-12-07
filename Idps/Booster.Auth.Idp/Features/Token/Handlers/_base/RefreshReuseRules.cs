namespace Booster.Auth.Idp.Features.Token.Handlers._base;

/// <summary>Daha once dondurulmus (iptal edilmis) bir yenileme token'i yeniden sunuldugunda ne yapilacagi.</summary>
public enum RefreshReuseDecision
{
    /// <summary>Calinti token belirtisi: oturumun tamami kapatilir (<c>idp.refresh_token_reuse_detected</c>).</summary>
    RevokeSession = 0,

    /// <summary>Mesru yeniden deneme: kullanilmamis yeni token iptal edilir, sunulan token'dan yeni cift verilir.</summary>
    GraceRetry = 1,
}

/// <summary>
/// Yenileme token'i dondurme (rotation) hosgoru penceresi. Saf kural: veritabani / saat bagimliligi yok.
/// <para>
/// SORUN: istemci yenileme istegini gonderir, sunucu token'i dondurur ama yanit istemciye ULASMAZ (zaman asimi, 5xx,
/// baglanti koptu). Istemcinin elinde yalnizca eski token vardir; onunla yeniden dener. Kati kuralda bu "tekrar
/// kullanim" sayilip oturum kapatiliyordu: yavas sunucu = zorla cikis (mobil istemci 15 sn'de zaman asimina duser).
/// </para>
/// <para>
/// KURAL: sunulan token en fazla <c>grace</c> once DONDURULMUSSE (baska nedenle iptal edilmemisse) ve yerine verilen
/// token henuz HIC kullanilmamissa (iptal edilmemis) mesru yeniden denemedir. Aksi her durumda eski davranis.
/// </para>
/// <para>
/// GUVENLIK ODUNU: token'i calan biri, mesru istemci dondurdukten sonraki pencere icinde ve mesru istemci yeni
/// token'ini henuz kullanmadan eski token'la gelirse yeni bir cift alir (kati kuralda oturum hemen kapanirdi).
/// Tespit YOK OLMAZ, GECIKIR: mesru istemcinin elindeki token bu sirada iptal edildigi icin onun bir sonraki
/// yenilemesi tekrar kullanim sayilir ve oturum (saldirganin token'lari dahil) kapanir. Pencere dondurma ANINDAN
/// sayilir ve yeniden denemeyle uzamaz; ayni anda yalnizca TEK gecerli token kalir. Pencere 0 = kati kural.
/// </para>
/// </summary>
public static class RefreshReuseRules
{
    /// <param name="revokedAt">Sunulan token'in iptal zamani (iptal edilmis oldugu bilinir).</param>
    /// <param name="replacedByTokenId">Dondurmede yerine verilen token; null = dondurulmedi (cikis, askiya alma, oturum kapatma).</param>
    /// <param name="replacementExists">Yerine verilen token kaydi duruyor mu.</param>
    /// <param name="replacementRevokedAt">Yerine verilen token'in iptal zamani; null = hic kullanilmadi / iptal edilmedi.</param>
    public static RefreshReuseDecision Decide(
        DateTimeOffset revokedAt,
        Guid? replacedByTokenId,
        bool replacementExists,
        DateTimeOffset? replacementRevokedAt,
        DateTimeOffset now,
        TimeSpan grace)
    {
        if (grace <= TimeSpan.Zero)
            return RefreshReuseDecision.RevokeSession;

        // Dondurulmemis iptal (cikis, parola degisimi, yonetici): yeniden deneme olamaz.
        if (replacedByTokenId is null || !replacementExists)
            return RefreshReuseDecision.RevokeSession;

        // Yeni token kullanilmis (dondurulmus) ya da iptal edilmis: istemci yaniti ALMIS demektir; eski token'in
        // yeniden gelmesi mesru degil.
        if (replacementRevokedAt is not null)
            return RefreshReuseDecision.RevokeSession;

        // Saat geri gitmisse (revokedAt gelecekte) pencere icinde sayilmaz.
        var age = now - revokedAt;
        if (age < TimeSpan.Zero || age > grace)
            return RefreshReuseDecision.RevokeSession;

        return RefreshReuseDecision.GraceRetry;
    }
}
