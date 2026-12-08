using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Models;
using VinaCore.Core.Copilot;

namespace MiniRBAC.Services;

internal static partial class RbacCopilotHelper
{
    public static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    public static IServiceScope CreateTenantScope(IServiceScopeFactory scopeFactory, CopilotActorContext actor)
    {
        var scope = scopeFactory.CreateScope();
        var tenant = scope.ServiceProvider.GetRequiredService<ITenantContext>();
        if (Guid.TryParse(actor.TenantId, out var tid) && tid != Guid.Empty)
        {
            tenant.OrgId = tid;
        }
        return scope;
    }

    public static string? ExtractStringArg(IReadOnlyDictionary<string, object?> args, params string[] keys)
    {
        foreach (var k in keys)
        {
            if (args.TryGetValue(k, out var val) && val is not null)
            {
                var s = val.ToString()?.Trim();
                if (!string.IsNullOrWhiteSpace(s)) return s;
            }
        }
        return null;
    }

    public static string ExtractUserKey(IReadOnlyDictionary<string, object?> args, string fallback = "binh.tran@vinacore.vn")
    {
        var explicitKey = ExtractStringArg(args, "userKey", "email", "targetUserKey");
        if (!string.IsNullOrWhiteSpace(explicitKey)) return explicitKey.Trim().ToLowerInvariant();
        var query = ExtractStringArg(args, "query") ?? string.Empty;
        var m = EmailRegex().Match(query);
        return m.Success ? m.Value.Trim().ToLowerInvariant() : fallback;
    }

    public static string ExtractRoleCode(IReadOnlyDictionary<string, object?> args, string fallback = "SERVICE_MGR")
    {
        var explicitRole = ExtractStringArg(args, "roleCode", "role");
        if (!string.IsNullOrWhiteSpace(explicitRole)) return explicitRole.Trim().ToUpperInvariant();
        var query = (ExtractStringArg(args, "query") ?? string.Empty).ToUpperInvariant();
        var m = RoleRegex().Match(query);
        return m.Success ? m.Value : fallback;
    }

    public static string? ExtractScopeUnit(IReadOnlyDictionary<string, object?> args)
    {
        var exp = ExtractStringArg(args, "scopeUnitCode", "scope");
        if (!string.IsNullOrWhiteSpace(exp)) return exp.ToUpperInvariant();
        var query = (ExtractStringArg(args, "query") ?? string.Empty).ToUpperInvariant();
        var m = ScopeRegex().Match(query);
        return m.Success ? m.Value : null;
    }

    public static int ExtractDurationHours(IReadOnlyDictionary<string, object?> args, int fallback = 24)
    {
        if (args.TryGetValue("durationHours", out var raw) && raw is not null && int.TryParse(raw.ToString(), out var h) && h > 0)
            return Math.Clamp(h, 1, 720);
        var query = ExtractStringArg(args, "query") ?? string.Empty;
        var m = HoursRegex().Match(query);
        if (m.Success && int.TryParse(m.Groups[1].Value, out var parsed) && parsed > 0)
            return Math.Clamp(parsed, 1, 720);
        return fallback;
    }

    public static string BuildActorKey(CopilotActorContext actor)
        => string.IsNullOrWhiteSpace(actor.Email) ? actor.UserId : actor.Email;

    [GeneratedRegex(@"[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")]
    private static partial Regex EmailRegex();

    [GeneratedRegex(@"\b(ADMIN|DEALER|SALES|ACCOUNTANT|WAREHOUSE|SERVICE_MGR|WARRANTY_SPEC|AUDITOR|PO_CREATOR|PO_APPROVER)\b")]
    private static partial Regex RoleRegex();

    [GeneratedRegex(@"\b(COMP_VN|REG_NORTH|SR_HANOI|REG_SOUTH|WH_BINHDUONG|FIN_HQ)\b")]
    private static partial Regex ScopeRegex();

