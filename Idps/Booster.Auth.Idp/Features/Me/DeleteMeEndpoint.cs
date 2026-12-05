using Booster.Auth.Common.Internal.Constants;
using Booster.Auth.Idp.Constants;
using Booster.Auth.Idp.Features._base;
using Booster.Auth.Database.Models.Enums;
using Booster.Auth.Idp.Managers.AccountManagers;
using Booster.Auth.Idp.Managers.UserManagers;
using Booster.Auth.Manager.RequestContexts;
using Booster.ExceptionManager.Abstraction.Exceptions;
using FastEndpoints;
using Microsoft.EntityFrameworkCore;

namespace BoosterAuthHub.AuthN.Features.Me;

/// <summary>
/// Son kullanicinin kendi hesabini erisim token'iyla silmesi (<c>DELETE /idp/me</c>). Tarayici acamayan istemciler
/// (mobil oyun, magaza kurali geregi uygulama icinden hesap silme) icindir; "Hesabim" sayfasindaki silmeyle ayni
/// kural ve ayni cekirdek (<see cref="AccountService.DeletePrincipalAsync"/>) kullanilir.
/// <para>
/// Silinen yalnizca token'in sahibidir (sub); baska kullanici secilemez. Kapsam istenmez (<c>GET /me</c> gibi).
/// Parola yeniden sorulmaz: token zaten bu kullaniciya, bu uygulamada verilmis; mobil istemci parola formu gosteremez.
/// </para>
/// </summary>
public class DeleteMeEndpoint(
    IRequestContextAccessor requestContextAccessor,
    AccountService accounts,
    PoolDataReader poolData,
    IdpDbContext db) : EndpointWithoutRequest
{
    public override void Configure()
    {
        Verbs(Http.DELETE);
        Routes("me");
        Summary(s =>
        {
            s.Summary = "Oturum açan kullanıcının kendi hesabını siler";
            s.Description = "Havuzun kayıt politikasında AllowSelfDeletion açık olmalıdır (yönetim havuzunda kapalı). " +
                            "Oturumlar ve yenileme tokenları kapatılır; parola, kimlikler, izinler, roller ve yetki ilişkileri silinir; " +
                            "kayıt anonimleştirilip silinmiş işaretlenir. Verilmiş erişim tokenı süresi dolana kadar imzası geçerli kalır " +
                            "ama /me ve yenileme artık çalışmaz.";
        });
    }

    public override async Task HandleAsync(CancellationToken ct)
    {
        var rc = requestContextAccessor.RequestContext!;
        if (rc.PrincipalId == Guid.Empty || rc.Isolation == Guid.Empty)
            throw new BusinessException(IdpMessageKeys.InvalidAccessToken);

        // Kural token'in havuzunun (actor) politikasindan okunur. Uygulama anahtarla (azp) ARANMAZ: kullanici token'inda azp
        // uygulamanin kimligidir (GUID), istemci deposu ise anahtarla (or. "block-boosters") arar; eski kod bu yuzden her
        // istegi "token gecersiz" diye reddediyordu. Havuz imzali token'dan geldigi icin baska havuz secilemez.
        var pool = await poolData.GetAsync(rc.Isolation, ct);
        if (pool is null)
            throw new BusinessException(IdpMessageKeys.InvalidAccessToken);

        if (!pool.Registration.AllowSelfDeletion || rc.Isolation == AuthConstants.ManagementPoolId)
            throw new BusinessException(IdpMessageKeys.AccountDeletionDisabled);

        // Servis hesabi (Machine) token'i ve zaten silinmis kullanici reddedilir.
        bool exists;
        using (requestContextAccessor.BeginSystemContext(rc.Isolation))
            exists = await db.Principals.AsNoTracking()
                .AnyAsync(p => p.Id == rc.PrincipalId && p.Type == PrincipalType.User && p.DeletedTime == null, ct);
        if (!exists)
            throw new BusinessException(IdpMessageKeys.PrincipalNotFound);

        await accounts.DeletePrincipalAsync(rc.PrincipalId, rc.Isolation, ct);
        await Send.NoContentAsync(ct);
    }
}
