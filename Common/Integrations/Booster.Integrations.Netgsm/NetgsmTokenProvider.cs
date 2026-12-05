using System.Net;
using System.Net.Http.Json;
using Booster.Integrations.Netgsm.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Booster.Integrations.Netgsm;

/// <summary>
/// Netgsm access token'ini bellekte tutar. Token, portaldan alinan API anahtariyla
/// <c>POST /auth/v3/token/refresh</c> ucundan alinir (govde: <c>refresh_token</c> = API anahtari).
/// <para>
/// Neden onbellek: Netgsm token istegini IP basina dakikada 60 ile sinirlar ve her yeni token bir oncekini
/// gecersiz kilar; her SMS'te token almak hem siniri doldurur hem de yoldaki gonderimleri 401'e dusururdu.
/// Token suresi dolmadan yenilenir.
/// </para>
/// <para>
/// Ayni anda TEK token istegi gider ve bekleyen tum gonderimler onun sonucunu paylasir. Sirayla kendi isteklerini
/// atsalardi Netgsm yanit vermezken her biri bir zaman asimi daha bekler, cagiranin suresi dolardi.
/// </para>
/// <para>
/// Yanittaki <c>refresh_token</c> API anahtarinin aynisidir (sandbox'ta dogrulandi); bu yuzden her istekte ayardaki
/// anahtar gonderilir, yanittaki saklanmaz. Ayni anahtari birden cok kopya (replica) kullanirsa her biri digerinin
/// token'ini gecersiz kilar: gonderim 401 alir ve bir kez yeni token'la tekrarlanir. Notification tek kopya calisir.
/// </para>
/// </summary>
internal sealed class NetgsmTokenProvider(
    IHttpClientFactory httpClientFactory,
    IOptions<NetgsmSettings> options,
    TimeProvider timeProvider,
    ILogger<NetgsmTokenProvider> logger)
{
    // Netgsm 4xx'te (gecersiz anahtar, IP izni yok, hesap kapali) ayni istegi tekrarlamak sonucu degistirmez ama
    // istek sinirini doldurur; bu surede yeni token istenmez, gonderim dogrudan hata doner.
    private static readonly TimeSpan FailureCooldown = TimeSpan.FromSeconds(60);

    // Token suresi dolmadan bu kadar once yenilenir (saat farki ve uzun suren istek payi).
    private static readonly TimeSpan RenewBeforeExpiry = TimeSpan.FromMinutes(5);

    private readonly object _gate = new();
    private Task<TokenResult>? _pending;
    private volatile CachedToken? _token;
    private volatile TokenFailure? _failure;

    /// <summary>Gecerli token'i doner; alinamazsa <see cref="TokenResult.Error"/> dolu olur.</summary>
    public Task<TokenResult> GetAsync(CancellationToken ct)
    {
        if (TryGetCached() is { } cached)
            return Task.FromResult(cached);

        Task<TokenResult> pending;
        lock (_gate)
        {
            if (TryGetCached() is { } fresh)
                return Task.FromResult(fresh);

            // Istek tek cagiranin iptaline bagli degildir: o vazgecse de digerleri ayni sonucu bekler.
            // Sureyi HttpClient zaman asimi sinirlar.
            if (_pending is null || _pending.IsCompleted)
                _pending = RequestAsync();
            pending = _pending;
        }

        return pending.WaitAsync(ct);
    }

    /// <summary>401 alinan token'i atar. Baska bir cagri yeni token almissa ona dokunmaz.</summary>
    public void Invalidate(string accessToken)
    {
        var current = _token;
        if (current is not null && current.Value == accessToken)
            Interlocked.CompareExchange(ref _token, null, current);
    }

    private TokenResult? TryGetCached()
    {
        var now = timeProvider.GetUtcNow();
        var token = _token;

        if (token is not null && now < token.RenewAt)
            return TokenResult.Ok(token.Value);

        if (_failure is { } failure && now < failure.Until)
            // Yenileme basarisiz ama eski token hala gecerli: onu kullan.
            return token is not null && now < token.ExpiresAt ? TokenResult.Ok(token.Value) : TokenResult.Fail(failure.Error);

        return null;
    }

    private async Task<TokenResult> RequestAsync()
    {
        var (accessToken, error) = await FetchAsync();
        if (accessToken is not null)
            return TokenResult.Ok(accessToken);

        // Yenileme penceresinde (son 5 dk) istek basarisiz olduysa eski token hala gecerlidir.
        if (_token is { } old && timeProvider.GetUtcNow() < old.ExpiresAt)
            return TokenResult.Ok(old.Value);

        return TokenResult.Fail(error!);
    }

    /// <summary>Token alir ve <c>_token</c>'a yazar. Basarida token, hatada hata sonucu doner.</summary>
    private async Task<(string? AccessToken, NetgsmSendResult? Error)> FetchAsync()
    {
        var settings = options.Value;
        var client = httpClientFactory.CreateClient(NetgsmServiceExtensions.HttpClientName);

        HttpResponseMessage response;
        try
        {
            response = await client.PostAsJsonAsync("auth/v3/token/refresh", new TokenRequest(settings.ApiKey));
        }
        catch (TaskCanceledException)
        {
            logger.LogWarning("Netgsm token istegi zaman asimina ugradi.");
            return (null, NetgsmSendResult.Failure("token_failed", "timeout"));
        }
        catch (HttpRequestException ex)
        {
            logger.LogWarning(ex, "Netgsm token istegi gonderilemedi.");
            return (null, NetgsmSendResult.Failure("token_failed", "network"));
        }

        using (response)
        {
            if (response.IsSuccessStatusCode)
            {
                var body = await ReadJsonAsync<TokenResponse>(response, CancellationToken.None);
                if (string.IsNullOrEmpty(body?.AccessToken) || body.ExpiresIn <= 0)
                {
                    logger.LogWarning("Netgsm token yaniti okunamadi.");
                    return (null, NetgsmSendResult.Failure("token_failed", "invalid_response"));
                }

                var now = timeProvider.GetUtcNow();
                var lifetime = TimeSpan.FromSeconds(body.ExpiresIn);
                // Cok kisa omurlu token'da 5 dk pay tum sureyi yerdi; o durumda yarisinda yenilenir.
                var renewAfter = lifetime > RenewBeforeExpiry * 2 ? lifetime - RenewBeforeExpiry : lifetime / 2;

                _token = new CachedToken(body.AccessToken, now.Add(renewAfter), now.Add(lifetime));
                _failure = null;
                return (body.AccessToken, null);
            }

            var problem = await ReadJsonAsync<TokenProblem>(response, CancellationToken.None);
            var status = (int)response.StatusCode;
            var error = NetgsmSendResult.Failure("token_failed", problem?.Code ?? $"http_{status}", problem?.RequestId);

            // Kod, durum ve requestId loglanir; API anahtari loglanmaz.
            logger.LogWarning("Netgsm token alinamadi. Durum: {Status}, kod: {Code}, requestId: {RequestId}",
                status, problem?.Code, problem?.RequestId);

            // 5xx gecicidir; bir sonraki gonderim yeniden dener. 4xx (429 dahil) beklemeye alinir.
            if (status is >= 400 and < 500)
            {
                var wait = response.StatusCode == HttpStatusCode.TooManyRequests && response.Headers.RetryAfter?.Delta is { } delta
                    ? delta
                    : FailureCooldown;
                _failure = new TokenFailure(error, timeProvider.GetUtcNow().Add(wait));
            }

            return (null, error);
        }
    }

    internal static async Task<T?> ReadJsonAsync<T>(HttpResponseMessage response, CancellationToken ct) where T : class
    {
        try
        {
            return await response.Content.ReadFromJsonAsync<T>(ct);
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }
        catch (NotSupportedException)
        {
            // Govde JSON degil (or. bos 406 yaniti).
            return null;
        }
    }

    private sealed record CachedToken(string Value, DateTimeOffset RenewAt, DateTimeOffset ExpiresAt);

    private sealed record TokenFailure(NetgsmSendResult Error, DateTimeOffset Until);
}

internal readonly record struct TokenResult(string? AccessToken, NetgsmSendResult? Error)
{
    public static TokenResult Ok(string accessToken) => new(accessToken, null);

    public static TokenResult Fail(NetgsmSendResult error) => new(null, error);
}
