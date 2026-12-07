using Booster.Hashing.Options;
using Konscious.Security.Cryptography;
using System.Security.Cryptography;
using System.Text;

namespace Booster.Hashing.OneWays.Argon;

public sealed class Argon2PasswordHasher(HashingOptions options) : IPasswordHasher
{
    private const string Prefix = "alperwashere";
    private const int SaltSize = 16;
    private const int HashSize = 32;

    // Esik (gate): ayni anda en fazla N ozet. Sinif singleton oldugu icin surec basina TEK semafor.
    // Neden: ozet islemciye bagli ve senkron; sinirsizken kayit / giris dalgasi tum cekirdekleri ve istek
    // thread'lerini doldurup token, saglik ve statik istekleri de bekletiyordu.
    private readonly SemaphoreSlim _gate = new(ResolveMaxConcurrency(options), ResolveMaxConcurrency(options));
    private readonly TimeSpan _queueTimeout = TimeSpan.FromSeconds(Math.Max(0, options.HashQueueTimeoutSeconds));

    /// <summary>Uygulanan es zamanli ozet siniri (acilis logu / tanilama).</summary>
    public int MaxConcurrentHashes { get; } = ResolveMaxConcurrency(options);

    // Bir cekirdek ozet disi isler (token, saglik, statik) icin bos birakilir; tek cekirdekte en az 1.
    private static int ResolveMaxConcurrency(HashingOptions o)
        => o.MaxConcurrentHashes > 0 ? o.MaxConcurrentHashes : Math.Max(1, Environment.ProcessorCount - 1);

    public string Hash(string password)
    {
        if (!_gate.Wait(_queueTimeout))
            throw new PasswordHashingBusyException();
        try { return HashCore(password); }
        finally { _gate.Release(); }
    }

    public bool Verify(string password, string storedHash)
    {
        if (!TryParse(password, storedHash, out var parsed))
            return false;

        if (!_gate.Wait(_queueTimeout))
            throw new PasswordHashingBusyException();
        try { return VerifyCore(password, parsed); }
        finally { _gate.Release(); }
    }

    public async Task<string> HashAsync(string password, CancellationToken ct = default)
    {
        if (!await _gate.WaitAsync(_queueTimeout, ct))
            throw new PasswordHashingBusyException();
        try
        {
            // Havuzda calisir: istek thread'i ne sirada ne hesapta bloke olur. Hesap yarida KESILMEZ (iptal belirteci
            // verilmez); izin hesap bitince geri verilir, boylece istek iptal edilse bile sinir asilmaz.
            return await Task.Run(() => HashCore(password), CancellationToken.None);
        }
        finally { _gate.Release(); }
    }

    public async Task<bool> VerifyAsync(string password, string storedHash, CancellationToken ct = default)
    {
        // Bozuk / bos kayit ozet hesaplatmaz: sira beklemeden reddedilir.
        if (!TryParse(password, storedHash, out var parsed))
            return false;

        if (!await _gate.WaitAsync(_queueTimeout, ct))
            throw new PasswordHashingBusyException();
        try
        {
            return await Task.Run(() => VerifyCore(password, parsed), CancellationToken.None);
        }
        finally { _gate.Release(); }
    }

    private string HashCore(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        var hash = Derive(password, salt);

        return string.Join('$',
            Prefix,
            $"m={options.MemorySizeKb},t={options.Iterations},p={options.DegreeOfParallelism}",
            Convert.ToBase64String(salt),
            Convert.ToBase64String(hash));
    }

    private readonly record struct ParsedHash(int Memory, int Iterations, int Parallelism, byte[] Salt, byte[] Expected);

    private static bool TryParse(string password, string storedHash, out ParsedHash parsed)
    {
        parsed = default;
        if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(storedHash))
            return false;

        var parts = storedHash.Split('$');
        if (parts.Length != 4 || parts[0] != Prefix)
            return false;

        var paramMap = ParseParameters(parts[1]);
        if (paramMap is null)
            return false;

