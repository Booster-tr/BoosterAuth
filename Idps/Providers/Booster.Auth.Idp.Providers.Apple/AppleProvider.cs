using Booster.Auth.Idp.Providers.Abstractions.BaseProviders.FederationBased;
using Booster.Auth.Idp.Providers.Abstractions.BaseProviders.FederationBased.Models;
using Booster.Auth.Idp.Providers.Abstractions.BaseProviders.Models;
using Microsoft.IdentityModel.Tokens;
using System.Security.Cryptography;
using System.IdentityModel.Tokens.Jwt;
using System.Text.Json;

namespace Booster.Auth.Idp.Providers.Apple;

public sealed class AppleProvider(IHttpClientFactory httpClientFactory)
    : OidcFederationProviderBase(httpClientFactory)
{
    public const string Type = "apple";

    public override string ProviderType => Type;

    protected override string? FixedIssuerUrl => "https://appleid.apple.com";

    protected override string DefaultScopes => "openid name email";

    private static readonly TimeSpan SecretLifetime = TimeSpan.FromMinutes(5);

    private const string RevokeEndpoint = "https://appleid.apple.com/auth/revoke";

    /// <summary>Apple her kod degisiminde refresh_token verir; hesap silinince iptal icin saklanir (kural 5.1.1(v)).</summary>
    protected override string? ReadRevocationToken(JsonElement tokenResponse)
        => tokenResponse.TryGetProperty("refresh_token", out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>
    /// Kullanici hesabini silince Apple'daki yetkiyi kaldirir ("Apple ile giris yapan uygulamalar" listesinden duser).
    /// https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens
    /// </summary>
    public override async Task<bool> RevokeAsync(string revocationToken, ProviderConfig config, CancellationToken ct)
    {
        var clientId = Setting(config, FederationSettings.ClientId);
        var secret = await ResolveClientSecretAsync(config, ct);
        if (clientId is null || secret is null)
            return false;

        using var request = new HttpRequestMessage(HttpMethod.Post, RevokeEndpoint)
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["client_id"] = clientId,
                ["client_secret"] = secret,
                ["token"] = revocationToken,
                ["token_type_hint"] = "refresh_token"
            })
        };

        try
        {
            using var client = CreateClient();
            using var response = await client.SendAsync(request, ct);
            return response.IsSuccessStatusCode;
        }
        catch (HttpRequestException)
        {
            return false;
        }
    }

    protected override void ExtendAuthorizationParameters(
        Dictionary<string, string?> parameters, FederationContext context, ProviderConfig config)
    {
        var scopes = AppleScopes(Scopes(config));
        parameters["scope"] = scopes;

        if (scopes.Contains("name", StringComparison.Ordinal)
            || scopes.Contains("email", StringComparison.Ordinal))
        {
            parameters["response_mode"] = "form_post";
        }
    }

    /// <summary>
    /// Apple yalnizca "openid", "name", "email" kapsamlarini tanir; baska kapsam (or. OIDC aliskanligiyla panele yazilan
    /// "profile") istegi invalid_request ile reddettirir. "profile" Apple'in "name" kapsamina cevrilir, digerleri atilir.
    /// </summary>
    internal static string AppleScopes(string configured)
    {
        var result = new List<string>();
        foreach (var raw in configured.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var scope = raw == "profile" ? "name" : raw;
            if (scope is "openid" or "name" or "email" && !result.Contains(scope))
                result.Add(scope);
        }
        if (!result.Contains("openid"))
            result.Insert(0, "openid");
        return string.Join(' ', result);
    }

    /// <summary>
    /// Apple adi id_token'a koymaz; yalnizca ILK giriste form_post govdesindeki "user" JSON'unda gonderir.
    /// </summary>
    public override async Task<FederationResult> HandleCallbackAsync(
        FederationCallback callback, ProviderConfig config, CancellationToken ct)
    {
        var result = await base.HandleCallbackAsync(callback, config, ct);

        if (!result.Succeeded || !string.IsNullOrEmpty(result.Identity!.DisplayName) || callback.Value("user") is not { } user)
            return result;

        try
        {
            using var json = JsonDocument.Parse(user);
            if (!json.RootElement.TryGetProperty("name", out var name))
                return result;

            var fullName = string.Join(' ', new[] { "firstName", "lastName" }
                .Select(p => name.TryGetProperty(p, out var v) ? v.GetString()?.Trim() : null)
                .Where(v => !string.IsNullOrEmpty(v)));

            return string.IsNullOrEmpty(fullName)
                ? result
                : FederationResult.Success(result.Identity with { DisplayName = fullName });
        }
        catch (JsonException)
        {
            return result;
        }
    }

    protected override Task<string?> ResolveClientSecretAsync(ProviderConfig config, CancellationToken ct)
    {
        var teamId = Setting(config, FederationSettings.TeamId);
        var keyId = Setting(config, FederationSettings.KeyId);
        var clientId = Setting(config, FederationSettings.ClientId);
        // Panel Apple'in .p8 anahtarini "client_secret" alaninda saklar.
        var privateKeyPem = Setting(config, FederationSettings.PrivateKeyPem) ?? Setting(config, FederationSettings.ClientSecret);

        if (teamId is null || keyId is null || clientId is null || privateKeyPem is null)
            return Task.FromResult<string?>(null);

        using var ecdsa = ECDsa.Create();
        ecdsa.ImportFromPem(privateKeyPem);

        var securityKey = new ECDsaSecurityKey(ECDsa.Create(ecdsa.ExportParameters(true)))
        {
            KeyId = keyId
        };

        var now = DateTime.UtcNow;

        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = teamId,
            Subject = new System.Security.Claims.ClaimsIdentity([new System.Security.Claims.Claim("sub", clientId)]),
            Audience = "https://appleid.apple.com",
            IssuedAt = now,
            NotBefore = now,
            Expires = now.Add(SecretLifetime),
            SigningCredentials = new SigningCredentials(securityKey, SecurityAlgorithms.EcdsaSha256)
        };

        var handler = new JwtSecurityTokenHandler { SetDefaultTimesOnTokenCreation = false };

        return Task.FromResult<string?>(handler.WriteToken(handler.CreateToken(descriptor)));
    }
}
