using System.Text.Json.Serialization;

namespace Booster.Integrations.Netgsm.Models;

// --- Authorization API (POST /auth/v3/token) -------------------------------------------

internal sealed record TokenRequest(
    [property: JsonPropertyName("username")] string Username,
    [property: JsonPropertyName("password")] string Password,
    [property: JsonPropertyName("scope")] string Scope);

internal sealed class TokenResponse
{
    [JsonPropertyName("access_token")]
    public string? AccessToken { get; set; }

    [JsonPropertyName("expires_in")]
    public int ExpiresIn { get; set; }
}

/// <summary>Authorization API hatasi (application/problem+json, RFC 9457).</summary>
internal sealed class TokenProblem
{
    [JsonPropertyName("code")]
    public string? Code { get; set; }

    [JsonPropertyName("request_id")]
    public string? RequestId { get; set; }
}

// --- SMS API (POST /sms/v3/send) --------------------------------------------------------

internal sealed record SendSmsRequest(
    [property: JsonPropertyName("sender")] string Sender,
    [property: JsonPropertyName("messages")] IReadOnlyList<SmsMessage> Messages,
    [property: JsonPropertyName("encoding")] string Encoding,
    [property: JsonPropertyName("iysFilter")] string IysFilter,
    [property: JsonPropertyName("appName"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? AppName);

internal sealed record SmsMessage(
    [property: JsonPropertyName("text")] string Text,
    [property: JsonPropertyName("recipient")] string Recipient);

internal sealed class SendSmsResponse
{
    [JsonPropertyName("jobId")]
    public string? JobId { get; set; }

    [JsonPropertyName("accepted")]
    public int Accepted { get; set; }

    [JsonPropertyName("rejectedItems")]
    public List<RejectedItem>? RejectedItems { get; set; }
}

/// <summary>SMS API hatasi (ApiError).</summary>
internal sealed class SmsApiError
{
    [JsonPropertyName("code")]
    public string? Code { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }

    [JsonPropertyName("requestId")]
    public string? RequestId { get; set; }

    [JsonPropertyName("violations")]
    public List<Violation>? Violations { get; set; }

    [JsonPropertyName("rejectedItems")]
    public List<RejectedItem>? RejectedItems { get; set; }
}

internal sealed class Violation
{
    [JsonPropertyName("field")]
    public string? Field { get; set; }
}

/// <summary>Reddedilen kayit. <c>recipient</c> alani BILEREK okunmaz: numara hata kaydina ve loga girmesin.</summary>
internal sealed class RejectedItem
{
    [JsonPropertyName("reason")]
    public string? Reason { get; set; }
}
