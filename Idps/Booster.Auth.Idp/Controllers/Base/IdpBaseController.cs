using Booster.Auth.Database.Models;
using Booster.Auth.Database.Models.Enums;
using Booster.Auth.Idp.Models;
using Booster.Auth.Idp.Stores.ClientLogoStores;
using Booster.Auth.Idp.Stores.ClientStores;
using Booster.Auth.Idp.Stores.InteractionKeyStores.Models;
using Booster.Caching.Abstraction;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Booster.Auth.Idp.Controllers.Base;

public class IdpBaseController : Controller
{
    /// <summary>
    /// Hata mesajlarinin dili = ekranin dili (RequestLocalization: once dil secici cerezi, sonra Accept-Language).
    /// Once yalnizca basliga bakiyordu; dil seciciyle Ingilizceye gecen kullanici Turkce hata goruyordu.
    /// </summary>
    protected static string ResolveLang() => System.Globalization.CultureInfo.CurrentUICulture.Name.ToLowerInvariant();

    public const string ClientLogoUrlKey = "ClientLogoUrl";

    /// <summary>
    /// Form gonderiminde yakalanan dogrulama ya da "sistem yogun" hatasini forma yazar (form yeniden gosterilir).
    /// <para>
    /// Yogunlukta (<see cref="Booster.ExceptionManager.Abstraction.Exceptions.ServiceBusyException"/>: parola ozeti
    /// kuyrugu doldu vb.) yanit 503 + Retry-After olur ama govde yine formdur: kullanici ham JSON yerine "birkac saniye
    /// sonra tekrar deneyin" yazisini gorur ve girdigi bilgiler kaybolmaz; yuk testi / izleme ise 503'u gorur.
    /// </para>
    /// </summary>
    protected async Task AddFormErrorsAsync(
        Exception exception, Booster.ExceptionManager.Abstraction.Translations.ITranslationManager translationManager, CancellationToken ct)
    {
        var lang = ResolveLang();

        if (exception is Booster.ExceptionManager.Abstraction.Exceptions.ServiceBusyException busy)
        {
            Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            Response.Headers.RetryAfter = busy.RetryAfterSeconds.ToString();
            ModelState.AddModelError(string.Empty, await translationManager.GetAsync(busy.Message, lang, ct));
            return;
        }

        if (exception is FluentValidation.ValidationException validation)
        {
            foreach (var err in validation.Errors)
                ModelState.AddModelError(err.PropertyName, await translationManager.GetAsync(err.ErrorMessage, lang, ct));
        }
    }

    protected async Task<ClientData?> ResolveClientAsync(
        ISecureCacheStore<InteractionStateData> interactionStore,
        IClientDataStore clientDataStore,
        string interactionKey,
        CancellationToken ct)
    {
        var client = await FindClientAsync(interactionStore, clientDataStore, interactionKey, ct);
        SetClientLogo(client);
        return client;
    }

    /// <summary>ResolveClientAsync'in okudugu interaction; giris ekranindaki gizli yontemler icin.</summary>
    protected InteractionStateData? Interaction { get; private set; }

    protected void SetClientLogo(ClientData? client)
        => ViewData[ClientLogoUrlKey] = client is null
            ? null
            : HttpContext.RequestServices.GetRequiredService<IClientLogoStore>().Find(client.ClientId)?.RelativeUrl;

   
    private async Task<ClientData?> FindClientAsync(
        ISecureCacheStore<InteractionStateData> interactionStore,
        IClientDataStore clientDataStore,
        string interactionKey,
        CancellationToken ct)
    {
        if (string.IsNullOrEmpty(interactionKey))
            return null;

        var interaction = await interactionStore.GetAsync(interactionKey, ct);
        if (interaction is null)
            return null;

        Interaction = interaction;
        return await clientDataStore.GetByClientKeyAsync(interaction.ClientKey, ct);
    }

    protected void SetPasswordlessMethods(ClientData? client)
    {
        var methods = new List<PasswordlessMethod>(2);

        if (client is not null)
        {

            if (client.Login.AllowedLoginProviders.HasFlag(LoginProviderType.EmailCode)
                && client.Login.AllowedIdentifiers.Contains(IdentifierType.Email)
                && Interaction?.IsHidden("email_code") != true)
            {
                methods.Add(new PasswordlessMethod("email_code", "Login.Passwordless.Email"));
            }

            if (client.Login.AllowedLoginProviders.HasFlag(LoginProviderType.PhoneCode)
                && client.Login.AllowedIdentifiers.Contains(IdentifierType.Phone)
                && Interaction?.IsHidden("phone_code") != true)
            {
                methods.Add(new PasswordlessMethod("phone_code", "Login.Passwordless.Phone"));
            }
        }

        ViewData["PasswordlessMethods"] = methods;
    }

    protected void SetFederationMethods(ClientData? client)
    {
        var methods = client is null
            || !client.Login.AllowedLoginProviders.HasFlag(LoginProviderType.Federation)
            ? []
            : client.FederationProviders
                // LDAP buton degil: parola formu dizinle dogrular.
                .Where(p => !string.Equals(p.ProviderType, Booster.Auth.Ldap.LdapSettings.ProviderType, StringComparison.OrdinalIgnoreCase))
                .Where(p => Interaction?.IsHidden(p.ProviderType, p.Key) != true)
                .Select(p => new FederationMethod(p.Key, p.ProviderType, p.DisplayName))
                .ToList();

        ViewData["FederationMethods"] = methods;
    }

    /// <summary>
    /// Parola kurallarini goruntuye tasir.
    /// <para>
    /// Yedek varsayilan YOK: istemci cozulemediyse null kalir ve ekran kural
    /// gostermez. Uydurma bir varsayilan koymak, havuz politikasi yaninda ikinci
    /// bir dogruluk kaynagi yaratir ve politika degistiginde sessizce yanlisa
    /// donerdi.
    /// </para>
    /// </summary>
    protected void SetPasswordPolicy(ClientData? client)
        => ViewData["PasswordPolicy"] = client?.Password;

    /// <summary>
    /// Kayit formunda hangi kimlik alanlarinin tarayici tarafindan zorunlu
    /// tutulacagini bildirir. Havuz politikasindan okunur; sabit yazilsaydi
    /// e-postanin istege bagli oldugu bir havuzda form gereksiz yere bloke
    /// edilirdi.
    /// </summary>
    protected void SetRegistrationRequirements(ClientData? client)
    {
        var allowed = client?.Login.AllowedIdentifiers;

        ViewData["EmailRequired"] = allowed?.Contains(IdentifierType.Email) ?? false;
        ViewData["UserNameRequired"] = allowed?.Contains(IdentifierType.Username) ?? false;
    }

    protected void SetIdentifierField(ClientData? client)
    {
        if (client is null)
        {
            ViewData["IdentifierField"] = IdentifierField.From([IdentifierType.Email]);
            return;
        }
        // LDAP / Active Directory etkinse dizin kullanicilari kullanici adiyla da girer; alan "e-posta" tipinde
        // kalsaydi tarayici "ayse" gibi bir girdiyi gondermeden reddederdi.
        var allowed = client.Login.AllowedIdentifiers;
        if (Booster.Auth.Idp.Managers.LdapManagers.LdapLoginService.FindProvider(client) is not null && !allowed.Contains(IdentifierType.Username))
            allowed = [.. allowed, IdentifierType.Username];
        ViewData["IdentifierField"] = IdentifierField.From(allowed);
    }
}