        try
        {
            parsed = new ParsedHash(paramMap.Value.mem, paramMap.Value.iter, paramMap.Value.par,
                Convert.FromBase64String(parts[2]), Convert.FromBase64String(parts[3]));
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private bool VerifyCore(string password, ParsedHash h)
    {
        var actual = Derive(password, h.Salt, h.Memory, h.Iterations, h.Parallelism, h.Expected.Length);

        return CryptographicOperations.FixedTimeEquals(h.Expected, actual);
    }

    private byte[] Derive(string password, byte[] salt)
        => Derive(password, salt, options.MemorySizeKb, options.Iterations, options.DegreeOfParallelism, HashSize);

    private byte[] Derive(string password, byte[] salt, int memoryKb, int iterations, int parallelism, int hashSize)
    {
        var passwordBytes = Encoding.UTF8.GetBytes(password + options.Pepper);

        // Yerel libsodium ayni Argon2id (v1.3) ciktisini ~3,5 kat az islemciyle verir (olcum: 70 ms -> 19 ms / ozet).
        // Kayit ve giris basina bir ozet hesaplanir; toplu kayitta islemciyi dolduran buydu. Saklanan ozetler DEGISMEZ.
        if (NativeAvailable.Value && CanUseNative(salt, memoryKb, iterations, parallelism, hashSize))
            return DeriveNative(passwordBytes, salt, memoryKb, iterations, hashSize);

        return DeriveManaged(passwordBytes, salt, memoryKb, iterations, parallelism, hashSize);
    }

    private static byte[] DeriveManaged(byte[] passwordBytes, byte[] salt, int memoryKb, int iterations, int parallelism, int hashSize)
    {
        using var argon2 = new Argon2id(passwordBytes)
        {
            Salt = salt,
            MemorySize = memoryKb,
            Iterations = iterations,
            DegreeOfParallelism = parallelism
        };

        return argon2.GetBytes(hashSize);
    }

    private static byte[] DeriveNative(byte[] passwordBytes, byte[] salt, int memoryKb, int iterations, int hashSize)
    {
        var output = new byte[hashSize];
        Geralt.Argon2id.DeriveKey(output, passwordBytes, salt, iterations, memoryKb * 1024);
        return output;
    }

    /// <summary>
    /// libsodium sinirlari: tuz tam 16 bayt, paralellik 1 (sabit), bellek en az 8 KiB. Disinda kalan (eski ya da farkli
    /// ayarla yazilmis) ozetler yonetilen kutuphaneyle dogrulanir.
    /// </summary>
    private static bool CanUseNative(byte[] salt, int memoryKb, int iterations, int parallelism, int hashSize)
        => parallelism == 1
           && salt.Length == Geralt.Argon2id.SaltSize
           && iterations >= Geralt.Argon2id.MinIterations
           && memoryKb >= 8 && memoryKb <= int.MaxValue / 1024
           && hashSize >= Geralt.Argon2id.MinKeySize;

    /// <summary>
    /// Yerel kutuphane bu makinede yuklenebiliyor VE yonetilen kutuphaneyle ayni sonucu veriyor mu (acilista bir kez).
    /// Yuklenemezse (desteklenmeyen platform, eksik dosya) ya da sonuc tutmazsa sessizce yonetilen kutuphane kullanilir:
    /// musteri kurulumunda giris hicbir kosulda kirilmasin.
    /// </summary>
    private static readonly Lazy<bool> NativeAvailable = new(() =>
    {
        try
        {
            var password = "booster-argon2-self-test"u8.ToArray();
            var salt = new byte[SaltSize];
            for (var i = 0; i < salt.Length; i++) salt[i] = (byte)(i * 7 + 1);
            const int memoryKb = 64, iterations = 2;
            var native = DeriveNative(password, salt, memoryKb, iterations, HashSize);
            var managed = DeriveManaged(password, salt, memoryKb, iterations, 1, HashSize);
            return CryptographicOperations.FixedTimeEquals(native, managed);
        }
        catch (Exception)
        {
            return false;
        }
    });

    /// <summary>Tanilama: ozetler yerel kutuphaneyle mi hesaplaniyor (acilis logu icin).</summary>
    public static bool UsesNative => NativeAvailable.Value;

    public bool NeedsRehash(string storedHash)
    {
        if (string.IsNullOrEmpty(storedHash))
            return true;

        var parts = storedHash.Split('$');
        if (parts.Length != 4 || parts[0] != Prefix)
            return true;

        var paramMap = ParseParameters(parts[1]);
        if (paramMap is null)
            return true;

        return paramMap.Value.mem < options.MemorySizeKb
            || paramMap.Value.iter < options.Iterations
            || paramMap.Value.par < options.DegreeOfParallelism;
    }

    private static (int mem, int iter, int par)? ParseParameters(string segment)
    {
        int mem = 0, iter = 0, par = 0;
        foreach (var pair in segment.Split(','))
        {
            var kv = pair.Split('=');
            if (kv.Length != 2 || !int.TryParse(kv[1], out var value))
                return null;

            switch (kv[0])
            {
                case "m": mem = value; break;
                case "t": iter = value; break;
                case "p": par = value; break;
            }
        }

        return (mem == 0 || iter == 0 || par == 0) ? null : (mem, iter, par);
    }
}
