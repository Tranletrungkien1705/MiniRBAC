using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Models;
using PdfSharpCore.Drawing;
using PdfSharpCore.Fonts;
using PdfSharpCore.Pdf;

namespace MiniRBAC.Services;

public interface IRbacExportService
{
    Task<(string FileName, byte[] Content)> ExportRbacExcelAsync(CancellationToken ct = default);
    Task<(string FileName, byte[] Content)> ExportRbacMatrixPdfAsync(CancellationToken ct = default);
    Task<(string FileName, byte[] Content)?> ExportCampaignAuditPdfAsync(long campaignId, CancellationToken ct = default);
}

internal sealed class UnicodeFontResolver : IFontResolver
{
    public static readonly UnicodeFontResolver Instance = new();
    private static readonly object LockObj = new();
    private static bool _registered;

    public static void EnsureRegistered()
    {
        if (_registered) return;
        lock (LockObj)
        {
            if (_registered) return;
            try { GlobalFontSettings.FontResolver = Instance; }
            catch (InvalidOperationException ex)
            {
                Console.Error.WriteLine($"[MiniRBAC] UnicodeFontResolver.EnsureRegistered: {ex.Message}");
            }
            _registered = true;
        }
    }

    public string DefaultFontName => "VantaSans";

    public byte[] GetFont(string faceName)
    {
        bool bold = faceName.Contains("Bold", StringComparison.OrdinalIgnoreCase);
        var candidates = OperatingSystem.IsLinux()
            ? (bold
                ? new[] { "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf" }
                : new[] { "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf" })
            : (bold
                ? new[] { @"C:\Windows\Fonts\arialbd.ttf", @"C:\Windows\Fonts\segoeuib.ttf", @"C:\Windows\Fonts\arial.ttf" }
                : new[] { @"C:\Windows\Fonts\arial.ttf", @"C:\Windows\Fonts\segoeui.ttf" });

        foreach (var path in candidates)
        {
            if (File.Exists(path)) return File.ReadAllBytes(path);
        }

        // Fallback to any .ttf in system fonts folder
        var fontDir = OperatingSystem.IsLinux() ? "/usr/share/fonts" : @"C:\Windows\Fonts";
        if (Directory.Exists(fontDir))
        {
            var first = Directory.EnumerateFiles(fontDir, "*.ttf", SearchOption.AllDirectories).FirstOrDefault();
            if (first != null) return File.ReadAllBytes(first);
        }

        throw new FileNotFoundException("Không tìm thấy font TrueType Unicode cho xuất PDF.");
    }

    public FontResolverInfo ResolveTypeface(string familyName, bool isBold, bool isItalic)
    {
        var key = isBold ? "VantaSans-Bold" : "VantaSans-Regular";
        return new FontResolverInfo(key);
    }
}

public sealed class RbacExportService(AppDbContext db, ITenantContext tenant) : IRbacExportService
{
    private Guid Org => tenant.OrgId;

    private static HashSet<string> ExpandRoles(IEnumerable<string> directRoles, IReadOnlyDictionary<string, string?> roleParentMap)
    {
        var effRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var queue = new Queue<string>(directRoles.Where(r => !string.IsNullOrWhiteSpace(r)).Select(r => r.Trim().ToUpperInvariant()));
        while (queue.Count > 0)
        {
            var cur = queue.Dequeue();
            if (!effRoles.Add(cur)) continue;
            if (roleParentMap.TryGetValue(cur, out var parent) && !string.IsNullOrWhiteSpace(parent) && effRoles.Count < 25)
                queue.Enqueue(parent.Trim().ToUpperInvariant());
        }
        return effRoles;
    }

