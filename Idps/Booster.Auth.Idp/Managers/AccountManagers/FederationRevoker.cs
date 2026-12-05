using Booster.Auth.Idp.Features._base;
using Booster.Auth.Idp.Providers.Abstractions;
using Booster.Auth.Idp.Stores.FederationStores;
using Booster.Hashing.TwoWays.Aes;
using Microsoft.EntityFrameworkCore;

namespace Booster.Auth.Idp.Managers.AccountManagers;

/// <summary>
/// Hesap silinince dis saglayicidaki yetkiyi iptal eder (Apple kurali 5.1.1(v): "Apple ile giris" sunan uygulama, hesap
/// silmede Apple token'ini iptal etmeli). Iptal token'i giriste <c>PrincipalIdentity.RevocationTokenProtected</c> alanina
/// sifreli yazilir (<c>CompleteFederationLoginHandler</c>).
/// <para>
/// Iki adim: <see cref="CollectAsync"/> kimlik kayitlari silinmeden ONCE token'lari toplar; <see cref="RevokeAsync"/> silme
/// kaydedildikten SONRA saglayiciya gider. En iyi caba: saglayiciya ulasilamazsa hesap yine silinmis sayilir, durum loglanir.
/// </para>
/// </summary>
public sealed class FederationRevoker(
    IdpDbContext db,
    ISecretProtector secretProtector,
    IFederationProviderConfigStore providerConfigStore,
    IProviderFactory providerFactory,
    ILogger<FederationRevoker> logger)
{
    public sealed record Pending(string ProviderKey, string Token);

    /// <summary>Kullanicinin iptal token'i olan dis kimlikleri (cagiran, havuzun sistem baglaminda calistirir).</summary>
    public async Task<List<Pending>> CollectAsync(Guid principalId, CancellationToken ct)
    {
        var rows = await db.PrincipalIdentities.AsNoTracking()
            .Where(x => x.PrincipalId == principalId && x.ProviderKey != null && x.RevocationTokenProtected != null)
            .Select(x => new { x.ProviderKey, x.RevocationTokenProtected })
            .ToListAsync(ct);

        var result = new List<Pending>(rows.Count);
        foreach (var row in rows)
        {
            if (secretProtector.Unprotect(row.RevocationTokenProtected!) is { Length: > 0 } token)
                result.Add(new Pending(row.ProviderKey!, token));
        }
        return result;
    }

    public async Task RevokeAsync(IReadOnlyList<Pending> pending, Guid poolId, Guid principalId, CancellationToken ct)
    {
        foreach (var item in pending)
        {
            try
            {
                var config = await providerConfigStore.GetAsync(poolId, item.ProviderKey, ct);
                var provider = config is null ? null : providerFactory.GetFederationProvider(config.ProviderType);
                if (config is null || provider is null)
                {
                    logger.LogWarning("Dis saglayici iptali atlandi: saglayici bulunamadi key={ProviderKey} principal={PrincipalId}",
                        item.ProviderKey, principalId);
                    continue;
                }

                if (!await provider.RevokeAsync(item.Token, config.ToProviderConfig(poolId), ct))
                    logger.LogWarning("Dis saglayici iptali basarisiz key={ProviderKey} principal={PrincipalId}", item.ProviderKey, principalId);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Dis saglayici iptali hata verdi key={ProviderKey} principal={PrincipalId}", item.ProviderKey, principalId);
            }
        }
    }
}
