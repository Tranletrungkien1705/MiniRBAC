namespace MiniRBAC.Models;

public sealed class Org
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string OrgCode { get; set; } = "";
    public string Name { get; set; } = "";
    public string ApiKey { get; set; } = "";
    public string? ApiKeyHash { get; set; }
    public string? TaxCode { get; set; }
    public string PlanTier { get; set; } = "ENTERPRISE";
    public int MaxSeats { get; set; } = 100;
    public long MonthlyApiQuota { get; set; } = 1_000_000;
    public decimal MonthlyBaseFeeVnd { get; set; } = 4_500_000m;
    public string? SsoTenantSlug { get; set; }
    public string? DpoName { get; set; }
    public string? DpoEmail { get; set; }
    public string ComplianceProfile { get; set; } = "VN_PDPL_2026";
    public string Status { get; set; } = "ACTIVE";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Vai trò & phân cấp kế thừa (Role Hierarchy).</summary>
public sealed class Role
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string RoleType { get; set; } = "BUSINESS";          // SYSTEM | BUSINESS | EMERGENCY_JIT
    public string? ParentRoleCode { get; set; }
    public string RiskLevel { get; set; } = "MEDIUM";           // LOW | MEDIUM | HIGH | CRITICAL
    public decimal? MaxApprovalAmountVnd { get; set; }
    public bool RequireMfaForAssign { get; set; }
    public bool AllowBreakGlass { get; set; }
    public int? MaxJitHours { get; set; } = 72;
    public string? OwnerUserKey { get; set; }
    public bool IsReviewRequired { get; set; } = true;
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Quyền chức năng = mã tài nguyên & hành động. Mô hình Zero-Trust ALLOW: chưa grant = chặn.</summary>
public sealed class Permission
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public string AppCode { get; set; } = "CORE";
    public string? Module { get; set; }
    public string ResourceType { get; set; } = "GENERAL";
    public string ActionVerb { get; set; } = "VIEW";            // VIEW | CREATE | UPDATE | APPROVE | SIGN | EXPORT | DELETE
    public string DataClassification { get; set; } = "INTERNAL"; // PUBLIC | INTERNAL | BASIC_PII | SENSITIVE_PII | FINANCIAL_CRITICAL
    public int RiskScore { get; set; } = 20;                    // 1..100
    public bool RequiresScope { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class RolePermission
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string RoleCode { get; set; } = "";
    public string PermissionCode { get; set; } = "";
}

