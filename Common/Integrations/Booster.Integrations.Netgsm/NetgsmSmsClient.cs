using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Booster.Integrations.Netgsm.Models;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Booster.Integrations.Netgsm;

/// <summary>
/// <c>POST /sms/v3/send</c> ile tek aliciya SMS gonderir.
/// <para>
/// Tekrar YOK (401 haric): Netgsm ayni istegi ayiklamaz, tekrar kullaniciya ikinci SMS gonderir. 401'de SMS kuyruga
/// girmemistir (Netgsm token'i istekten once kontrol eder); token yenilenir ve istek BIR KEZ tekrarlanir.
/// </para>
/// <para>
/// Alici numarasi ve mesaj metni loga ve sonuca YAZILMAZ (KVKK). Yalnizca jobId, Netgsm kodu ve requestId.
/// </para>
/// </summary>
internal sealed class NetgsmSmsClient(
    IHttpClientFactory httpClientFactory,
    NetgsmTokenProvider tokenProvider,
    IOptions<NetgsmSettings> options,
    ILogger<NetgsmSmsClient> logger) : INetgsmSmsClient
{
    // Kod mesajlari bilgilendirme amaclidir, ticari ileti degildir: IYS izni aranmaz.
    private const string IysFilterNone = "NONE";

    // Hata ayrintisi FailureMessage'a (en fazla 2000) girer; Netgsm mesajinin tamami gerekmez.
    private const int MaxDetailLength = 200;

    public bool IsConfigured => options.Value.IsConfigured;

    public async Task<NetgsmSendResult> SendAsync(string recipient, string text, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return NetgsmSendResult.Failure("not_configured");

        var token = await tokenProvider.GetAsync(ct);
        if (token.Error is not null)
            return token.Error;

        var (result, unauthorized) = await SendOnceAsync(token.AccessToken!, recipient, text, ct);
        if (!unauthorized)
            return result;

        tokenProvider.Invalidate(token.AccessToken!);
        token = await tokenProvider.GetAsync(ct);
        if (token.Error is not null)
            return token.Error;

        (result, _) = await SendOnceAsync(token.AccessToken!, recipient, text, ct);
        return result;
    }

    private async Task<(NetgsmSendResult Result, bool Unauthorized)> SendOnceAsync(
        string accessToken, string recipient, string text, CancellationToken ct)
    {
        var settings = options.Value;
        var client = httpClientFactory.CreateClient(NetgsmServiceExtensions.HttpClientName);

        var payload = new SendSmsRequest(
            settings.Sender,
            [new SmsMessage(text, recipient)],
            settings.Encoding,
            IysFilterNone,
            string.IsNullOrWhiteSpace(settings.AppName) ? null : settings.AppName);

        using var request = new HttpRequestMessage(HttpMethod.Post, "sms/v3/send")
        {
            Content = JsonContent.Create(payload)
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

        HttpResponseMessage response;
        try
        {
            response = await client.SendAsync(request, ct);
        }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested)
        {
            // Istek Netgsm'e ulasmis olabilir; tekrar edilmez (ikinci SMS riski).
            logger.LogWarning("Netgsm SMS istegi zaman asimina ugradi.");
            return (NetgsmSendResult.Failure("timeout"), false);
        }
        catch (HttpRequestException ex)
        {
            logger.LogWarning(ex, "Netgsm SMS istegi gonderilemedi.");
            return (NetgsmSendResult.Failure("network"), false);
        }

        using (response)
        {
            if (response.StatusCode == HttpStatusCode.Unauthorized)
                return (NetgsmSendResult.Failure("UNAUTHENTICATED"), true);

            if (response.IsSuccessStatusCode)
            {
                var body = await NetgsmTokenProvider.ReadJsonAsync<SendSmsResponse>(response, ct);
                if (body is null)
                {
                    // 2xx geldi ama govde okunamadi: SMS kuyruga girmis olabilir; tekrar edilmez.
                    logger.LogWarning("Netgsm SMS yaniti okunamadi. Durum: {Status}", (int)response.StatusCode);
                    return (NetgsmSendResult.Failure("invalid_response"), false);
                }

                if (body.Accepted < 1)
                {
                    var reason = body.RejectedItems?.FirstOrDefault()?.Reason;
                    logger.LogWarning("Netgsm SMS'i kabul etmedi. JobId: {JobId}, neden: {Reason}", body.JobId, reason);
                    return (NetgsmSendResult.Failure("REJECTED", reason), false);
                }

                logger.LogInformation("Netgsm SMS'i kuyruga aldi. JobId: {JobId}", body.JobId);
                return (NetgsmSendResult.Success(body.JobId), false);
            }

            var error = await NetgsmTokenProvider.ReadJsonAsync<SmsApiError>(response, ct);
            var status = (int)response.StatusCode;
            var code = error?.Code ?? $"http_{status}";
            var detail = Describe(error);

            logger.LogWarning("Netgsm SMS gonderimi reddedildi. Durum: {Status}, kod: {Code}, ayrinti: {Detail}, requestId: {RequestId}",
                status, code, detail, error?.RequestId);

            return (NetgsmSendResult.Failure(code, detail, error?.RequestId), false);
        }
    }

    /// <summary>
    /// Hata ayrintisi: reddedilen kayitta neden kodu, alan hatasinda alan adlari, digerlerinde Netgsm mesaji.
    /// Reddedilen kaydin <c>recipient</c> alani bilerek kullanilmaz.
    /// </summary>
    private static string? Describe(SmsApiError? error)
    {
        if (error is null)
            return null;

        var detail = error.RejectedItems?.FirstOrDefault()?.Reason
                     ?? (error.Violations is { Count: > 0 } violations
                         ? string.Join(",", violations.Select(v => v.Field))
                         : error.Message);

        return detail is { Length: > MaxDetailLength } ? detail[..MaxDetailLength] : detail;
    }
}
