using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ViewEngines;

namespace Booster.Labs.Site.Controllers;

/// <summary>
/// Tanitim sitesi (dil basina: /tr, /en ...). Ana sayfa Block Boosters; sozlesmeler /{dil}/legal/*;
/// eski kurumsal adresler ana sayfaya 301 (SiteCatalog.Moved). Sayfalar sunucuda uretilir (SEO).
/// </summary>
public sealed class SiteController(SiteOptions options, ICompositeViewEngine views) : Controller
{
    // Kok: tarayici diline gore (302).
    [HttpGet("/")]
    public IActionResult Root() => Redirect($"/{SiteCatalog.PreferredLanguage(Request.Headers.AcceptLanguage)}");

    [HttpGet("/{lang:lang}")]
    public IActionResult Home(string lang) => Render(lang, SiteCatalog.Home);

    [HttpGet("/{lang:lang}/{**slug}")]
    public IActionResult Page(string lang, string slug)
    {
        slug = slug.Trim('/');
        if (SiteCatalog.Moved.TryGetValue(slug, out var to))
            return RedirectPermanent(to.Length == 0 ? $"/{lang}" : $"/{lang}/{to}");
        var page = SiteCatalog.Find(slug);
        return page is null ? NotFound() : Render(lang, page);
    }

    // Dilin gorunumu yoksa (yeni eklenen dil, cevirisi bitmemis sayfa) yedek dile duser; adres ve krom metinler dilde kalir.
    private IActionResult Render(string lang, SiteCatalog.Page page) =>
        View(ViewPath(lang, page.View), new SitePageModel(lang, page));

    private string ViewPath(string lang, string view)
    {
        var path = $"~/Views/Site/{lang}/{view}.cshtml";
        return views.GetView(null, path, isMainPage: true).Success
            ? path
            : $"~/Views/Site/{SiteCatalog.FallbackLanguage}/{view}.cshtml";
    }

    // ---------------------------------------------------------------- hata / bulunamadi
    [HttpGet("/bulunamadi")]
    public IActionResult NotFoundPage()
    {
        var lang = SiteCatalog.PreferredLanguage(Request.Headers.AcceptLanguage);
        Response.StatusCode = StatusCodes.Status404NotFound;
        return View(ViewPath(lang, "notfound"), new SitePageModel(lang, SiteCatalog.NotFound));
    }

    // ---------------------------------------------------------------- SEO
    [HttpGet("/robots.txt")]
    public IActionResult Robots() => Content(
        $"User-agent: *\nAllow: /\n\nSitemap: {BaseUrl}/sitemap.xml\n", "text/plain", Encoding.UTF8);

    [HttpGet("/sitemap.xml")]
    public IActionResult Sitemap()
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.Append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">\n");
        foreach (var page in SiteCatalog.All.Where(p => p.Indexable))
            foreach (var lang in SiteCatalog.Languages)
            {
                sb.Append("  <url>\n    <loc>").Append(BaseUrl).Append(page.Path(lang)).Append("</loc>\n");
                sb.Append("    <lastmod>").Append(SiteSeo.LastModified(page).ToString("yyyy-MM-dd")).Append("</lastmod>\n");
                foreach (var alt in SiteCatalog.Languages)
                    sb.Append("    <xhtml:link rel=\"alternate\" hreflang=\"").Append(alt).Append("\" href=\"").Append(BaseUrl).Append(page.Path(alt)).Append("\"/>\n");
                sb.Append("    <xhtml:link rel=\"alternate\" hreflang=\"x-default\" href=\"").Append(BaseUrl).Append(page.Path(SiteCatalog.DefaultLanguage)).Append("\"/>\n");
                var priority = page == SiteCatalog.Home ? "1.0" : page.Legal ? "0.5" : "0.7";
                sb.Append("    <changefreq>weekly</changefreq>\n    <priority>").Append(priority).Append("</priority>\n  </url>\n");
            }
        sb.Append("</urlset>\n");
        return Content(sb.ToString(), "application/xml", Encoding.UTF8);
    }

    private string BaseUrl => options.PublicUrl.TrimEnd('/');
}
