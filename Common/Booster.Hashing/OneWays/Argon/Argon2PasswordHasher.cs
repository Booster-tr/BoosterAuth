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

    public string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltSize);
        var hash = Derive(password, salt);

        return string.Join('$',
            Prefix,
            $"m={options.MemorySizeKb},t={options.Iterations},p={options.DegreeOfParallelism}",
            Convert.ToBase64String(salt),
            Convert.ToBase64String(hash));
    }

    public bool Verify(string password, string storedHash)
    {
        if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(storedHash))
            return false;

        var parts = storedHash.Split('$');
        if (parts.Length != 4 || parts[0] != Prefix)
            return false;

        var paramMap = ParseParameters(parts[1]);
        if (paramMap is null)
            return false;

        byte[] salt, expected;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            expected = Convert.FromBase64String(parts[3]);
        }
        catch (FormatException)
        {
            return false;
        }

        var actual = Derive(password, salt, paramMap.Value.mem, paramMap.Value.iter, paramMap.Value.par, expected.Length);

        return CryptographicOperations.FixedTimeEquals(expected, actual);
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
