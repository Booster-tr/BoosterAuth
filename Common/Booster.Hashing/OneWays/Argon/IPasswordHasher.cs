namespace Booster.Hashing.OneWays.Argon;

public interface IPasswordHasher
{
    /// <summary>
    /// Senkron surum YALNIZCA istek disi yollar icindir (acilis: AdminBootstrapper). Ayni esik (gate) uygulanir ama
    /// beklerken thread'i bloke eder; istek yolunda <see cref="HashAsync"/> / <see cref="VerifyAsync"/> kullan.
    /// </summary>
    string Hash(string password);

    bool Verify(string password, string hash);

    /// <summary>
    /// Ozeti is parcacigi havuzunda hesaplar. Ayni anda en fazla <c>HashingOptions.MaxConcurrentHashes</c> ozet calisir;
    /// fazlasi ASENKRON kuyrukta bekler (istek thread'i bloke olmaz). Bekleme <c>HashQueueTimeoutSeconds</c>'i asarsa
    /// <see cref="PasswordHashingBusyException"/> firlatilir (cagiran "sistem yogun, tekrar deneyin" der).
    /// </summary>
    Task<string> HashAsync(string password, CancellationToken ct = default);

    /// <inheritdoc cref="HashAsync"/>
    Task<bool> VerifyAsync(string password, string hash, CancellationToken ct = default);

    bool NeedsRehash(string storedHash);
}

/// <summary>
/// Parola ozeti kuyrugu doldu: istek sinirli bekleme suresinde siraya giremedi. Kalici hata DEGIL; biraz sonra yeniden
/// denenebilir. Bu kutuphane mesaj anahtari / HTTP bilmez; cagiran servis kendi "yogun" hatasina cevirir.
/// </summary>
public sealed class PasswordHashingBusyException() : Exception("Password hashing queue is full.");