    private static HashSet<string> ResolveEffectivePermissions(
        IReadOnlySet<string> effectiveRoles,
        IReadOnlyDictionary<string, HashSet<string>> permsByRole)
    {
        var effPerms = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var r in effectiveRoles)
        {
            if (permsByRole.TryGetValue(r, out var ps))
            {
                foreach (var p in ps) effPerms.Add(p);
            }
        }
        return effPerms;
    }

    private static bool IsSodRuleTriggered(SodConflictRule rule, IReadOnlySet<string> effRoles, IReadOnlySet<string> effPerms) =>
        string.Equals(rule.ConflictType, "ROLE_PAIR", StringComparison.OrdinalIgnoreCase)
            ? effRoles.Contains(rule.LeftCode) && effRoles.Contains(rule.RightCode)
            : effPerms.Contains(rule.LeftCode) && effPerms.Contains(rule.RightCode);

    public async Task<(string FileName, byte[] Content)> ExportRbacExcelAsync(CancellationToken ct = default)
    {
        var orgName = await db.Orgs.Where(o => o.Id == Org).Select(o => o.Name).FirstOrDefaultAsync(ct) ?? "MiniRBAC";
        var roles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Code).ToListAsync(ct);
        var perms = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code).ToListAsync(ct);
        var grants = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync(ct);
        var assignments = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").ToListAsync(ct);
        var sodRules = await db.SodConflictRules.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync(ct);
        var requests = await db.AccessRequests.AsNoTracking().Where(x => x.OrgId == Org).OrderByDescending(x => x.Id).ToListAsync(ct);

        var grantSet = grants
            .Select(g => $"{g.RoleCode}::{g.PermissionCode}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var roleParentMap = roles
            .Where(r => r.IsActive)
            .ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var permsByRole = grants
            .GroupBy(rp => rp.RoleCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => g.Select(x => x.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase),
                StringComparer.OrdinalIgnoreCase);

        using var wb = new XLWorkbook();

        // Sheet 1: Vai trò (Roles)
        var wsRoles = wb.Worksheets.Add("Vai trò Roles");
        var roleHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Mã vai trò", 20),
            ("Tên mô tả vai trò", 34),
            ("Vai trò cha", 18),
            ("Mức rủi ro", 14),
            ("Số quyền được cấp", 18),
            ("Số người dùng", 16),
            ("Tổ chức", 22)
        };
        StyleHeaderRow(wsRoles, roleHeaders);
        for (int i = 0; i < roles.Count; i++)
        {
            var r = roles[i];
            int row = i + 2;
            wsRoles.Cell(row, 1).Value = i + 1;
            wsRoles.Cell(row, 2).Value = r.Code;
            wsRoles.Cell(row, 3).Value = r.Name;
            wsRoles.Cell(row, 4).Value = r.ParentRoleCode ?? "—";
            wsRoles.Cell(row, 5).Value = r.RiskLevel;
            wsRoles.Cell(row, 6).Value = grants.Count(g => string.Equals(g.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
            wsRoles.Cell(row, 7).Value = assignments.Count(u => string.Equals(u.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
            wsRoles.Cell(row, 8).Value = orgName;
            if (i % 2 == 1)
                wsRoles.Range(row, 1, row, roleHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsRoles.Range(1, 1, Math.Max(1, roles.Count + 1), roleHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 2: Quyền (Permissions)
        var wsPerms = wb.Worksheets.Add("Quyền Permissions");
        var permHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Mã quyền", 28),
            ("Mô tả nghiệp vụ", 38),
            ("Phân hệ", 16),
            ("Phân loại dữ liệu", 20),
            ("Điểm rủi ro", 13),
            ("Số vai trò được cấp", 20),
            ("Các vai trò sở hữu", 42)
        };
        StyleHeaderRow(wsPerms, permHeaders);
        for (int i = 0; i < perms.Count; i++)
        {
            var p = perms[i];
            int row = i + 2;
            var grantedRoles = grants
                .Where(g => string.Equals(g.PermissionCode, p.Code, StringComparison.OrdinalIgnoreCase))
                .Select(g => g.RoleCode)
                .OrderBy(c => c)
                .ToList();

            wsPerms.Cell(row, 1).Value = i + 1;
            wsPerms.Cell(row, 2).Value = p.Code;
            wsPerms.Cell(row, 3).Value = p.Name;
            wsPerms.Cell(row, 4).Value = string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module;
            wsPerms.Cell(row, 5).Value = p.DataClassification;
            wsPerms.Cell(row, 6).Value = p.RiskScore;
            wsPerms.Cell(row, 7).Value = grantedRoles.Count;
            wsPerms.Cell(row, 8).Value = grantedRoles.Count > 0 ? string.Join(", ", grantedRoles) : "—";
            if (i % 2 == 1)
                wsPerms.Range(row, 1, row, permHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsPerms.Range(1, 1, Math.Max(1, perms.Count + 1), permHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 3: Ma trận Phân quyền
        var wsMatrix = wb.Worksheets.Add("Ma trận Phân quyền");
        var matrixHeaders = new List<(string Title, double Width)>
        {
            ("STT", 7),
            ("Mã quyền", 28),
            ("Mô tả quyền", 36),
            ("Phân hệ", 16)
        };
        foreach (var r in roles)
            matrixHeaders.Add((r.Code, Math.Max(14, r.Code.Length + 5)));
        StyleHeaderRow(wsMatrix, matrixHeaders.ToArray());

        for (int i = 0; i < perms.Count; i++)
        {
            var p = perms[i];
            int row = i + 2;
            wsMatrix.Cell(row, 1).Value = i + 1;
            wsMatrix.Cell(row, 2).Value = p.Code;
            wsMatrix.Cell(row, 3).Value = p.Name;
            wsMatrix.Cell(row, 4).Value = string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module;

            for (int j = 0; j < roles.Count; j++)
            {
                int col = 5 + j;
                bool has = grantSet.Contains($"{roles[j].Code}::{p.Code}");
                var cell = wsMatrix.Cell(row, col);
                cell.Value = has ? "ALLOW" : "—";
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                if (has)
                {
                    cell.Style.Font.Bold = true;
                    cell.Style.Font.FontColor = XLColor.FromHtml("#065F46");
                    cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#ECFDF5");
                }
                else
                {
                    cell.Style.Font.FontColor = XLColor.FromHtml("#94A3B8");
                }
            }
        }
        wsMatrix.Range(1, 1, Math.Max(1, perms.Count + 1), matrixHeaders.Count).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 4: Người dùng & Gán quyền
        var wsUsers = wb.Worksheets.Add("Người dùng Gán quyền");
        var userHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Định danh người dùng (UserKey)", 32),
            ("Số vai trò", 14),
            ("Các vai trò được gán", 32),
            ("Số quyền hiệu lực", 18),
            ("Danh sách quyền hiệu lực", 65)
        };
        StyleHeaderRow(wsUsers, userHeaders);

        var userGroups = assignments
            .GroupBy(a => a.UserKey)
            .OrderBy(g => g.Key)
            .ToList();

        for (int i = 0; i < userGroups.Count; i++)
        {
            var g = userGroups[i];
            int row = i + 2;
            var userRoles = g.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(c => c).ToList();
            var effRoles = ExpandRoles(userRoles, roleParentMap);
            var effPerms = ResolveEffectivePermissions(effRoles, permsByRole)
                .OrderBy(c => c)
                .ToList();

            wsUsers.Cell(row, 1).Value = i + 1;
            wsUsers.Cell(row, 2).Value = g.Key;
            wsUsers.Cell(row, 3).Value = userRoles.Count;
            wsUsers.Cell(row, 4).Value = string.Join(", ", userRoles);
            wsUsers.Cell(row, 5).Value = effPerms.Count;
            wsUsers.Cell(row, 6).Value = effPerms.Count > 0 ? string.Join(", ", effPerms) : "—";
            wsUsers.Cell(row, 6).Style.Alignment.WrapText = true;

            if (i % 2 == 1)
                wsUsers.Range(row, 1, row, userHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsUsers.Range(1, 1, Math.Max(1, userGroups.Count + 1), userHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 5: Quy tắc Xung đột SoD & Yêu cầu JIT
        var wsSod = wb.Worksheets.Add("SoD & Yêu cầu JIT");
        var sodHeaders = new (string Title, double Width)[]
        {
            ("Mã Quy tắc", 16),
            ("Tên quy tắc SoD", 36),
            ("Quyền / Vai trò 1", 26),
            ("Quyền / Vai trò 2", 26),
            ("Mức độ", 14),
            ("Chế độ chặn", 20),
            ("Chuẩn tham chiếu", 22)
        };
        StyleHeaderRow(wsSod, sodHeaders);
        for (int i = 0; i < sodRules.Count; i++)
        {
            var s = sodRules[i];
            int row = i + 2;
            wsSod.Cell(row, 1).Value = s.RuleCode;
            wsSod.Cell(row, 2).Value = s.RuleName;
            wsSod.Cell(row, 3).Value = s.LeftCode;
            wsSod.Cell(row, 4).Value = s.RightCode;
            wsSod.Cell(row, 5).Value = s.Severity;
            wsSod.Cell(row, 6).Value = s.EnforcementMode;
            wsSod.Cell(row, 7).Value = s.ComplianceRef;
        }
        int jitStart = sodRules.Count + 4;
        wsSod.Cell(jitStart, 1).Value = "DANH SÁCH YÊU CẦU TRUY CẬP JIT";
        wsSod.Cell(jitStart, 1).Style.Font.Bold = true;
        var jitCols = new[] { "Mã phiếu", "Người nhận", "Vai trò", "Phạm vi", "Thời hạn (h)", "Trạng thái", "Cảnh báo SoD" };
        for (int c = 0; c < jitCols.Length; c++)
        {
            var cell = wsSod.Cell(jitStart + 1, c + 1);
            cell.Value = jitCols[c];
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0F766E");
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
        }
        for (int i = 0; i < requests.Count; i++)
        {
            var rq = requests[i];
            int row = jitStart + 2 + i;
            wsSod.Cell(row, 1).Value = rq.RequestNo;
            wsSod.Cell(row, 2).Value = rq.TargetUserKey;
            wsSod.Cell(row, 3).Value = rq.RoleCode;
            wsSod.Cell(row, 4).Value = rq.ScopeUnitCode ?? "ALL";
            wsSod.Cell(row, 5).Value = rq.DurationHours ?? 0;
            wsSod.Cell(row, 6).Value = rq.Status;
            wsSod.Cell(row, 7).Value = rq.SodConflictSummary ?? "Không xung đột";
        }

        // Sheet 6: Break-Glass Khẩn cấp & SoD Risk Heatmap theo Đơn vị
        var breakGlassList = await db.BreakGlassSessions.AsNoTracking().Where(b => b.OrgId == Org).OrderByDescending(b => b.Id).ToListAsync(ct);
        var scopeUnits = await db.OrgScopeUnits.AsNoTracking().Where(u => u.OrgId == Org && u.IsActive).OrderBy(u => u.MaterializedPath).ToListAsync(ct);
        var idUsers = await db.IdentityUsers.AsNoTracking().Where(u => u.OrgId == Org).ToListAsync(ct);
        var idDepts = idUsers.ToDictionary(u => u.UserKey, u => u.DepartmentUnitCode ?? "COMP_VN", StringComparer.OrdinalIgnoreCase);

        var wsBg = wb.Worksheets.Add("Break-Glass & Heatmap");
        var bgHeaders = new (string Title, double Width)[]
        {
            ("Mã phiên BG", 18),
            ("Nhân sự nhận quyền", 28),
            ("Vai trò", 16),
            ("Ticket sự cố", 15),
            ("Thời hạn (phút)", 16),
            ("Trạng thái", 22),
            ("L1 / L2 Duyệt", 32),
            ("Hậu kiểm", 22)
        };
        StyleHeaderRow(wsBg, bgHeaders);
        for (int i = 0; i < breakGlassList.Count; i++)
        {
            var bg = breakGlassList[i];
            int row = i + 2;
            wsBg.Cell(row, 1).Value = bg.SessionNo;
            wsBg.Cell(row, 2).Value = bg.UserKey;
            wsBg.Cell(row, 3).Value = bg.RoleCode;
            wsBg.Cell(row, 4).Value = bg.IncidentTicketNo;
            wsBg.Cell(row, 5).Value = bg.DurationMinutes;
            wsBg.Cell(row, 6).Value = bg.Status;
            wsBg.Cell(row, 7).Value = $"{bg.FirstApprover ?? "—"} / {bg.SecondApprover ?? "—"}";
            wsBg.Cell(row, 8).Value = bg.PostReviewStatus ?? "Chờ hậu kiểm";
        }

        int hmStart = breakGlassList.Count + 4;
        wsBg.Cell(hmStart, 1).Value = "SOD RISK HEATMAP THEO ĐƠN VỊ (ZERO-TRUST)";
        wsBg.Cell(hmStart, 1).Style.Font.Bold = true;
        var hmCols = new[] { "Mã đơn vị", "Tên đơn vị", "Nhân sự", "CRITICAL", "HIGH", "MEDIUM", "Điểm rủi ro" };
        for (int c = 0; c < hmCols.Length; c++)
        {
            var cell = wsBg.Cell(hmStart + 1, c + 1);
            cell.Value = hmCols[c];
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0F766E");
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
        }
        var userEffCache = assignments
            .GroupBy(a => a.UserKey, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g =>
                {
                    var effRoles = ExpandRoles(g.Select(x => x.RoleCode), roleParentMap);
                    var effPerms = ResolveEffectivePermissions(effRoles, permsByRole);
                    return (EffRoles: effRoles, EffPerms: effPerms);
                },
                StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < scopeUnits.Count; i++)
        {
            var unit = scopeUnits[i];
            var unitUsers = assignments
                .Where(a => string.Equals(a.ScopeUnitCode ?? (idDepts.TryGetValue(a.UserKey, out var d) ? d : "COMP_VN"), unit.UnitCode, StringComparison.OrdinalIgnoreCase))
                .Select(a => a.UserKey).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            int crit = 0, high = 0, med = 0;
            foreach (var uk in unitUsers)
            {
                if (!userEffCache.TryGetValue(uk, out var eff)) continue;
                foreach (var rule in sodRules)
                {
                    if (IsSodRuleTriggered(rule, eff.EffRoles, eff.EffPerms))
                    {
                        if (rule.Severity == "CRITICAL") crit++;
                        else if (rule.Severity == "HIGH") high++;
                        else med++;
                    }
                }
            }
            int row = hmStart + 2 + i;
            wsBg.Cell(row, 1).Value = unit.UnitCode;
            wsBg.Cell(row, 2).Value = unit.UnitName;
            wsBg.Cell(row, 3).Value = unitUsers.Count;
            wsBg.Cell(row, 4).Value = crit;
            wsBg.Cell(row, 5).Value = high;
            wsBg.Cell(row, 6).Value = med;
            wsBg.Cell(row, 7).Value = crit * 10 + high * 5 + med * 2;
        }

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ($"minirbac-phan-quyen-{DateTime.Now:yyyyMMdd}.xlsx", ms.ToArray());
    }

    public async Task<(string FileName, byte[] Content)> ExportRbacMatrixPdfAsync(CancellationToken ct = default)
    {
        UnicodeFontResolver.EnsureRegistered();

        var orgName = await db.Orgs.Where(o => o.Id == Org).Select(o => o.Name).FirstOrDefaultAsync(ct) ?? "MiniRBAC";
        var roles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Code).ToListAsync(ct);
        var perms = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code).ToListAsync(ct);
        var grants = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync(ct);
        var assignments = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").ToListAsync(ct);
        var sodRules = await db.SodConflictRules.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync(ct);
        var recentAudits = await db.AuditLogs.AsNoTracking().Where(x => x.OrgId == Org).OrderByDescending(x => x.Id).Take(30).ToListAsync(ct);

        int allowChecks = await db.AuditLogs.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == true, ct);
        int denyChecks = await db.AuditLogs.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == false, ct);

        var grantSet = grants
            .Select(g => $"{g.RoleCode}::{g.PermissionCode}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var roleParentMap = roles
            .Where(r => r.IsActive)
            .ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var permsByRole = grants
            .GroupBy(rp => rp.RoleCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(
                g => g.Key,
                g => g.Select(x => x.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase),
                StringComparer.OrdinalIgnoreCase);

        var userGroups = assignments
            .GroupBy(a => a.UserKey)
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var rList = g.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(c => c).ToList();
                var effRoles = ExpandRoles(rList, roleParentMap);
                var pSet = ResolveEffectivePermissions(effRoles, permsByRole);
                var sodHit = sodRules.Any(s => IsSodRuleTriggered(s, effRoles, pSet));
                return (UserKey: g.Key, Roles: rList, EffectivePermsCount: pSet.Count, HasSod: sodHit);
            })
            .ToList();

        using var doc = new PdfDocument();
        doc.Info.Title = $"Báo cáo Kiểm toán RBAC - {orgName}";
        doc.Info.Author = "MiniRBAC Governance Engine";

        var writer = new PdfLayoutWriter(doc, orgName);
        writer.DrawHeader("BÁO CÁO KIỂM TOÁN MA TRẬN PHÂN QUYỀN RBAC & TUÂN THỦ",
            "Phục vụ kiểm soát truy cập nội bộ, tách bạch nhiệm vụ (SoD) & tuân thủ NĐ 13/2023/NĐ-CP");

        writer.DrawKpiStrip(new[]
        {
            ("Vai trò (Roles)", roles.Count.ToString()),
            ("Mã quyền", perms.Count.ToString()),
            ("Cặp Grant", grants.Count.ToString()),
            ("Nhân sự hiệu lực", userGroups.Count.ToString()),
            ("ALLOW / DENY", $"{allowChecks} / {denyChecks}")
        });

        // Section 1: Roles
        writer.DrawSectionTitle("1. Danh mục Vai trò & Phân cấp Rủi ro");
        writer.DrawTable(
            new[] { ("STT", 35.0), ("Mã vai trò", 110.0), ("Tên mô tả", 260.0), ("Vai trò cha", 95.0), ("Rủi ro", 80.0), ("Quyền", 75.0), ("Nhân sự", 85.0) },
            roles.Select((r, idx) => new[]
            {
                (idx + 1).ToString(),
                r.Code,
                r.Name,
                r.ParentRoleCode ?? "—",
                r.RiskLevel,
                grants.Count(g => string.Equals(g.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase)).ToString(),
                assignments.Count(u => string.Equals(u.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase)).ToString()
            }).ToList()
        );

        // Section 2: Matrix chunked cleanly (6 roles per table chunk, zero truncation!)
        writer.DrawSectionTitle("2. Ma trận Phân quyền Chi tiết (Toàn bộ Vai trò × Quyền chức năng)");
        const int chunkSize = 6;
        for (int offset = 0; offset < roles.Count; offset += chunkSize)
        {
            var chunk = roles.Skip(offset).Take(chunkSize).ToList();
            var cols = new List<(string, double)>
            {
                ("Mã quyền", 155.0),
                ("Mô tả nghiệp vụ", 190.0),
                ("Phân hệ", 70.0)
            };
            double rem = (740.0 - 415.0) / Math.Max(1, chunk.Count);
            foreach (var r in chunk) cols.Add((r.Code, rem));

            var rows = perms.Select(p =>
            {
                var line = new List<string>
                {
                    p.Code,
                    Truncate(p.Name, 36),
                    string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module!
                };
                foreach (var r in chunk)
                    line.Add(grantSet.Contains($"{r.Code}::{p.Code}") ? "ALLOW" : "—");
                return line.ToArray();
            }).ToList();

            writer.DrawTable(cols.ToArray(), rows, compact: true);
        }

        // Section 3: Users & Effective Permissions + SoD flag
        writer.DrawSectionTitle($"3. Người dùng, Vai trò Hiệu lực & Cảnh báo SoD ({userGroups.Count} tài khoản)");
        writer.DrawTable(
            new[] { ("STT", 35.0), ("Định danh người dùng", 210.0), ("Vai trò được gán", 285.0), ("Quyền HL", 95.0), ("Trạng thái SoD", 115.0) },
            userGroups.Select((u, idx) => new[]
            {
                (idx + 1).ToString(),
                u.UserKey,
                string.Join(", ", u.Roles),
                $"{u.EffectivePermsCount} quyền",
                u.HasSod ? "CẢNH BÁO SoD" : "Đạt chuẩn"
            }).ToList()
        );

        // Section 4: Recent Immutable Audit Logs
        writer.DrawSectionTitle($"4. Nhật ký Kiểm toán Bất biến gần nhất ({recentAudits.Count} bản ghi)");
        writer.DrawTable(
            new[] { ("Thời gian", 95.0), ("Hành động", 110.0), ("Tác nhân", 130.0), ("Đối tượng", 175.0), ("Chi tiết", 170.0), ("Kết quả", 60.0) },
            recentAudits.Select(a => new[]
            {
                a.CreatedAt.ToString("dd/MM/yy HH:mm"),
                a.Action,
                Truncate(a.Actor, 22),
                Truncate(a.Target, 30),
                Truncate(a.Detail ?? "—", 32),
                a.Allowed == true ? "ALLOW" : a.Allowed == false ? "DENY" : "INFO"
            }).ToList(),
            compact: true
        );

        // Section 5: Break-Glass Emergency Elevation Summary
        var breakGlassRows = await db.BreakGlassSessions.AsNoTracking().Where(b => b.OrgId == Org).OrderByDescending(b => b.Id).Take(20).ToListAsync(ct);
        writer.DrawSectionTitle($"5. Giám sát Phiên Khẩn cấp Break-Glass ({breakGlassRows.Count} phiên)");
        writer.DrawTable(
            new[] { ("Mã phiên", 95.0), ("Nhân sự", 145.0), ("Vai trò", 90.0), ("Ticket", 75.0), ("L1 / L2 Duyệt", 165.0), ("Trạng thái", 105.0), ("Hậu kiểm", 65.0) },
            breakGlassRows.Select(b => new[]
            {
                b.SessionNo,
                Truncate(b.UserKey, 24),
                b.RoleCode,
                b.IncidentTicketNo,
                Truncate($"{b.FirstApprover ?? "—"} / {b.SecondApprover ?? "—"}", 28),
                b.Status,
                b.PostReviewStatus ?? "Chờ"
            }).ToList(),
            compact: true
        );

        writer.DrawSignOffBlock();
        writer.FinishFooters();

        using var ms = new MemoryStream();
        doc.Save(ms, false);
        return ($"minirbac-audit-matrix-{DateTime.Now:yyyyMMdd}.pdf", ms.ToArray());
    }

    public async Task<(string FileName, byte[] Content)?> ExportCampaignAuditPdfAsync(long campaignId, CancellationToken ct = default)
    {
        UnicodeFontResolver.EnsureRegistered();
        var camp = await db.AccessReviewCampaigns.FirstOrDefaultAsync(c => c.OrgId == Org && c.Id == campaignId, ct);
        if (camp is null) return null;

        var orgName = await db.Orgs.Where(o => o.Id == Org).Select(o => o.Name).FirstOrDefaultAsync(ct) ?? "MiniRBAC";
        var items = await db.AccessReviewItems.AsNoTracking().Where(i => i.OrgId == Org && i.CampaignId == campaignId)
            .OrderBy(i => i.UserKey).ThenBy(i => i.RoleCode).ToListAsync(ct);

        int decided = items.Count(i => i.Decision != "PENDING");
        double pct = items.Count == 0 ? 100.0 : Math.Round(decided * 100.0 / items.Count, 1);

        using var doc = new PdfDocument();
        doc.Info.Title = $"Hồ sơ Rà soát Quyền {camp.Code} - {orgName}";
        doc.Info.Author = "MiniRBAC Governance Engine";

        var writer = new PdfLayoutWriter(doc, orgName);
        writer.DrawHeader($"HỒ SƠ NGHIỆM THU RÀ SOÁT PHÂN QUYỀN ({camp.Code})",
            $"{camp.Name} · Quý {camp.Quarter} · Trạng thái: {camp.Status}");

        writer.DrawKpiStrip(new[]
        {
            ("Tiến độ", $"{pct}%"),
            ("Tổng mục", items.Count.ToString()),
            ("CERTIFY", items.Count(i => i.Decision == "CERTIFY").ToString()),
            ("REVOKE", items.Count(i => i.Decision == "REVOKE").ToString()),
            ("ESCALATE", items.Count(i => i.Decision == "ESCALATE").ToString())
        });

        writer.DrawSectionTitle("Chi tiết Quyết định Rà soát & Tách bạch Nhiệm vụ (SoD)");
        writer.DrawTable(
            new[] { ("STT", 30.0), ("Nhân sự", 160.0), ("Vai trò", 90.0), ("Rủi ro", 65.0), ("SoD", 55.0), ("Quyết định", 75.0), ("Người duyệt / Chuyển cấp", 145.0), ("Ghi chú", 120.0) },
            items.Select((it, idx) => new[]
            {
                (idx + 1).ToString(),
                Truncate(it.UserKey, 26),
                it.RoleCode,
                it.RiskLevel,
                it.HasSodConflict ? "CÓ SoD" : "Sạch",
                it.Decision,
                Truncate(it.Decision == "ESCALATE" ? $"↗ {it.EscalateToUserKey ?? "Admin"}" : (it.DecidedBy ?? "Chờ duyệt"), 24),
                Truncate(it.ReviewerComment ?? "—", 22)
            }).ToList(),
            compact: true
        );

        writer.DrawSignOffBlock();
        writer.FinishFooters();

        using var ms = new MemoryStream();
        doc.Save(ms, false);
        return ($"minirbac-recertification-{camp.Code.ToLowerInvariant()}-{DateTime.Now:yyyyMMdd}.pdf", ms.ToArray());
    }

    private static string Truncate(string? s, int max)
    {
        if (string.IsNullOrEmpty(s)) return "—";
        return s.Length <= max ? s : s[..(max - 1)] + "…";
    }

    private static void StyleHeaderRow(IXLWorksheet ws, (string Title, double Width)[] headers)
    {
        ws.SheetView.FreezeRows(1);
        ws.Row(1).Height = 26;
        for (int i = 0; i < headers.Length; i++)
        {
            int col = i + 1;
            ws.Column(col).Width = headers[i].Width;
            var cell = ws.Cell(1, col);
            cell.Value = headers[i].Title;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0F766E");
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
        }
    }

    private sealed class PdfLayoutWriter
    {
        private readonly PdfDocument _doc;
        private readonly string _orgName;
        private readonly List<(PdfPage Page, XGraphics Gfx)> _pages = new();
        private PdfPage _page = null!;
        private XGraphics _gfx = null!;
        private double _y;
        private const double MarginX = 48;
        private const double ContentW = 746; // Landscape A4 (842pt) - 2*48
        private const double PageBottom = 550;

        private readonly XFont _fontTitle = new("VantaSans", 14, XFontStyle.Bold);
        private readonly XFont _fontSub = new("VantaSans", 9, XFontStyle.Regular);
        private readonly XFont _fontSec = new("VantaSans", 10.5, XFontStyle.Bold);
        private readonly XFont _fontHeader = new("VantaSans", 7.8, XFontStyle.Bold);
        private readonly XFont _fontCell = new("VantaSans", 7.5, XFontStyle.Regular);
        private readonly XFont _fontCellSm = new("VantaSans", 6.8, XFontStyle.Regular);
        private readonly XFont _fontKpiLbl = new("VantaSans", 7.5, XFontStyle.Regular);
        private readonly XFont _fontKpiVal = new("VantaSans", 12, XFontStyle.Bold);

        private readonly XBrush _tealBrush = new XSolidBrush(XColor.FromArgb(15, 118, 110));
        private readonly XBrush _darkBrush = new XSolidBrush(XColor.FromArgb(15, 23, 42));
        private readonly XBrush _mutedBrush = new XSolidBrush(XColor.FromArgb(71, 85, 105));
        private readonly XBrush _altBrush = new XSolidBrush(XColor.FromArgb(248, 250, 252));
        private readonly XBrush _okBrush = new XSolidBrush(XColor.FromArgb(5, 150, 105));
        private readonly XBrush _errBrush = new XSolidBrush(XColor.FromArgb(220, 38, 38));
        private readonly XPen _borderPen = new(XColor.FromArgb(203, 213, 225), 0.5);
        private readonly XPen _tealPen = new(XColor.FromArgb(15, 118, 110), 1.4);

        public PdfLayoutWriter(PdfDocument doc, string orgName)
        {
            _doc = doc;
            _orgName = orgName;
            NewPage();
        }

        private void NewPage()
        {
            _page = _doc.AddPage();
            _page.Size = PdfSharpCore.PageSize.A4;
            _page.Orientation = PdfSharpCore.PageOrientation.Landscape;
            _gfx = XGraphics.FromPdfPage(_page);
            _pages.Add((_page, _gfx));
            _y = 36;
        }

        private void EnsureSpace(double needed)
        {
            if (_y + needed > PageBottom) NewPage();
        }

        public void DrawHeader(string title, string subtitle)
        {
            _gfx.DrawString(_orgName.ToUpperInvariant(), _fontHeader, _tealBrush, MarginX, _y);
            _gfx.DrawString($"Ngày xuất: {DateTime.Now:dd/MM/yyyy HH:mm}", _fontCell, _mutedBrush,
                new XRect(MarginX, _y - 6, ContentW, 14), XStringFormats.TopRight);
            _y += 14;
            _gfx.DrawString(title, _fontTitle, _darkBrush, MarginX, _y);
            _y += 16;
            _gfx.DrawString(subtitle, _fontSub, _mutedBrush, MarginX, _y);
            _y += 10;
            _gfx.DrawLine(_tealPen, MarginX, _y, MarginX + ContentW, _y);
            _y += 14;
        }

        public void DrawKpiStrip((string Label, string Value)[] items)
        {
            EnsureSpace(48);
            double gap = 8;
            double boxW = (ContentW - gap * (items.Length - 1)) / items.Length;
            for (int i = 0; i < items.Length; i++)
            {
                double x = MarginX + i * (boxW + gap);
                _gfx.DrawRectangle(_borderPen, XBrushes.White, x, _y, boxW, 40);
                _gfx.DrawString(items[i].Label, _fontKpiLbl, _mutedBrush, x + 8, _y + 13);
                _gfx.DrawString(items[i].Value, _fontKpiVal, _tealBrush, x + 8, _y + 31);
            }
            _y += 52;
        }

        public void DrawSectionTitle(string title)
        {
            EnsureSpace(32);
            _y += 6;
            _gfx.DrawString(title, _fontSec, _tealBrush, MarginX, _y);
            _y += 10;
        }

        public void DrawTable((string Header, double Width)[] columns, List<string[]> rows, bool compact = false)
        {
            double rowH = compact ? 15.5 : 18.0;
            var cellFont = compact ? _fontCellSm : _fontCell;

            void DrawHeaderRow()
            {
                double x = MarginX;
                for (int c = 0; c < columns.Length; c++)
                {
                    _gfx.DrawRectangle(_tealBrush, x, _y, columns[c].Width, rowH + 2);
                    _gfx.DrawString(columns[c].Header, _fontHeader, XBrushes.White,
                        new XRect(x + 4, _y + 1, columns[c].Width - 8, rowH), XStringFormats.CenterLeft);
                    x += columns[c].Width;
                }
                _y += rowH + 2;
            }

            EnsureSpace(rowH * 2 + 6);
            DrawHeaderRow();

            for (int r = 0; r < rows.Count; r++)
            {
                if (_y + rowH > PageBottom)
                {
                    NewPage();
                    DrawHeaderRow();
                }

                double x = MarginX;
                var bg = r % 2 == 1 ? _altBrush : XBrushes.White;
                for (int c = 0; c < columns.Length; c++)
                {
                    string val = (c < rows[r].Length ? rows[r][c] : null) ?? "";
                    _gfx.DrawRectangle(_borderPen, bg, x, _y, columns[c].Width, rowH);
                    var brush = val is "ALLOW" or "Đạt chuẩn" ? _okBrush
                              : val is "DENY" or "CẢNH BÁO SoD" ? _errBrush
                              : _darkBrush;
                    _gfx.DrawString(val, cellFont, brush,
                        new XRect(x + 4, _y, columns[c].Width - 8, rowH), XStringFormats.CenterLeft);
                    x += columns[c].Width;
                }
                _y += rowH;
            }
            _y += 8;
        }

        public void DrawSignOffBlock()
        {
            EnsureSpace(90);
            _gfx.DrawRectangle(_borderPen, _altBrush, MarginX, _y, ContentW, 34);
            _gfx.DrawString("CAM KẾT KIỂM SOÁT TRUY CẬP & TUÂN THỦ NĐ 13/2023/NĐ-CP - LUẬT BVDLCN 2025", _fontHeader, _tealBrush, MarginX + 8, _y + 13);
            _gfx.DrawString("Báo cáo này xác nhận cấu hình phân quyền theo nguyên tắc Zero-Trust Least Privilege, kiểm soát SoD và nhật ký bất biến.", _fontCell, _mutedBrush, MarginX + 8, _y + 26);
            _y += 46;

            double colW = ContentW / 3.0;
            var titles = new[] { "NGƯỜI LẬP BÁO CÁO", "KIỂM SOÁT NỘI BỘ / DPO", "LÃNH ĐẠO PHÊ DUYỆT" };
            for (int i = 0; i < 3; i++)
            {
                double x = MarginX + i * colW;
                _gfx.DrawString(titles[i], _fontHeader, _darkBrush, new XRect(x, _y, colW, 14), XStringFormats.TopCenter);
                _gfx.DrawString("........................", _fontCell, _mutedBrush, new XRect(x, _y + 28, colW, 14), XStringFormats.TopCenter);
            }
        }

        public void FinishFooters()
        {
            int total = _pages.Count;
            for (int i = 0; i < total; i++)
            {
                var (_, gfx) = _pages[i];
                gfx.DrawLine(_borderPen, MarginX, 560, MarginX + ContentW, 560);
                gfx.DrawString($"MiniRBAC · {_orgName} · Báo cáo Kiểm toán Phân quyền (NĐ 13/2023/NĐ-CP)",
                    _fontCell, _mutedBrush, MarginX, 574);
                gfx.DrawString($"Trang {i + 1} / {total}", _fontCell, _mutedBrush,
                    new XRect(MarginX, 566, ContentW, 14), XStringFormats.TopRight);
                gfx.Dispose();
            }
        }
    }
}
