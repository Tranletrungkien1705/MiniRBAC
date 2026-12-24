using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Models;

namespace MiniRBAC.Services;

public record CodeNameDto(string Code, string Name, string? Module);
public record GrantDto(string PermissionCode);
public record AssignDto(string RoleCode, string? ScopeUnitCode = null, int? DurationHours = null, string? Reason = null);

public record RoleUpsertDto(
    string Code,
    string Name,
    string? Description = null,
    string? RoleType = "BUSINESS",
    string? ParentRoleCode = null,
    string? RiskLevel = "MEDIUM",
    decimal? MaxApprovalAmountVnd = null,
    bool RequireMfaForAssign = false,
    bool AllowBreakGlass = false,
    int? MaxJitHours = 72,
    string? OwnerUserKey = null,
    bool IsReviewRequired = true,
    bool IsActive = true);

public record PermissionUpsertDto(
    string Code,
    string Name,
    string? Module = "General",
    string? Description = null,
    string? AppCode = "VINACORE-ERP",
    string? ResourceType = "GENERAL",
    string? ActionVerb = "VIEW",
    string? DataClassification = "INTERNAL",
    int RiskScore = 20,
    bool RequiresScope = false,
    bool IsActive = true);

public record ScopeUnitUpsertDto(
    string UnitCode,
    string UnitName,
    string UnitType = "BRANCH",
    string? ParentUnitCode = null,
    string? CostCenterCode = null,
    string? ManagerUserKey = null,
    bool IsActive = true);

public record IdentityUserUpsertDto(
    string UserKey,
    string? EmployeeCode = null,
    string? FullName = null,
    string? JobTitle = null,
    string? DepartmentUnitCode = null,
    string? ManagerUserKey = null,
    string? EmploymentType = "FULLTIME",
    int ClearanceLevel = 2,
    bool MfaEnabled = true,
    string? Status = "ACTIVE");

public record SodRuleUpsertDto(
    string RuleCode,
    string RuleName,
    string? Description = null,
    string ConflictType = "PERM_PAIR",
    string LeftCode = "",
    string RightCode = "",
    string Severity = "CRITICAL",
    string EnforcementMode = "HARD_BLOCK",
    string ComplianceRef = "VAS / ISO27001",
    string? MitigationNote = null,
    bool IsActive = true);

public record AbacPolicyUpsertDto(
    string PolicyCode,
    string PolicyName,
    string? Description = null,
    string TargetPermissionPattern = "*",
    string Effect = "ALLOW",
    int Priority = 100,
    decimal? MaxAmountVnd = null,
    int? AllowedStartHourVn = null,
    int? AllowedEndHourVn = null,
    bool RequireMfa = false,
    bool DenySelfApproval = false,
    string? AllowedIpPrefix = null,
    string? RestrictedEmploymentTypes = null,
    bool IsActive = true);

public record PolicyCheckRequest(
    string UserKey,
    string PermissionCode,
    string? ResourceScope = null,
    decimal? AmountVnd = null,
    string? IpAddress = null,
    int? HourVn = null,
    string? ResourceOwner = null,
    bool? MfaVerified = null,
    string? SimulatedRoleCode = null,
    bool DryRun = false);

public record AccessRequestCreateDto(
    string TargetUserKey,
    string RoleCode,
    string? ScopeUnitCode = null,
    int? DurationHours = 24,
    string BusinessReason = "");

public record AccessRequestActionDto(string Action, string? Comment = null);
public record ReviewCampaignCreateDto(string? Code, string Name, string Quarter, string? ScopeFilter = null, int DueDays = 14);
public record ReviewItemDecisionDto(long ItemId, string Decision, string? Comment = null, string? EscalateToUserKey = null);
public record BreakGlassCreateDto(string UserKey, string RoleCode, string? ScopeUnitCode = null, string IncidentTicketNo = "", string Reason = "", int DurationMinutes = 120);
public record BreakGlassApproveDto(string? Comment = null);
public record BreakGlassPostReviewDto(string PostReviewStatus, string PostReviewNotes);
public record OrgUpsertDto(
    string? OrgCode,
    string Name,
    string? TaxCode = null,
    string? PlanTier = "ENTERPRISE",
    int MaxSeats = 100,
    long MonthlyApiQuota = 2_000_000,
    decimal MonthlyBaseFeeVnd = 4_500_000m,
    string? SsoTenantSlug = null,
    string? DpoName = null,
    string? DpoEmail = null,
    string? ComplianceProfile = "VN_PDPL_2026",
    string? Status = "ACTIVE");

public interface IRbacService
{
    // Legacy & core methods preserved for 100% compatibility
    Task<object> AddRoleAsync(string code, string name, string? actor = null);
    Task<object> ListRolesAsync();
    Task<object?> GetRoleDetailAsync(string roleCode);
    Task<object?> DeleteRoleAsync(string roleCode, string? actor = null);
    Task<object> AddPermissionAsync(string code, string name, string? module, string? actor = null);
    Task<object> ListPermissionsAsync();
    Task<object?> DeletePermissionAsync(string permCode, string? actor = null);
    Task<object?> GrantAsync(string roleCode, string permCode, string? actor = null);
    Task<object?> RevokeAsync(string roleCode, string permCode, string? actor = null);
    Task<object?> AssignAsync(string userKey, string roleCode, string? actor = null);
    Task<object?> UnassignAsync(string userKey, string roleCode, string? actor = null);
    Task<object> EffectiveAsync(string userKey);
    Task<object> CheckAsync(string userKey, string permCode, string? actor = null, bool writeAudit = true);
    Task<object> ListUsersAsync();
    Task<object> MatrixAsync();
    Task<object> DashboardAsync();
    Task<object> ListAuditLogsAsync(string? action = null, string? q = null, int limit = 100);

    // Enterprise Master Data (with search + 15/25/50 pagination)
    Task<object> ListRolesPagedAsync(string? q = null, string? risk = null, int page = 1, int pageSize = 15);
    Task<object> UpsertRoleAsync(RoleUpsertDto dto, string? actor = null);
    Task<object> ListPermissionsPagedAsync(string? q = null, string? module = null, string? dataClass = null, int page = 1, int pageSize = 15);
    Task<object> UpsertPermissionAsync(PermissionUpsertDto dto, string? actor = null);
    Task<object> ListScopesAsync(string? q = null, string? unitType = null, int page = 1, int pageSize = 15);
    Task<object> UpsertScopeAsync(ScopeUnitUpsertDto dto, string? actor = null);
    Task<object?> DeleteScopeAsync(string unitCode, string? actor = null);
    Task<object> ListDirectoryUsersAsync(string? q = null, string? status = null, int page = 1, int pageSize = 15);
    Task<object> UpsertDirectoryUserAsync(IdentityUserUpsertDto dto, string? actor = null);
    Task<object?> DeleteDirectoryUserAsync(string userKey, string? actor = null);
    Task<object> ListAssignmentsPagedAsync(string? q = null, string? roleCode = null, string? status = null, int page = 1, int pageSize = 15);
    Task<object?> AssignWithScopeAsync(string userKey, AssignDto dto, string? actor = null);
    Task<object> ListAuditLogsPagedAsync(string? action = null, string? q = null, string? result = null, int page = 1, int pageSize = 15);
    Task<object> VerifyAuditChainAsync();

    // Policy Evaluator (ABAC + Hierarchy + Scope + SoD)
    Task<object> EvaluatePolicyAsync(PolicyCheckRequest req, string? actor = null, bool writeAudit = true);
    Task<object> ListAbacPoliciesAsync(string? q = null, int page = 1, int pageSize = 15);
    Task<object> UpsertAbacPolicyAsync(AbacPolicyUpsertDto dto, string? actor = null);
    Task<object?> DeleteAbacPolicyAsync(string policyCode, string? actor = null);

    // Segregation of Duties (SoD)
    Task<object> ListSodRulesAsync(string? q = null, string? severity = null, int page = 1, int pageSize = 15);
    Task<object> UpsertSodRuleAsync(SodRuleUpsertDto dto, string? actor = null);
    Task<object?> DeleteSodRuleAsync(string ruleCode, string? actor = null);
    Task<object> ScanSodViolationsAsync();

    // Access Request & JIT Approval Workflow
    Task<object> ListAccessRequestsAsync(string? status = null, string? q = null, int page = 1, int pageSize = 15);
    Task<object> CreateAccessRequestAsync(AccessRequestCreateDto dto, string requester);
    Task<object> AdvanceAccessRequestAsync(long id, AccessRequestActionDto dto, string actor);
    Task<int> ExpireJitRequestsAsync(DateTime? nowUtc = null);

    // Quarterly Access Recertification
    Task<object> ListReviewCampaignsAsync();
    Task<object?> GetReviewCampaignDetailAsync(long id);
    Task<object> CreateReviewCampaignAsync(ReviewCampaignCreateDto dto, string actor);
    Task<object?> DecideReviewItemAsync(long campaignId, ReviewItemDecisionDto dto, string actor);
    Task<object?> CompleteReviewCampaignAsync(long campaignId, string actor);

    // Break-Glass Emergency Elevation (2-4h, Dual Approval & Mandatory Post-Mortem)
    Task<object> ListBreakGlassAsync(string? status = null, string? q = null, int page = 1, int pageSize = 15);
    Task<object> RequestBreakGlassAsync(BreakGlassCreateDto dto, string requester);
    Task<object> ApproveBreakGlassL1Async(long id, BreakGlassApproveDto? dto, string actor);
    Task<object> ApproveBreakGlassL2Async(long id, BreakGlassApproveDto? dto, string actor);
    Task<object> RevokeBreakGlassAsync(long id, string? reason, string actor);
    Task<object> PostReviewBreakGlassAsync(long id, BreakGlassPostReviewDto dto, string actor);

    // Orgs / Tenants (Safe masked keys)
    Task<object> ListOrgsPagedAsync(string? q = null, int page = 1, int pageSize = 15);
    Task<object> UpsertOrgAsync(Guid? id, OrgUpsertDto dto, string? actor = null);
    Task<object?> DeleteOrgAsync(Guid id, string? actor = null);
    Task<object?> RotateOrgApiKeyAsync(Guid id, string? actor = null);

    // Security & Compliance BI Reports
    Task<object> GetBiReportSummaryAsync();
}

public sealed class RbacService(AppDbContext db, ITenantContext tenant, RbacRealtimeHub? realtime = null) : IRbacService
{
    private Guid Org => tenant.OrgId;

    private void PublishRealtime(string evt, object? data = null) => realtime?.Publish(evt, Org, data);

    private static string SeverityToVi(string? severity) => (severity ?? "").Trim().ToUpperInvariant() switch
    {
        "CRITICAL" => "Nghiêm trọng",
        "HIGH" => "Cao",
        "MEDIUM" => "Trung bình",
        "LOW" => "Thấp",
        _ => severity ?? "Cảnh báo"
    };

    private static string EnforcementToVi(string? mode) => (mode ?? "").Trim().ToUpperInvariant() switch
    {
        "HARD_BLOCK" => "Chặn tuyệt đối",
        "REQUIRE_MITIGATION" => "Cần kiểm soát bù đắp",
        "WARN" => "Cảnh báo",
        "AUDIT_ONLY" => "Chỉ ghi nhật ký",
        _ => mode ?? "Cảnh báo"
    };

    private static string ReasonCodeToVi(string? code)
    {
        var raw = (code ?? "").Trim();
        var head = raw.Split(':')[0].ToUpperInvariant();
        return head switch
        {
            "ALLOW" => "Hợp lệ — được cấp phép thực thi",
            "RBAC_GRANTED" => "Được cấp quyền trực tiếp trong ma trận RBAC",
            "TENANT_INACTIVE" => "Tổ chức đang tạm ngưng hoạt động",
            "SUBJECT_INACTIVE" => "Tài khoản nhân sự đã ngừng hoạt động hoặc bị đình chỉ",
            "EXPLICIT_DENY" => $"Bị chặn bởi chính sách từ chối tuyệt đối ({raw})",
            "RBAC_NOT_GRANTED" => "Vai trò hiện tại chưa được cấp quyền này (Zero-Trust mặc định chặn)",
            "OUT_OF_SCOPE" => "Ngoài phạm vi đơn vị / chi nhánh được phân công",
            "ABAC_SELF_APPROVE" => "Vi phạm quy tắc chống tự phê duyệt giao dịch do chính mình lập",
            "ABAC_MFA_REQUIRED" => "Chưa xác thực 2 lớp (MFA)",
            "ABAC_OFF_HOURS" => "Thực hiện ngoài khung giờ làm việc cho phép",
            "ABAC_AMOUNT_LIMIT" => "Số tiền vượt hạn mức phê duyệt của chính sách",
            "ABAC_IP_RESTRICTED" => "Địa chỉ IP nằm ngoài dải mạng tin cậy",
            _ => string.IsNullOrWhiteSpace(raw) ? "Không xác định" : raw
        };
    }

    private static string AbacOutcomeToVi(string? outcome) => (outcome ?? "").Trim().ToUpperInvariant() switch
    {
        "PASSED" => "Đạt điều kiện",
        "DENIED" => "Từ chối tuyệt đối",
        "FAILED_SELF_APPROVE" => "Chặn tự phê duyệt",
        "FAILED_MFA" => "Thiếu xác thực MFA",
        "FAILED_OFF_HOURS" => "Ngoài khung giờ cho phép",
        "FAILED_AMOUNT_LIMIT" => "Vượt hạn mức giao dịch",
        "FAILED_IP" => "IP ngoài dải tin cậy",
        _ => outcome ?? "—"
    };

    private static int NormalizePageSize(int pageSize) => pageSize is 15 or 25 or 50 ? pageSize : 15;
    private static int NormalizePage(int page) => Math.Max(1, page);

    private void AddAudit(string action, string? actor, string target, string? detail = null, bool? allowed = null, string? appCode = "MINIRBAC")
    {
        var act = string.IsNullOrWhiteSpace(actor) ? "system" : actor.Trim();
        db.AuditLogs.Add(new RbacAuditLog
        {
            OrgId = Org,
            Action = action,
            Actor = act,
            Target = target,
            Detail = detail,
            Allowed = allowed,
            AppCode = appCode,
            CreatedAt = SecurityUtil.TruncateToMicroseconds(DateTime.UtcNow)
        });
    }

    private async Task<List<string>> ExpandRoleHierarchyAsync(IEnumerable<string> directRoles)
    {
        var allRoles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync();
        var map = allRoles.ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var queue = new Queue<string>(directRoles.Select(r => r.Trim().ToUpperInvariant()));
        while (queue.Count > 0)
        {
            var cur = queue.Dequeue();
            if (!visited.Add(cur)) continue;
            if (map.TryGetValue(cur, out var parent) && !string.IsNullOrWhiteSpace(parent) && !visited.Contains(parent))
            {
                if (visited.Count < 25) queue.Enqueue(parent.Trim().ToUpperInvariant());
            }
        }
        return visited.OrderBy(x => x).ToList();
    }

