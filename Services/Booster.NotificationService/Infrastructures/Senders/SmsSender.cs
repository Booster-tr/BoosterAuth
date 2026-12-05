using Booster.Auth.Common.Internal.Notifications;
using Booster.Integrations.Netgsm;
using Booster.NotificationService.Features._base.Entities;

namespace Booster.NotificationService.Infrastructures.Senders;

/// <summary>
/// SMS'i Netgsm ile gonderir. Hata kaydi (<c>FailureMessage</c>) sifrelenmez: alici numarasi ve metin YAZILMAZ;
/// yalnizca <c>netgsm:&lt;kod&gt;[:&lt;ayrinti&gt;][:&lt;requestId&gt;]</c>.
/// </summary>
public class SmsSender(INetgsmSmsClient netgsm) : INotificationSender
{
    // Cagiran (FireAndForget) istegi 30 sn'de keser; o noktada kayit hic yazilmaz. Gonderim daha once kesilir ki
    // kayit Failed olarak yazilabilsin (token + gonderim + 401 sonrasi tekrar bu sureye sigmayabilir).
    private static readonly TimeSpan SendBudget = TimeSpan.FromSeconds(25);

    public NotificationChannel Channel => NotificationChannel.Sms;

    public async Task<SendResult> SendAsync(Notification notification, CancellationToken ct = default)
    {
        // Ayar yoksa (or. SMS kullanmayan musteri kurulumu) kayit Failed olur; onceden yanlislikla Sent gorunuyordu.
        if (!netgsm.IsConfigured)
            return SendResult.Fail("sms_provider_not_configured");

        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(SendBudget);

        NetgsmSendResult result;
        try
        {
            result = await netgsm.SendAsync(notification.Target, notification.Body, budget.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // SMS Netgsm'e ulasmis olabilir; tekrar edilmez.
            return SendResult.Fail("netgsm:timeout");
        }

        if (result.IsSuccess)
            return SendResult.Ok();

        var parts = new[] { "netgsm", result.ErrorCode, result.Detail, result.RequestId }
            .Where(p => !string.IsNullOrEmpty(p));
        return SendResult.Fail(string.Join(':', parts));
    }
}
