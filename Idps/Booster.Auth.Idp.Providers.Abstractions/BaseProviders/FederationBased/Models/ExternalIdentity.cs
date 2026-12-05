namespace Booster.Auth.Idp.Providers.Abstractions.BaseProviders.FederationBased.Models;


public sealed record ExternalIdentity
{
    public required string Subject { get; init; }

    public string? Email { get; init; }

    public bool EmailVerified { get; init; }

    public string? DisplayName { get; init; }

    /// <summary>
    /// Saglayicida bu girisin yetkisini sonradan iptal etmeye yarayan token (Apple: refresh_token). Hesap silinince
    /// <c>IFederationProvider.RevokeAsync</c> ile saglayiciya gonderilir (Apple kurali 5.1.1(v)). Yalnizca iptal ucu
    /// olan saglayicilar doldurur; IdP sifreli saklar.
    /// </summary>
    public string? RevocationToken { get; init; }
}