    private async Task<bool> WouldCreateCycleAsync(string roleCode, string? parentRoleCode)
    {
        if (string.IsNullOrWhiteSpace(parentRoleCode)) return false;
        var p = parentRoleCode.Trim().ToUpperInvariant();
        var c = roleCode.Trim().ToUpperInvariant();
        if (p == c) return true;
        var map = await db.Roles.Where(x => x.OrgId == Org)
            .ToDictionaryAsync(x => x.Code, x => x.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { c };
        var cur = p;
        for (int depth = 0; depth < 10 && !string.IsNullOrWhiteSpace(cur); depth++)
        {
            if (!seen.Add(cur)) return true;
            cur = map.TryGetValue(cur, out var next) ? next : null;
        }
        return false;
    }

    private static bool IsActivePermanentAssignment(UserRole? ur, DateTime nowUtc) =>
        ur is not null
        && string.Equals(ur.Status, "ACTIVE", StringComparison.OrdinalIgnoreCase)
        && ur.ValidToUtc is null
        && (!ur.ValidFromUtc.HasValue || ur.ValidFromUtc.Value <= nowUtc);

    private async Task<List<UserRole>> GetActiveUserRolesAsync(string userKey, DateTime? nowUtc = null)
    {
        var now = nowUtc ?? DateTime.UtcNow;
        var rows = await db.UserRoles.AsNoTracking()
            .Where(x => x.OrgId == Org && x.UserKey == userKey && x.Status == "ACTIVE")
            .ToListAsync();
        return rows.Where(x => (!x.ValidFromUtc.HasValue || x.ValidFromUtc.Value <= now) &&
                               (!x.ValidToUtc.HasValue || x.ValidToUtc.Value > now)).ToList();
    }

    // ===== Legacy-compatible Methods =====

    public async Task<object> AddRoleAsync(string code, string name, string? actor = null)
    {
        code = code.Trim().ToUpperInvariant();
        var cleanName = string.IsNullOrWhiteSpace(name) ? code : name.Trim();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = r is null;
        if (r is null)
        {
            r = new Role { OrgId = Org, Code = code, Name = cleanName, UpdatedAtUtc = DateTime.UtcNow };
            db.Roles.Add(r);
        }
        else
        {
            r.Name = cleanName;
            r.UpdatedAtUtc = DateTime.UtcNow;
        }
        AddAudit(isNew ? "ROLE.CREATE" : "ROLE.UPDATE", actor, code, $"Vai trò: {cleanName}", true);
        await db.SaveChangesAsync();
        return new { r.Code, r.Name };
    }

    public async Task<object> ListRolesAsync()
    {
        var items = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Code).Select(x => new
        {
            x.Code,
            x.Name,
            x.Description,
            x.RoleType,
            x.ParentRoleCode,
            x.RiskLevel,
            x.MaxApprovalAmountVnd,
            x.AllowBreakGlass,
            x.MaxJitHours,
            x.OwnerUserKey,
            x.IsActive,
            permissions = db.RolePermissions.Count(p => p.OrgId == Org && p.RoleCode == x.Code),
            users = db.UserRoles.Count(u => u.OrgId == Org && u.RoleCode == x.Code && u.Status == "ACTIVE")
        }).ToListAsync();
        return new { count = items.Count, items };
    }

