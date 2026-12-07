using Booster.ExceptionManager.Abstraction.Exceptions;
using Booster.Hashing.OneWays.Argon;

namespace Booster.Auth.Idp.Managers.PasswordManagers;

/// <summary>
/// Ozet kuyrugu dolunca kutuphanenin firlattigi <see cref="PasswordHashingBusyException"/>'i servisin "yogun"
/// hatasina (<see cref="ServiceBusyException"/>: 503 + Retry-After, <c>common.service_busy</c>) cevirir.
/// <para>
/// Ceviri burada, tek yerde: Booster.Hashing baska urunlere kopyalanan bagimsiz bir kutuphanedir, mesaj anahtari ve
/// HTTP bilmez. Burada cevrilmeseydi kuyruk tasmasi istemciye 500 (kalici ariza) olarak giderdi.
/// </para>
/// </summary>
public sealed class BusyAwarePasswordHasher(Argon2PasswordHasher inner) : IPasswordHasher
{
    public string Hash(string password)
    {
        try { return inner.Hash(password); }
        catch (PasswordHashingBusyException) { throw new ServiceBusyException(); }
    }

    public bool Verify(string password, string hash)
    {
        try { return inner.Verify(password, hash); }
        catch (PasswordHashingBusyException) { throw new ServiceBusyException(); }
    }

    public async Task<string> HashAsync(string password, CancellationToken ct = default)
    {
        try { return await inner.HashAsync(password, ct); }
        catch (PasswordHashingBusyException) { throw new ServiceBusyException(); }
    }

    public async Task<bool> VerifyAsync(string password, string hash, CancellationToken ct = default)
    {
        try { return await inner.VerifyAsync(password, hash, ct); }
        catch (PasswordHashingBusyException) { throw new ServiceBusyException(); }
    }

    public bool NeedsRehash(string storedHash) => inner.NeedsRehash(storedHash);
}
