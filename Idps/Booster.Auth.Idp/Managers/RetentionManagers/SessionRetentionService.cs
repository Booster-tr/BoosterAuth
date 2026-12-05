using Booster.Auth.Idp.Features._base;
using Microsoft.EntityFrameworkCore;

namespace Booster.Auth.Idp.Managers.RetentionManagers;

/// <summary>
/// Bitmis oturumlari ve yenileme token'larini saklama suresi dolunca kalici olarak siler (KVKK: amacla sinirli saklama).
/// Oturum satirinda IP, cihaz ve tarayici bilgisi vardir; satir guvenlik incelemesi icin bir sure tutulur, sonra silinir.
/// "Bitmis" = suresi dolmus, iptal edilmis ya da silinmis isaretli (hesap silme, askiya alma, cikis); kesim bu uc tarihten
/// biri. Varsayilan 90 gun (<c>SessionRetentionDays</c>; 0 ya da eksi = kapali). Acilista ve gunde bir; birden cok kopya
/// ayni anda calissa da silme tekrar guvenlidir.
/// </summary>
public sealed class SessionRetentionService(
    IServiceScopeFactory scopeFactory,
    IConfiguration configuration,
    ILogger<SessionRetentionService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var days = configuration.GetValue("SessionRetentionDays", 90);
        if (days <= 0)
            return;
        using var timer = new PeriodicTimer(TimeSpan.FromDays(1));

        do
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<IdpDbContext>();
                var cutoff = DateTimeOffset.UtcNow.AddDays(-days);

                // Once token'lar (oturumu silinince zaten cascade ile gider; burada oturumu hala acik olan eski,
                // yenilenmis token'lar da temizlenir).
                var tokens = await db.RefreshTokens.IgnoreQueryFilters()
                    .Where(t => t.ExpiresAt < cutoff || t.RevokedAt < cutoff || t.DeletedTime < cutoff)
                    .ExecuteDeleteAsync(stoppingToken);
                var sessions = await db.Sessions.IgnoreQueryFilters()
                    .Where(s => s.ExpiresAt < cutoff || s.RevokedAt < cutoff || s.DeletedTime < cutoff)
                    .ExecuteDeleteAsync(stoppingToken);
                if (tokens + sessions > 0)
                    logger.LogInformation("Saklama suresi ({Days} gun) dolan {Sessions} oturum ve {Tokens} yenileme token'i silindi.",
                        days, sessions, tokens);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Eski oturumlar temizlenemedi.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