/// <summary>Gán vai trò theo phạm vi đơn vị & thời hạn JIT.</summary>
public sealed class UserRole
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string UserKey { get; set; } = "";
    public string RoleCode { get; set; } = "";
    public string? ScopeUnitCode { get; set; }
    public string AssignmentSource { get; set; } = "DIRECT_ADMIN"; // DIRECT_ADMIN | ACCESS_REQUEST | JML_BIRTHRIGHT | BREAK_GLASS
    public long? SourceRequestId { get; set; }
    public DateTime? ValidFromUtc { get; set; }
    public DateTime? ValidToUtc { get; set; }
    public string Status { get; set; } = "ACTIVE";                 // ACTIVE | EXPIRED | REVOKED
    public string? GrantedBy { get; set; }
    public string? GrantReason { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public string? RevokedBy { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Nhật ký phân quyền bất biến (Append-Only với SHA-256 Hash Chain).</summary>
public sealed class RbacAuditLog
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string Action { get; set; } = "";
    public string Actor { get; set; } = "system";
    public string Target { get; set; } = "";
    public string? Detail { get; set; }
    public bool? Allowed { get; set; }
    public string? CorrelationId { get; set; }
    public string? IpAddress { get; set; }
    public string? AppCode { get; set; }
    public string? PrevHash { get; set; }
    public string? EntryHash { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Đơn vị / Phạm vi dữ liệu (Chi nhánh, Kho, Phòng ban).</summary>
public sealed class OrgScopeUnit
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string UnitCode { get; set; } = "";
    public string UnitName { get; set; } = "";
    public string UnitType { get; set; } = "BRANCH";           // COMPANY | REGION | BRANCH | WAREHOUSE | DEPARTMENT
    public string? ParentUnitCode { get; set; }
    public string MaterializedPath { get; set; } = "/";
    public string? CostCenterCode { get; set; }
    public string? ManagerUserKey { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Danh bạ định danh nhân sự.</summary>
public sealed class IdentityUser
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string UserKey { get; set; } = "";
    public string EmployeeCode { get; set; } = "";
    public string FullName { get; set; } = "";
    public string JobTitle { get; set; } = "";
    public string? DepartmentUnitCode { get; set; }
    public string? ManagerUserKey { get; set; }
    public string EmploymentType { get; set; } = "FULLTIME";   // FULLTIME | CONTRACTOR | DEALER | SERVICE_ACCT
    public int ClearanceLevel { get; set; } = 2;               // 1..4
    public bool MfaEnabled { get; set; } = true;
    public string Status { get; set; } = "ACTIVE";             // ACTIVE | ON_LEAVE | SUSPENDED | OFFBOARDED
    public DateTime? LastLoginUtc { get; set; }
    public DateTime? LastReviewedUtc { get; set; }
}

/// <summary>Quy tắc xung đột quyền Segregation of Duties (SoD).</summary>
public sealed class SodConflictRule
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string RuleCode { get; set; } = "";
    public string RuleName { get; set; } = "";
    public string? Description { get; set; }
    public string ConflictType { get; set; } = "PERM_PAIR";    // PERM_PAIR | ROLE_PAIR
    public string LeftCode { get; set; } = "";
    public string RightCode { get; set; } = "";
    public string Severity { get; set; } = "CRITICAL";         // CRITICAL | HIGH | MEDIUM
    public string EnforcementMode { get; set; } = "HARD_BLOCK"; // HARD_BLOCK | REQUIRE_MITIGATION | WARN_ONLY
    public string ComplianceRef { get; set; } = "VAS / ISO27001";
    public string? MitigationNote { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Luồng yêu cầu truy cập & cấp quyền tạm thời Just-In-Time (JIT).</summary>
public sealed class AccessRequest
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string RequestNo { get; set; } = "";
    public string RequesterUserKey { get; set; } = "";
    public string TargetUserKey { get; set; } = "";
    public string RoleCode { get; set; } = "";
    public string? ScopeUnitCode { get; set; }
    public int? DurationHours { get; set; }
    public string BusinessReason { get; set; } = "";
    public string Status { get; set; } = "Requested";          // Requested | ManagerApproved | SecurityApproved | Provisioned | AutoRevoked | Rejected
    public string? SodConflictSummary { get; set; }
    public string? SodSeverity { get; set; }
    public string? ManagerApprovedBy { get; set; }
    public DateTime? ManagerApprovedAtUtc { get; set; }
    public string? SecurityApprovedBy { get; set; }
    public DateTime? SecurityApprovedAtUtc { get; set; }
    public DateTime? ProvisionedAtUtc { get; set; }
    public DateTime? ExpiresAtUtc { get; set; }
    public DateTime? RevokedAtUtc { get; set; }
    public string? RejectedBy { get; set; }
    public string? RejectReason { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Chiến dịch rà soát phân quyền định kỳ theo quý (Access Recertification).</summary>
public sealed class AccessReviewCampaign
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Quarter { get; set; } = "Q4-2026";
    public string? ScopeFilter { get; set; }
    public string Status { get; set; } = "IN_PROGRESS";        // DRAFT | IN_PROGRESS | COMPLETED | CLOSED_WITH_AUTO_REVOKE
    public DateTime DueDateUtc { get; set; } = DateTime.UtcNow.AddDays(14);
    public string CreatedBy { get; set; } = "admin";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAtUtc { get; set; }
}

public sealed class AccessReviewItem
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public long CampaignId { get; set; }
    public string UserKey { get; set; } = "";
    public string RoleCode { get; set; } = "";
    public string RiskLevel { get; set; } = "MEDIUM";
    public bool HasSodConflict { get; set; }
    public string Decision { get; set; } = "PENDING";          // PENDING | CERTIFY | REVOKE | ESCALATE
    public string? ReviewerUserKey { get; set; }
    public string? EscalateToUserKey { get; set; }
    public string? ReviewerComment { get; set; }
    public string? DecidedBy { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
}

/// <summary>Phiên nâng quyền khẩn cấp có giới hạn thời gian (Break-Glass 2-4h, duyệt 2 lớp &amp; hậu kiểm bắt buộc).</summary>
public sealed class BreakGlassSession
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string SessionNo { get; set; } = "";
    public string UserKey { get; set; } = "";
    public string RoleCode { get; set; } = "";
    public string? ScopeUnitCode { get; set; }
    public string IncidentTicketNo { get; set; } = "";
    public string Reason { get; set; } = "";
    public int DurationMinutes { get; set; } = 120;            // 30..240 phút (mặc định 2h)
    public string Status { get; set; } = "REQUESTED";          // REQUESTED | PENDING_L2 | ACTIVE_EMERGENCY | POST_REVIEW_PENDING | AUDITED_CLOSED | VIOLATION_FLAGGED | REJECTED
    public string RequestedBy { get; set; } = "";
    public string? FirstApprover { get; set; }
    public DateTime? FirstApprovedAtUtc { get; set; }
    public string? SecondApprover { get; set; }
    public DateTime? SecondApprovedAtUtc { get; set; }
    public DateTime? ActivatedAtUtc { get; set; }
    public DateTime? ExpiresAtUtc { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
    public string? PostReviewBy { get; set; }
    public DateTime? PostReviewAtUtc { get; set; }
    public string? PostReviewStatus { get; set; }              // PASSED | VIOLATION
    public string? PostReviewNotes { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>Quy tắc chính sách ABAC theo thuộc tính (Ngưỡng tiền, Giờ, IP, MFA, Tự duyệt).</summary>
public sealed class AbacPolicyRule
{
    public long Id { get; set; }
    public Guid OrgId { get; set; }
    public string PolicyCode { get; set; } = "";
    public string PolicyName { get; set; } = "";
    public string? Description { get; set; }
    public string TargetPermissionPattern { get; set; } = "*";
    public string Effect { get; set; } = "ALLOW";              // DENY | ALLOW
    public int Priority { get; set; } = 100;
    public decimal? MaxAmountVnd { get; set; }
    public int? AllowedStartHourVn { get; set; }
    public int? AllowedEndHourVn { get; set; }
    public bool RequireMfa { get; set; }
    public bool DenySelfApproval { get; set; }
    public string? AllowedIpPrefix { get; set; }
    public string? RestrictedEmploymentTypes { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