    public async Task<object?> GetRoleDetailAsync(string roleCode)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode);
        if (r is null) return null;

        var grantedCodes = await db.RolePermissions.AsNoTracking().Where(p => p.OrgId == Org && p.RoleCode == roleCode)
            .Select(p => p.PermissionCode).ToListAsync();
        var perms = await db.Permissions.AsNoTracking().Where(p => p.OrgId == Org && grantedCodes.Contains(p.Code))
            .OrderBy(p => p.Module).ThenBy(p => p.Code)
            .Select(p => new { p.Code, p.Name, p.Module, p.DataClassification, p.RiskScore }).ToListAsync();
        var users = await db.UserRoles.AsNoTracking().Where(u => u.OrgId == Org && u.RoleCode == roleCode && u.Status == "ACTIVE")
            .OrderBy(u => u.UserKey).Select(u => u.UserKey).ToListAsync();

        return new
        {
            r.Code,
            r.Name,
            r.Description,
            r.RoleType,
            r.ParentRoleCode,
            r.RiskLevel,
            r.MaxApprovalAmountVnd,
            r.AllowBreakGlass,
            r.MaxJitHours,
            r.OwnerUserKey,
            r.IsActive,
            permissions = perms,
            users
        };
    }

    public async Task<object?> DeleteRoleAsync(string roleCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode);
        if (r is null) return null;

        var rps = await db.RolePermissions.Where(x => x.OrgId == Org && x.RoleCode == roleCode).ToListAsync();
        var urs = await db.UserRoles.Where(x => x.OrgId == Org && x.RoleCode == roleCode).ToListAsync();
        db.RolePermissions.RemoveRange(rps);
        db.UserRoles.RemoveRange(urs);
        db.Roles.Remove(r);
        AddAudit("ROLE.DELETE", actor, roleCode, $"Gỡ vai trò {r.Name} ({rps.Count} quyền, {urs.Count} người dùng)", true);
        await db.SaveChangesAsync();
        return new { deleted = roleCode };
    }

    public async Task<object> AddPermissionAsync(string code, string name, string? module, string? actor = null)
    {
        code = code.Trim().ToUpperInvariant();
        var cleanName = string.IsNullOrWhiteSpace(name) ? code : name.Trim();
        var cleanModule = string.IsNullOrWhiteSpace(module) ? "General" : module.Trim();
        var p = await db.Permissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = p is null;
        if (p is null)
        {
            p = new Permission { OrgId = Org, Code = code, Name = cleanName, Module = cleanModule };
            db.Permissions.Add(p);
        }
        else
        {
            p.Name = cleanName;
            p.Module = cleanModule;
        }
        AddAudit(isNew ? "PERMISSION.CREATE" : "PERMISSION.UPDATE", actor, code, $"[{cleanModule}] {cleanName}", true);
        await db.SaveChangesAsync();
        return new { p.Code, p.Name, p.Module };
    }

    public async Task<object> ListPermissionsAsync()
    {
        var items = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code)
            .Select(x => new
            {
                x.Code,
                x.Name,
                x.Module,
                x.Description,
                x.AppCode,
                x.ResourceType,
                x.ActionVerb,
                x.DataClassification,
                x.RiskScore,
                x.RequiresScope,
                x.IsActive,
                rolesCount = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.PermissionCode == x.Code)
            }).ToListAsync();
        return new { count = items.Count, items };
    }

    public async Task<object?> DeletePermissionAsync(string permCode, string? actor = null)
    {
        permCode = permCode.Trim().ToUpperInvariant();
        var p = await db.Permissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == permCode);
        if (p is null) return null;

        var rps = await db.RolePermissions.Where(x => x.OrgId == Org && x.PermissionCode == permCode).ToListAsync();
        db.RolePermissions.RemoveRange(rps);
        db.Permissions.Remove(p);
        AddAudit("PERMISSION.DELETE", actor, permCode, $"Gỡ quyền {p.Name} khỏi {rps.Count} vai trò", true);
        await db.SaveChangesAsync();
        return new { deleted = permCode };
    }

    public async Task<object?> GrantAsync(string roleCode, string permCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        permCode = NeedCode(permCode, "Cần mã quyền.");
        if (!await db.Roles.AnyAsync(x => x.OrgId == Org && x.Code == roleCode)) return null;
        if (!await db.Permissions.AnyAsync(x => x.OrgId == Org && x.Code == permCode)) return null;
        if (!await db.RolePermissions.AnyAsync(x => x.OrgId == Org && x.RoleCode == roleCode && x.PermissionCode == permCode))
        {
            db.RolePermissions.Add(new RolePermission { OrgId = Org, RoleCode = roleCode, PermissionCode = permCode });
            AddAudit("GRANT", actor, $"{roleCode} → {permCode}", "Cấp quyền cho vai trò", true);
            await db.SaveChangesAsync();
            PublishRealtime("matrix.changed", new { roleCode, permissionCode = permCode, granted = true });
        }
        return new { roleCode, permissionCode = permCode, granted = true };
    }

    public async Task<object?> RevokeAsync(string roleCode, string permCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        permCode = NeedCode(permCode, "Cần mã quyền.");
        var rp = await db.RolePermissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.RoleCode == roleCode && x.PermissionCode == permCode);
        if (rp is null) return null;
        db.RolePermissions.Remove(rp);
        AddAudit("REVOKE", actor, $"{roleCode} ✕ {permCode}", "Thu hồi quyền khỏi vai trò", false);
        await db.SaveChangesAsync();
        PublishRealtime("matrix.changed", new { roleCode, permissionCode = permCode, granted = false });
        return new { roleCode, permissionCode = permCode, granted = false };
    }

    public async Task<object?> AssignAsync(string userKey, string roleCode, string? actor = null) =>
        await AssignWithScopeAsync(userKey, new AssignDto(roleCode), actor);

    public async Task<object?> UnassignAsync(string userKey, string roleCode, string? actor = null)
    {
        userKey = userKey.Trim();
        roleCode = NeedCode(roleCode, "Cần mã vai trò.");
        var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == userKey && x.RoleCode == roleCode);
        if (ur is null) return null;
        db.UserRoles.Remove(ur);
        AddAudit("UNASSIGN", actor, $"{userKey} ✕ {roleCode}", "Gỡ vai trò khỏi người dùng", false);
        await db.SaveChangesAsync();
        PublishRealtime("assignment.changed", new { userKey, roleCode, assigned = false });
        return new { userKey, roleCode, assigned = false };
    }

    public async Task<object> EffectiveAsync(string userKey)
    {
        userKey = userKey.Trim();
        var active = await GetActiveUserRolesAsync(userKey);
        var directRoles = active.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToList();
        var effectiveRoles = directRoles.Count == 0 ? new List<string>() : await ExpandRoleHierarchyAsync(directRoles);
        var perms = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org && effectiveRoles.Contains(x.RoleCode))
            .Select(x => x.PermissionCode).Distinct().OrderBy(x => x).ToListAsync();
        return new { userKey, roles = directRoles, effectiveRoles, permissions = perms };
    }

    public async Task<object> CheckAsync(string userKey, string permCode, string? actor = null, bool writeAudit = true)
    {
        return await EvaluatePolicyAsync(new PolicyCheckRequest(userKey, permCode), actor, writeAudit);
    }

    public async Task<object> ListUsersAsync()
    {
        var assignments = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").ToListAsync();
        var rolePerms = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var directory = await db.IdentityUsers.Where(x => x.OrgId == Org).ToDictionaryAsync(x => x.UserKey, StringComparer.OrdinalIgnoreCase);

        var allKeys = assignments.Select(a => a.UserKey).Concat(directory.Keys).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(k => k);
        var items = new List<object>();
        foreach (var uk in allKeys)
        {
            var direct = assignments.Where(a => string.Equals(a.UserKey, uk, StringComparison.OrdinalIgnoreCase))
                .Select(a => a.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToList();
            var effRoles = direct.Count == 0 ? new List<string>() : await ExpandRoleHierarchyAsync(direct);
            var permSet = rolePerms.Where(rp => effRoles.Contains(rp.RoleCode, StringComparer.OrdinalIgnoreCase))
                .Select(rp => rp.PermissionCode).Distinct().OrderBy(x => x).ToList();
            directory.TryGetValue(uk, out var profile);
            items.Add(new
            {
                userKey = uk,
                fullName = profile?.FullName ?? uk,
                department = profile?.DepartmentUnitCode ?? "—",
                employmentType = profile?.EmploymentType ?? "FULLTIME",
                status = profile?.Status ?? "ACTIVE",
                roles = direct,
                effectiveRoles = effRoles,
                permissionCount = permSet.Count,
                permissions = permSet
            });
        }
        return new { count = items.Count, items };
    }

    public async Task<object> MatrixAsync()
    {
        var roles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Code)
            .Select(x => new { x.Code, x.Name, x.RiskLevel, x.ParentRoleCode }).ToListAsync();
        var permissions = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code)
            .Select(x => new { x.Code, x.Name, x.Module, x.DataClassification, x.RiskScore }).ToListAsync();
        var grants = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org)
            .Select(x => new { x.RoleCode, x.PermissionCode }).ToListAsync();
        return new { roles, permissions, grants, updatedAtUtc = DateTime.UtcNow };
    }

    public async Task<object> DashboardAsync()
    {
        var rolesCount = await db.Roles.AsNoTracking().CountAsync(x => x.OrgId == Org);
        var permsCount = await db.Permissions.AsNoTracking().CountAsync(x => x.OrgId == Org);
        var grantsCount = await db.RolePermissions.AsNoTracking().CountAsync(x => x.OrgId == Org);
        var assignmentsCount = await db.UserRoles.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Status == "ACTIVE");
        var usersCount = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").Select(x => x.UserKey).Distinct().CountAsync();
        var auditsCount = await db.AuditLogs.AsNoTracking().CountAsync(x => x.OrgId == Org);
        var allowChecks = await db.AuditLogs.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == true);
        var denyChecks = await db.AuditLogs.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == false);

        var perms = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var byModule = perms.GroupBy(p => string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module!)
            .Select(g => new { module = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count).ToList();

        var roleCoverage = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Code)
            .Select(r => new
            {
                r.Code,
                r.Name,
                r.RiskLevel,
                grants = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.RoleCode == r.Code),
                users = db.UserRoles.Count(ur => ur.OrgId == Org && ur.RoleCode == r.Code && ur.Status == "ACTIVE")
            }).ToListAsync();

        var recentAudits = await db.AuditLogs.AsNoTracking().Where(x => x.OrgId == Org)
            .OrderByDescending(x => x.Id).Take(10)
            .Select(x => new { x.Id, x.Action, x.Actor, x.Target, x.Detail, x.Allowed, x.CreatedAt })
            .ToListAsync();

        var sodViolations = await DetectOrgSodViolationsListAsync();
        var pendingJitRequests = await db.AccessRequests.AsNoTracking().CountAsync(x => x.OrgId == Org && (x.Status == "Requested" || x.Status == "ManagerApproved" || x.Status == "SecurityApproved"));
        var activeJitGrants = await db.AccessRequests.AsNoTracking().CountAsync(x => x.OrgId == Org && x.Status == "Provisioned");
        var bi = await ComputeBiMetricsAsync(sodViolations);

        return new
        {
            rolesCount,
            permsCount,
            grantsCount,
            assignmentsCount,
            usersCount,
            auditsCount,
            allowChecks,
            denyChecks,
            pendingJitRequests,
            activeJitGrants,
            sodViolationsCount = sodViolations.Count,
            leastPrivilegeCoveragePct = bi.LeastPrivilegeCoveragePct,
            recertificationCompletionPct = bi.RecertificationCompletionPct,
            overPrivilegedUsersCount = bi.OverPrivilegedUsersCount,
            byModule,
            roleCoverage,
            recentAudits
        };
    }

    public async Task<object> ListAuditLogsAsync(string? action = null, string? q = null, int limit = 100)
    {
        var query = db.AuditLogs.Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(action))
        {
            var act = action.Trim().ToUpperInvariant();
            query = query.Where(x => x.Action == act);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var pat = $"%{q.Trim()}%";
            query = db.Database.IsNpgsql()
                ? query.Where(x => EF.Functions.ILike(x.Target, pat) || EF.Functions.ILike(x.Actor, pat) || (x.Detail != null && EF.Functions.ILike(x.Detail, pat)))
                : query.Where(x => EF.Functions.Like(x.Target, pat) || EF.Functions.Like(x.Actor, pat) || (x.Detail != null && EF.Functions.Like(x.Detail, pat)));
        }
        var items = await query.OrderByDescending(x => x.Id).Take(Math.Clamp(limit, 1, 200))
            .Select(x => new { x.Id, x.Action, x.Actor, x.Target, x.Detail, x.Allowed, x.EntryHash, x.CreatedAt })
            .ToListAsync();
        return new { count = items.Count, items };
    }

    // ===== Enterprise Master Data with 15/25/50 Pagination =====

    public async Task<object> ListRolesPagedAsync(string? q = null, string? risk = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.Roles.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(risk))
        {
            var rv = risk.Trim().ToUpperInvariant();
            query = query.Where(x => x.RiskLevel == rv);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.Code.ToLower().Contains(term) || x.Name.ToLower().Contains(term) || (x.Description != null && x.Description.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var items = await query.OrderBy(x => x.Code).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new
            {
                x.Id,
                x.Code,
                x.Name,
                x.Description,
                x.RoleType,
                x.ParentRoleCode,
                x.RiskLevel,
                x.MaxApprovalAmountVnd,
                x.RequireMfaForAssign,
                x.AllowBreakGlass,
                x.MaxJitHours,
                x.OwnerUserKey,
                x.IsReviewRequired,
                x.IsActive,
                x.UpdatedAtUtc,
                permissions = db.RolePermissions.Count(p => p.OrgId == Org && p.RoleCode == x.Code),
                users = db.UserRoles.Count(u => u.OrgId == Org && u.RoleCode == x.Code && u.Status == "ACTIVE")
            }).ToListAsync();

        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertRoleAsync(RoleUpsertDto dto, string? actor = null)
    {
        var code = dto.Code.Trim().ToUpperInvariant();
        var parent = string.IsNullOrWhiteSpace(dto.ParentRoleCode) ? null : dto.ParentRoleCode.Trim().ToUpperInvariant();
        if (await WouldCreateCycleAsync(code, parent))
            throw new InvalidOperationException($"Không thể gán vai trò cha '{parent}' vì tạo vòng lặp phân cấp (DAG cycle).");

        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = r is null;
        if (r is null)
        {
            r = new Role { OrgId = Org, Code = code };
            db.Roles.Add(r);
        }
        r.Name = string.IsNullOrWhiteSpace(dto.Name) ? code : dto.Name.Trim();
        r.Description = dto.Description?.Trim();
        r.RoleType = string.IsNullOrWhiteSpace(dto.RoleType) ? "BUSINESS" : dto.RoleType.Trim().ToUpperInvariant();
        r.ParentRoleCode = parent;
        r.RiskLevel = string.IsNullOrWhiteSpace(dto.RiskLevel) ? "MEDIUM" : dto.RiskLevel.Trim().ToUpperInvariant();
        r.MaxApprovalAmountVnd = dto.MaxApprovalAmountVnd;
        r.RequireMfaForAssign = dto.RequireMfaForAssign;
        r.AllowBreakGlass = dto.AllowBreakGlass;
        r.MaxJitHours = dto.MaxJitHours;
        r.OwnerUserKey = dto.OwnerUserKey?.Trim();
        r.IsReviewRequired = dto.IsReviewRequired;
        r.IsActive = dto.IsActive;
        r.UpdatedAtUtc = DateTime.UtcNow;

        AddAudit(isNew ? "ROLE.CREATE" : "ROLE.UPDATE", actor, code, $"[{r.RiskLevel}] {r.Name} (Parent: {parent ?? "none"})", true);
        await db.SaveChangesAsync();
        return r;
    }

    public async Task<object> ListPermissionsPagedAsync(string? q = null, string? module = null, string? dataClass = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.Permissions.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(module))
        {
            var m = module.Trim();
            query = query.Where(x => x.Module == m);
        }
        if (!string.IsNullOrWhiteSpace(dataClass))
        {
            var dc = dataClass.Trim().ToUpperInvariant();
            query = query.Where(x => x.DataClassification == dc);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.Code.ToLower().Contains(term) || x.Name.ToLower().Contains(term) || (x.Module != null && x.Module.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var items = await query.OrderBy(x => x.Module).ThenBy(x => x.Code).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new
            {
                x.Id,
                x.Code,
                x.Name,
                x.Description,
                x.AppCode,
                x.Module,
                x.ResourceType,
                x.ActionVerb,
                x.DataClassification,
                x.RiskScore,
                x.RequiresScope,
                x.IsActive,
                rolesCount = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.PermissionCode == x.Code)
            }).ToListAsync();

        var modules = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org && x.Module != null)
            .Select(x => x.Module!).Distinct().OrderBy(m => m).ToListAsync();

        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), modules, items };
    }

    public async Task<object> UpsertPermissionAsync(PermissionUpsertDto dto, string? actor = null)
    {
        var code = dto.Code.Trim().ToUpperInvariant();
        var p = await db.Permissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = p is null;
        if (p is null)
        {
            p = new Permission { OrgId = Org, Code = code };
            db.Permissions.Add(p);
        }
        p.Name = string.IsNullOrWhiteSpace(dto.Name) ? code : dto.Name.Trim();
        p.Description = dto.Description?.Trim();
        p.AppCode = string.IsNullOrWhiteSpace(dto.AppCode) ? "VINACORE-ERP" : dto.AppCode.Trim().ToUpperInvariant();
        p.Module = string.IsNullOrWhiteSpace(dto.Module) ? "General" : dto.Module.Trim();
        p.ResourceType = string.IsNullOrWhiteSpace(dto.ResourceType) ? "GENERAL" : dto.ResourceType.Trim().ToUpperInvariant();
        p.ActionVerb = string.IsNullOrWhiteSpace(dto.ActionVerb) ? "VIEW" : dto.ActionVerb.Trim().ToUpperInvariant();
        p.DataClassification = string.IsNullOrWhiteSpace(dto.DataClassification) ? "INTERNAL" : dto.DataClassification.Trim().ToUpperInvariant();
        p.RiskScore = Math.Clamp(dto.RiskScore, 1, 100);
        p.RequiresScope = dto.RequiresScope;
        p.IsActive = dto.IsActive;

        AddAudit(isNew ? "PERMISSION.CREATE" : "PERMISSION.UPDATE", actor, code, $"[{p.Module}] {p.Name} ({p.DataClassification}, Risk={p.RiskScore})", true);
        await db.SaveChangesAsync();
        return p;
    }

    public async Task<object> ListScopesAsync(string? q = null, string? unitType = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);
        var query = db.OrgScopeUnits.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(unitType))
        {
            var ut = unitType.Trim().ToUpperInvariant();
            query = query.Where(x => x.UnitType == ut);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.UnitCode.ToLower().Contains(term) || x.UnitName.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(x => x.MaterializedPath).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertScopeAsync(ScopeUnitUpsertDto dto, string? actor = null)
    {
        var code = dto.UnitCode.Trim().ToUpperInvariant();
        var parentCode = string.IsNullOrWhiteSpace(dto.ParentUnitCode) ? null : dto.ParentUnitCode.Trim().ToUpperInvariant();
        string path = $"/{code}/";
        if (!string.IsNullOrWhiteSpace(parentCode))
        {
            var parent = await db.OrgScopeUnits.FirstOrDefaultAsync(x => x.OrgId == Org && x.UnitCode == parentCode);
            path = parent != null ? $"{parent.MaterializedPath.TrimEnd('/')}/{code}/" : $"/{parentCode}/{code}/";
        }
        var u = await db.OrgScopeUnits.FirstOrDefaultAsync(x => x.OrgId == Org && x.UnitCode == code);
        var isNew = u is null;
        if (u is not null && u.MaterializedPath.Length > 0 && u.MaterializedPath != path)
        {
            if (path.StartsWith(u.MaterializedPath, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Đơn vị cha không được là chính đơn vị này hoặc đơn vị nằm bên trong nó.");
            var oldPath = u.MaterializedPath;
            foreach (var child in await db.OrgScopeUnits.Where(x => x.OrgId == Org && x.UnitCode != code && x.MaterializedPath.StartsWith(oldPath)).ToListAsync())
                child.MaterializedPath = path + child.MaterializedPath[oldPath.Length..];
        }
        else if (parentCode == code)
            throw new InvalidOperationException("Đơn vị cha không được là chính đơn vị này.");
        if (u is null)
        {
            u = new OrgScopeUnit { OrgId = Org, UnitCode = code, CreatedAtUtc = DateTime.UtcNow };
            db.OrgScopeUnits.Add(u);
        }
        u.UnitName = string.IsNullOrWhiteSpace(dto.UnitName) ? throw new ArgumentException("Cần tên đơn vị.") : dto.UnitName.Trim();
        u.UnitType = (string.IsNullOrWhiteSpace(dto.UnitType) ? "BRANCH" : dto.UnitType).Trim().ToUpperInvariant();
        u.ParentUnitCode = parentCode;
        u.MaterializedPath = path;
        u.CostCenterCode = dto.CostCenterCode?.Trim();
        u.ManagerUserKey = dto.ManagerUserKey?.Trim();
        u.IsActive = dto.IsActive;

        AddAudit(isNew ? "SCOPE.CREATE" : "SCOPE.UPDATE", actor, code, $"{u.UnitName} ({u.MaterializedPath})", true);
        await db.SaveChangesAsync();
        return u;
    }

    public async Task<object?> DeleteScopeAsync(string unitCode, string? actor = null)
    {
        var code = unitCode.Trim().ToUpperInvariant();
        var u = await db.OrgScopeUnits.FirstOrDefaultAsync(x => x.OrgId == Org && x.UnitCode == code);
        if (u is null) return null;
        if (await db.OrgScopeUnits.AnyAsync(x => x.OrgId == Org && x.ParentUnitCode == code))
            throw new InvalidOperationException("Đơn vị này còn đơn vị con, hãy chuyển đơn vị con trước khi xóa.");
        if (await db.UserRoles.AnyAsync(x => x.OrgId == Org && x.ScopeUnitCode == code && x.Status == "ACTIVE"))
            throw new InvalidOperationException("Đơn vị này đang giới hạn phạm vi của người được gán vai trò, hãy đổi phạm vi trước khi xóa.");
        db.OrgScopeUnits.Remove(u);
        AddAudit("SCOPE.DELETE", actor, code, $"Xóa đơn vị phạm vi {u.UnitName}", true);
        await db.SaveChangesAsync();
        return new { deleted = code };
    }

    public async Task<object> ListDirectoryUsersAsync(string? q = null, string? status = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.IdentityUsers.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.UserKey.ToLower().Contains(term) || x.FullName.ToLower().Contains(term) || x.EmployeeCode.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var pageItems = await query.AsNoTracking().OrderBy(x => x.UserKey).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        var userKeys = pageItems.Select(x => x.UserKey).ToList();
        var urRows = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && userKeys.Contains(x.UserKey) && x.Status == "ACTIVE").ToListAsync();
        var items = pageItems.Select(u => new
        {
            u.Id,
            u.UserKey,
            u.EmployeeCode,
            u.FullName,
            u.JobTitle,
            u.DepartmentUnitCode,
            u.ManagerUserKey,
            u.EmploymentType,
            u.ClearanceLevel,
            u.MfaEnabled,
            u.Status,
            u.LastLoginUtc,
            u.LastReviewedUtc,
            roles = urRows.Where(r => string.Equals(r.UserKey, u.UserKey, StringComparison.OrdinalIgnoreCase)).Select(r => r.RoleCode).OrderBy(c => c).ToList()
        }).ToList();

        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertDirectoryUserAsync(IdentityUserUpsertDto dto, string? actor = null)
    {
        var uk = dto.UserKey.Trim();
        var u = await db.IdentityUsers.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == uk);
        var isNew = u is null;
        if (u is null)
        {
            u = new IdentityUser { OrgId = Org, UserKey = uk };
            db.IdentityUsers.Add(u);
        }
        if (!string.IsNullOrWhiteSpace(dto.EmployeeCode)) u.EmployeeCode = dto.EmployeeCode.Trim();
        u.FullName = string.IsNullOrWhiteSpace(dto.FullName) ? uk : dto.FullName.Trim();
        u.JobTitle = dto.JobTitle?.Trim() ?? "Nhân viên";
        u.DepartmentUnitCode = dto.DepartmentUnitCode?.Trim();
        u.ManagerUserKey = dto.ManagerUserKey?.Trim();
        u.EmploymentType = string.IsNullOrWhiteSpace(dto.EmploymentType) ? "FULLTIME" : dto.EmploymentType.Trim().ToUpperInvariant();
        u.ClearanceLevel = Math.Clamp(dto.ClearanceLevel, 1, 4);
        u.MfaEnabled = dto.MfaEnabled;
        u.Status = string.IsNullOrWhiteSpace(dto.Status) ? "ACTIVE" : dto.Status.Trim().ToUpperInvariant();

        // JML Leaver automation: if user is OFFBOARDED or SUSPENDED, revoke active assignments immediately
        if (u.Status is "OFFBOARDED" or "SUSPENDED")
        {
            var activeAssigns = await db.UserRoles.Where(x => x.OrgId == Org && x.UserKey == uk && x.Status == "ACTIVE").ToListAsync();
            foreach (var a in activeAssigns)
            {
                a.Status = "REVOKED";
                a.RevokedAtUtc = DateTime.UtcNow;
                a.RevokedBy = actor ?? "jml-offboard";
            }
            if (activeAssigns.Count > 0)
                AddAudit("JML.LEAVER_REVOKE", actor, uk, $"Tự động thu hồi {activeAssigns.Count} vai trò do trạng thái {u.Status}", false);
        }

        AddAudit(isNew ? "USER.CREATE" : "USER.UPDATE", actor, uk, $"{u.FullName} ({u.Status}, {u.EmploymentType})", true);
        await db.SaveChangesAsync();
        return u;
    }

    public async Task<object?> DeleteDirectoryUserAsync(string userKey, string? actor = null)
    {
        var uk = userKey.Trim();
        var u = await db.IdentityUsers.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == uk);
        if (u is null) return null;
        var assigns = await db.UserRoles.Where(x => x.OrgId == Org && x.UserKey == uk).ToListAsync();
        db.UserRoles.RemoveRange(assigns);
        db.IdentityUsers.Remove(u);
        AddAudit("USER.DELETE", actor, uk, $"Xóa nhân sự {u.FullName} và {assigns.Count} gán quyền", true);
        await db.SaveChangesAsync();
        return new { deleted = uk };
    }

    public async Task<object> ListAssignmentsPagedAsync(string? q = null, string? roleCode = null, string? status = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(roleCode))
        {
            var rc = roleCode.Trim().ToUpperInvariant();
            query = query.Where(x => x.RoleCode == rc);
        }
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.UserKey.ToLower().Contains(term) || x.RoleCode.ToLower().Contains(term) || (x.ScopeUnitCode != null && x.ScopeUnitCode.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(x => x.UserKey).ThenBy(x => x.RoleCode).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    private static string NeedCode(string? code, string message) =>
        string.IsNullOrWhiteSpace(code) ? throw new ArgumentException(message) : code.Trim().ToUpperInvariant();

    private async Task EnsureUserCanHoldRolesAsync(string userKey)
    {
        if (await db.IdentityUsers.AnyAsync(x => x.OrgId == Org && x.UserKey == userKey && (x.Status == "OFFBOARDED" || x.Status == "SUSPENDED")))
            throw new InvalidOperationException($"Tài khoản {userKey} đã nghỉ việc hoặc đang tạm khóa, không thể cấp quyền.");
    }

    public async Task<object?> AssignWithScopeAsync(string userKey, AssignDto dto, string? actor = null)
    {
        userKey = userKey.Trim();
        var roleCode = NeedCode(dto.RoleCode, "Cần mã vai trò.");
        if (dto.DurationHours is <= 0) throw new ArgumentException("Thời hạn phải lớn hơn 0 giờ.");
        await EnsureUserCanHoldRolesAsync(userKey);
        if (string.IsNullOrWhiteSpace(userKey)) return null;
        if (!await db.Roles.AnyAsync(x => x.OrgId == Org && x.Code == roleCode)) return null;

        var existing = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == userKey && x.RoleCode == roleCode);
        var now = DateTime.UtcNow;
        if (existing is null)
        {
            existing = new UserRole
            {
                OrgId = Org,
                UserKey = userKey,
                RoleCode = roleCode,
                ScopeUnitCode = string.IsNullOrWhiteSpace(dto.ScopeUnitCode) ? null : dto.ScopeUnitCode.Trim().ToUpperInvariant(),
                AssignmentSource = "DIRECT_ADMIN",
                ValidFromUtc = now,
                ValidToUtc = dto.DurationHours.HasValue ? now.AddHours(dto.DurationHours.Value) : null,
                Status = "ACTIVE",
                GrantedBy = actor ?? "admin",
                GrantReason = dto.Reason ?? "Cấp quyền trực tiếp",
                CreatedAtUtc = now
            };
            db.UserRoles.Add(existing);
        }
        else
        {
            existing.Status = "ACTIVE";
            existing.AssignmentSource = "DIRECT_ADMIN";
            existing.SourceRequestId = null;
            existing.ScopeUnitCode = string.IsNullOrWhiteSpace(dto.ScopeUnitCode) ? existing.ScopeUnitCode : dto.ScopeUnitCode.Trim().ToUpperInvariant();
            existing.ValidFromUtc = now;
            existing.ValidToUtc = dto.DurationHours.HasValue ? now.AddHours(dto.DurationHours.Value) : null;
            existing.GrantedBy = actor ?? "admin";
            existing.GrantReason = dto.Reason ?? existing.GrantReason;
            existing.RevokedAtUtc = null;
            existing.RevokedBy = null;
        }

        if (!await db.IdentityUsers.AnyAsync(x => x.OrgId == Org && x.UserKey == userKey))
        {
            db.IdentityUsers.Add(new IdentityUser
            {
                OrgId = Org,
                UserKey = userKey,
                FullName = userKey,
                JobTitle = "Nhân sự hệ thống",
                Status = "ACTIVE",
                LastLoginUtc = now
            });
        }

        AddAudit("ASSIGN", actor, $"{userKey} → {roleCode}", $"Scope={existing.ScopeUnitCode ?? "ALL"} {(dto.DurationHours.HasValue ? $"JIT {dto.DurationHours}h" : "Permanent")}", true);
        await db.SaveChangesAsync();
        PublishRealtime("assignment.changed", new { userKey, roleCode, assigned = true });

        var sodConflicts = await CheckUserSodConflictsInternalAsync(userKey);
        return new { userKey, roleCode, scopeUnitCode = existing.ScopeUnitCode, validToUtc = existing.ValidToUtc, assigned = true, sodConflicts };
    }

    public async Task<object> ListAuditLogsPagedAsync(string? action = null, string? q = null, string? result = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.AuditLogs.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(action))
        {
            var act = action.Trim().ToUpperInvariant();
            query = query.Where(x => x.Action == act);
        }
        if (!string.IsNullOrWhiteSpace(result))
        {
            var res = result.Trim().ToUpperInvariant();
            if (res == "ALLOW") query = query.Where(x => x.Allowed == true);
            else if (res == "DENY") query = query.Where(x => x.Allowed == false);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.Target.ToLower().Contains(term) || x.Actor.ToLower().Contains(term) || (x.Detail != null && x.Detail.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var items = await query.OrderByDescending(x => x.Id).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new { x.Id, x.Action, x.Actor, x.Target, x.Detail, x.Allowed, x.AppCode, x.PrevHash, x.EntryHash, x.CreatedAt })
            .ToListAsync();

        var actions = await db.AuditLogs.AsNoTracking().Where(x => x.OrgId == Org).Select(x => x.Action).Distinct().OrderBy(a => a).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), actions, items };
    }

    public async Task<object> VerifyAuditChainAsync()
    {
        var logs = await db.AuditLogs.AsNoTracking().Where(x => x.OrgId == Org).OrderBy(x => x.Id).ToListAsync();
        long? brokenAtId = null;
        int checkedWithHash = 0;
        string? expectedPrev = null;

        foreach (var l in logs)
        {
            if (string.IsNullOrWhiteSpace(l.EntryHash)) continue;
            checkedWithHash++;
            if (checkedWithHash > 1 && !string.Equals(l.PrevHash, expectedPrev, StringComparison.OrdinalIgnoreCase))
            {
                brokenAtId = l.Id;
                break;
            }
            var createdUtc = l.CreatedAt.Kind == DateTimeKind.Local
                ? l.CreatedAt.ToUniversalTime()
                : DateTime.SpecifyKind(l.CreatedAt, DateTimeKind.Utc);
            var recomputed = SecurityUtil.ComputeAuditEntryHash(l.PrevHash, l.OrgId, l.Action, l.Actor, l.Target, l.Detail, l.Allowed, createdUtc);
            if (!string.Equals(recomputed, l.EntryHash, StringComparison.OrdinalIgnoreCase))
            {
                brokenAtId = l.Id;
                break;
            }
            expectedPrev = l.EntryHash;
        }

        return new
        {
            valid = brokenAtId is null,
            totalLogs = logs.Count,
            hashedLogs = checkedWithHash,
            brokenAtId,
            status = brokenAtId is null ? "VALID" : $"TAMPER_DETECTED_AT_ID_{brokenAtId}"
        };
    }

    // ===== Interactive Policy Evaluator (RBAC + Hierarchy + JIT + Scope + ABAC + SoD) =====

    public async Task<object> EvaluatePolicyAsync(PolicyCheckRequest req, string? actor = null, bool writeAudit = true)
    {
        var userKey = (req.UserKey ?? "").Trim();
        var permCode = (req.PermissionCode ?? "").Trim().ToUpperInvariant();
        var simRole = string.IsNullOrWhiteSpace(req.SimulatedRoleCode) ? null : req.SimulatedRoleCode.Trim().ToUpperInvariant();
        var effectiveWriteAudit = writeAudit && !req.DryRun;
        var steps = new List<object>();
        var matchedAbac = new List<object>();

        var org = await db.Orgs.FirstOrDefaultAsync(o => o.Id == Org);
        var identity = await db.IdentityUsers.FirstOrDefaultAsync(u => u.OrgId == Org && u.UserKey == userKey);
        var perm = await db.Permissions.FirstOrDefaultAsync(p => p.OrgId == Org && p.Code == permCode);

        // Layer 1: Org & Subject Status
        if (org != null && !string.Equals(org.Status, "ACTIVE", StringComparison.OrdinalIgnoreCase))
        {
            steps.Add(new { layer = "1. Tenant & Subject", passed = false, detail = $"Tổ chức đang ở trạng thái {org.Status}" });
            return await FinalizeDecisionAsync(userKey, permCode, false, Array.Empty<string>(), Array.Empty<string>(), "TENANT_INACTIVE", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
        }
        if (identity != null && identity.Status is "OFFBOARDED" or "SUSPENDED")
        {
            steps.Add(new { layer = "1. Tenant & Subject", passed = false, detail = $"Tài khoản {userKey} đang ở trạng thái {identity.Status}" });
            return await FinalizeDecisionAsync(userKey, permCode, false, Array.Empty<string>(), Array.Empty<string>(), "SUBJECT_INACTIVE", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
        }
        steps.Add(new { layer = "1. Tenant & Subject", passed = true, detail = $"Chủ thể hợp lệ ({identity?.EmploymentType ?? "FULLTIME"}, MFA={(req.MfaVerified ?? identity?.MfaEnabled ?? true)})" });

        // Layer 2: Explicit DENY ABAC Policies
        var abacRules = await db.AbacPolicyRules.AsNoTracking().Where(a => a.OrgId == Org && a.IsActive).OrderBy(a => a.Priority).ToListAsync();
        var empType = identity?.EmploymentType ?? "FULLTIME";
        foreach (var rule in abacRules.Where(r => r.Effect == "DENY" && PatternMatches(r.TargetPermissionPattern, permCode)))
        {
            if (!string.IsNullOrWhiteSpace(rule.RestrictedEmploymentTypes))
            {
                var blockedTypes = rule.RestrictedEmploymentTypes.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                if (blockedTypes.Contains(empType, StringComparer.OrdinalIgnoreCase))
                {
                    matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "DENIED" });
                    steps.Add(new { layer = "2. Explicit DENY", passed = false, detail = $"Khớp quy tắc phủ quyết [{rule.PolicyCode}]: {rule.PolicyName}" });
                    return await FinalizeDecisionAsync(userKey, permCode, false, Array.Empty<string>(), Array.Empty<string>(), $"EXPLICIT_DENY:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
                }
            }
        }
        steps.Add(new { layer = "2. Explicit DENY", passed = true, detail = "Không vi phạm chính sách DENY tuyệt đối" });

        // Layer 3: Active Roles + Hierarchy + JIT + Optional What-If Role
        var activeAssignments = await GetActiveUserRolesAsync(userKey);
        var directRoles = activeAssignments.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToList();
        if (!string.IsNullOrWhiteSpace(simRole) && !directRoles.Contains(simRole, StringComparer.OrdinalIgnoreCase))
        {
            directRoles.Add(simRole);
        }
        var effectiveRoles = directRoles.Count == 0 ? new List<string>() : await ExpandRoleHierarchyAsync(directRoles);
        var grantingRoleCodes = effectiveRoles.Count == 0
            ? new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            : (await db.RolePermissions.AsNoTracking()
                .Where(x => x.OrgId == Org && effectiveRoles.Contains(x.RoleCode) && x.PermissionCode == permCode)
                .Select(x => x.RoleCode)
                .ToListAsync()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var hasRbacGrant = grantingRoleCodes.Count > 0;

        if (!hasRbacGrant)
        {
            steps.Add(new { layer = "3. RBAC & Hierarchy + JIT", passed = false, detail = $"Mô hình Zero-Trust ALLOW: các vai trò [{string.Join(", ", effectiveRoles)}] chưa được cấp {permCode}" });
            return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, "RBAC_NOT_GRANTED", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
        }
        steps.Add(new { layer = "3. RBAC & Hierarchy + JIT", passed = true, detail = simRole != null ? $"Khớp quyền qua vai trò [{string.Join(", ", effectiveRoles)}] (What-If: +{simRole})" : $"Khớp quyền qua vai trò [{string.Join(", ", effectiveRoles)}]" });

        // Layer 4: OrgScope check
        if (perm?.RequiresScope == true)
        {
            if (string.IsNullOrWhiteSpace(req.ResourceScope))
            {
                steps.Add(new { layer = "4. OrgScope Data Boundary", passed = false, detail = $"Quyền {permCode} yêu cầu phạm vi dữ liệu (ResourceScope) nhưng chưa được cung cấp" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, "OUT_OF_SCOPE", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }

            var reqScope = req.ResourceScope.Trim().ToUpperInvariant();
            var units = await db.OrgScopeUnits.AsNoTracking().Where(u => u.OrgId == Org).ToDictionaryAsync(u => u.UnitCode, u => u.MaterializedPath, StringComparer.OrdinalIgnoreCase);
            var targetPath = units.TryGetValue(reqScope, out var tp) ? tp : $"/{reqScope}/";
            var roleParentMap = (await db.Roles.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync())
                .ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);

            static bool RoleHierarchyGrants(string roleCode, IReadOnlyDictionary<string, string?> parentMap, IReadOnlySet<string> granting)
            {
                var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var cur = roleCode.Trim().ToUpperInvariant();
                while (!string.IsNullOrWhiteSpace(cur) && visited.Add(cur) && visited.Count <= 25)
                {
                    if (granting.Contains(cur)) return true;
                    cur = parentMap.TryGetValue(cur, out var p) && !string.IsNullOrWhiteSpace(p) ? p.Trim().ToUpperInvariant() : null;
                }
                return false;
            }

            var grantingAssignments = activeAssignments
                .Where(a => RoleHierarchyGrants(a.RoleCode, roleParentMap, grantingRoleCodes))
                .ToList();

            var simRoleGrants = simRole != null
                && !activeAssignments.Any(a => string.Equals(a.RoleCode, simRole, StringComparison.OrdinalIgnoreCase))
                && RoleHierarchyGrants(simRole, roleParentMap, grantingRoleCodes);

            var scopeMatched = grantingAssignments.Any(a =>
            {
                if (string.IsNullOrWhiteSpace(a.ScopeUnitCode) || string.Equals(a.ScopeUnitCode, "COMP_VN", StringComparison.OrdinalIgnoreCase)) return true;
                if (string.Equals(a.ScopeUnitCode, reqScope, StringComparison.OrdinalIgnoreCase)) return true;
                return units.TryGetValue(a.ScopeUnitCode, out var ap) && targetPath.StartsWith(ap, StringComparison.OrdinalIgnoreCase);
            }) || simRoleGrants;
            if (!scopeMatched)
            {
                steps.Add(new { layer = "4. OrgScope Data Boundary", passed = false, detail = $"Phạm vi tài nguyên '{reqScope}' nằm ngoài đơn vị được gán cho vai trò cấp {permCode}" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, "OUT_OF_SCOPE", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            steps.Add(new { layer = "4. OrgScope Data Boundary", passed = true, detail = $"Đạt phạm vi dữ liệu {reqScope}" });
        }
        else
        {
            steps.Add(new { layer = "4. OrgScope Data Boundary", passed = true, detail = "Không giới hạn phạm vi đơn vị bổ sung" });
        }

        // Layer 5: ABAC Context Evaluation (Amount, Hours VN, MFA, Anti-Self-Approval, IP)
        var hourVn = req.HourVn ?? ((DateTime.UtcNow.Hour + 7) % 24);
        var mfaOk = req.MfaVerified ?? identity?.MfaEnabled ?? true;
        foreach (var rule in abacRules.Where(r => r.Effect == "ALLOW" && PatternMatches(r.TargetPermissionPattern, permCode)))
        {
            if (rule.DenySelfApproval && !string.IsNullOrWhiteSpace(req.ResourceOwner) &&
                string.Equals(req.ResourceOwner.Trim(), userKey, StringComparison.OrdinalIgnoreCase))
            {
                matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "FAILED_SELF_APPROVE" });
                steps.Add(new { layer = "5. ABAC Context", passed = false, detail = $"Vi phạm [{rule.PolicyCode}]: Chống tự phê duyệt giao dịch do chính mình khởi tạo" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, $"ABAC_SELF_APPROVE:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            if (rule.RequireMfa && !mfaOk)
            {
                matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "FAILED_MFA" });
                steps.Add(new { layer = "5. ABAC Context", passed = false, detail = $"Vi phạm [{rule.PolicyCode}]: Yêu cầu xác thực MFA" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, $"ABAC_MFA_REQUIRED:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            if (rule.AllowedStartHourVn.HasValue && rule.AllowedEndHourVn.HasValue &&
                (rule.AllowedStartHourVn <= rule.AllowedEndHourVn
                    ? hourVn < rule.AllowedStartHourVn || hourVn > rule.AllowedEndHourVn
                    : hourVn < rule.AllowedStartHourVn && hourVn > rule.AllowedEndHourVn))
            {
                matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "FAILED_OFF_HOURS" });
                steps.Add(new { layer = "5. ABAC Context", passed = false, detail = $"Vi phạm [{rule.PolicyCode}]: Giờ VN {hourVn}h ngoài khung {rule.AllowedStartHourVn}h-{rule.AllowedEndHourVn}h" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, $"ABAC_OFF_HOURS:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            if (rule.MaxAmountVnd.HasValue && req.AmountVnd.HasValue && req.AmountVnd.Value > rule.MaxAmountVnd.Value)
            {
                matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "FAILED_AMOUNT_LIMIT" });
                steps.Add(new { layer = "5. ABAC Context", passed = false, detail = $"Vi phạm [{rule.PolicyCode}]: Số tiền {req.AmountVnd.Value:N0} vượt hạn mức {rule.MaxAmountVnd.Value:N0} VNĐ" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, $"ABAC_AMOUNT_LIMIT:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            if (!string.IsNullOrWhiteSpace(rule.AllowedIpPrefix) && !string.IsNullOrWhiteSpace(req.IpAddress) &&
                !req.IpAddress.Trim().StartsWith(rule.AllowedIpPrefix.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "FAILED_IP" });
                steps.Add(new { layer = "5. ABAC Context", passed = false, detail = $"Vi phạm [{rule.PolicyCode}]: IP {req.IpAddress} ngoài dải tin cậy {rule.AllowedIpPrefix}" });
                return await FinalizeDecisionAsync(userKey, permCode, false, directRoles, effectiveRoles, $"ABAC_IP_RESTRICTED:{rule.PolicyCode}", steps, actor, effectiveWriteAudit, null, simRole, matchedAbac, req.DryRun);
            }
            matchedAbac.Add(new { rule.PolicyCode, rule.PolicyName, rule.Effect, outcome = "PASSED" });
        }
        steps.Add(new { layer = "5. ABAC Context", passed = true, detail = $"Đạt toàn bộ điều kiện ngữ cảnh ABAC ({matchedAbac.Count} quy tắc khớp)" });

        return await FinalizeDecisionAsync(userKey, permCode, true, directRoles, effectiveRoles, "ALLOW", steps, actor, effectiveWriteAudit, perm, simRole, matchedAbac, req.DryRun);
    }

    private async Task<object> FinalizeDecisionAsync(
        string userKey,
        string permCode,
        bool allowed,
        IEnumerable<string> directRoles,
        IEnumerable<string> effectiveRoles,
        string reasonCode,
        List<object> steps,
        string? actor,
        bool writeAudit,
        Permission? perm = null,
        string? simulatedRoleCode = null,
        List<object>? matchedAbacRules = null,
        bool dryRun = false)
    {
        var roleArray = directRoles.ToArray();
        var effArray = effectiveRoles.ToArray();
        var sodWarnings = await CheckUserSodConflictsInternalAsync(userKey, simulatedRoleCode);
        var obligations = perm?.DataClassification is "SENSITIVE_PII" or "BASIC_PII"
            ? new[] { "MASK_PII_FIELDS", "LOG_ACCESS_REASON" }
            : Array.Empty<string>();

        if (writeAudit)
        {
            var detail = allowed
                ? $"ALLOW qua vai trò [{string.Join(", ", effArray)}]"
                : $"DENY ({reasonCode})";
            AddAudit("CHECK", actor, $"{userKey} :: {permCode}", detail, allowed);
            await db.SaveChangesAsync();
        }

        return new
        {
            traceId = "trc_" + Guid.NewGuid().ToString("N")[..12],
            evaluatedAtUtc = DateTime.UtcNow,
            dryRun,
            simulatedRoleCode,
            userKey,
            permission = permCode,
            allowed,
            decision = allowed ? "ALLOW" : "DENY",
            decisionVi = allowed ? "Cho phép thực thi" : "Từ chối truy cập",
            reasonCode,
            reasonVi = ReasonCodeToVi(reasonCode),
            roles = roleArray,
            effectiveRoles = effArray,
            obligations,
            obligationsVi = obligations.Select(o => o switch
            {
                "MASK_PII_FIELDS" => "Che mờ dữ liệu nhạy cảm (PII)",
                "LOG_ACCESS_REASON" => "Ghi nhận lý do truy cập vào nhật ký kiểm toán",
                _ => o
            }).ToArray(),
            matchedAbacRules = (matchedAbacRules ?? new List<object>()),
            sodWarnings,
            steps
        };
    }

    private static bool PatternMatches(string pattern, string target)
    {
        if (string.IsNullOrWhiteSpace(pattern) || pattern == "*") return true;
        var p = pattern.Trim().ToUpperInvariant();
        var t = target.Trim().ToUpperInvariant();
        if (p.EndsWith('*')) return t.StartsWith(p[..^1], StringComparison.OrdinalIgnoreCase);
        if (p.StartsWith('*')) return t.EndsWith(p[1..], StringComparison.OrdinalIgnoreCase);
        return string.Equals(p, t, StringComparison.OrdinalIgnoreCase);
    }

    public async Task<object> ListAbacPoliciesAsync(string? q = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);
        var query = db.AbacPolicyRules.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.PolicyCode.ToLower().Contains(term) || x.PolicyName.ToLower().Contains(term) || x.TargetPermissionPattern.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(x => x.Priority).ThenBy(x => x.PolicyCode).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertAbacPolicyAsync(AbacPolicyUpsertDto dto, string? actor = null)
    {
        var code = dto.PolicyCode.Trim().ToUpperInvariant();
        var r = await db.AbacPolicyRules.FirstOrDefaultAsync(x => x.OrgId == Org && x.PolicyCode == code);
        var isNew = r is null;
        if (r is null)
        {
            r = new AbacPolicyRule { OrgId = Org, PolicyCode = code };
            db.AbacPolicyRules.Add(r);
        }
        if (string.IsNullOrWhiteSpace(dto.PolicyName)) throw new ArgumentException("Cần tên chính sách.");
        if (string.Equals(dto.Effect, "DENY", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(dto.RestrictedEmploymentTypes))
            throw new ArgumentException("Chính sách từ chối cần ít nhất một loại nhân sự bị chặn, nếu không sẽ không chặn ai.");
        r.PolicyName = dto.PolicyName.Trim();
        r.Description = dto.Description?.Trim();
        r.TargetPermissionPattern = string.IsNullOrWhiteSpace(dto.TargetPermissionPattern) ? "*" : dto.TargetPermissionPattern.Trim().ToUpperInvariant();
        r.Effect = string.Equals(dto.Effect, "DENY", StringComparison.OrdinalIgnoreCase) ? "DENY" : "ALLOW";
        r.Priority = dto.Priority;
        r.MaxAmountVnd = dto.MaxAmountVnd;
        r.AllowedStartHourVn = dto.AllowedStartHourVn;
        r.AllowedEndHourVn = dto.AllowedEndHourVn;
        r.RequireMfa = dto.RequireMfa;
        r.DenySelfApproval = dto.DenySelfApproval;
        r.AllowedIpPrefix = dto.AllowedIpPrefix?.Trim();
        r.RestrictedEmploymentTypes = dto.RestrictedEmploymentTypes?.Trim();
        r.IsActive = dto.IsActive;
        r.UpdatedAtUtc = DateTime.UtcNow;

        AddAudit(isNew ? "ABAC.CREATE" : "ABAC.UPDATE", actor, code, $"[{r.Effect}] {r.PolicyName} -> {r.TargetPermissionPattern}", true);
        await db.SaveChangesAsync();
        return r;
    }

    public async Task<object?> DeleteAbacPolicyAsync(string policyCode, string? actor = null)
    {
        var code = policyCode.Trim().ToUpperInvariant();
        var r = await db.AbacPolicyRules.FirstOrDefaultAsync(x => x.OrgId == Org && x.PolicyCode == code);
        if (r is null) return null;
        db.AbacPolicyRules.Remove(r);
        AddAudit("ABAC.DELETE", actor, code, $"Xóa chính sách ABAC {r.PolicyName}", true);
        await db.SaveChangesAsync();
        return new { deleted = code };
    }

    // ===== Segregation of Duties (SoD) Conflict Detector =====

    public async Task<object> ListSodRulesAsync(string? q = null, string? severity = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);
        var query = db.SodConflictRules.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(severity))
        {
            var sev = severity.Trim().ToUpperInvariant();
            query = query.Where(x => x.Severity == sev);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.RuleCode.ToLower().Contains(term) || x.RuleName.ToLower().Contains(term) || x.LeftCode.ToLower().Contains(term) || x.RightCode.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderBy(x => x.RuleCode).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertSodRuleAsync(SodRuleUpsertDto dto, string? actor = null)
    {
        var code = dto.RuleCode.Trim().ToUpperInvariant();
        var r = await db.SodConflictRules.FirstOrDefaultAsync(x => x.OrgId == Org && x.RuleCode == code);
        var isNew = r is null;
        if (r is null)
        {
            r = new SodConflictRule { OrgId = Org, RuleCode = code, CreatedAtUtc = DateTime.UtcNow };
            db.SodConflictRules.Add(r);
        }
        r.RuleName = string.IsNullOrWhiteSpace(dto.RuleName) ? throw new ArgumentException("Cần tên quy tắc.") : dto.RuleName.Trim();
        r.Description = dto.Description?.Trim();
        r.ConflictType = string.IsNullOrWhiteSpace(dto.ConflictType) ? "PERM_PAIR" : dto.ConflictType.Trim().ToUpperInvariant();
        r.LeftCode = NeedCode(dto.LeftCode, "Cần mã thứ nhất của cặp xung đột.");
        r.RightCode = NeedCode(dto.RightCode, "Cần mã thứ hai của cặp xung đột.");
        if (r.LeftCode == r.RightCode) throw new ArgumentException("Hai mã của cặp xung đột phải khác nhau.");
        r.Severity = string.IsNullOrWhiteSpace(dto.Severity) ? "CRITICAL" : dto.Severity.Trim().ToUpperInvariant();
        r.EnforcementMode = string.IsNullOrWhiteSpace(dto.EnforcementMode) ? "HARD_BLOCK" : dto.EnforcementMode.Trim().ToUpperInvariant();
        r.ComplianceRef = string.IsNullOrWhiteSpace(dto.ComplianceRef) ? "VAS / ISO27001" : dto.ComplianceRef.Trim();
        r.MitigationNote = dto.MitigationNote?.Trim();
        r.IsActive = dto.IsActive;

        AddAudit(isNew ? "SOD.CREATE" : "SOD.UPDATE", actor, code, $"{r.LeftCode} ⚔ {r.RightCode} ({r.Severity})", true);
        await db.SaveChangesAsync();
        return r;
    }

    public async Task<object?> DeleteSodRuleAsync(string ruleCode, string? actor = null)
    {
        var code = ruleCode.Trim().ToUpperInvariant();
        var r = await db.SodConflictRules.FirstOrDefaultAsync(x => x.OrgId == Org && x.RuleCode == code);
        if (r is null) return null;
        db.SodConflictRules.Remove(r);
        AddAudit("SOD.DELETE", actor, code, $"Xóa quy tắc SoD {r.RuleName}", true);
        await db.SaveChangesAsync();
        return new { deleted = code };
    }

    public sealed record SodViolationDto(
        string UserKey,
        string FullName,
        string RuleCode,
        string RuleName,
        string Severity,
        string EnforcementMode,
        string LeftCode,
        string RightCode,
        string[] UserRoles,
        string ComplianceRef,
        string? MitigationNote,
        string? LeftName = null,
        string? RightName = null,
        string? SeverityVi = null,
        string? EnforcementVi = null);

    private async Task<List<SodViolationDto>> CheckUserSodConflictsInternalAsync(string userKey, string? candidateRoleCode = null)
    {
        var active = await GetActiveUserRolesAsync(userKey);
        var directRoles = active.Select(x => x.RoleCode).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(candidateRoleCode)) directRoles.Add(candidateRoleCode.Trim().ToUpperInvariant());
        if (directRoles.Count == 0) return new List<SodViolationDto>();

        var effRoles = await ExpandRoleHierarchyAsync(directRoles);
        var rolePerms = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org && effRoles.Contains(x.RoleCode))
            .Select(x => x.PermissionCode).Distinct().ToListAsync();
        var permSet = rolePerms.ToHashSet(StringComparer.OrdinalIgnoreCase);

        var roleNames = await db.Roles.AsNoTracking().Where(r => r.OrgId == Org)
            .ToDictionaryAsync(r => r.Code, r => r.Name, StringComparer.OrdinalIgnoreCase);
        var permNames = await db.Permissions.AsNoTracking().Where(p => p.OrgId == Org)
            .ToDictionaryAsync(p => p.Code, p => p.Name, StringComparer.OrdinalIgnoreCase);

        var rules = await db.SodConflictRules.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync();
        var profile = await db.IdentityUsers.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == userKey);
        var results = new List<SodViolationDto>();

        foreach (var rule in rules)
        {
            bool violated = rule.ConflictType == "ROLE_PAIR"
                ? effRoles.Contains(rule.LeftCode, StringComparer.OrdinalIgnoreCase) && effRoles.Contains(rule.RightCode, StringComparer.OrdinalIgnoreCase)
                : permSet.Contains(rule.LeftCode) && permSet.Contains(rule.RightCode);
            if (violated)
            {
                var leftName = rule.ConflictType == "ROLE_PAIR"
                    ? (roleNames.TryGetValue(rule.LeftCode, out var lrn) ? lrn : rule.LeftCode)
                    : (permNames.TryGetValue(rule.LeftCode, out var lpn) ? lpn : rule.LeftCode);
                var rightName = rule.ConflictType == "ROLE_PAIR"
                    ? (roleNames.TryGetValue(rule.RightCode, out var rrn) ? rrn : rule.RightCode)
                    : (permNames.TryGetValue(rule.RightCode, out var rpn) ? rpn : rule.RightCode);
                results.Add(new SodViolationDto(
                    userKey,
                    profile?.FullName ?? userKey,
                    rule.RuleCode,
                    rule.RuleName,
                    rule.Severity,
                    rule.EnforcementMode,
                    rule.LeftCode,
                    rule.RightCode,
                    directRoles.OrderBy(r => r).ToArray(),
                    rule.ComplianceRef,
                    rule.MitigationNote,
                    leftName,
                    rightName,
                    SeverityToVi(rule.Severity),
                    EnforcementToVi(rule.EnforcementMode)));
            }
        }
        return results;
    }

    private async Task<List<SodViolationDto>> DetectOrgSodViolationsListAsync()
    {
        var now = DateTime.UtcNow;
        var activeAssignments = (await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").ToListAsync())
            .Where(x => (!x.ValidFromUtc.HasValue || x.ValidFromUtc.Value <= now) &&
                        (!x.ValidToUtc.HasValue || x.ValidToUtc.Value > now))
            .ToList();
        var roles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync();
        var roleParentMap = roles.ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var roleNames = roles.ToDictionary(r => r.Code, r => r.Name, StringComparer.OrdinalIgnoreCase);
        var permNames = await db.Permissions.AsNoTracking().Where(p => p.OrgId == Org)
            .ToDictionaryAsync(p => p.Code, p => p.Name, StringComparer.OrdinalIgnoreCase);
        var rolePerms = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var permsByRole = rolePerms.GroupBy(rp => rp.RoleCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Select(x => x.PermissionCode).ToHashSet(StringComparer.OrdinalIgnoreCase), StringComparer.OrdinalIgnoreCase);
        var rules = await db.SodConflictRules.AsNoTracking().Where(x => x.OrgId == Org && x.IsActive).ToListAsync();
        var profiles = await db.IdentityUsers.Where(x => x.OrgId == Org).ToDictionaryAsync(x => x.UserKey, StringComparer.OrdinalIgnoreCase);

        var violations = new List<SodViolationDto>();
        foreach (var g in activeAssignments.GroupBy(a => a.UserKey, StringComparer.OrdinalIgnoreCase))
        {
            var direct = g.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(x => x).ToArray();
            var effRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var q = new Queue<string>(direct);
            while (q.Count > 0)
            {
                var cur = q.Dequeue();
                if (!effRoles.Add(cur)) continue;
                if (roleParentMap.TryGetValue(cur, out var par) && !string.IsNullOrWhiteSpace(par) && effRoles.Count < 25)
                    q.Enqueue(par);
            }

            var effPerms = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var r in effRoles)
            {
                if (permsByRole.TryGetValue(r, out var ps))
                    foreach (var p in ps) effPerms.Add(p);
            }

            profiles.TryGetValue(g.Key, out var prof);
            foreach (var rule in rules)
            {
                bool hit = rule.ConflictType == "ROLE_PAIR"
                    ? effRoles.Contains(rule.LeftCode) && effRoles.Contains(rule.RightCode)
                    : effPerms.Contains(rule.LeftCode) && effPerms.Contains(rule.RightCode);
                if (hit)
                {
                    var leftName = rule.ConflictType == "ROLE_PAIR"
                        ? (roleNames.TryGetValue(rule.LeftCode, out var lrn) ? lrn : rule.LeftCode)
                        : (permNames.TryGetValue(rule.LeftCode, out var lpn) ? lpn : rule.LeftCode);
                    var rightName = rule.ConflictType == "ROLE_PAIR"
                        ? (roleNames.TryGetValue(rule.RightCode, out var rrn) ? rrn : rule.RightCode)
                        : (permNames.TryGetValue(rule.RightCode, out var rpn) ? rpn : rule.RightCode);
                    violations.Add(new SodViolationDto(
                        g.Key,
                        prof?.FullName ?? g.Key,
                        rule.RuleCode,
                        rule.RuleName,
                        rule.Severity,
                        rule.EnforcementMode,
                        rule.LeftCode,
                        rule.RightCode,
                        direct,
                        rule.ComplianceRef,
                        rule.MitigationNote,
                        leftName,
                        rightName,
                        SeverityToVi(rule.Severity),
                        EnforcementToVi(rule.EnforcementMode)));
                }
            }
        }
        return violations
            .OrderBy(v => v.Severity == "CRITICAL" ? 0 : v.Severity == "HIGH" ? 1 : 2)
            .ThenBy(v => v.UserKey)
            .ToList();
    }

    public async Task<object> ScanSodViolationsAsync()
    {
        var list = await DetectOrgSodViolationsListAsync();
        var criticalCount = list.Count(x => x.Severity == "CRITICAL");
        var highCount = list.Count(x => x.Severity == "HIGH");
        var mediumCount = list.Count(x => x.Severity == "MEDIUM");
        return new
        {
            totalViolations = list.Count,
            criticalCount,
            highCount,
            mediumCount,
            affectedUsers = list.Select(x => x.UserKey).Distinct(StringComparer.OrdinalIgnoreCase).Count(),
            items = list
        };
    }

    // ===== Access Request & Just-In-Time (JIT) Approval Workflow =====

    public async Task<object> ListAccessRequestsAsync(string? status = null, string? q = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        await ExpireJitRequestsAsync();

        var query = db.AccessRequests.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim();
            query = query.Where(x => x.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x => x.RequestNo.ToLower().Contains(term) || x.TargetUserKey.ToLower().Contains(term) || x.RoleCode.ToLower().Contains(term) || x.BusinessReason.ToLower().Contains(term));
        }

        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderByDescending(x => x.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> CreateAccessRequestAsync(AccessRequestCreateDto dto, string requester)
    {
        var targetUser = (dto.TargetUserKey ?? "").Trim();
        var roleCode = (dto.RoleCode ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(targetUser)) throw new ArgumentException("Cần TargetUserKey.");
        var role = await db.Roles.AsNoTracking().FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode)
            ?? throw new ArgumentException($"Vai trò '{roleCode}' không tồn tại.");
        if (role.MaxJitHours is > 0 && dto.DurationHours > role.MaxJitHours)
            throw new ArgumentException($"Vai trò {roleCode} chỉ được cấp tạm thời tối đa {role.MaxJitHours} giờ.");
        if (string.IsNullOrWhiteSpace(dto.BusinessReason))
            throw new ArgumentException("Cần nêu rõ lý do nghiệp vụ.");

        var conflicts = await CheckUserSodConflictsInternalAsync(targetUser, roleCode);
        var sodSummary = conflicts.Count == 0
            ? null
            : string.Join("; ", conflicts.Select(c => $"[{c.SeverityVi ?? SeverityToVi(c.Severity)}] {c.RuleName}: {c.LeftName ?? c.LeftCode} xung đột với {c.RightName ?? c.RightCode}"));
        var maxSev = conflicts.Any(c => c.Severity == "CRITICAL") ? "CRITICAL"
            : conflicts.Any(c => c.Severity == "HIGH") ? "HIGH"
            : conflicts.Count > 0 ? "MEDIUM" : null;

        var seq = await db.AccessRequests.AsNoTracking().CountAsync(x => x.OrgId == Org) + 1;
        var now = DateTime.UtcNow;
        var req = new AccessRequest
        {
            OrgId = Org,
            RequestNo = $"AR-{now:yyyyMM}-{seq:D4}",
            RequesterUserKey = string.IsNullOrWhiteSpace(requester) ? targetUser : requester.Trim(),
            TargetUserKey = targetUser,
            RoleCode = roleCode,
            ScopeUnitCode = string.IsNullOrWhiteSpace(dto.ScopeUnitCode) ? null : dto.ScopeUnitCode.Trim().ToUpperInvariant(),
            DurationHours = dto.DurationHours is > 0 ? dto.DurationHours : Math.Min(24, role.MaxJitHours is > 0 ? role.MaxJitHours.Value : 24),
            BusinessReason = dto.BusinessReason.Trim(),
            Status = "Requested",
            SodConflictSummary = sodSummary,
            SodSeverity = maxSev,
            CreatedAtUtc = now
        };
        db.AccessRequests.Add(req);
        AddAudit("JIT.REQUESTED", requester, $"{req.RequestNo} ({targetUser} → {roleCode})", $"{req.DurationHours}h JIT: {req.BusinessReason}", true);
        await db.SaveChangesAsync();
        PublishRealtime("access_request.changed", new { req.RequestNo, status = req.Status });
        return new { request = req, sodConflicts = conflicts };
    }

    public async Task<object> AdvanceAccessRequestAsync(long id, AccessRequestActionDto dto, string actor)
    {
        var req = await db.AccessRequests.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id)
            ?? throw new KeyNotFoundException("Không tìm thấy phiếu yêu cầu truy cập.");
        var action = (dto.Action ?? "").Trim().ToUpperInvariant();
        var now = DateTime.UtcNow;
        if (action is "MANAGER_APPROVE" or "SECURITY_APPROVE" or "PROVISION" && string.Equals(actor.Trim(), req.TargetUserKey, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Người nhận quyền không được tự duyệt phiếu của mình.");

        switch (action)
        {
            case "MANAGER_APPROVE":
                if (req.Status != "Requested")
                    throw new InvalidOperationException($"Chỉ có thể duyệt quản lý khi phiếu ở trạng thái Requested (hiện tại: {req.Status}).");
                req.Status = "ManagerApproved";
                req.ManagerApprovedBy = actor;
                req.ManagerApprovedAtUtc = now;
                AddAudit("JIT.MANAGER_APPROVED", actor, req.RequestNo, dto.Comment ?? "Quản lý trực tiếp đã phê duyệt", true);
                break;

            case "SECURITY_APPROVE":
                if (req.Status != "ManagerApproved")
                    throw new InvalidOperationException($"Chỉ có thể duyệt bảo mật khi phiếu ở trạng thái ManagerApproved (hiện tại: {req.Status}).");
                req.Status = "SecurityApproved";
                req.SecurityApprovedBy = actor;
                req.SecurityApprovedAtUtc = now;
                AddAudit("JIT.SECURITY_APPROVED", actor, req.RequestNo, dto.Comment ?? "Bộ phận An toàn thông tin đã phê duyệt", true);
                break;

            case "PROVISION":
                if (req.Status != "SecurityApproved")
                    throw new InvalidOperationException($"Chỉ có thể cấp phát JIT khi phiếu ở trạng thái SecurityApproved (hiện tại: {req.Status}).");

                var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == req.TargetUserKey && x.RoleCode == req.RoleCode);
                if (IsActivePermanentAssignment(ur, now))
                    throw new InvalidOperationException($"Người dùng {req.TargetUserKey} đã sở hữu vai trò {req.RoleCode} vĩnh viễn (nguồn: {ur!.AssignmentSource}); không thể ghi đè bằng cấp phát JIT tạm thời.");

                await EnsureUserCanHoldRolesAsync(req.TargetUserKey);
                if (!await db.Roles.AnyAsync(x => x.OrgId == Org && x.Code == req.RoleCode))
                    throw new InvalidOperationException($"Vai trò {req.RoleCode} đã bị xóa, không thể cấp.");

                req.Status = "Provisioned";
                req.ProvisionedAtUtc = now;
                req.ExpiresAtUtc = req.DurationHours.HasValue ? now.AddHours(req.DurationHours.Value) : now.AddHours(24);

                if (ur is null)
                {
                    ur = new UserRole
                    {
                        OrgId = Org,
                        UserKey = req.TargetUserKey,
                        RoleCode = req.RoleCode,
                        CreatedAtUtc = now
                    };
                    db.UserRoles.Add(ur);
                }
                ur.ScopeUnitCode = req.ScopeUnitCode;
                ur.AssignmentSource = "ACCESS_REQUEST";
                ur.SourceRequestId = req.Id;
                ur.ValidFromUtc = now;
                ur.ValidToUtc = req.ExpiresAtUtc;
                ur.Status = "ACTIVE";
                ur.GrantedBy = actor;
                ur.GrantReason = $"JIT {req.RequestNo}: {req.BusinessReason}";
                ur.RevokedAtUtc = null;
                ur.RevokedBy = null;

                AddAudit("JIT.PROVISIONED", actor, $"{req.TargetUserKey} → {req.RoleCode}", $"Cấp phát JIT qua {req.RequestNo}, hết hạn {req.ExpiresAtUtc:yyyy-MM-dd HH:mm} UTC", true);
                break;

            case "REVOKE":
            case "AUTO_REVOKE":
                if (req.Status != "Provisioned")
                    throw new InvalidOperationException($"Chỉ có thể thu hồi khi phiếu đang ở trạng thái Provisioned (hiện tại: {req.Status}).");
                req.Status = "AutoRevoked";
                req.RevokedAtUtc = now;
                var activeUr = await db.UserRoles.FirstOrDefaultAsync(x =>
                    x.OrgId == Org && x.UserKey == req.TargetUserKey && x.RoleCode == req.RoleCode
                    && x.Status == "ACTIVE" && x.AssignmentSource == "ACCESS_REQUEST" && x.ValidToUtc != null
                    && (x.SourceRequestId == null || x.SourceRequestId == req.Id));
                if (activeUr != null)
                {
                    activeUr.Status = "REVOKED";
                    activeUr.RevokedAtUtc = now;
                    activeUr.RevokedBy = actor;
                }
                AddAudit("JIT.AUTO_REVOKED", actor, $"{req.TargetUserKey} ✕ {req.RoleCode}", dto.Comment ?? $"Thu hồi quyền JIT của phiếu {req.RequestNo}", false);
                break;

            case "REJECT":
                if (req.Status is "Provisioned" or "AutoRevoked" or "Rejected")
                    throw new InvalidOperationException($"Không thể từ chối phiếu ở trạng thái {req.Status}.");
                req.Status = "Rejected";
                req.RejectedBy = actor;
                req.RejectReason = string.IsNullOrWhiteSpace(dto.Comment) ? "Từ chối yêu cầu truy cập" : dto.Comment.Trim();
                AddAudit("JIT.REJECTED", actor, req.RequestNo, req.RejectReason, false);
                break;

            default:
                throw new ArgumentException($"Hành động không hợp lệ: {action}");
        }

        await db.SaveChangesAsync();
        PublishRealtime("access_request.changed", new { req.Id, req.RequestNo, status = req.Status });
        return req;
    }

    public async Task<int> ExpireJitRequestsAsync(DateTime? nowUtc = null)
    {
        var now = nowUtc ?? DateTime.UtcNow;
        var expiredReqs = await db.AccessRequests
            .Where(x => x.OrgId == Org && x.Status == "Provisioned" && x.ExpiresAtUtc != null && x.ExpiresAtUtc <= now)
            .ToListAsync();

        int count = 0;
        var expiredUserRoleIds = new HashSet<long>();
        foreach (var req in expiredReqs)
        {
            req.Status = "AutoRevoked";
            req.RevokedAtUtc = now;
            var ur = await db.UserRoles.FirstOrDefaultAsync(x =>
                x.OrgId == Org && x.UserKey == req.TargetUserKey && x.RoleCode == req.RoleCode
                && x.Status == "ACTIVE" && x.AssignmentSource == "ACCESS_REQUEST" && x.ValidToUtc <= now);
            if (ur != null && expiredUserRoleIds.Add(ur.Id))
            {
                ur.Status = "EXPIRED";
                ur.RevokedAtUtc = now;
                ur.RevokedBy = "jit-expiration-worker";
            }
            AddAudit("JIT.AUTO_EXPIRED", "jit-worker", $"{req.TargetUserKey} ✕ {req.RoleCode}", $"Hết hạn JIT tự động cho phiếu {req.RequestNo}", false);
            count++;
        }

        var expiredBreakGlass = await db.BreakGlassSessions
            .Where(x => x.OrgId == Org && x.Status == "ACTIVE_EMERGENCY" && x.ExpiresAtUtc != null && x.ExpiresAtUtc <= now)
            .ToListAsync();
        foreach (var bg in expiredBreakGlass)
        {
            bg.Status = "POST_REVIEW_PENDING";
            bg.ClosedAtUtc = now;
            var bgUr = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == bg.UserKey && x.RoleCode == bg.RoleCode && x.Status == "ACTIVE" && x.AssignmentSource == "BREAK_GLASS" && x.ValidToUtc <= now);
            if (bgUr != null && expiredUserRoleIds.Add(bgUr.Id))
            {
                bgUr.Status = "EXPIRED";
                bgUr.RevokedAtUtc = now;
                bgUr.RevokedBy = "breakglass-auto-expire";
            }
            AddAudit("BREAK_GLASS.AUTO_EXPIRED", "jit-worker", $"{bg.SessionNo} ({bg.UserKey} ✕ {bg.RoleCode})", "Hết hạn phiên khẩn cấp Break-Glass, chờ hậu kiểm bắt buộc", false);
            count++;
        }

        var expiredDirect = await db.UserRoles
            .Where(x => x.OrgId == Org && x.Status == "ACTIVE" && x.ValidToUtc != null && x.ValidToUtc <= now && x.AssignmentSource != "BREAK_GLASS")
            .ToListAsync();
        foreach (var ur in expiredDirect)
        {
            if (ur.Status != "ACTIVE" || !expiredUserRoleIds.Add(ur.Id)) continue;
            ur.Status = "EXPIRED";
            ur.RevokedAtUtc = now;
            ur.RevokedBy = "jit-expiration-worker";
            AddAudit("JIT.ASSIGNMENT_EXPIRED", "jit-worker", $"{ur.UserKey} ✕ {ur.RoleCode}", "Hết hạn thời gian gán vai trò JIT", false);
            count++;
        }

        if (count > 0) await db.SaveChangesAsync();
        return count;
    }

    // ===== Quarterly Access Recertification Campaigns =====

    public async Task<object> ListReviewCampaignsAsync()
    {
        var campaigns = await db.AccessReviewCampaigns.AsNoTracking().Where(x => x.OrgId == Org).OrderByDescending(x => x.Id).ToListAsync();
        var items = await db.AccessReviewItems.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();

        var result = campaigns.Select(c =>
        {
            var cItems = items.Where(i => i.CampaignId == c.Id).ToList();
            var decided = cItems.Count(i => i.Decision != "PENDING");
            var completionPct = cItems.Count == 0 ? 100.0 : Math.Round(decided * 100.0 / cItems.Count, 1);
            return new
            {
                c.Id,
                c.Code,
                c.Name,
                c.Quarter,
                c.ScopeFilter,
                c.Status,
                c.DueDateUtc,
                c.CreatedBy,
                c.CreatedAtUtc,
                c.CompletedAtUtc,
                totalItems = cItems.Count,
                decidedItems = decided,
                pendingItems = cItems.Count - decided,
                certifiedCount = cItems.Count(i => i.Decision == "CERTIFY"),
                revokedCount = cItems.Count(i => i.Decision == "REVOKE"),
                escalatedCount = cItems.Count(i => i.Decision == "ESCALATE"),
                completionPct
            };
        }).ToList();

        return new { count = result.Count, items = result };
    }

    public async Task<object?> GetReviewCampaignDetailAsync(long id)
    {
        var c = await db.AccessReviewCampaigns.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id);
        if (c is null) return null;
        var items = await db.AccessReviewItems.AsNoTracking().Where(x => x.OrgId == Org && x.CampaignId == id)
            .OrderBy(x => x.Decision == "PENDING" ? 0 : 1).ThenBy(x => x.UserKey).ToListAsync();
        var decided = items.Count(i => i.Decision != "PENDING");
        return new
        {
            campaign = c,
            totalItems = items.Count,
            decidedItems = decided,
            completionPct = items.Count == 0 ? 100.0 : Math.Round(decided * 100.0 / items.Count, 1),
            items
        };
    }

    public async Task<object> CreateReviewCampaignAsync(ReviewCampaignCreateDto dto, string actor)
    {
        var now = DateTime.UtcNow;
        var seq = await db.AccessReviewCampaigns.AsNoTracking().CountAsync(x => x.OrgId == Org) + 1;
        var quarter = string.IsNullOrWhiteSpace(dto.Quarter) ? "Q4-2026" : dto.Quarter.Trim().ToUpperInvariant();
        var code = string.IsNullOrWhiteSpace(dto.Code) ? $"REC-{quarter}-{seq:D2}" : dto.Code.Trim().ToUpperInvariant();
        var camp = new AccessReviewCampaign
        {
            OrgId = Org,
            Code = code,
            Name = dto.Name.Trim(),
            Quarter = quarter,
            ScopeFilter = dto.ScopeFilter ?? "Tất cả quyền đang hoạt động",
            Status = "IN_PROGRESS",
            DueDateUtc = now.AddDays(Math.Clamp(dto.DueDays, 1, 90)),
            CreatedBy = actor,
            CreatedAtUtc = now
        };
        db.AccessReviewCampaigns.Add(camp);
        await db.SaveChangesAsync();

        var roles = await db.Roles.Where(r => r.OrgId == Org).ToDictionaryAsync(r => r.Code, r => r.RiskLevel, StringComparer.OrdinalIgnoreCase);
        var sodUsers = (await DetectOrgSodViolationsListAsync()).Select(v => v.UserKey).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var activeAssigns = await db.UserRoles.AsNoTracking().Where(x => x.OrgId == Org && x.Status == "ACTIVE").ToListAsync();

        foreach (var ur in activeAssigns)
        {
            roles.TryGetValue(ur.RoleCode, out var risk);
            db.AccessReviewItems.Add(new AccessReviewItem
            {
                OrgId = Org,
                CampaignId = camp.Id,
                UserKey = ur.UserKey,
                RoleCode = ur.RoleCode,
                RiskLevel = risk ?? "MEDIUM",
                HasSodConflict = sodUsers.Contains(ur.UserKey),
                Decision = "PENDING"
            });
        }

        AddAudit("REVIEW.CAMPAIGN_CREATE", actor, code, $"Khởi tạo chiến dịch rà soát {camp.Name} ({activeAssigns.Count} mục)", true);
        await db.SaveChangesAsync();
        return await GetReviewCampaignDetailAsync(camp.Id) ?? camp;
    }

    public async Task<object?> DecideReviewItemAsync(long campaignId, ReviewItemDecisionDto dto, string actor)
    {
        var camp = await db.AccessReviewCampaigns.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == campaignId);
        var item = await db.AccessReviewItems.FirstOrDefaultAsync(x => x.OrgId == Org && x.CampaignId == campaignId && x.Id == dto.ItemId);
        if (camp is null || item is null) return null;

        if (camp.CompletedAtUtc is not null) throw new InvalidOperationException("Đợt rà soát đã đóng, không sửa được quyết định.");
        var dec = (dto.Decision ?? "").Trim().ToUpperInvariant();
        if (dec is not ("CERTIFY" or "REVOKE" or "ESCALATE")) throw new ArgumentException("Quyết định phải là CERTIFY, REVOKE hoặc ESCALATE.");

        if (item.Decision == "REVOKE" && dec != "REVOKE") throw new InvalidOperationException("Quyền này đã bị thu hồi. Muốn cấp lại, hãy gán vai trò hoặc gửi yêu cầu mới.");

        item.Decision = dec;
        item.ReviewerComment = dto.Comment?.Trim();
        item.DecidedBy = actor;
        item.DecidedAtUtc = DateTime.UtcNow;

        if (dec == "REVOKE")
        {
            var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == item.UserKey && x.RoleCode == item.RoleCode && x.Status == "ACTIVE");
            if (ur != null)
            {
                ur.Status = "REVOKED";
                ur.RevokedAtUtc = DateTime.UtcNow;
                ur.RevokedBy = actor;
            }
            AddAudit("REVIEW.REVOKE", actor, $"{item.UserKey} ✕ {item.RoleCode}", $"Thu hồi qua rà soát {camp.Code}: {item.ReviewerComment}", false);
        }
        else if (dec == "ESCALATE")
        {
            var targetEscalation = string.IsNullOrWhiteSpace(dto.EscalateToUserKey) ? "admin@minisso.dev" : dto.EscalateToUserKey.Trim();
            item.EscalateToUserKey = targetEscalation;
            AddAudit("REVIEW.ESCALATE", actor, $"{item.UserKey} ↗ {item.RoleCode}", $"Chuyển cấp thẩm định tới {targetEscalation} ({camp.Code}): {item.ReviewerComment}", true);
        }
        else
        {
            AddAudit("REVIEW.CERTIFY", actor, $"{item.UserKey} → {item.RoleCode}", $"Xác nhận giữ quyền ({camp.Code})", true);
        }

        await db.SaveChangesAsync();
        return item;
    }

    public async Task<object?> CompleteReviewCampaignAsync(long campaignId, string actor)
    {
        var camp = await db.AccessReviewCampaigns.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == campaignId);
        if (camp is null) return null;
        if (camp.CompletedAtUtc is not null) return await GetReviewCampaignDetailAsync(campaignId);

        var pendingHigh = await db.AccessReviewItems
            .Where(x => x.OrgId == Org && x.CampaignId == campaignId && x.Decision == "PENDING" && (x.RiskLevel == "HIGH" || x.RiskLevel == "CRITICAL"))
            .ToListAsync();

        foreach (var item in pendingHigh)
        {
            item.Decision = "REVOKE";
            item.ReviewerComment = "Tự động thu hồi khi đóng chiến dịch do chưa được xác nhận";
            item.DecidedBy = "recertification-auto-close";
            item.DecidedAtUtc = DateTime.UtcNow;
            var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == item.UserKey && x.RoleCode == item.RoleCode && x.Status == "ACTIVE");
            if (ur != null)
            {
                ur.Status = "REVOKED";
                ur.RevokedAtUtc = DateTime.UtcNow;
                ur.RevokedBy = actor;
            }
        }

        camp.Status = pendingHigh.Count > 0 ? "CLOSED_WITH_AUTO_REVOKE" : "COMPLETED";
        camp.CompletedAtUtc = DateTime.UtcNow;
        AddAudit("REVIEW.CAMPAIGN_COMPLETE", actor, camp.Code, $"Đóng chiến dịch ({camp.Status}, tự thu hồi {pendingHigh.Count} mục)", true);
        await db.SaveChangesAsync();
        return await GetReviewCampaignDetailAsync(campaignId);
    }

    // ===== Organizations / Tenants (Masked ApiKey + Rotation) =====

    public async Task<object> ListOrgsPagedAsync(string? q = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        var query = db.Orgs.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(o => o.Name.ToLower().Contains(term) || o.OrgCode.ToLower().Contains(term) || (o.TaxCode != null && o.TaxCode.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();
        var raw = await query.AsNoTracking().OrderBy(o => o.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();
        var items = raw.Select(o => new
        {
            o.Id,
            o.OrgCode,
            o.Name,
            apiKeyMasked = SecurityUtil.MaskApiKey(o.ApiKey),
            o.TaxCode,
            o.PlanTier,
            o.MaxSeats,
            o.MonthlyApiQuota,
            o.MonthlyBaseFeeVnd,
            o.SsoTenantSlug,
            o.DpoName,
            o.DpoEmail,
            o.ComplianceProfile,
            o.Status,
            o.CreatedAt,
            o.UpdatedAtUtc,
            current = o.Id == Org
        }).ToList();

        return new { currentOrgId = Org, total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), items };
    }

    public async Task<object> UpsertOrgAsync(Guid? id, OrgUpsertDto dto, string? actor = null)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Cần tên tổ chức.", nameof(dto));

        Org? org = id.HasValue ? await db.Orgs.FirstOrDefaultAsync(o => o.Id == id.Value) : null;
        if (id.HasValue && org is null) throw new KeyNotFoundException("Không tìm thấy tổ chức.");
        var isNew = org is null;
        string? newPlaintextKey = null;

        if (org is null)
        {
            newPlaintextKey = "rbc_" + Guid.NewGuid().ToString("N");
            org = new Org
            {
                Id = Guid.NewGuid(),
                ApiKey = newPlaintextKey,
                ApiKeyHash = SecurityUtil.Sha256Hex(newPlaintextKey),
                CreatedAt = DateTime.UtcNow
            };
            db.Orgs.Add(org);
        }

        org.Name = dto.Name.Trim();
        org.OrgCode = string.IsNullOrWhiteSpace(dto.OrgCode) ? org.Name.ToUpperInvariant().Replace(" ", "_") : dto.OrgCode.Trim().ToUpperInvariant();
        org.TaxCode = dto.TaxCode?.Trim();
        org.PlanTier = string.IsNullOrWhiteSpace(dto.PlanTier) ? "ENTERPRISE" : dto.PlanTier.Trim().ToUpperInvariant();
        org.MaxSeats = Math.Max(1, dto.MaxSeats);
        org.MonthlyApiQuota = Math.Max(1000, dto.MonthlyApiQuota);
        org.MonthlyBaseFeeVnd = Math.Max(0, dto.MonthlyBaseFeeVnd);
        org.SsoTenantSlug = dto.SsoTenantSlug?.Trim();
        org.DpoName = dto.DpoName?.Trim();
        org.DpoEmail = dto.DpoEmail?.Trim();
        org.ComplianceProfile = string.IsNullOrWhiteSpace(dto.ComplianceProfile) ? "VN_PDPL_2026" : dto.ComplianceProfile.Trim().ToUpperInvariant();
        org.Status = string.IsNullOrWhiteSpace(dto.Status) ? "ACTIVE" : dto.Status.Trim().ToUpperInvariant();
        org.UpdatedAtUtc = DateTime.UtcNow;

        AddAudit(isNew ? "ORG.CREATE" : "ORG.UPDATE", actor, org.OrgCode, $"{org.Name} ({org.PlanTier}, {org.Status})", true);
        await db.SaveChangesAsync();

        return new
        {
            org.Id,
            org.OrgCode,
            org.Name,
            apiKeyMasked = SecurityUtil.MaskApiKey(org.ApiKey),
            issuedApiKeyOnce = newPlaintextKey,
            org.PlanTier,
            org.Status
        };
    }

    public async Task<object?> DeleteOrgAsync(Guid id, string? actor = null)
    {
        if (id == TenantContext.DefaultOrgId)
            throw new InvalidOperationException("Không thể xóa tổ chức mặc định của hệ thống.");
        var org = await db.Orgs.FirstOrDefaultAsync(o => o.Id == id);
        if (org is null) return null;
        db.Orgs.Remove(org);
        AddAudit("ORG.DELETE", actor, org.OrgCode, $"Xóa tổ chức {org.Name}", true);
        await db.SaveChangesAsync();
        return new { deleted = id };
    }

    public async Task<object?> RotateOrgApiKeyAsync(Guid id, string? actor = null)
    {
        var org = await db.Orgs.FirstOrDefaultAsync(o => o.Id == id);
        if (org is null) return null;
        var nextKey = "rbc_" + Guid.NewGuid().ToString("N");
        org.ApiKey = nextKey;
        org.ApiKeyHash = SecurityUtil.Sha256Hex(nextKey);
        org.UpdatedAtUtc = DateTime.UtcNow;
        AddAudit("ORG.KEY_ROTATE", actor, org.OrgCode, "Xoay vòng API Key tổ chức", true);
        await db.SaveChangesAsync();
        return new { org.Id, org.OrgCode, apiKeyMasked = SecurityUtil.MaskApiKey(nextKey), rotatedApiKeyOnce = nextKey };
    }

    // ===== Security & Compliance BI Reports =====

    private sealed record BiMetricsSnapshot(
        double LeastPrivilegeCoveragePct,
        double RecertificationCompletionPct,
        int OverPrivilegedUsersCount,
        List<object> OverPrivilegedUsers);

    private async Task<BiMetricsSnapshot> ComputeBiMetricsAsync(List<SodViolationDto> sodViolations)
    {
        var now = DateTime.UtcNow;
        var activeAssignments = (await db.UserRoles.AsNoTracking()
            .Where(x => x.OrgId == Org && x.Status == "ACTIVE")
            .ToListAsync())
            .Where(x => (!x.ValidFromUtc.HasValue || x.ValidFromUtc.Value <= now)
                     && (!x.ValidToUtc.HasValue || x.ValidToUtc.Value > now))
            .ToList();
        var roles = await db.Roles.AsNoTracking().Where(x => x.OrgId == Org).ToDictionaryAsync(r => r.Code, r => r, StringComparer.OrdinalIgnoreCase);
        var roleParentMap = roles.Values
            .Where(r => r.IsActive)
            .ToDictionary(r => r.Code, r => r.ParentRoleCode, StringComparer.OrdinalIgnoreCase);
        var rolePerms = await db.RolePermissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var perms = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var totalPerms = Math.Max(1, perms.Count);

        static HashSet<string> ExpandRoles(IEnumerable<string> directRoles, Dictionary<string, string?> parentMap)
        {
            var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var queue = new Queue<string>(directRoles.Select(r => r.Trim().ToUpperInvariant()));
            while (queue.Count > 0)
            {
                var cur = queue.Dequeue();
                if (!visited.Add(cur)) continue;
                if (parentMap.TryGetValue(cur, out var parent) && !string.IsNullOrWhiteSpace(parent) && !visited.Contains(parent))
                {
                    if (visited.Count < 25) queue.Enqueue(parent.Trim().ToUpperInvariant());
                }
            }
            return visited;
        }

        var users = activeAssignments.GroupBy(a => a.UserKey, StringComparer.OrdinalIgnoreCase).ToList();
        var overPrivileged = new List<object>();
        int compliantUsers = 0;

        foreach (var ug in users)
        {
            var userRoles = ug.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var effectiveRoles = ExpandRoles(userRoles, roleParentMap);
            var effPermsCount = rolePerms.Where(rp => effectiveRoles.Contains(rp.RoleCode))
                .Select(rp => rp.PermissionCode).Distinct(StringComparer.OrdinalIgnoreCase).Count();
            var hasCrit = effectiveRoles.Any(rc => roles.TryGetValue(rc, out var r) && r.RiskLevel == "CRITICAL");
            var hasSod = sodViolations.Any(v => string.Equals(v.UserKey, ug.Key, StringComparison.OrdinalIgnoreCase));

            bool isOver = effPermsCount > Math.Max(12, totalPerms / 2) || userRoles.Count >= 3 || (hasSod && hasCrit);
            if (isOver)
            {
                overPrivileged.Add(new
                {
                    userKey = ug.Key,
                    roleCount = userRoles.Count,
                    roles = userRoles,
                    effectivePermsCount = effPermsCount,
                    coverageRatioPct = Math.Round(effPermsCount * 100.0 / totalPerms, 1),
                    hasSodConflict = hasSod,
                    reason = effPermsCount > Math.Max(12, totalPerms / 2) ? "Nắm giữ >50% tổng quyền hệ thống" : hasSod ? "Chứa xung đột SoD mức CRITICAL" : "Kiêm nhiệm >= 3 vai trò"
                });
            }
            else
            {
                compliantUsers++;
            }
        }

        double lpPct = users.Count == 0 ? 100.0 : Math.Round(compliantUsers * 100.0 / users.Count, 1);

        var reviewItems = await db.AccessReviewItems.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        double recertPct = reviewItems.Count == 0
            ? 100.0
            : Math.Round(reviewItems.Count(i => i.Decision != "PENDING") * 100.0 / reviewItems.Count, 1);

        return new BiMetricsSnapshot(lpPct, recertPct, overPrivileged.Count, overPrivileged);
    }

    // ===== Break-Glass Emergency Elevation (Dual Approval + Auto-Expiry + Mandatory Post-Mortem) =====

    public async Task<object> ListBreakGlassAsync(string? status = null, string? q = null, int page = 1, int pageSize = 15)
    {
        page = NormalizePage(page);
        pageSize = NormalizePageSize(pageSize);

        await ExpireJitRequestsAsync();

        var query = db.BreakGlassSessions.AsNoTracking().Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.Status == st);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLowerInvariant();
            query = query.Where(x =>
                x.SessionNo.ToLower().Contains(term) ||
                x.UserKey.ToLower().Contains(term) ||
                x.RoleCode.ToLower().Contains(term) ||
                x.IncidentTicketNo.ToLower().Contains(term) ||
                x.Reason.ToLower().Contains(term));
        }

        var total = await query.CountAsync();
        var items = await query.AsNoTracking().OrderByDescending(x => x.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

        var allOrg = await db.BreakGlassSessions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var summary = new
        {
            total = allOrg.Count,
            requested = allOrg.Count(x => x.Status == "REQUESTED"),
            pendingL2 = allOrg.Count(x => x.Status == "PENDING_L2"),
            activeEmergency = allOrg.Count(x => x.Status == "ACTIVE_EMERGENCY"),
            postReviewPending = allOrg.Count(x => x.Status == "POST_REVIEW_PENDING"),
            auditedClosed = allOrg.Count(x => x.Status is "AUDITED_CLOSED" or "VIOLATION_FLAGGED")
        };

        return new { total, page, pageSize, totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize)), summary, items };
    }

    public async Task<object> RequestBreakGlassAsync(BreakGlassCreateDto dto, string requester)
    {
        var userKey = (dto.UserKey ?? "").Trim();
        var roleCode = (dto.RoleCode ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(userKey)) throw new ArgumentException("Cần UserKey nhận quyền khẩn cấp.");
        if (string.IsNullOrWhiteSpace(roleCode)) throw new ArgumentException("Cần vai trò Break-Glass.");
        if (string.IsNullOrWhiteSpace(dto.IncidentTicketNo)) throw new ArgumentException("Bắt buộc nhập Mã sự cố ITSM (IncidentTicketNo).");
        if (string.IsNullOrWhiteSpace(dto.Reason) || dto.Reason.Trim().Length < 10)
            throw new ArgumentException("Lý do khẩn cấp tối thiểu 10 ký tự.");

        var role = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode)
            ?? throw new ArgumentException($"Vai trò '{roleCode}' không tồn tại.");
        if (!role.AllowBreakGlass && role.RiskLevel is not ("HIGH" or "CRITICAL"))
            throw new InvalidOperationException($"Vai trò '{roleCode}' không thuộc nhóm đặc quyền Break-Glass.");

        var mins = Math.Clamp(dto.DurationMinutes, 30, 240);
        var now = DateTime.UtcNow;
        var seq = await db.BreakGlassSessions.AsNoTracking().CountAsync(x => x.OrgId == Org) + 1;
        var session = new BreakGlassSession
        {
            OrgId = Org,
            SessionNo = $"BG-{now:yyyyMM}-{seq:D4}",
            UserKey = userKey,
            RoleCode = roleCode,
            ScopeUnitCode = string.IsNullOrWhiteSpace(dto.ScopeUnitCode) ? null : dto.ScopeUnitCode.Trim().ToUpperInvariant(),
            IncidentTicketNo = dto.IncidentTicketNo.Trim().ToUpperInvariant(),
            Reason = dto.Reason.Trim(),
            DurationMinutes = mins,
            Status = "REQUESTED",
            RequestedBy = string.IsNullOrWhiteSpace(requester) ? userKey : requester.Trim(),
            CreatedAtUtc = now
        };
        db.BreakGlassSessions.Add(session);
        AddAudit("BREAK_GLASS.REQUESTED", requester, $"{session.SessionNo} ({userKey} → {roleCode})", $"Ticket {session.IncidentTicketNo}, {mins}p: {session.Reason}", true);
        await db.SaveChangesAsync();
        PublishRealtime("break_glass.changed", new { session.SessionNo, status = session.Status });
        return session;
    }

    public async Task<object> ApproveBreakGlassL1Async(long id, BreakGlassApproveDto? dto, string actor)
    {
        var bg = await db.BreakGlassSessions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên Break-Glass.");
        if (bg.Status != "REQUESTED")
            throw new InvalidOperationException($"Chỉ có thể duyệt Cấp 1 khi ở trạng thái REQUESTED (hiện tại: {bg.Status}).");
        if (string.Equals(actor.Trim(), bg.UserKey, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Người nhận quyền không được tự phê duyệt Cấp 1.");

        bg.FirstApprover = actor.Trim();
        bg.FirstApprovedAtUtc = DateTime.UtcNow;
        bg.Status = "PENDING_L2";
        AddAudit("BREAK_GLASS.APPROVED_L1", actor, bg.SessionNo, dto?.Comment ?? "Phê duyệt Cấp 1 — chờ Đồng phê duyệt Cấp 2", true);
        await db.SaveChangesAsync();
        PublishRealtime("break_glass.changed", new { bg.SessionNo, status = bg.Status });
        return bg;
    }

    public async Task<object> ApproveBreakGlassL2Async(long id, BreakGlassApproveDto? dto, string actor)
    {
        var bg = await db.BreakGlassSessions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên Break-Glass.");
        if (bg.Status != "PENDING_L2")
            throw new InvalidOperationException($"Chỉ có thể duyệt Cấp 2 khi ở trạng thái PENDING_L2 (hiện tại: {bg.Status}).");
        if (string.Equals(actor.Trim(), bg.UserKey, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Người nhận quyền không được tự phê duyệt kích hoạt khẩn cấp.");

        var secondApprover = actor.Trim();
        if (string.Equals(secondApprover, bg.FirstApprover, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Yêu cầu Dual-Approval: Người duyệt Cấp 2 phải khác Người duyệt Cấp 1.");

        var now = DateTime.UtcNow;
        var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == bg.UserKey && x.RoleCode == bg.RoleCode);
        if (IsActivePermanentAssignment(ur, now))
            throw new InvalidOperationException($"Người dùng {bg.UserKey} đã sở hữu vai trò {bg.RoleCode} vĩnh viễn (nguồn: {ur!.AssignmentSource}); không thể ghi đè bằng phiên Break-Glass tạm thời.");

        bg.SecondApprover = secondApprover;
        bg.SecondApprovedAtUtc = now;
        bg.ActivatedAtUtc = now;
        bg.ExpiresAtUtc = now.AddMinutes(bg.DurationMinutes);
        bg.Status = "ACTIVE_EMERGENCY";

        if (ur is null)
        {
            ur = new UserRole { OrgId = Org, UserKey = bg.UserKey, RoleCode = bg.RoleCode, CreatedAtUtc = now };
            db.UserRoles.Add(ur);
        }
        ur.ScopeUnitCode = bg.ScopeUnitCode;
        ur.AssignmentSource = "BREAK_GLASS";
        ur.ValidFromUtc = now;
        ur.ValidToUtc = bg.ExpiresAtUtc;
        ur.Status = "ACTIVE";
        ur.GrantedBy = $"{bg.FirstApprover} + {secondApprover}";
        ur.GrantReason = $"Break-Glass {bg.SessionNo} ({bg.IncidentTicketNo})";
        ur.RevokedAtUtc = null;
        ur.RevokedBy = null;

        AddAudit("BREAK_GLASS.ACTIVATED", actor, $"{bg.SessionNo} ({bg.UserKey} → {bg.RoleCode})",
            $"Kích hoạt Break-Glass {bg.DurationMinutes}p (hết hạn {bg.ExpiresAtUtc:yyyy-MM-dd HH:mm} UTC). L1={bg.FirstApprover}, L2={secondApprover}", true);
        await db.SaveChangesAsync();
        PublishRealtime("break_glass.changed", new { bg.SessionNo, status = bg.Status });
        return bg;
    }

    public async Task<object> RevokeBreakGlassAsync(long id, string? reason, string actor)
    {
        var bg = await db.BreakGlassSessions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên Break-Glass.");
        if (bg.Status is not ("ACTIVE_EMERGENCY" or "REQUESTED" or "PENDING_L2"))
            throw new InvalidOperationException($"Không thể thu hồi phiên ở trạng thái {bg.Status}.");

        var now = DateTime.UtcNow;
        bool wasActive = bg.Status == "ACTIVE_EMERGENCY";
        bg.Status = wasActive ? "POST_REVIEW_PENDING" : "REJECTED";
        bg.ClosedAtUtc = now;

        if (wasActive)
        {
            var ur = await db.UserRoles.FirstOrDefaultAsync(x =>
                x.OrgId == Org && x.UserKey == bg.UserKey && x.RoleCode == bg.RoleCode
                && x.Status == "ACTIVE" && x.AssignmentSource == "BREAK_GLASS" && x.ValidToUtc != null);
            if (ur != null)
            {
                ur.Status = "REVOKED";
                ur.RevokedAtUtc = now;
                ur.RevokedBy = actor;
            }
        }
        AddAudit("BREAK_GLASS.REVOKED", actor, bg.SessionNo, reason ?? "Thu hồi quyền khẩn cấp sớm", false);
        await db.SaveChangesAsync();
        PublishRealtime("break_glass.changed", new { bg.SessionNo, status = bg.Status });
        return bg;
    }

    public async Task<object> PostReviewBreakGlassAsync(long id, BreakGlassPostReviewDto dto, string actor)
    {
        var bg = await db.BreakGlassSessions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Id == id)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên Break-Glass.");
        if (bg.Status != "POST_REVIEW_PENDING")
            throw new InvalidOperationException($"Chỉ hậu kiểm được phiên ở trạng thái POST_REVIEW_PENDING (hiện tại: {bg.Status}).");
        if (string.IsNullOrWhiteSpace(dto.PostReviewNotes) || dto.PostReviewNotes.Trim().Length < 10)
            throw new ArgumentException("Bắt buộc ghi nhận kết quả hậu kiểm tối thiểu 10 ký tự.");

        var st = (dto.PostReviewStatus ?? "PASSED").Trim().ToUpperInvariant();
        if (st is not ("PASSED" or "VIOLATION"))
            throw new ArgumentException("PostReviewStatus phải là PASSED hoặc VIOLATION.");

        bg.PostReviewBy = actor;
        bg.PostReviewAtUtc = DateTime.UtcNow;
        bg.PostReviewStatus = st;
        bg.PostReviewNotes = dto.PostReviewNotes.Trim();
        bg.Status = st == "VIOLATION" ? "VIOLATION_FLAGGED" : "AUDITED_CLOSED";

        AddAudit("BREAK_GLASS.POST_REVIEWED", actor, bg.SessionNo, $"Hậu kiểm: {st} — {bg.PostReviewNotes}", st == "PASSED");
        await db.SaveChangesAsync();
        PublishRealtime("break_glass.changed", new { bg.SessionNo, status = bg.Status });
        return bg;
    }

    public async Task<object> GetBiReportSummaryAsync()
    {
        var sodViolations = await DetectOrgSodViolationsListAsync();
        var bi = await ComputeBiMetricsAsync(sodViolations);
        var auditChain = await VerifyAuditChainAsync();

        var perms = await db.Permissions.AsNoTracking().Where(x => x.OrgId == Org).ToListAsync();
        var piiCodes = perms.Where(p => p.DataClassification is "BASIC_PII" or "SENSITIVE_PII").Select(p => p.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var piiRoles = await db.RolePermissions.AsNoTracking().Where(rp => rp.OrgId == Org && piiCodes.Contains(rp.PermissionCode)).Select(rp => rp.RoleCode).Distinct().ToListAsync();
        var piiHolders = await db.UserRoles.AsNoTracking().Where(ur => ur.OrgId == Org && ur.Status == "ACTIVE" && piiRoles.Contains(ur.RoleCode)).Select(ur => ur.UserKey).Distinct().CountAsync();

        var cutoff30d = DateTime.UtcNow.AddDays(-30);
        var dormantUsers = await db.IdentityUsers.AsNoTracking().CountAsync(u => u.OrgId == Org && u.Status == "ACTIVE" && u.LastLoginUtc != null && u.LastLoginUtc < cutoff30d);

        var roleDistribution = await db.Roles.AsNoTracking().Where(r => r.OrgId == Org).OrderBy(r => r.Code)
            .Select(r => new
            {
                r.Code,
                r.Name,
                r.RiskLevel,
                grants = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.RoleCode == r.Code),
                users = db.UserRoles.Count(ur => ur.OrgId == Org && ur.RoleCode == r.Code && ur.Status == "ACTIVE")
            }).ToListAsync();

        var campaigns = await ListReviewCampaignsAsync();
        var jitByStatus = await db.AccessRequests.AsNoTracking().Where(x => x.OrgId == Org)
            .GroupBy(x => x.Status)
            .Select(g => new { status = g.Key, count = g.Count() })
            .ToListAsync();

        var sodBySeverity = new[]
        {
            new { severity = "CRITICAL", count = sodViolations.Count(v => v.Severity == "CRITICAL") },
            new { severity = "HIGH", count = sodViolations.Count(v => v.Severity == "HIGH") },
            new { severity = "MEDIUM", count = sodViolations.Count(v => v.Severity == "MEDIUM") }
        };

        // Zero-Trust & SoD Risk Heatmap by OrgScopeUnit
        var scopeUnits = await db.OrgScopeUnits.AsNoTracking().Where(u => u.OrgId == Org && u.IsActive).OrderBy(u => u.MaterializedPath).ToListAsync();
        var activeAssigns = await db.UserRoles.AsNoTracking().Where(ur => ur.OrgId == Org && ur.Status == "ACTIVE").ToListAsync();
        var idUsers = await db.IdentityUsers.AsNoTracking().Where(u => u.OrgId == Org).ToListAsync();
        var idUserDept = idUsers.ToDictionary(u => u.UserKey, u => u.DepartmentUnitCode ?? "COMP_VN", StringComparer.OrdinalIgnoreCase);

        var sodRiskHeatmap = scopeUnits.Select(unit =>
        {
            var usersInUnit = activeAssigns
                .Where(a => string.Equals(a.ScopeUnitCode ?? (idUserDept.TryGetValue(a.UserKey, out var d) ? d : "COMP_VN"), unit.UnitCode, StringComparison.OrdinalIgnoreCase))
                .Select(a => a.UserKey)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            var unitViolations = sodViolations.Where(v => usersInUnit.Contains(v.UserKey)).ToList();
            return new
            {
                unit.UnitCode,
                unit.UnitName,
                unit.UnitType,
                usersCount = usersInUnit.Count,
                criticalCount = unitViolations.Count(v => v.Severity == "CRITICAL"),
                highCount = unitViolations.Count(v => v.Severity == "HIGH"),
                mediumCount = unitViolations.Count(v => v.Severity == "MEDIUM"),
                totalConflicts = unitViolations.Count,
                riskScore = unitViolations.Sum(v => v.Severity == "CRITICAL" ? 10 : v.Severity == "HIGH" ? 5 : 2)
            };
        }).ToList();

        var classifiedPermsCount = perms.Count(p => !string.IsNullOrWhiteSpace(p.DataClassification) && p.RiskScore > 0);
        double piiClassifiedPct = perms.Count == 0 ? 100.0 : Math.Round(classifiedPermsCount * 100.0 / perms.Count, 1);
        var activeUsers = idUsers.Where(u => u.Status == "ACTIVE").ToList();
        double mfaCoveragePct = activeUsers.Count == 0 ? 100.0 : Math.Round(activeUsers.Count(u => u.MfaEnabled) * 100.0 / activeUsers.Count, 1);
        var activeAbacCount = await db.AbacPolicyRules.AsNoTracking().CountAsync(a => a.OrgId == Org && a.IsActive);

        var bgAll = await db.BreakGlassSessions.AsNoTracking().Where(b => b.OrgId == Org).ToListAsync();
        var bgClosedTotal = bgAll.Count(b => b.Status is "AUDITED_CLOSED" or "VIOLATION_FLAGGED" or "POST_REVIEW_PENDING");
        double bgPostReviewPct = bgClosedTotal == 0 ? 100.0 : Math.Round(bgAll.Count(b => b.Status == "AUDITED_CLOSED") * 100.0 / bgClosedTotal, 1);
        double overallZeroTrust = Math.Round((bi.LeastPrivilegeCoveragePct * 0.35 + piiClassifiedPct * 0.25 + mfaCoveragePct * 0.25 + bgPostReviewPct * 0.15), 1);

        var zeroTrustScorecard = new
        {
            overallZeroTrustScore = overallZeroTrust,
            leastPrivilegePct = bi.LeastPrivilegeCoveragePct,
            piiClassifiedPct,
            mfaCoveragePct,
            activeAbacRulesCount = activeAbacCount,
            breakGlassAuditPct = bgPostReviewPct
        };

        var breakGlassSummary = new
        {
            total = bgAll.Count,
            requested = bgAll.Count(b => b.Status == "REQUESTED"),
            pendingL2 = bgAll.Count(b => b.Status == "PENDING_L2"),
            activeEmergency = bgAll.Count(b => b.Status == "ACTIVE_EMERGENCY"),
            postReviewPending = bgAll.Count(b => b.Status == "POST_REVIEW_PENDING"),
            auditedClosed = bgAll.Count(b => b.Status == "AUDITED_CLOSED"),
            violationFlagged = bgAll.Count(b => b.Status == "VIOLATION_FLAGGED")
        };

        return new
        {
            leastPrivilegeCoveragePct = bi.LeastPrivilegeCoveragePct,
            activeSodViolationsCount = sodViolations.Count,
            criticalSodCount = sodViolations.Count(v => v.Severity == "CRITICAL"),
            overPrivilegedUsersCount = bi.OverPrivilegedUsersCount,
            recertificationCompletionPct = bi.RecertificationCompletionPct,
            piiHoldersCount = piiHolders,
            dormantUsersCount = dormantUsers,
            auditChain,
            sodBySeverity,
            sodViolations,
            sodRiskHeatmap,
            zeroTrustScorecard,
            breakGlassSummary,
            overPrivilegedUsers = bi.OverPrivilegedUsers,
            roleDistribution,
            jitByStatus,
            campaigns
        };
    }
}
