using System.Globalization;
using System.Threading.RateLimiting;

namespace Booster.Auth.YarpGateway;

/// <summary>
/// Gateway hiz sinirlari (<c>RateLimit</c> bolumu; ortam degiskeni: <c>RateLimit__PerIp__PermitsPerSecond=300</c>).
/// <para>
/// NEDEN ayarlanabilir ve neden bu varsayilanlar: eski sabit sinir IP basina saniyede 25 istekti, kuyruksuz. Bir kayit
/// akisi 12-15 istektir (HTML, CSS, JS, favicon, logo, POST'lar) ve mobil kullanicilar operator NAT'i arkasinda AYNI
/// IP'yi paylasir: ayni anda kaydolan iki kisi birbirini 429'a dusuruyordu. Kaba kuvvet korumasi genel sinirdan
/// degil, yalnizca kimlik bilgisi gonderen POST'lara uygulanan ayri ve siki sinirdan gelir.
/// </para>
/// </summary>
public sealed class GatewayRateLimitOptions
{
    public const string Section = "RateLimit";

    public PerIpOptions PerIp { get; set; } = new();
    public StaticAssetOptions StaticAssets { get; set; } = new();
    public CredentialOptions Credentials { get; set; } = new();
    public ConcurrencyOptions GlobalConcurrency { get; set; } = new();

    /// <summary>Genel sinir: IP basina jeton kovasi (statik dosyalar haric her istek).</summary>
    public sealed class PerIpOptions
    {
        /// <summary>Saniyede dolan jeton (surekli hiz).</summary>
        public int PermitsPerSecond { get; set; } = 200;

        /// <summary>Kova boyu (ani dalga). 0 = <see cref="PermitsPerSecond"/> ile ayni.</summary>
        public int Burst { get; set; }

        /// <summary>Kova bosken bekletilen istek sayisi (kisa dalgayi 429 yerine birkac yuz ms geciktirir).</summary>
        public int QueueLimit { get; set; } = 50;
    }

    /// <summary>
    /// Statik dosyalar (GET/HEAD + bilinen uzanti) genel kovayi TUKETMEZ; kendi genis kovasi vardir. Tamamen muaf
    /// degiller: tek IP'den sinirsiz dosya istegi de bir yuk saldirisi olabilir.
    /// </summary>
    public sealed class StaticAssetOptions
    {
        public int PermitsPerSecond { get; set; } = 1000;

        /// <summary>Bos = varsayilan liste (<see cref="GatewayRateLimiting.DefaultStaticExtensions"/>).</summary>
        public List<string> Extensions { get; set; } = [];
    }

    /// <summary>
    /// Kimlik bilgisi gonderen POST'lar (kayit, parola girisi, sifre sifirlama): IP basina sabit pencere, kuyruksuz.
    /// Parola deneme / toplu hesap acma hizini sinirlar. <c>/idp/token</c> (servis hesabi client_credentials, kod
    /// takasi, yenileme), JWKS ve discovery bu listede DEGILDIR ve bu sinirdan etkilenmez.
    /// </summary>
    public sealed class CredentialOptions
    {
        public int PermitLimit { get; set; } = 30;
        public int WindowSeconds { get; set; } = 60;

        /// <summary>Gateway yoluyla (onekli) tam eslesen POST yollari. Bos = varsayilan liste.</summary>
        public List<string> Paths { get; set; } = [];
    }

    /// <summary>Tum gateway icin ayni anda islenen istek sayisi; fazlasi kisa bir kuyrukta bekler.</summary>
    public sealed class ConcurrencyOptions
    {
        public int PermitLimit { get; set; } = 600;
        public int QueueLimit { get; set; } = 100;
    }
}

public static class GatewayRateLimiting
{
    public static readonly string[] DefaultStaticExtensions =
        [".css", ".js", ".map", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".woff", ".woff2", ".ttf"];

    /// <summary>
    /// Gateway rotalarindan (appsettings <c>ReverseProxy</c>: <c>/idp/{**}</c> -> IdP) ve IdP denetleyicilerinden:
    /// RegisterController <c>POST /register</c>, CredentialLoginController <c>POST /ui/login</c>,
    /// PasswordController <c>POST /ui/forgot-password</c> ve <c>POST /ui/reset-password</c>.
    /// </summary>
    public static readonly string[] DefaultCredentialPaths =
        ["/idp/register", "/idp/ui/login", "/idp/ui/forgot-password", "/idp/ui/reset-password"];

    public enum Bucket { General, StaticAsset }

    /// <summary>Saf siniflandirma (test edilebilir): istek hangi IP kovasina duser.</summary>
    public static Bucket Classify(string method, string path, IReadOnlyCollection<string> staticExtensions)
    {
        if (!HttpMethods.IsGet(method) && !HttpMethods.IsHead(method))
            return Bucket.General;

        var extension = Path.GetExtension(path);
        return extension.Length > 0 && staticExtensions.Contains(extension, StringComparer.OrdinalIgnoreCase)
            ? Bucket.StaticAsset
            : Bucket.General;
    }