    [GeneratedRegex(@"\b(\d{1,3})\s*(?:giờ|gio|h|hours?)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HoursRegex();
}

public sealed class CheckUserEffectivePermissionsTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "check_user_effective_permissions";
    public string DisplayName => "Tra cứu Quyền Hiệu lực Nhân sự";
    public string Description => "Tính toán toàn bộ vai trò trực tiếp, vai trò kế thừa theo cây phân cấp và danh sách quyền hiệu lực (Permissions) của một UserKey.";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "Security Officer", "SecurityOfficer", "Security", "Kiểm toán", "Auditor", "KiemToan", "User"];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("userKey", "string", "Email hoặc UserKey cần tra cứu (VD: binh.tran@vinacore.vn)", true)
    ];
    public IReadOnlyList<string> VietnameseKeywords =>
        ["quyen hieu luc", "effective permissions", "tra quyen", "quyen cua", "user permissions", "role cua", "phan quyen"];

    public async Task<CopilotToolResult> ExecuteAsync(IReadOnlyDictionary<string, object?> arguments, CopilotActorContext actor, CancellationToken ct = default)
    {
        using var scope = RbacCopilotHelper.CreateTenantScope(scopeFactory, actor);
        var svc = scope.ServiceProvider.GetRequiredService<IRbacService>();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var orgId = scope.ServiceProvider.GetRequiredService<ITenantContext>().OrgId;

        var userKey = RbacCopilotHelper.ExtractUserKey(arguments, "binh.tran@vinacore.vn");
        var resObj = await svc.EffectiveAsync(userKey);
        var el = JsonSerializer.SerializeToElement(resObj, RbacCopilotHelper.WebJson);

        var directRoles = el.GetProperty("roles").EnumerateArray().Select(x => x.GetString() ?? "").ToList();
        var effRoles = el.GetProperty("effectiveRoles").EnumerateArray().Select(x => x.GetString() ?? "").ToList();
        var perms = el.GetProperty("permissions").EnumerateArray().Select(x => x.GetString() ?? "").ToList();

        var permMeta = (await db.Permissions.AsNoTracking().Where(p => p.OrgId == orgId && perms.Contains(p.Code)).ToListAsync(ct))
            .ToDictionary(p => p.Code, StringComparer.OrdinalIgnoreCase);

        var rows = perms.Take(15).Select(code =>
        {
            permMeta.TryGetValue(code, out var pm);
            return (IReadOnlyList<string>)new[]
            {
                userKey,
                code,
                pm?.Name ?? code,
                pm?.Module ?? "General",
                pm?.DataClassification ?? "INTERNAL",
                pm?.RiskScore.ToString() ?? "20"
            };
        }).ToList();

        return new CopilotToolResult(
            Summary: $"Nhân sự **{userKey}** có **{directRoles.Count} vai trò trực tiếp** ({string.Join(", ", directRoles)}), mở rộng kế thừa **{effRoles.Count} vai trò** ({string.Join(", ", effRoles)}) và **{perms.Count} quyền hiệu lực**.",
            EntityCode: userKey,
            Table: new CopilotTableData(
                Title: $"Quyền Hiệu lực của {userKey}",
                Columns: ["UserKey", "Mã Quyền", "Tên Quyền", "Phân hệ", "Phân loại PII", "Risk Score"],
                Rows: rows),
            ExportLinks:
            [
                new("Xuất Excel Ma trận RBAC (.xlsx)", "xlsx", "/api/v1/export/rbac.xlsx"),
                new("In PDF Audit Ma trận", "pdf", "/api/v1/export/rbac-matrix.pdf")
            ]);
    }
}

public sealed class ScanSodConflictsTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "scan_sod_conflicts";
    public string DisplayName => "Quét Xung đột Phân tách Nhiệm vụ (SoD)";
    public string Description => "Quét toàn bộ gán vai trò đang hiệu lực (bao gồm kế thừa phân cấp) để phát hiện cặp quyền/vai trò xung đột lợi ích (SoD).";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "Security Officer", "SecurityOfficer", "Security", "Kiểm toán", "Auditor", "KiemToan", "User"];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("severity", "string", "Mức độ lọc (CRITICAL, HIGH, MEDIUM)", false)
    ];
    public IReadOnlyList<string> VietnameseKeywords =>
        ["xung dot sod", "sod", "quet xung dot", "vi pham sod", "kiem nhiem", "conflict", "tach bach nhiem vu"];

    public async Task<CopilotToolResult> ExecuteAsync(IReadOnlyDictionary<string, object?> arguments, CopilotActorContext actor, CancellationToken ct = default)
    {
        using var scope = RbacCopilotHelper.CreateTenantScope(scopeFactory, actor);
        var svc = scope.ServiceProvider.GetRequiredService<IRbacService>();
        var sevFilter = RbacCopilotHelper.ExtractStringArg(arguments, "severity");

        var scanEl = JsonSerializer.SerializeToElement(await svc.ScanSodViolationsAsync(), RbacCopilotHelper.WebJson);
        var total = scanEl.GetProperty("totalViolations").GetInt32();
        var critical = scanEl.GetProperty("criticalCount").GetInt32();
        var affectedUsers = scanEl.GetProperty("affectedUsers").GetInt32();

        var rows = new List<IReadOnlyList<string>>();
        foreach (var item in scanEl.GetProperty("items").EnumerateArray())
        {
            var sev = item.GetProperty("severity").GetString() ?? "";
            if (!string.IsNullOrWhiteSpace(sevFilter) && !sev.Equals(sevFilter, StringComparison.OrdinalIgnoreCase))
                continue;

            var userKey = item.GetProperty("userKey").GetString() ?? "";
            var ruleCode = item.GetProperty("ruleCode").GetString() ?? "";
            var ruleName = item.GetProperty("ruleName").GetString() ?? "";
            var mode = item.GetProperty("enforcementMode").GetString() ?? "";
            var left = item.GetProperty("leftCode").GetString() ?? "";
            var right = item.GetProperty("rightCode").GetString() ?? "";

            rows.Add(new[]
            {
                userKey,
                $"{ruleCode} · {ruleName}",
                sev,
                mode,
                $"{left} ⚔ {right}"
            });
        }

        return new CopilotToolResult(
            Summary: $"Kết quả quét SoD toàn tổ chức: phát hiện **{total} vi phạm** trên **{affectedUsers} nhân sự** (trong đó **{critical} mức CRITICAL**).",
            Table: new CopilotTableData(
                Title: "Danh sách Vi phạm Xung đột SoD",
                Columns: ["Nhân sự", "Quy tắc SoD", "Mức độ", "Chính sách chặn", "Cặp xung đột"],
                Rows: rows),
            ExportLinks:
            [
                new("Xuất Excel RBAC & SoD (.xlsx)", "xlsx", "/api/v1/export/rbac.xlsx"),
                new("In PDF Audit Ma trận", "pdf", "/api/v1/export/rbac-matrix.pdf")
            ]);
    }
}

public sealed class ListActiveBreakGlassSessionsTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "list_active_break_glass_sessions";
    public string DisplayName => "Danh sách Phiên Khẩn cấp Break-Glass";
    public string Description => "Liệt kê các phiên nâng quyền khẩn cấp Break-Glass (đang hoạt động, chờ duyệt L1/L2, hoặc chờ kiểm toán hậu kiểm Post-Mortem).";
    public CopilotAccessMode AccessMode => CopilotAccessMode.ReadOnly;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "Security Officer", "SecurityOfficer", "Security", "Kiểm toán", "Auditor", "KiemToan", "User"];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("status", "string", "Lọc trạng thái (ACTIVE_EMERGENCY, PENDING_L2, REQUESTED, POST_REVIEW_PENDING)", false)
    ];
    public IReadOnlyList<string> VietnameseKeywords =>
        ["break-glass", "break glass", "khan cap", "nang quyen", "phien khan cap", "emergency"];

    public async Task<CopilotToolResult> ExecuteAsync(IReadOnlyDictionary<string, object?> arguments, CopilotActorContext actor, CancellationToken ct = default)
    {
        using var scope = RbacCopilotHelper.CreateTenantScope(scopeFactory, actor);
        var svc = scope.ServiceProvider.GetRequiredService<IRbacService>();
        var statusFilter = RbacCopilotHelper.ExtractStringArg(arguments, "status");

        var bgEl = JsonSerializer.SerializeToElement(await svc.ListBreakGlassAsync(statusFilter, null, 1, 25), RbacCopilotHelper.WebJson);
        var summaryEl = bgEl.GetProperty("summary");
        var activeEmerg = summaryEl.GetProperty("activeEmergency").GetInt32();
        var pendingL2 = summaryEl.GetProperty("pendingL2").GetInt32();
        var postReview = summaryEl.GetProperty("postReviewPending").GetInt32();

        var rows = new List<IReadOnlyList<string>>();
        foreach (var item in bgEl.GetProperty("items").EnumerateArray())
        {
            var no = item.GetProperty("sessionNo").GetString() ?? "";
            var uk = item.GetProperty("userKey").GetString() ?? "";
            var rc = item.GetProperty("roleCode").GetString() ?? "";
            var ticket = item.GetProperty("incidentTicketNo").GetString() ?? "";
            var dur = item.GetProperty("durationMinutes").GetInt32();
            var st = item.GetProperty("status").GetString() ?? "";
            rows.Add(new[] { no, uk, rc, ticket, $"{dur} phút", st });
        }

        return new CopilotToolResult(
            Summary: $"Break-Glass hiện có **{activeEmerg} phiên ACTIVE_EMERGENCY**, **{pendingL2} chờ duyệt L2**, **{postReview} chờ hậu kiểm Audit**.",
            Table: new CopilotTableData(
                Title: "Theo dõi Phiên Khẩn cấp Break-Glass",
                Columns: ["Mã Phiên", "Nhân sự", "Vai trò Khẩn cấp", "Ticket Sự cố", "Thời lượng", "Trạng thái"],
                Rows: rows),
            ExportLinks:
            [
                new("Xuất Excel RBAC (.xlsx)", "xlsx", "/api/v1/export/rbac.xlsx"),
                new("In PDF Audit Ma trận", "pdf", "/api/v1/export/rbac-matrix.pdf")
            ]);
    }
}

