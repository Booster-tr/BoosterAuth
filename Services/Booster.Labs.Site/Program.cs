using Booster.Labs.Site;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.StaticFiles;

var builder = WebApplication.CreateBuilder(args);

// Salt tanitim sitesi: veritabani / kimlik yok. Yalnizca MVC (sunucuda uretilen sayfalar, SEO).
builder.Services.AddControllersWithViews();
// /{lang:lang} rotasi: diller SiteCatalog.Languages'tan (yeni dil = rota degismez).
builder.Services.Configure<RouteOptions>(o => o.ConstraintMap["lang"] = typeof(LangRouteConstraint));

var siteOptions = builder.Configuration.GetSection("SiteOptions").Get<SiteOptions>() ?? new SiteOptions();
builder.Services.AddSingleton(siteOptions);

var app = builder.Build();

// Cloudflare tunnel arkasinda: canonical/sitemap adreslerinin https + dogru host uretilmesi icin.
// Proxy adresleri sabit olmadigindan liste bosaltilir (yalnizca cluster icinden erisim).
var forwarded = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost,
};
forwarded.KnownIPNetworks.Clear();
forwarded.KnownProxies.Clear();
app.UseForwardedHeaders(forwarded);

// Guvenlik basliklari (IdP ile ayni posture): CSP 'self' (satir ici style/script YOK), nosniff, Referrer-Policy.
// HSTS yalnizca https'te (X-Forwarded-Proto). form-action YOK: iletisim formu kendi adresine POST eder.
// wasm-unsafe-eval: yalnizca WebAssembly derlemesi (meshopt cozucusu, model sikistirmasi); eval() hala kapali.
// blob: yalnizca img/connect icin: three.js GLTFLoader GLB icine gomulu dokulari blob URL'den okur (Chrome'da fetch ile).
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["Content-Security-Policy"] =
        "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; style-src 'self'; script-src 'self' 'wasm-unsafe-eval'; " +
        "font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
    h["X-Content-Type-Options"] = "nosniff";
    h["Referrer-Policy"] = "strict-origin-when-cross-origin";
    h["X-Frame-Options"] = "DENY";
    if (ctx.Request.IsHttps)
        h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
    await next();
});

app.UseStatusCodePagesWithReExecute("/bulunamadi");

// Reklam aglarinin app-ads.txt taramasi: magaza kaydindaki gelistirici sitesi dil onekli (ör. boosterslabs.com/en). Standart dosyayi
// alan adinin kokunde arar; yine de oneki yola katan tarayicilar icin /{dil}/app-ads.txt AYNI dosyayi dondurur (yonlendirme degil:
// bazi tarayicilar yonlendirme izlemez). Dil kodu bicimden taninir (tr, en, pt-BR): siteye yeni dil eklenmeden de calisir.
app.Use(async (ctx, next) =>
{
    if (AppAdsTxt.IsLanguagePrefixed(ctx.Request.Path.Value))
        ctx.Request.Path = AppAdsTxt.RootPath;
    await next();
});

// .webmanifest dogru tiple sunulsun.
var contentTypes = new FileExtensionContentTypeProvider();
contentTypes.Mappings[".webmanifest"] = "application/manifest+json";
contentTypes.Mappings[".glb"] = "model/gltf-binary";
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypes,
    // Kutuphane / model / font / gorsel: dosya adlari surumlu (lib/three-0.170.0) ya da nadiren degisir -> 7 gun onbellek.
    OnPrepareResponse = ctx =>
    {
        var p = ctx.Context.Request.Path.Value ?? "";
        if (p.StartsWith("/lib/") || p.StartsWith("/models/") || p.StartsWith("/fonts/") || p.StartsWith("/img/"))
            ctx.Context.Response.Headers.CacheControl = "public, max-age=604800";
    },
});

app.UseRouting();
app.MapControllers();

app.Run();

/// <summary>app-ads.txt yolu (IAB): kok dosya ve dil onekli kopyasinin tanimasi.</summary>
public static partial class AppAdsTxt
{
    public const string RootPath = "/app-ads.txt";

    /// <summary>/en/app-ads.txt, /pt-BR/app-ads.txt (buyuk/kucuk harf duyarsiz). Kok yol ve baska klasorler hayir.</summary>
    public static bool IsLanguagePrefixed(string? path) => path is not null && LanguagePrefixed().IsMatch(path);

    [System.Text.RegularExpressions.GeneratedRegex(@"^/[a-z]{2}(-[a-z]{2,4})?/app-ads\.txt$", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex LanguagePrefixed();
}
