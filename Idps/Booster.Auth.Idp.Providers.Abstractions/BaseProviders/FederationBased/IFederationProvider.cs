using Booster.Auth.Idp.Providers.Abstractions.BaseProviders.FederationBased.Models;
using Booster.Auth.Idp.Providers.Abstractions.BaseProviders.Models;

namespace Booster.Auth.Idp.Providers.Abstractions.BaseProviders.FederationProviders;

public interface IFederationProvider : IIdentityProvider
{
    Task<FederationChallenge> BuildChallengeAsync(
        FederationContext context,
        ProviderConfig config,
        CancellationToken ct);

    Task<FederationResult> HandleCallbackAsync(
        FederationCallback callback,
        ProviderConfig config,
        CancellationToken ct);

    /// <summary>
    /// Hesap silinince saglayicidaki yetkiyi iptal eder (<see cref="Models.ExternalIdentity.RevocationToken"/>).
    /// Iptal ucu olmayan saglayicida bir sey yapmaz. Basarisizlikta false doner, istisna atmaz.
    /// </summary>
    Task<bool> RevokeAsync(string revocationToken, ProviderConfig config, CancellationToken ct);
}
