using Booster.Auth.Common.Internal.Auditing;
using Booster.Auth.Idp.Options;
using Booster.Auth.Idp.Features.Token.Handlers._base;
using Booster.Auth.Database.Models.Enums;
﻿using Booster.Auth.Common.Internal.EntityExtensions;
using Booster.Auth.Idp.Providers.Abstractions.Stores;
using Booster.Auth.Idp.Stores.PrincipalStores;
using Booster.Auth.Database.Models.Enums;
using Booster.Auth.Idp.Constants;
using Booster.Auth.Idp.Features._base;
using Booster.Auth.Idp.Features._base.Entities;
using Booster.Auth.Idp.Features._base.Enums;
using Booster.Auth.Idp.Features.Token.Handlers._base;
using Booster.Auth.Idp.Features.Token.Handlers.Models;
using Booster.Auth.Idp.Managers.TokenManagers;
using Booster.Auth.Database.Models;
using Booster.Auth.Idp.Stores.SessionStores;
using Booster.Auth.Manager.RequestContexts;
using Booster.Database.Repositories;
using Booster.ExceptionManager.Abstraction.Exceptions;
using Booster.Hashing.OneWays.Simple;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;

namespace Booster.Auth.Idp.Features.Token.Handlers;

public sealed class RefreshTokenGrantHandler(
    OidcTokenService tokenService,
    ILocalUserStore principalStore,
    ISessionStore sessionStore,
    ISimpleHasher simpleHasher,
    IAsyncRepository<RefreshToken, IdpDbContext> refreshTokenRepository,
    IAsyncRepository<Session, IdpDbContext> sessionRepository,
    IAsyncRepository<PrincipalRole, IdpDbContext> roleRepository,
    IAsyncRepository<PrincipalScope, IdpDbContext> scopeRepository,
    IdpOptions idpOptions,
    IdpDbContext db,
    IRequestContextAccessor requestContextAccessor,
    AuditLog audit) : IGrantTypeHandler
{
    // Ayni token'la es zamanli gelen istekler dondurme yarisini kaybedince durum yeniden okunur (bkz. TryRotateAsync).
    private const int MaxAttempts = 3;

    public OAuthGrantType GrantType => OAuthGrantType.RefreshToken;

    public async Task<TokenResponse> HandleAsync(TokenRequest request, ClientData client, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(request.RefreshToken))
            throw new BusinessException(IdpMessageKeys.InvalidGrant);

        using var scope = requestContextAccessor.BeginSystemContext(client.IsolationId);

        var tokenHash = simpleHasher.Hash(request.RefreshToken);

        for (var attempt = 0; attempt < MaxAttempts; attempt++)
        {
            var response = await TryHandleAsync(tokenHash, request, client, ct);
            if (response is not null)
                return response;
        }

        // Ayni token'la arka arkaya yaris kaybedildi (istemci ayni anda cok sayida yenileme gonderiyor): oturum
        // KAPATILMAZ, istemci biraz sonra yeniden dener (503, temporarily_unavailable).
        throw new ServiceBusyException();
    }

    /// <summary>Tek deneme. null = dondurme yarisi kaybedildi; cagiran durumu yeniden okuyup tekrar dener.</summary>
    private async Task<TokenResponse?> TryHandleAsync(string tokenHash, TokenRequest request, ClientData client, CancellationToken ct)
    {
        // Izlemesiz okuma: dondurme kosullu UPDATE ile yapilir (TryRotateAsync); izlenen kopya bayat kalirdi.
        var stored = await refreshTokenRepository.GetAsync(
            r => r.TokenHash == tokenHash, enableTracking: false, cancellationToken: ct);

        if (stored is null)
            throw new BusinessException(IdpMessageKeys.InvalidGrant);

        if (stored.ClientId != client.ClientId)
            throw new BusinessException(IdpMessageKeys.InvalidGrant);

        // Daha once dondurulmus token yeniden geldi. Hosgoru penceresi icinde ve yerine verilen token hic
        // kullanilmamissa mesru yeniden denemedir (ilk yanit istemciye ulasmamistir: zaman asimi / 5xx); degilse
        // calinti token belirtisi sayilir ve oturum kapatilir. Kural ve guvenlik odunu: RefreshReuseRules.
        Guid? unusedReplacementId = null;
        if (stored.RevokedAt is { } revokedAt)
        {
            var replacement = stored.ReplacedByTokenId is { } replacementId
                ? await refreshTokenRepository.GetAsync(r => r.Id == replacementId, enableTracking: false, cancellationToken: ct)
                : null;

            var decision = RefreshReuseRules.Decide(
                revokedAt, stored.ReplacedByTokenId, replacement is not null, replacement?.RevokedAt,
                DateTimeOffset.UtcNow, TimeSpan.FromSeconds(idpOptions.RefreshTokenReuseGraceSeconds));

            if (decision == RefreshReuseDecision.RevokeSession)
                await RejectReuseAsync(stored, client, ct);

            unusedReplacementId = replacement!.Id;
        }

        if (stored.ExpiresAt <= DateTimeOffset.UtcNow)
            throw new BusinessException(IdpMessageKeys.RefreshTokenExpired);

        var session = await sessionRepository.GetAsync(
            s => s.Id == stored.SessionId, enableTracking: false, cancellationToken: ct);

        if (session is null || session.Status != SessionStatus.Active || session.ExpiresAt <= DateTimeOffset.UtcNow)
            throw new BusinessException(IdpMessageKeys.SessionInvalid);

        var principal = await principalStore.GetByIdAsync(stored.PrincipalId, ct)
            ?? throw new BusinessException(IdpMessageKeys.PrincipalNotFound);

        // Askiya alinan / devre disi kullanici yenileyemez.
        if (principal.Status != PrincipalStatus.Active)
            throw new BusinessException(IdpMessageKeys.SessionInvalid);

        // Rol ve kapsamlar her yenilemede GUNCEL kayittan okunur: yoneticinin aldigi yetki ya da silinen rol / kapsam
        // yenilenen token'a tasinmaz (once ilk girisin kopyasi suresiz tasiniyordu). Iki indeksli sorgu; yenileme
        // zaten token satirini okuyup yazdigi icin ek yuk kucuktur.
        var roleRows = await roleRepository.Query()
            .Where(r => r.PrincipalId == principal.Id)
            .Select(r => new { r.RoleId, r.RoleName })
            .ToListAsync(ct);
        var roles = roleRows.Select(r => r.RoleName).ToList();

        var principalScopes = await scopeRepository.Query()
            .Where(s => s.PrincipalId == principal.Id)
            .Select(s => s.Scope)
            .ToListAsync(ct);

        var current = TokenGrantRules.BuildScope(stored.GrantedScopes, principalScopes, roleRows.Select(r => r.RoleId), client);
        var scopeString = ApplyRequestedScope(current, request.Scope);

        var accessTtl = client.Session.AccessTokenTtlSeconds;
        var refreshTtl = client.Session.RefreshTokenTtlSeconds;

        var (accessToken, expiresIn) = tokenService.CreateAccessToken(
            audience: TokenGrantRules.ResolveAudience(request.Resource, null, client, idpOptions.Issuer),
            subject: principal.Id,
            azp: client.ClientId.ToString(),
            scope: scopeString,
            roles: roles,
            ttlSeconds: accessTtl,
            principalType: principal.Type.ToString(),
            actor: stored.IsolationId.ToString(),
            sessionId: session.Id,
            preferredUsername: OidcTokenService.PreferredUsername(principal.UserName, principal.Email));

        var (outcome, newRefreshString) = await TryRotateAsync(stored, unusedReplacementId, refreshTtl, current, roles, ct);

        if (outcome == RotateOutcome.LostRace)
            return null;

        // Hosgoru denemesi sirasinda yerine verilen token kullanildi: yanit birine ulasmis, eski token'la gelen mesru degil.
        if (outcome == RotateOutcome.ReplacementUsed)
            await RejectReuseAsync(stored, client, ct);

        if (unusedReplacementId is not null)
            audit.Success("token.refresh_retry", new AuditEntry(PrincipalId: stored.PrincipalId, ClientId: client.ClientId,
                Reason: "rotated token retried within grace window", Target: $"session:{stored.SessionId}"));

        return new TokenResponse
        {
            AccessToken = accessToken,
            ExpiresIn = expiresIn,
            RefreshToken = newRefreshString,
            Scope = scopeString
        };
    }

    private static string ApplyRequestedScope(string grantedScope, string? requestedScope)
    {
        if (string.IsNullOrWhiteSpace(requestedScope))
            return grantedScope;

        var granted = grantedScope.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .ToHashSet(StringComparer.Ordinal);
        var requested = requestedScope.Split(' ', StringSplitOptions.RemoveEmptyEntries);

        if (requested.Any(s => !granted.Contains(s)))
            throw new BusinessException(IdpMessageKeys.UpscopingNotAllowed);

        return string.Join(' ', requested);
    }

    private enum RotateOutcome
    {
        Rotated,

        /// <summary>Ayni token'la es zamanli baska bir istek once davrandi; durum yeniden okunmali.</summary>
        LostRace,

        /// <summary>Hosgoru denemesinde: yerine verilen token bu arada kullanildi / iptal edildi.</summary>
        ReplacementUsed,
    }

    private async Task RejectReuseAsync(RefreshToken stored, ClientData client, CancellationToken ct)
    {
        await RevokeAllSessionTokensAsync(stored.SessionId, ct);
        // Calinti token belirtisi: oturumun tum token'lari iptal edildi.
        audit.Failure("token.refresh_reuse", new AuditEntry(PrincipalId: stored.PrincipalId, ClientId: client.ClientId,
            Reason: IdpMessageKeys.RefreshTokenReuseDetected, Target: $"session:{stored.SessionId}"));
        throw new BusinessException(IdpMessageKeys.RefreshTokenReuseDetected);
    }

    /// <summary>
    /// Sunulan token'i dondurur: yerine TEK gecerli token birakir.
    /// <para>
    /// Yaris guvenligi KOSULLU UPDATE ile (once "oku, degistir, kaydet" idi: ayni token'la ayni anda gelen iki istek
    /// ikisi de "iptal edilmemis" okuyup iki gecerli token uretebiliyordu). Kosul tutmazsa (0 satir) baska bir istek
    /// once davranmistir; hicbir sey yazilmaz ve cagiran durumu yeniden okur. PostgreSQL ikinci UPDATE'i ilkinin
    /// commit'ine kadar bekletip kosulu yeniden degerlendirir, bu yuzden ek kilit gerekmez.
    /// </para>
    /// <para>
    /// <paramref name="unusedReplacementId"/> doluysa hosgoru denemesidir: sunulan token zaten dondurulmustur;
    /// isaretcisi yeni token'a cevrilir ve kullanilmamis onceki token iptal edilir. <c>RevokedAt</c> DEGISMEZ: pencere
    /// ilk dondurmeden sayilir, yeniden denemelerle uzamaz.
    /// </para>
    /// </summary>
    private async Task<(RotateOutcome Outcome, string? Token)> TryRotateAsync(RefreshToken presented, Guid? unusedReplacementId,
        int refreshTtl, string grantedScopes, IReadOnlyList<string> roles, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var newToken = GenerateToken();
        var newEntity = new RefreshToken
        {
            Id = EntityId.New(),
            PrincipalId = presented.PrincipalId,
            SessionId = presented.SessionId,
            ClientId = presented.ClientId,
            TokenHash = simpleHasher.Hash(newToken),
            GrantedScopes = grantedScopes,
            GrantedRoles = string.Join(' ', roles),
            ExpiresAt = now.AddSeconds(refreshTtl),
            CreatedTime = now
        };
        var newId = newEntity.Id;

        await using var tx = await db.Database.BeginTransactionAsync(ct);

        if (unusedReplacementId is null)
        {
            var claimed = await db.RefreshTokens
                .Where(r => r.Id == presented.Id && r.RevokedAt == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(r => r.RevokedAt, now)
                    .SetProperty(r => r.ReplacedByTokenId, newId), ct);

            if (claimed == 0)
                return (RotateOutcome.LostRace, null);
        }
        else
        {
            var previousId = unusedReplacementId.Value;

            // Isaretci hala okudugumuz token'i gosteriyorsa yeni token'a cevir (es zamanli iki yeniden denemeden biri kazanir).
            var claimed = await db.RefreshTokens
                .Where(r => r.Id == presented.Id && r.ReplacedByTokenId == previousId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.ReplacedByTokenId, newId), ct);

            if (claimed == 0)
                return (RotateOutcome.LostRace, null);

            // Onceki token yalnizca HALA kullanilmamissa iptal edilir; bu arada kullanildiysa islem geri alinir.
            var revoked = await db.RefreshTokens
                .Where(r => r.Id == previousId && r.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.RevokedAt, now), ct);

            if (revoked == 0)
                return (RotateOutcome.ReplacementUsed, null);
        }

        await db.Sessions
            .Where(s => s.Id == presented.SessionId)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastActivityAt, now), ct);

        await refreshTokenRepository.AddAsync(newEntity, ct);
        await refreshTokenRepository.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return (RotateOutcome.Rotated, newToken);
    }

    private async Task RevokeAllSessionTokensAsync(Guid sessionId, CancellationToken ct)
    {
        var tokens = await refreshTokenRepository.Query()
            .Where(r => r.SessionId == sessionId && r.RevokedAt == null)
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        foreach (var t in tokens)
            t.RevokedAt = now;

        var session = await sessionRepository.GetAsync(s => s.Id == sessionId, cancellationToken: ct);
        if (session is not null)
        {
            session.Status = SessionStatus.Revoked;
            session.RevokedAt = now;
            sessionRepository.Update(session);
            await sessionStore.RevokeAsync(sessionId, ct);
        }

        refreshTokenRepository.UpdateRange(tokens);
        await refreshTokenRepository.SaveChangesAsync(ct);
    }

    private static string GenerateToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
