using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace Booster.Integrations.Netgsm;

public static class NetgsmServiceExtensions
{
    internal const string HttpClientName = "Netgsm";

    // Tek HTTP isteginin ust siniri. Toplam sure sinirini cagiran CancellationToken ile verir
    // (Notification: SmsSender 25 sn); uzun tek istek o butceyi tek basina tuketmesin.
    private const int MaxTimeoutSeconds = 15;

    /// <summary>
    /// Ayarlar <c>NetgsmSettings</c> bolumunden okunur. Bolum yoksa ya da bossa servis yine acilir;
    /// <see cref="INetgsmSmsClient.IsConfigured"/> false doner ve istek atilmaz.
    /// </summary>
    public static IServiceCollection AddNetgsm(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<NetgsmSettings>(configuration.GetSection(NetgsmSettings.SectionName));

        services.AddHttpClient(HttpClientName, (sp, client) =>
        {
            var settings = sp.GetRequiredService<IOptions<NetgsmSettings>>().Value;

            // Bos ya da gecersiz adres IsConfigured'i false yapar; istemci yine olusabilsin diye burada atlanir.
            if (Uri.TryCreate(settings.BaseUrl?.TrimEnd('/') + "/", UriKind.Absolute, out var baseAddress))
                client.BaseAddress = baseAddress;

            client.Timeout = TimeSpan.FromSeconds(Math.Clamp(settings.TimeoutSeconds, 1, MaxTimeoutSeconds));
        });

        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<NetgsmTokenProvider>();
        services.AddSingleton<INetgsmSmsClient, NetgsmSmsClient>();

        return services;
    }
}
