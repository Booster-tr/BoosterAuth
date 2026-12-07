using Booster.Observability;
using Booster.Auth.YarpGateway;
using Yarp.ReverseProxy.Transforms;

var builder = WebApplication.CreateBuilder(args);

var clientIpOptions = builder.Configuration.GetSection("ClientIp").Get<ClientIpOptions>() ?? new ClientIpOptions();
var clientIp = new ClientIpResolver(clientIpOptions);

// Log + trace + metrik (OpenTelemetry). Trace burada baslar ve arka servislere traceparent ile gecer.
builder.Services.AddBoosterObservability(builder.Configuration, "Booster.Auth.YarpGateway");

builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddTransforms(transformContext =>
    {
        transformContext.AddRequestTransform(async vtc =>
        {
            //var headers = vtc.HttpContext.Request.Headers;

        });
    });

// Hiz sinirlari: IP basina genel kova + statik dosya kovasi + kimlik bilgisi POST'lari + genel es zamanlilik.
// Degerler "RateLimit" bolumunden (ortam degiskeniyle ezilebilir); varsayilanlar GatewayRateLimitOptions'ta.
var rateLimitOptions = builder.Configuration.GetSection(GatewayRateLimitOptions.Section).Get<GatewayRateLimitOptions>()
    ?? new GatewayRateLimitOptions();
builder.Services.AddGatewayRateLimiter(rateLimitOptions);

var app = builder.Build();

// Once gercek istemci IP'si: hiz siniri ve arka servislere giden X-Forwarded-For bunu kullanir (bkz. ClientIpResolver).
app.Use((context, next) =>
{
    context.Connection.RemoteIpAddress = clientIp.Resolve(context);
    return next(context);
});

app.UseRateLimiter();

// Panelin "Servis Durumu" ekrani icin: diger servislerdeki GET /version ile ayni cevap
// (Common.Internal/VersionEndpointExtensions). Gizli bilgi icermez.
var startedAt = DateTimeOffset.UtcNow;
app.MapGet("/version", (IConfiguration configuration, IHostEnvironment environment) =>
    Results.Ok(new
    {
        service = environment.ApplicationName,
        version = configuration["Version"] ?? "unknown",
        build = configuration["BUILD_REVISION"],
        startedAt
    }));

app.MapReverseProxy(proxyPipeline =>
{
    proxyPipeline.Use(async (context, next) =>
    {
        if (context.Request.ContentType?.StartsWith("application/grpc", StringComparison.OrdinalIgnoreCase) == true)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        await next();
    });
});

app.Run();


