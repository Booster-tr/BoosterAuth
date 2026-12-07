using Booster.ExceptionManager.Abstraction.Constants;

namespace Booster.ExceptionManager.Abstraction.Exceptions;

/// <summary>
/// GECICI yogunluk: istek gecerli, sistem su an karsilayamiyor (parola ozeti kuyrugu dolu, kilit beklemesi asildi,
/// bagimli servis zamaninda yanit vermedi). HTTP 503 + <c>Retry-After</c> doner; istemci AYNI istegi biraz sonra
/// yeniden deneyebilir.
/// <para>
/// <see cref="BusinessException"/>'dan turer (mesaj anahtari ayni sekilde cevrilir, <c>code</c> alaninda doner);
/// 400'den ayrilmasinin nedeni istemcinin "girdiyi duzelt" ile "bekle ve tekrar dene"yi ayirt edebilmesidir.
/// </para>
/// </summary>
public class ServiceBusyException(string messageKey = ValidationErrors.ServiceBusy, int retryAfterSeconds = 5)
    : BusinessException(messageKey)
{
    public int RetryAfterSeconds { get; } = retryAfterSeconds;
}