    /// <summary>Saf siniflandirma: kimlik bilgisi siniri bu istege uygulanir mi (yalnizca POST + tam yol eslesmesi).</summary>
    public static bool IsCredentialPost(string method, string path, IReadOnlyCollection<string> credentialPaths)
        => HttpMethods.IsPost(method)
           && credentialPaths.Contains(path.TrimEnd('/'), StringComparer.OrdinalIgnoreCase);

    public static IServiceCollection AddGatewayRateLimiter(this IServiceCollection services, GatewayRateLimitOptions options)
    {
        var staticExtensions = Normalize(options.StaticAssets.Extensions, DefaultStaticExtensions);
        var credentialPaths = Normalize(options.Credentials.Paths, DefaultCredentialPaths)
            .Select(p => p.TrimEnd('/')).ToArray();

        var perSecond = Math.Max(1, options.PerIp.PermitsPerSecond);
        var burst = options.PerIp.Burst > 0 ? options.PerIp.Burst : perSecond;
        var staticPerSecond = Math.Max(1, options.StaticAssets.PermitsPerSecond);

        services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            // 429 her zaman Retry-After tasir: istemci (mobil uygulama, tarayici betigi) ne kadar bekleyecegini bilsin.
            // Sinirlayici sure bildirmediyse (es zamanlilik siniri) 1 sn.
            limiter.OnRejected = (context, _) =>
            {
                var seconds = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter)
                    ? Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds))
                    : 1;
                context.HttpContext.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
                return ValueTask.CompletedTask;
            };

            limiter.GlobalLimiter = PartitionedRateLimiter.CreateChained(
                // 1. IP basina genel sinir. Istemci IP'si ClientIpResolver'in cozdugu adrestir (Program.cs; guvenilen
                //    proxy disinda basliga bakilmaz). Statik dosyalar ayri, genis kovada.
                PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
                {
                    var ip = ClientIp(ctx);
                    return Classify(ctx.Request.Method, ctx.Request.Path.Value ?? string.Empty, staticExtensions) == Bucket.StaticAsset
                        ? RateLimitPartition.GetTokenBucketLimiter($"static:{ip}", _ => new TokenBucketRateLimiterOptions
                        {
                            TokenLimit = staticPerSecond,
                            TokensPerPeriod = staticPerSecond,
                            ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                            QueueLimit = 0,
                            AutoReplenishment = true
                        })
                        : RateLimitPartition.GetTokenBucketLimiter($"ip:{ip}", _ => new TokenBucketRateLimiterOptions
                        {
                            TokenLimit = burst,
                            TokensPerPeriod = perSecond,
                            ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                            QueueLimit = Math.Max(0, options.PerIp.QueueLimit),
                            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                            AutoReplenishment = true
                        });
                }),

                // 2. Yalnizca kimlik bilgisi POST'lari: IP basina siki sinir. Diger her istek sinirsiz bolume duser.
                PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
                    IsCredentialPost(ctx.Request.Method, ctx.Request.Path.Value ?? string.Empty, credentialPaths)
                        ? RateLimitPartition.GetFixedWindowLimiter($"cred:{ClientIp(ctx)}", _ => new FixedWindowRateLimiterOptions
                        {
                            PermitLimit = Math.Max(1, options.Credentials.PermitLimit),
                            Window = TimeSpan.FromSeconds(Math.Max(1, options.Credentials.WindowSeconds)),
                            QueueLimit = 0,
                            AutoReplenishment = true
                        })
                        : RateLimitPartition.GetNoLimiter("no-credential-limit")),

                // 3. Genel es zamanlilik: sinir asilinca istek hemen reddedilmez, kisa kuyrukta bekler (ani dalga).
                PartitionedRateLimiter.Create<HttpContext, string>(_ =>
                    RateLimitPartition.GetConcurrencyLimiter("global-concurrency", _ => new ConcurrencyLimiterOptions
                    {
                        PermitLimit = Math.Max(1, options.GlobalConcurrency.PermitLimit),
                        QueueLimit = Math.Max(0, options.GlobalConcurrency.QueueLimit),
                        QueueProcessingOrder = QueueProcessingOrder.OldestFirst
                    })));
        });

        return services;
    }

    private static string ClientIp(HttpContext ctx) => ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    // Bos deger (compose: degisken verilmedi) yok sayilir; liste bos kalirsa varsayilan kullanilir. Varsayilanlar
    // secenek sinifinda DEGIL burada: yapilandirma baglayicisi dolu listeye EKLER, degistirmez.
    private static string[] Normalize(List<string> configured, string[] defaults)
    {
        var values = configured.Where(v => !string.IsNullOrWhiteSpace(v)).Select(v => v.Trim()).ToArray();
        return values.Length > 0 ? values : defaults;
    }
}
