using System.Security.Cryptography;
using System.Text;

namespace MiniRBAC.Services;

public static class SecurityUtil
{
    public static string Sha256Hex(string input)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(input ?? ""));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    public static string MaskApiKey(string? rawKey)
    {
        if (string.IsNullOrWhiteSpace(rawKey)) return "rbc_****";
        var s = rawKey.Trim();
        if (s.Length <= 8) return s[..Math.Min(4, s.Length)] + "****";
        return $"{s[..6]}****{s[^4..]}";
    }

    public static DateTime TruncateToMicroseconds(DateTime dt)
    {
        var utc = dt.Kind == DateTimeKind.Utc ? dt : dt.ToUniversalTime();
        return new DateTime(utc.Ticks - (utc.Ticks % TimeSpan.TicksPerMicrosecond), DateTimeKind.Utc);
    }

    public static string ComputeAuditEntryHash(
        string? prevHash,
        Guid orgId,
        string action,
        string actor,
        string target,
        string? detail,
        bool? allowed,
        DateTime createdAt)
    {
        var ts = TruncateToMicroseconds(createdAt);
        var payload = $"{prevHash ?? "GENESIS"}|{orgId:N}|{action}|{actor}|{target}|{detail ?? ""}|{(allowed.HasValue ? (allowed.Value ? "1" : "0") : "N")}|{ts:O}";
        return Sha256Hex(payload);
    }
}
