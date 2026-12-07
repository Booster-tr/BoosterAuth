namespace Booster.Hashing.Options;

public sealed class HashingOptions
{
    public string Pepper { get; init; }

    public int MemorySizeKb { get; init; } = 19456;

    public int Iterations { get; init; } = 2;

    public int DegreeOfParallelism { get; init; } = 1;

    /// <summary>
    /// Ayni anda calisabilecek parola ozeti (Argon2) sayisi. 0 ya da negatif = otomatik: <c>max(1, cekirdek - 1)</c>.
    /// Ozet islemciyi ve ~<see cref="MemorySizeKb"/> bellegi tam kullanir; sinirsiz birakilirsa toplu kayit / giris
    /// dalgasinda tum cekirdekler ozetle dolar, token ve saglik istekleri sira bulamaz.
    /// </summary>
    public int MaxConcurrentHashes { get; init; }

    /// <summary>Ozet sirasinda en fazla bekleme (sn). Asilirsa istek "yogun" hatasiyla reddedilir (yeniden denenebilir).</summary>
    public int HashQueueTimeoutSeconds { get; init; } = 10;

    public EncryptionOptions EncryptionOptions { get; set; }
}

public class EncryptionOptions
{
    public string ActiveKeyId { get; set; } = default!;
    public Dictionary<string, string> Keys { get; set; } = [];
}
