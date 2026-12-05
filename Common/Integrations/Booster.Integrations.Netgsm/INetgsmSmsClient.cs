namespace Booster.Integrations.Netgsm;

/// <summary>Netgsm SMS API v3 ile tek aliciya SMS gonderir (<c>POST /sms/v3/send</c>).</summary>
public interface INetgsmSmsClient
{
    /// <summary>Ayarlar eksikse false; bu durumda <see cref="SendAsync"/> istek atmaz.</summary>
    bool IsConfigured { get; }

    /// <param name="recipient">E.164 numara, or. <c>+905320000000</c>.</param>
    /// <param name="text">Mesaj metni.</param>
    Task<NetgsmSendResult> SendAsync(string recipient, string text, CancellationToken ct = default);
}

/// <summary>
/// Gonderim sonucu. Basarida <see cref="JobId"/> dolu. Hatada <see cref="ErrorCode"/> Netgsm kodu
/// (or. <c>REJECTED_HEADER</c>) ya da istemcinin kendi kodu (<c>not_configured</c>, <c>timeout</c>, <c>network</c>,
/// <c>token_failed</c>, <c>invalid_response</c>). <see cref="Detail"/> alici numarasi ve mesaj metni ICERMEZ.
/// </summary>
public sealed record NetgsmSendResult(bool IsSuccess, string? JobId, string? ErrorCode, string? Detail, string? RequestId)
{
    public static NetgsmSendResult Success(string? jobId) => new(true, jobId, null, null, null);

    public static NetgsmSendResult Failure(string errorCode, string? detail = null, string? requestId = null)
        => new(false, null, errorCode, detail, requestId);
}