public sealed class CreateJitAccessRequestDraftTool(IServiceScopeFactory scopeFactory) : IVinaCopilotTool
{
    public string Name => "create_jit_access_request_draft";
    public string DisplayName => "Tạo Phiếu Yêu cầu Cấp quyền Tạm thời (JIT)";
    public string Description => "Tạo phiếu đề nghị cấp quyền Just-In-Time có kiểm tra tự động xung đột SoD và ghi nhận Hash-Chain Audit (luôn có Thẻ Xác Nhận).";
    public CopilotAccessMode AccessMode => CopilotAccessMode.Mutating;
    public IReadOnlyList<string> AllowedRoles => ["Admin", "Security Officer", "SecurityOfficer", "Security"];
    public IReadOnlyList<VinaCopilotParameter> Parameters =>
    [
        new("targetUserKey", "string", "UserKey người nhận quyền (VD: khanh.bui@vinacore.vn)", true),
        new("roleCode", "string", "Mã vai trò yêu cầu (SERVICE_MGR, WAREHOUSE, PO_CREATOR...)", true),
        new("durationHours", "integer", "Thời lượng JIT tính theo giờ (mặc định 24h)", false),
        new("scopeUnitCode", "string", "Phạm vi đơn vị (VD: SR_HANOI, WH_BINHDUONG)", false),
        new("businessReason", "string", "Lý do nghiệp vụ", false)
    ];
    public IReadOnlyList<string> VietnameseKeywords =>
        ["yeu cau jit", "cap quyen jit", "tao yeu cau truy cap", "access request", "xin quyen tam thoi", "tao phieu jit", "de nghi cap quyen"];

    public async Task<CopilotToolResult> ExecuteAsync(IReadOnlyDictionary<string, object?> arguments, CopilotActorContext actor, CancellationToken ct = default)
    {
        using var scope = RbacCopilotHelper.CreateTenantScope(scopeFactory, actor);
        var svc = scope.ServiceProvider.GetRequiredService<IRbacService>();

        var targetUser = RbacCopilotHelper.ExtractUserKey(arguments, "khanh.bui@vinacore.vn");
        var roleCode = RbacCopilotHelper.ExtractRoleCode(arguments, "SERVICE_MGR");
        var scopeUnit = RbacCopilotHelper.ExtractScopeUnit(arguments);
        var durationHours = RbacCopilotHelper.ExtractDurationHours(arguments, 24);
        var reason = RbacCopilotHelper.ExtractStringArg(arguments, "businessReason", "reason")
            ?? $"Cấp quyền JIT {durationHours}h vai trò {roleCode} phục vụ xử lý nghiệp vụ được phân công.";

        var resObj = await svc.CreateAccessRequestAsync(
            new AccessRequestCreateDto(targetUser, roleCode, scopeUnit, durationHours, reason),
            RbacCopilotHelper.BuildActorKey(actor));

        var el = JsonSerializer.SerializeToElement(resObj, RbacCopilotHelper.WebJson);
        var reqEl = el.GetProperty("request");
        var requestNo = reqEl.GetProperty("requestNo").GetString() ?? "AR-NEW";
        var status = reqEl.GetProperty("status").GetString() ?? "Requested";
        var sodSeverity = reqEl.TryGetProperty("sodSeverity", out var sevEl) && sevEl.ValueKind == JsonValueKind.String
            ? sevEl.GetString()
            : "Không có xung đột";
        var sodSummary = reqEl.TryGetProperty("sodConflictSummary", out var sumEl) && sumEl.ValueKind == JsonValueKind.String
            ? sumEl.GetString()
            : "Sạch SoD";

        return new CopilotToolResult(
            Summary: $"Đã tạo phiếu JIT **{requestNo}** cấp vai trò **{roleCode}** cho **{targetUser}** ({durationHours} giờ · Trạng thái **{status}** · Kiểm tra SoD: **{sodSeverity}**).",
            EntityCode: requestNo,
            Table: new CopilotTableData(
                Title: $"Phiếu Yêu cầu Truy cập JIT {requestNo}",
                Columns: ["Số Phiếu", "Nhân sự Nhận", "Vai trò", "Đơn vị", "Thời lượng", "Cảnh báo SoD", "Trạng thái"],
                Rows:
                [
                    [
                        requestNo,
                        targetUser,
                        roleCode,
                        scopeUnit ?? "Toàn Org",
                        $"{durationHours} giờ",
                        sodSummary ?? "Không có xung đột",
                        status
                    ]
                ]),
            ExportLinks:
            [
                new("Xuất Excel Ma trận RBAC (.xlsx)", "xlsx", "/api/v1/export/rbac.xlsx"),
                new("In PDF Audit Ma trận", "pdf", "/api/v1/export/rbac-matrix.pdf")
            ]);
    }
}
