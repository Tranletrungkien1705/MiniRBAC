using Microsoft.EntityFrameworkCore;
using MiniRBAC.Models;
using MiniRBAC.Services;

namespace MiniRBAC.Data;

public static class SeederState
{
    private static readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public static bool IsSeeded => _ready.Task.IsCompletedSuccessfully;
    public static string? LastError { get; private set; }

    public static void MarkReady() => _ready.TrySetResult();
    public static void MarkFailed(Exception ex)
    {
        LastError = ex.Message;
        _ready.TrySetResult();
    }
    public static Task WaitAsync(CancellationToken ct = default) => _ready.Task.WaitAsync(ct);
}

public static class Seeder
{
    public static async Task SeedAsync(AppDbContext db)
    {
        await db.Database.EnsureCreatedAsync();
        await VinaCore.Data.VinaEfSchemaHealer.EnsureSchemaAsync(db);
        await MigrateSchemaAsync(db);

        var orgId = TenantContext.DefaultOrgId;
        var now = DateTime.UtcNow;

        // 0. Default Tenant Org
        var org = await db.Orgs.FirstOrDefaultAsync(o => o.Id == orgId);
        if (org is null)
        {
            org = new Org
            {
                Id = orgId,
                OrgCode = "VINACORE",
                Name = "VinaCore Demo",
                ApiKey = "demo-rbac",
                ApiKeyHash = SecurityUtil.Sha256Hex("demo-rbac"),
                TaxCode = "0108991234",
                PlanTier = "ENTERPRISE",
                MaxSeats = 100,
                MonthlyApiQuota = 2_000_000,
                MonthlyBaseFeeVnd = 6_500_000m,
                SsoTenantSlug = "vinacore",
                DpoName = "Nguyễn Minh Anh",
                DpoEmail = "dpo@vinacore.vn",
                ComplianceProfile = "VN_PDPL_2026",
                Status = "ACTIVE",
                CreatedAt = now.AddDays(-120),
                UpdatedAtUtc = now
            };
            db.Orgs.Add(org);
            await db.SaveChangesAsync();
        }
        else
        {
            if (string.IsNullOrWhiteSpace(org.OrgCode)) org.OrgCode = "VINACORE";
            if (string.IsNullOrWhiteSpace(org.ApiKeyHash) && !string.IsNullOrWhiteSpace(org.ApiKey))
                org.ApiKeyHash = SecurityUtil.Sha256Hex(org.ApiKey);
            if (string.IsNullOrWhiteSpace(org.TaxCode)) org.TaxCode = "0108991234";
            if (string.IsNullOrWhiteSpace(org.DpoName)) org.DpoName = "Nguyễn Minh Anh";
            if (string.IsNullOrWhiteSpace(org.DpoEmail)) org.DpoEmail = "dpo@vinacore.vn";
            if (string.IsNullOrWhiteSpace(org.SsoTenantSlug)) org.SsoTenantSlug = "vinacore";
            await db.SaveChangesAsync();
        }

        // 0b. OrgScopeUnits
        var scopeDefs = new (string Code, string Name, string Type, string? Parent, string Path, string CostCenter, string Manager)[]
        {
            ("COMP_VN", "VinaCore Việt Nam (Toàn tập đoàn)", "COMPANY", null, "/COMP_VN/", "CC-000", "admin@minisso.dev"),
            ("REG_NORTH", "Vùng Miền Bắc", "REGION", "COMP_VN", "/COMP_VN/REG_NORTH/", "CC-100", "minh.ngo@vinacore.vn"),
            ("SR_HANOI", "Showroom & Xưởng Hà Nội", "BRANCH", "REG_NORTH", "/COMP_VN/REG_NORTH/SR_HANOI/", "CC-101", "dung.pham@vinacore.vn"),
            ("REG_SOUTH", "Vùng Miền Nam", "REGION", "COMP_VN", "/COMP_VN/REG_SOUTH/", "CC-200", "an.nguyen@vinacore.vn"),
            ("WH_BINHDUONG", "Tổng kho Phụ tùng Bình Dương", "WAREHOUSE", "REG_SOUTH", "/COMP_VN/REG_SOUTH/WH_BINHDUONG/", "CC-202", "khovan@vinacore.vn"),
            ("FIN_HQ", "Khối Tài chính Kế toán HQ", "DEPARTMENT", "COMP_VN", "/COMP_VN/FIN_HQ/", "CC-301", "ketoan@vinacore.vn")
        };
        var existingUnits = (await db.OrgScopeUnits.Where(u => u.OrgId == orgId).Select(u => u.UnitCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, type, parent, path, cc, mgr) in scopeDefs)
        {
            if (!existingUnits.Contains(code))
            {
                db.OrgScopeUnits.Add(new OrgScopeUnit
                {
                    OrgId = orgId,
                    UnitCode = code,
                    UnitName = name,
                    UnitType = type,
                    ParentUnitCode = parent,
                    MaterializedPath = path,
                    CostCenterCode = cc,
                    ManagerUserKey = mgr,
                    IsActive = true,
                    CreatedAtUtc = now.AddDays(-90)
                });
                existingUnits.Add(code);
            }
        }

        // 1. Roles (10 enterprise roles with hierarchy, risk level, approval limits, JIT limits)
        var roleDefs = new (string Code, string Name, string Desc, string Type, string? Parent, string Risk, decimal? MaxAmt, bool BreakGlass, int? MaxJit, string Owner)[]
        {
            ("ADMIN", "Quản trị hệ thống", "Toàn quyền quản trị cấu hình và ma trận phân quyền", "SYSTEM", null, "CRITICAL", 5_000_000_000m, true, 4, "admin@minisso.dev"),
            ("DEALER", "Đại lý ủy quyền", "Cổng đại lý đặt xe, đặt phụ tùng và gửi yêu cầu bảo hành", "BUSINESS", null, "LOW", 100_000_000m, false, 72, "hung.dang@vinacore.vn"),
            ("SALES", "Kinh doanh & Hợp đồng", "Quản lý phân bổ xe, hợp đồng và phê duyệt chiết khấu", "BUSINESS", "DEALER", "MEDIUM", 500_000_000m, false, 48, "sales@minisso.dev"),
            ("ACCOUNTANT", "Kế toán trưởng", "Phát hành hóa đơn điện tử VAT, bảo lãnh & thanh toán", "BUSINESS", null, "CRITICAL", 2_000_000_000m, true, 12, "ketoan@vinacore.vn"),
            ("WAREHOUSE", "Quản lý Kho vận", "Kiểm kê kho phụ tùng, ghép VIN và điều phối giao xe", "BUSINESS", null, "MEDIUM", 300_000_000m, false, 48, "khovan@vinacore.vn"),
            ("SERVICE_MGR", "Quản lý Dịch vụ Xưởng", "Tiếp nhận, nghiệm thu và đóng lệnh sửa chữa xưởng", "BUSINESS", null, "HIGH", 250_000_000m, false, 24, "dung.pham@vinacore.vn"),
            ("WARRANTY_SPEC", "Chuyên viên Bảo hành", "Lập và thẩm định hồ sơ yêu cầu bảo hành hãng", "BUSINESS", null, "HIGH", 150_000_000m, false, 24, "giang.hoang@vinacore.vn"),
            ("AUDITOR", "Kiểm toán & Giám sát", "Giám sát nhật ký bất biến, ma trận SoD và hồ sơ rà soát", "SYSTEM", null, "MEDIUM", null, false, 72, "hanh.vu@vinacore.vn"),
            ("PO_CREATOR", "Chuyên viên Mua hàng (PO)", "Khởi tạo đề nghị mua hàng và đơn đặt hàng NCC", "BUSINESS", null, "MEDIUM", 200_000_000m, false, 72, "binh.tran@vinacore.vn"),
            ("PO_APPROVER", "Trưởng phòng Phê duyệt Mua hàng", "Phê duyệt đơn đặt hàng và giải ngân thanh toán NCC", "BUSINESS", null, "CRITICAL", 1_500_000_000m, true, 8, "minh.ngo@vinacore.vn")
        };
        var existingRoles = (await db.Roles.Where(r => r.OrgId == orgId).Select(r => r.Code).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, desc, type, parent, risk, maxAmt, bg, maxJit, owner) in roleDefs)
        {
            if (!existingRoles.Contains(code))
            {
                db.Roles.Add(new Role
                {
                    OrgId = orgId,
                    Code = code,
                    Name = name,
                    Description = desc,
                    RoleType = type,
                    ParentRoleCode = parent,
                    RiskLevel = risk,
                    MaxApprovalAmountVnd = maxAmt,
                    RequireMfaForAssign = risk is "CRITICAL" or "HIGH",
                    AllowBreakGlass = bg,
                    MaxJitHours = maxJit,
                    OwnerUserKey = owner,
                    IsReviewRequired = true,
                    IsActive = true,
                    UpdatedAtUtc = now
                });
                existingRoles.Add(code);
            }
        }

        // 2. Permissions (32 permissions including PO & Payment SoD pairs)
        var permDefs = new (string Code, string Name, string Module, string ResType, string Verb, string DataClass, int Risk, bool ReqScope)[]
        {
            ("VEHICLE.VIEW", "Xem danh mục xe", "Vehicle", "VEHICLE", "VIEW", "INTERNAL", 10, false),
            ("VEHICLE.ALLOCATE", "Phân bổ xe đại lý", "Vehicle", "VEHICLE", "UPDATE", "INTERNAL", 45, true),
            ("VEHICLE.MAPVIN", "Ghép số khung VIN vào đơn", "Vehicle", "VEHICLE", "UPDATE", "INTERNAL", 40, true),
            ("VEHICLE.DELIVER", "Giao xe đại lý", "Vehicle", "VEHICLE", "APPROVE", "FINANCIAL_CRITICAL", 65, true),
            ("PARTS.VIEW", "Xem danh mục & tồn phụ tùng", "Parts", "PARTS", "VIEW", "INTERNAL", 10, false),
            ("PARTS.ORDER.CREATE", "Tạo đơn phụ tùng", "Parts", "ORDER", "CREATE", "INTERNAL", 30, true),
            ("PARTS.ORDER.CONFIRM", "Duyệt đơn phụ tùng", "Parts", "ORDER", "APPROVE", "FINANCIAL_CRITICAL", 70, true),
            ("PARTS.STOCK.ADJUST", "Điều chỉnh kiểm kê phụ tùng", "Parts", "PARTS", "UPDATE", "FINANCIAL_CRITICAL", 75, true),
            ("SALES.ORDER.CREATE", "Lập đơn đặt hàng xe (SO)", "Sales", "ORDER", "CREATE", "BASIC_PII", 35, true),
            ("SALES.ORDER.APPROVE", "Phê duyệt đơn đặt hàng xe", "Sales", "ORDER", "APPROVE", "FINANCIAL_CRITICAL", 75, true),
            ("SALES.CONTRACT.SIGN", "Ký duyệt hợp đồng phân phối", "Sales", "CONTRACT", "SIGN", "SENSITIVE_PII", 85, true),
            ("SALES.DISCOUNT.APPROVE", "Phê duyệt chiết khấu bán hàng", "Sales", "ORDER", "APPROVE", "FINANCIAL_CRITICAL", 80, true),
            ("FINANCE.INVOICE.ISSUE", "Phát hành hóa đơn điện tử VAT", "Finance", "INVOICE", "SIGN", "FINANCIAL_CRITICAL", 90, true),
            ("FINANCE.PAYMENT.APPROVE", "Duyệt thu chi & giải ngân", "Finance", "PAYMENT", "APPROVE", "FINANCIAL_CRITICAL", 95, true),
            ("FINANCE.GUARANTEE.MANAGE", "Quản lý bảo lãnh ngân hàng", "Finance", "GUARANTEE", "UPDATE", "FINANCIAL_CRITICAL", 85, false),
            ("SERVICE.RO.CREATE", "Tiếp nhận & mở lệnh sửa chữa (RO)", "Service", "RO", "CREATE", "BASIC_PII", 30, true),
            ("SERVICE.RO.CLOSE", "Nghiệm thu & đóng lệnh sửa chữa", "Service", "RO", "APPROVE", "FINANCIAL_CRITICAL", 70, true),
            ("SERVICE.RO.PAID", "Xác nhận thanh toán dịch vụ xưởng", "Service", "RO", "APPROVE", "FINANCIAL_CRITICAL", 75, true),
            ("WARRANTY.CLAIM.SUBMIT", "Lập hồ sơ yêu cầu bảo hành", "Warranty", "CLAIM", "CREATE", "BASIC_PII", 35, true),
            ("WARRANTY.CLAIM.APPROVE", "Thẩm định & duyệt bảo hành hãng", "Warranty", "CLAIM", "APPROVE", "FINANCIAL_CRITICAL", 80, true),
            ("FORM.DESIGN", "Thiết kế biểu mẫu động", "Form", "FORM", "UPDATE", "INTERNAL", 40, false),
            ("FORM.PUBLISH", "Phát hành biểu mẫu", "Form", "FORM", "APPROVE", "INTERNAL", 55, false),
            ("FORM.SUBMISSION.REVIEW", "Thẩm định & duyệt hồ sơ nộp", "Form", "FORM", "APPROVE", "SENSITIVE_PII", 65, true),
            ("FORM.ALLOCATE", "Cấp số phôi ấn chỉ", "Form", "FORM", "CREATE", "INTERNAL", 50, true),
            ("HR.PAYROLL.RUN", "Tính và chốt bảng lương", "HR", "PAYROLL", "APPROVE", "SENSITIVE_PII", 95, true),
            ("HR.LEAVE.APPROVE", "Phê duyệt nghỉ phép", "HR", "LEAVE", "APPROVE", "BASIC_PII", 40, true),
            ("RBAC.POLICY.MANAGE", "Quản trị ma trận quyền", "System", "POLICY", "UPDATE", "FINANCIAL_CRITICAL", 100, false),
            ("SYSTEM.AUDIT.VIEW", "Tra cứu nhật ký kiểm toán hệ thống", "System", "AUDIT", "VIEW", "SENSITIVE_PII", 60, false),
            ("PO.CREATE", "Khởi tạo đơn mua hàng (PO)", "Procurement", "PO", "CREATE", "INTERNAL", 40, true),
            ("PO.APPROVE", "Phê duyệt đơn mua hàng (PO)", "Procurement", "PO", "APPROVE", "FINANCIAL_CRITICAL", 85, true),
            ("PAYMENT.CREATE", "Lập lệnh chi thanh toán", "Treasury", "PAYMENT", "CREATE", "FINANCIAL_CRITICAL", 70, true),
            ("PAYMENT.RELEASE", "Ký giải ngân lệnh thanh toán", "Treasury", "PAYMENT", "SIGN", "FINANCIAL_CRITICAL", 98, true)
        };
        var existingPerms = (await db.Permissions.Where(p => p.OrgId == orgId).Select(p => p.Code).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, module, resType, verb, dataClass, risk, reqScope) in permDefs)
        {
            if (!existingPerms.Contains(code))
            {
                db.Permissions.Add(new Permission
                {
                    OrgId = orgId,
                    Code = code,
                    Name = name,
                    Description = $"{name} ({module})",
                    AppCode = "VINACORE-ERP",
                    Module = module,
                    ResourceType = resType,
                    ActionVerb = verb,
                    DataClassification = dataClass,
                    RiskScore = risk,
                    RequiresScope = reqScope,
                    IsActive = true
                });
                existingPerms.Add(code);
            }
        }

        // 3. RolePermissions Matrix
        var grantsMap = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["ADMIN"] = permDefs.Select(p => p.Code).ToArray(),
            ["DEALER"] = new[] { "VEHICLE.VIEW", "PARTS.VIEW", "PARTS.ORDER.CREATE", "PARTS.ORDER.CONFIRM", "SALES.ORDER.CREATE", "SERVICE.RO.CREATE", "WARRANTY.CLAIM.SUBMIT" },
            ["SALES"] = new[] { "VEHICLE.VIEW", "VEHICLE.ALLOCATE", "VEHICLE.MAPVIN", "VEHICLE.DELIVER", "SALES.ORDER.CREATE", "SALES.ORDER.APPROVE", "SALES.CONTRACT.SIGN", "SALES.DISCOUNT.APPROVE", "FORM.ALLOCATE" },
            ["ACCOUNTANT"] = new[] { "FINANCE.INVOICE.ISSUE", "FINANCE.PAYMENT.APPROVE", "FINANCE.GUARANTEE.MANAGE", "FORM.ALLOCATE", "HR.PAYROLL.RUN", "SERVICE.RO.PAID", "PAYMENT.CREATE", "PAYMENT.RELEASE" },
            ["WAREHOUSE"] = new[] { "VEHICLE.VIEW", "VEHICLE.ALLOCATE", "VEHICLE.MAPVIN", "VEHICLE.DELIVER", "PARTS.VIEW", "PARTS.ORDER.CONFIRM", "PARTS.STOCK.ADJUST" },
            ["SERVICE_MGR"] = new[] { "SERVICE.RO.CREATE", "SERVICE.RO.CLOSE", "SERVICE.RO.PAID", "PARTS.VIEW", "PARTS.ORDER.CREATE", "WARRANTY.CLAIM.SUBMIT" },
            ["WARRANTY_SPEC"] = new[] { "VEHICLE.VIEW", "WARRANTY.CLAIM.SUBMIT", "WARRANTY.CLAIM.APPROVE", "SERVICE.RO.CREATE" },
            ["AUDITOR"] = new[] { "VEHICLE.VIEW", "PARTS.VIEW", "FORM.SUBMISSION.REVIEW", "SYSTEM.AUDIT.VIEW" },
            ["PO_CREATOR"] = new[] { "PARTS.VIEW", "PO.CREATE", "PARTS.ORDER.CREATE" },
            ["PO_APPROVER"] = new[] { "PO.APPROVE", "PARTS.ORDER.CONFIRM", "FINANCE.PAYMENT.APPROVE" }
        };
        var existingGrants = (await db.RolePermissions.Where(rp => rp.OrgId == orgId)
            .Select(rp => rp.RoleCode + "::" + rp.PermissionCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (roleCode, permCodes) in grantsMap)
        {
            foreach (var permCode in permCodes)
            {
                var key = roleCode + "::" + permCode;
                if (!existingGrants.Contains(key))
                {
                    db.RolePermissions.Add(new RolePermission { OrgId = orgId, RoleCode = roleCode, PermissionCode = permCode });
                    existingGrants.Add(key);
                }
            }
        }

        // 4. IdentityUsers Directory
        var identityDefs = new (string UserKey, string EmpCode, string Name, string Title, string Unit, string? Mgr, string EmpType, int Clear, bool Mfa, string Status, int DaysAgoLogin)[]
        {
            ("admin@minisso.dev", "VC-0001", "Quản trị viên Hệ thống", "IAM Security Architect", "COMP_VN", null, "FULLTIME", 4, true, "ACTIVE", 0),
            ("sales@minisso.dev", "VC-0002", "Trần Quốc Bảo", "Trưởng phòng Kinh doanh", "REG_NORTH", "minh.ngo@vinacore.vn", "FULLTIME", 3, true, "ACTIVE", 1),
            ("dealer@minisso.dev", "DL-0101", "Đại lý Auto Miền Bắc", "Đối tác Đại lý Cấp 1", "SR_HANOI", "sales@minisso.dev", "DEALER", 1, false, "ACTIVE", 2),
            ("ketoan@vinacore.vn", "VC-0003", "Lê Thu Hà", "Kế toán trưởng", "FIN_HQ", "admin@minisso.dev", "FULLTIME", 4, true, "ACTIVE", 0),
            ("khovan@vinacore.vn", "VC-0004", "Phạm Văn Hùng", "Trưởng ban Kho vận", "WH_BINHDUONG", "an.nguyen@vinacore.vn", "FULLTIME", 2, true, "ACTIVE", 1),
            ("an.nguyen@vinacore.vn", "VC-0005", "Nguyễn Văn An", "Giám đốc Vùng Miền Nam", "REG_SOUTH", "admin@minisso.dev", "FULLTIME", 3, true, "ACTIVE", 2),
            ("binh.tran@vinacore.vn", "VC-0006", "Trần Thanh Bình", "Chuyên viên Mua hàng & Kho", "WH_BINHDUONG", "khovan@vinacore.vn", "FULLTIME", 2, true, "ACTIVE", 3),
            ("chi.le@vinacore.vn", "VC-0007", "Lê Kim Chi", "Kế toán Tổng hợp", "FIN_HQ", "ketoan@vinacore.vn", "FULLTIME", 3, true, "ACTIVE", 1),
            ("dung.pham@vinacore.vn", "VC-0008", "Phạm Tiến Dũng", "Quản lý Xưởng Hà Nội", "SR_HANOI", "minh.ngo@vinacore.vn", "FULLTIME", 3, true, "ACTIVE", 1),
            ("giang.hoang@vinacore.vn", "VC-0009", "Hoàng Hương Giang", "Chuyên viên Bảo hành", "SR_HANOI", "dung.pham@vinacore.vn", "FULLTIME", 2, true, "ACTIVE", 4),
            ("hanh.vu@vinacore.vn", "VC-0010", "Vũ Hồng Hạnh", "Kiểm toán viên Nội bộ", "COMP_VN", "admin@minisso.dev", "FULLTIME", 4, true, "ACTIVE", 1),
            ("hung.dang@vinacore.vn", "DL-0102", "Đặng Quốc Hưng", "Giám đốc Đại lý Đông Á", "REG_SOUTH", "an.nguyen@vinacore.vn", "DEALER", 1, false, "ACTIVE", 5),
            ("khanh.bui@vinacore.vn", "VC-0011", "Bùi Duy Khánh", "Chuyên viên Kinh doanh", "SR_HANOI", "sales@minisso.dev", "FULLTIME", 2, true, "ACTIVE", 42),
            ("linh.do@vinacore.vn", "VC-0012", "Đỗ Thùy Linh", "Trưởng nhóm Bảo hành & Xưởng", "SR_HANOI", "dung.pham@vinacore.vn", "FULLTIME", 3, true, "ACTIVE", 2),
            ("minh.ngo@vinacore.vn", "VC-0013", "Ngô Quang Minh", "Giám đốc Vận hành Miền Bắc", "REG_NORTH", "admin@minisso.dev", "FULLTIME", 4, true, "ACTIVE", 0),
            ("nam.vo@vinacore.vn", "VC-0014", "Võ Hoàng Nam", "Thủ kho Phụ tùng", "WH_BINHDUONG", "khovan@vinacore.vn", "FULLTIME", 2, false, "ACTIVE", 6),
            ("thao.trinh@vinacore.vn", "VC-0015", "Trịnh Phương Thảo", "Chuyên viên Tuân thủ DPO", "COMP_VN", "hanh.vu@vinacore.vn", "FULLTIME", 3, true, "ACTIVE", 1)
        };
        var existingIdUsers = (await db.IdentityUsers.Where(u => u.OrgId == orgId).Select(u => u.UserKey).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (uk, emp, name, title, unit, mgr, empType, clr, mfa, status, daysAgo) in identityDefs)
        {
            if (!existingIdUsers.Contains(uk))
            {
                db.IdentityUsers.Add(new IdentityUser
                {
                    OrgId = orgId,
                    UserKey = uk,
                    EmployeeCode = emp,
                    FullName = name,
                    JobTitle = title,
                    DepartmentUnitCode = unit,
                    ManagerUserKey = mgr,
                    EmploymentType = empType,
                    ClearanceLevel = clr,
                    MfaEnabled = mfa,
                    Status = status,
                    LastLoginUtc = now.AddDays(-daysAgo),
                    LastReviewedUtc = now.AddDays(-30)
                });
                existingIdUsers.Add(uk);
            }
        }

        // 5. UserRole Assignments (17+ users, including PO_CREATOR + PO_APPROVER overlap for real SoD demo)
        var userRoleDefs = new (string UserKey, string RoleCode, string? Scope)[]
        {
            ("admin@minisso.dev", "ADMIN", "COMP_VN"),
            ("sales@minisso.dev", "SALES", "REG_NORTH"),
            ("dealer@minisso.dev", "DEALER", "SR_HANOI"),
            ("ketoan@vinacore.vn", "ACCOUNTANT", "FIN_HQ"),
            ("khovan@vinacore.vn", "WAREHOUSE", "WH_BINHDUONG"),
            ("an.nguyen@vinacore.vn", "SALES", "REG_SOUTH"),
            ("an.nguyen@vinacore.vn", "SERVICE_MGR", "REG_SOUTH"),
            ("binh.tran@vinacore.vn", "WAREHOUSE", "WH_BINHDUONG"),
            ("binh.tran@vinacore.vn", "PO_CREATOR", "WH_BINHDUONG"),
            ("binh.tran@vinacore.vn", "PO_APPROVER", "WH_BINHDUONG"),
            ("chi.le@vinacore.vn", "ACCOUNTANT", "FIN_HQ"),
            ("dung.pham@vinacore.vn", "SERVICE_MGR", "SR_HANOI"),
            ("giang.hoang@vinacore.vn", "WARRANTY_SPEC", "SR_HANOI"),
            ("hanh.vu@vinacore.vn", "AUDITOR", "COMP_VN"),
            ("hung.dang@vinacore.vn", "DEALER", "REG_SOUTH"),
            ("khanh.bui@vinacore.vn", "SALES", "SR_HANOI"),
            ("linh.do@vinacore.vn", "WARRANTY_SPEC", "SR_HANOI"),
            ("linh.do@vinacore.vn", "SERVICE_MGR", "SR_HANOI"),
            ("minh.ngo@vinacore.vn", "ADMIN", "REG_NORTH"),
            ("nam.vo@vinacore.vn", "WAREHOUSE", "WH_BINHDUONG"),
            ("thao.trinh@vinacore.vn", "AUDITOR", "COMP_VN")
        };
        var existingUserRoles = (await db.UserRoles.Where(ur => ur.OrgId == orgId)
            .Select(ur => ur.UserKey + "::" + ur.RoleCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (userKey, roleCode, scope) in userRoleDefs)
        {
            var key = userKey + "::" + roleCode;
            if (!existingUserRoles.Contains(key))
            {
                db.UserRoles.Add(new UserRole
                {
                    OrgId = orgId,
                    UserKey = userKey,
                    RoleCode = roleCode,
                    ScopeUnitCode = scope,
                    AssignmentSource = "DIRECT_ADMIN",
                    ValidFromUtc = now.AddDays(-60),
                    Status = "ACTIVE",
                    GrantedBy = "admin@minisso.dev",
                    GrantReason = "Khởi tạo phân quyền chuẩn doanh nghiệp",
                    CreatedAtUtc = now.AddDays(-60)
                });
                existingUserRoles.Add(key);
            }
        }

        await UpsertGlobalAdminsAsync(db, orgId, now);

        // 6. SodConflictRules
        var sodDefs = new (string Code, string Name, string Desc, string Type, string Left, string Right, string Sev, string Mode, string Ref, string Mit)[]
        {
            ("SOD-PO-01", "Xung đột Lập & Duyệt Đơn mua hàng (PO)", "Cùng 1 nhân sự không được vừa tạo PO vừa tự phê duyệt PO", "PERM_PAIR", "PO.CREATE", "PO.APPROVE", "CRITICAL", "HARD_BLOCK", "VAS / ISO27001 A.5.15", "Tách vai trò PO_CREATOR và PO_APPROVER cho 2 cá nhân độc lập"),
            ("SOD-PAY-01", "Xung đột Lập & Giải ngân Thanh toán", "Ngăn chặn gian lận chi tiền: người lập lệnh chi không được tự ký giải ngân", "PERM_PAIR", "PAYMENT.CREATE", "PAYMENT.RELEASE", "CRITICAL", "HARD_BLOCK", "Luật Kế toán VAS / TT78", "Bắt buộc Dual Sign-off giữa Kế toán viên và Kế toán trưởng"),
            ("SOD-FIN-01", "Xung đột Phát hành HĐĐT & Duyệt Chi", "Tách bạch quyền xuất hóa đơn VAT và duyệt giải ngân", "PERM_PAIR", "FINANCE.INVOICE.ISSUE", "FINANCE.PAYMENT.APPROVE", "CRITICAL", "REQUIRE_MITIGATION", "NĐ 70/2025 & VAS", "Đối soát chứng từ ngân hàng cuối ngày bởi Kiểm soát nội bộ"),
            ("SOD-SLS-01", "Xung đột Lập & Duyệt Đơn hàng Xe (SO)", "Nhân viên lập đơn SO không được tự phê duyệt đơn hàng", "PERM_PAIR", "SALES.ORDER.CREATE", "SALES.ORDER.APPROVE", "HIGH", "REQUIRE_MITIGATION", "ISO27001 A.5.15", "Phê duyệt cấp quản lý vùng đối với đơn chiết khấu > 3%"),
            ("SOD-WRT-01", "Xung đột Lập & Thẩm định Bảo hành", "Kỹ thuật viên lập hồ sơ bảo hành không tự phê duyệt chi trả hãng", "PERM_PAIR", "WARRANTY.CLAIM.SUBMIT", "WARRANTY.CLAIM.APPROVE", "HIGH", "WARN_ONLY", "Kiểm soát Bảo hành", "Kiểm tra chéo hồ sơ ảnh & phụ tùng lỗi hàng tuần"),
            ("SOD-HR-01", "Xung đột Chốt Bảng lương & Duyệt Giải ngân", "Người chạy bảng lương không đồng thời giữ quyền giải ngân ngân hàng", "PERM_PAIR", "HR.PAYROLL.RUN", "FINANCE.PAYMENT.APPROVE", "CRITICAL", "REQUIRE_MITIGATION", "PDPL 2026 / VAS", "Yêu cầu Giám đốc tài chính ký phê duyệt bảng tổng hợp lương")
        };
        var existingSods = (await db.SodConflictRules.Where(s => s.OrgId == orgId).Select(s => s.RuleCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, desc, type, left, right, sev, mode, cref, mit) in sodDefs)
        {
            if (!existingSods.Contains(code))
            {
                db.SodConflictRules.Add(new SodConflictRule
                {
                    OrgId = orgId,
                    RuleCode = code,
                    RuleName = name,
                    Description = desc,
                    ConflictType = type,
                    LeftCode = left,
                    RightCode = right,
                    Severity = sev,
                    EnforcementMode = mode,
                    ComplianceRef = cref,
                    MitigationNote = mit,
                    IsActive = true,
                    CreatedAtUtc = now.AddDays(-60)
                });
                existingSods.Add(code);
            }
        }

        // 7. AbacPolicyRules
        var abacDefs = new (string Code, string Name, string Desc, string Pattern, string Effect, int Prio, decimal? MaxAmt, int? StartH, int? EndH, bool Mfa, bool NoSelf, string? IpPrefix, string? RestrictEmp)[]
        {
            ("ABAC-NO-SELF-APPROVE", "Chống tự phê duyệt giao dịch", "Người khởi tạo chứng từ không được tự phê duyệt hoặc giải ngân", "*.APPROVE", "ALLOW", 10, null, null, null, false, true, null, null),
            ("ABAC-FIN-OFFICE-HOURS", "Khung giờ & MFA Tài chính", "Các giao dịch tài chính chỉ cho phép từ 07:00-19:00 giờ VN và bắt buộc MFA", "FINANCE.*", "ALLOW", 20, 2_000_000_000m, 7, 19, true, true, null, null),
            ("ABAC-DEALER-PAYROLL-DENY", "Chặn tuyệt đối Đại lý truy cập Lương", "Explicit DENY đối với tài khoản DEALER/CONTRACTOR trên phân hệ HR", "HR.*", "DENY", 5, null, null, null, false, false, null, "DEALER,CONTRACTOR"),
            ("ABAC-DISCOUNT-LIMIT", "Giới hạn ngưỡng duyệt chiết khấu", "Ngưỡng duyệt giao dịch tối đa 500 triệu VNĐ ở cấp thông thường", "SALES.DISCOUNT.APPROVE", "ALLOW", 30, 500_000_000m, 7, 21, false, true, null, null)
        };
        var existingAbac = (await db.AbacPolicyRules.Where(a => a.OrgId == orgId).Select(a => a.PolicyCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, desc, pat, eff, prio, maxAmt, sh, eh, mfa, noSelf, ip, rest) in abacDefs)
        {
            if (!existingAbac.Contains(code))
            {
                db.AbacPolicyRules.Add(new AbacPolicyRule
                {
                    OrgId = orgId,
                    PolicyCode = code,
                    PolicyName = name,
                    Description = desc,
                    TargetPermissionPattern = pat,
                    Effect = eff,
                    Priority = prio,
                    MaxAmountVnd = maxAmt,
                    AllowedStartHourVn = sh,
                    AllowedEndHourVn = eh,
                    RequireMfa = mfa,
                    DenySelfApproval = noSelf,
                    AllowedIpPrefix = ip,
                    RestrictedEmploymentTypes = rest,
                    IsActive = true,
                    UpdatedAtUtc = now
                });
                existingAbac.Add(code);
            }
        }

        // 8. AccessRequests (JIT Workflow Demo)
        var reqDefs = new AccessRequest[]
        {
            new()
            {
                OrgId = orgId, RequestNo = "AR-202612-0001", RequesterUserKey = "khanh.bui@vinacore.vn",
                TargetUserKey = "khanh.bui@vinacore.vn", RoleCode = "SERVICE_MGR", ScopeUnitCode = "SR_HANOI",
                DurationHours = 24, BusinessReason = "Hỗ trợ nghiệm thu lệnh sửa chữa cuối tháng tại xưởng Hà Nội",
                Status = "Requested", CreatedAtUtc = now.AddHours(-3)
            },
            new()
            {
                OrgId = orgId, RequestNo = "AR-202612-0002", RequesterUserKey = "nam.vo@vinacore.vn",
                TargetUserKey = "nam.vo@vinacore.vn", RoleCode = "PO_CREATOR", ScopeUnitCode = "WH_BINHDUONG",
                DurationHours = 48, BusinessReason = "Tạo đơn đặt phụ tùng bổ sung định kỳ kho Bình Dương",
                Status = "ManagerApproved", ManagerApprovedBy = "khovan@vinacore.vn", ManagerApprovedAtUtc = now.AddHours(-2),
                CreatedAtUtc = now.AddHours(-6)
            },
            new()
            {
                OrgId = orgId, RequestNo = "AR-202612-0003", RequesterUserKey = "chi.le@vinacore.vn",
                TargetUserKey = "chi.le@vinacore.vn", RoleCode = "PO_APPROVER", ScopeUnitCode = "FIN_HQ",
                DurationHours = 8, BusinessReason = "Cấp quyền tạm thời duyệt đơn PO trong lúc trưởng phòng công tác",
                Status = "SecurityApproved", SodConflictSummary = "Cảnh báo SoD: FIN_HQ có quyền thanh toán đồng thời", SodSeverity = "HIGH",
                ManagerApprovedBy = "ketoan@vinacore.vn", ManagerApprovedAtUtc = now.AddHours(-4),
                SecurityApprovedBy = "admin@minisso.dev", SecurityApprovedAtUtc = now.AddHours(-1),
                CreatedAtUtc = now.AddHours(-8)
            },
            new()
            {
                OrgId = orgId, RequestNo = "AR-202612-0004", RequesterUserKey = "giang.hoang@vinacore.vn",
                TargetUserKey = "giang.hoang@vinacore.vn", RoleCode = "SERVICE_MGR", ScopeUnitCode = "SR_HANOI",
                DurationHours = 12, BusinessReason = "Kiểm tra đối soát lệnh bảo hành gắn RO xưởng Hà Nội",
                Status = "Provisioned", ManagerApprovedBy = "dung.pham@vinacore.vn", ManagerApprovedAtUtc = now.AddHours(-5),
                SecurityApprovedBy = "admin@minisso.dev", SecurityApprovedAtUtc = now.AddHours(-4),
                ProvisionedAtUtc = now.AddHours(-4), ExpiresAtUtc = now.AddHours(8),
                CreatedAtUtc = now.AddHours(-9)
            },
            new()
            {
                OrgId = orgId, RequestNo = "AR-202611-0098", RequesterUserKey = "hung.dang@vinacore.vn",
                TargetUserKey = "hung.dang@vinacore.vn", RoleCode = "WAREHOUSE", ScopeUnitCode = "REG_SOUTH",
                DurationHours = 4, BusinessReason = "Truy cập JIT xem tồn kho phụ tùng đợt kiểm kê tháng 11",
                Status = "AutoRevoked", ManagerApprovedBy = "an.nguyen@vinacore.vn", ManagerApprovedAtUtc = now.AddDays(-5),
                SecurityApprovedBy = "admin@minisso.dev", SecurityApprovedAtUtc = now.AddDays(-5),
                ProvisionedAtUtc = now.AddDays(-5), ExpiresAtUtc = now.AddDays(-5).AddHours(4), RevokedAtUtc = now.AddDays(-5).AddHours(4),
                CreatedAtUtc = now.AddDays(-5).AddHours(-1)
            }
        };
        var existingReqs = (await db.AccessRequests.Where(r => r.OrgId == orgId).Select(r => r.RequestNo).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var req in reqDefs)
        {
            if (!existingReqs.Contains(req.RequestNo))
            {
                db.AccessRequests.Add(req);
                existingReqs.Add(req.RequestNo);
            }
        }

        // 9. AccessReviewCampaigns & Items
        if (!await db.AccessReviewCampaigns.AnyAsync(c => c.OrgId == orgId && c.Code == "REC-Q4-2026"))
        {
            var camp = new AccessReviewCampaign
            {
                OrgId = orgId,
                Code = "REC-Q4-2026",
                Name = "Chiến dịch Rà soát Quyền Định kỳ Quý 4/2026",
                Quarter = "Q4-2026",
                ScopeFilter = "Toàn bộ vai trò HIGH & CRITICAL",
                Status = "IN_PROGRESS",
                DueDateUtc = now.AddDays(12),
                CreatedBy = "hanh.vu@vinacore.vn",
                CreatedAtUtc = now.AddDays(-5)
            };
            db.AccessReviewCampaigns.Add(camp);
            await db.SaveChangesAsync();

            var reviewSeeds = new (string UserKey, string RoleCode, string Risk, bool Sod, string Decision, string? Comment, string? By)[]
            {
                ("admin@minisso.dev", "ADMIN", "CRITICAL", true, "CERTIFY", "Quản trị viên hệ thống chính thức", "hanh.vu@vinacore.vn"),
                ("ketoan@vinacore.vn", "ACCOUNTANT", "CRITICAL", true, "CERTIFY", "Áp dụng kiểm soát đối soát cuối ngày", "hanh.vu@vinacore.vn"),
                ("binh.tran@vinacore.vn", "PO_APPROVER", "CRITICAL", true, "PENDING", null, null),
                ("an.nguyen@vinacore.vn", "SERVICE_MGR", "HIGH", true, "PENDING", null, null),
                ("dung.pham@vinacore.vn", "SERVICE_MGR", "HIGH", false, "CERTIFY", "Trưởng xưởng Hà Nội đang đương nhiệm", "minh.ngo@vinacore.vn"),
                ("linh.do@vinacore.vn", "WARRANTY_SPEC", "HIGH", true, "PENDING", null, null),
                ("minh.ngo@vinacore.vn", "ADMIN", "CRITICAL", true, "CERTIFY", "Giám đốc vận hành miền Bắc", "hanh.vu@vinacore.vn")
            };
            foreach (var (uk, rc, risk, sod, dec, cmt, by) in reviewSeeds)
            {
                db.AccessReviewItems.Add(new AccessReviewItem
                {
                    OrgId = orgId,
                    CampaignId = camp.Id,
                    UserKey = uk,
                    RoleCode = rc,
                    RiskLevel = risk,
                    HasSodConflict = sod,
                    Decision = dec,
                    ReviewerUserKey = "hanh.vu@vinacore.vn",
                    ReviewerComment = cmt,
                    DecidedBy = by,
                    DecidedAtUtc = dec == "PENDING" ? null : now.AddDays(-2)
                });
            }
        }

        // 9b. BreakGlassSessions (Emergency 2-4h Elevation with Dual Approval & Mandatory Post-Mortem)
        var bgDefs = new BreakGlassSession[]
        {
            new()
            {
                OrgId = orgId, SessionNo = "BG-202612-0001", UserKey = "dung.pham@vinacore.vn",
                RoleCode = "ACCOUNTANT", ScopeUnitCode = "SR_HANOI", IncidentTicketNo = "INC-9042",
                Reason = "Khắc phục sự cố chốt sổ hóa đơn VAT cuối ngày tại Showroom Hà Nội khi kế toán nghỉ đột xuất",
                DurationMinutes = 120, Status = "REQUESTED", RequestedBy = "dung.pham@vinacore.vn",
                CreatedAtUtc = now.AddMinutes(-35)
            },
            new()
            {
                OrgId = orgId, SessionNo = "BG-202612-0002", UserKey = "sales@minisso.dev",
                RoleCode = "ADMIN", ScopeUnitCode = "REG_NORTH", IncidentTicketNo = "INC-9038",
                Reason = "Sự cố P1 lỗi đồng bộ phân quyền kho xe miền Bắc cần quyền cấu hình khẩn cấp",
                DurationMinutes = 180, Status = "PENDING_L2", RequestedBy = "sales@minisso.dev",
                FirstApprover = "minh.ngo@vinacore.vn", FirstApprovedAtUtc = now.AddMinutes(-18),
                CreatedAtUtc = now.AddMinutes(-45)
            },
            new()
            {
                OrgId = orgId, SessionNo = "BG-202612-0003", UserKey = "chi.le@vinacore.vn",
                RoleCode = "PO_APPROVER", ScopeUnitCode = "FIN_HQ", IncidentTicketNo = "INC-9011",
                Reason = "Xử lý giải ngân đơn hàng phụ tùng khẩn cho lô xe bảo hành trong ca tối",
                DurationMinutes = 120, Status = "ACTIVE_EMERGENCY", RequestedBy = "chi.le@vinacore.vn",
                FirstApprover = "ketoan@vinacore.vn", FirstApprovedAtUtc = now.AddMinutes(-50),
                SecondApprover = "admin@minisso.dev", SecondApprovedAtUtc = now.AddMinutes(-40),
                ActivatedAtUtc = now.AddMinutes(-40), ExpiresAtUtc = now.AddMinutes(80),
                CreatedAtUtc = now.AddMinutes(-65)
            },
            new()
            {
                OrgId = orgId, SessionNo = "BG-202612-0004", UserKey = "giang.hoang@vinacore.vn",
                RoleCode = "ACCOUNTANT", ScopeUnitCode = "SR_HANOI", IncidentTicketNo = "INC-8994",
                Reason = "Kiểm tra đối soát chứng từ thanh toán bảo hành khẩn cuối tháng",
                DurationMinutes = 120, Status = "POST_REVIEW_PENDING", RequestedBy = "giang.hoang@vinacore.vn",
                FirstApprover = "dung.pham@vinacore.vn", FirstApprovedAtUtc = now.AddHours(-5),
                SecondApprover = "admin@minisso.dev", SecondApprovedAtUtc = now.AddHours(-4.8),
                ActivatedAtUtc = now.AddHours(-4.8), ExpiresAtUtc = now.AddHours(-2.8), ClosedAtUtc = now.AddHours(-2.8),
                CreatedAtUtc = now.AddHours(-5.5)
            },
            new()
            {
                OrgId = orgId, SessionNo = "BG-202611-0087", UserKey = "ketoan@vinacore.vn",
                RoleCode = "ADMIN", ScopeUnitCode = "FIN_HQ", IncidentTicketNo = "INC-8910",
                Reason = "Xử lý khẩn cấp cấp lại khóa ký hóa đơn điện tử TT78 kỳ khóa sổ tháng 11",
                DurationMinutes = 120, Status = "AUDITED_CLOSED", RequestedBy = "ketoan@vinacore.vn",
                FirstApprover = "minh.ngo@vinacore.vn", FirstApprovedAtUtc = now.AddDays(-3).AddHours(-1),
                SecondApprover = "admin@minisso.dev", SecondApprovedAtUtc = now.AddDays(-3),
                ActivatedAtUtc = now.AddDays(-3), ExpiresAtUtc = now.AddDays(-3).AddHours(2), ClosedAtUtc = now.AddDays(-3).AddHours(2),
                PostReviewBy = "hanh.vu@vinacore.vn", PostReviewAtUtc = now.AddDays(-2), PostReviewStatus = "PASSED",
                PostReviewNotes = "Đã đối chiếu 100% nhật ký Audit Hash-Chain với phiếu sự cố INC-8910, không phát sinh bất thường.",
                CreatedAtUtc = now.AddDays(-3).AddHours(-2)
            }
        };
        var existingBgs = (await db.BreakGlassSessions.Where(b => b.OrgId == orgId).Select(b => b.SessionNo).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var bg in bgDefs)
        {
            if (!existingBgs.Contains(bg.SessionNo))
            {
                db.BreakGlassSessions.Add(bg);
                existingBgs.Add(bg.SessionNo);
            }
        }

        // 10. Append-Only Audit Logs with Hash Chain
        var auditDefs = new (string Action, string Actor, string Target, string Detail, bool? Allowed, int MinsAgo)[]
        {
            ("ROLE.CREATE", "admin@minisso.dev", "SERVICE_MGR", "Khởi tạo vai trò Quản lý Dịch vụ Xưởng", true, 480),
            ("ROLE.CREATE", "admin@minisso.dev", "WARRANTY_SPEC", "Khởi tạo vai trò Chuyên viên Bảo hành", true, 460),
            ("ROLE.CREATE", "admin@minisso.dev", "AUDITOR", "Khởi tạo vai trò Kiểm toán & Giám sát", true, 440),
            ("PERMISSION.CREATE", "admin@minisso.dev", "WARRANTY.CLAIM.APPROVE", "[Warranty] Thẩm định & duyệt bảo hành hãng", true, 420),
            ("PERMISSION.CREATE", "admin@minisso.dev", "FINANCE.INVOICE.ISSUE", "[Finance] Phát hành hóa đơn điện tử VAT", true, 400),
            ("GRANT", "admin@minisso.dev", "ADMIN → RBAC.POLICY.MANAGE", "Khởi tạo ma trận phân quyền mặc định", true, 360),
            ("GRANT", "admin@minisso.dev", "ACCOUNTANT → FINANCE.PAYMENT.APPROVE", "Cấp quyền duyệt thu chi & giải ngân", true, 320),
            ("GRANT", "admin@minisso.dev", "SERVICE_MGR → SERVICE.RO.CLOSE", "Cấp quyền nghiệm thu lệnh sửa chữa", true, 290),
            ("GRANT", "admin@minisso.dev", "WARRANTY_SPEC → WARRANTY.CLAIM.APPROVE", "Cấp quyền thẩm định bảo hành hãng", true, 260),
            ("ASSIGN", "admin@minisso.dev", "sales@minisso.dev → SALES", "Gán vai trò Kinh doanh & Hợp đồng", true, 220),
            ("ASSIGN", "admin@minisso.dev", "an.nguyen@vinacore.vn → SERVICE_MGR", "Kiêm nhiệm quản lý dịch vụ xưởng khu vực Nam", true, 180),
            ("ASSIGN", "admin@minisso.dev", "giang.hoang@vinacore.vn → WARRANTY_SPEC", "Phân công thẩm định hồ sơ bảo hành", true, 150),
            ("ASSIGN", "minh.ngo@vinacore.vn", "hanh.vu@vinacore.vn → AUDITOR", "Cấp quyền kiểm toán viên nội bộ", true, 120),
            ("CHECK", "gateway-svc", "dealer@minisso.dev :: PARTS.ORDER.CONFIRM", "Kiểm tra quyền duyệt đơn phụ tùng", true, 90),
            ("CHECK", "gateway-svc", "dealer@minisso.dev :: HR.PAYROLL.RUN", "Mô hình ALLOW: chưa được cấp quyền", false, 70),
            ("CHECK", "minihtc-api", "dung.pham@vinacore.vn :: SERVICE.RO.CLOSE", "Đóng lệnh sửa chữa RO-2604-0088", true, 45),
            ("CHECK", "miniform-api", "ketoan@vinacore.vn :: FORM.ALLOCATE", "Cấp phát số phôi hóa đơn GTGT", true, 25),
            ("CHECK", "minihtc-api", "hanh.vu@vinacore.vn :: FINANCE.PAYMENT.APPROVE", "Mô hình ALLOW: AUDITOR chỉ được xem, không có quyền giải ngân", false, 10)
        };
        var existingAudits = (await db.AuditLogs.Where(a => a.OrgId == orgId)
            .Select(a => a.Action + "::" + a.Target).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        string? prevHash = await db.AuditLogs.Where(a => a.OrgId == orgId)
            .OrderByDescending(a => a.Id)
            .Select(a => a.EntryHash)
            .FirstOrDefaultAsync();

        foreach (var (action, actor, target, detail, allowed, minsAgo) in auditDefs)
        {
            var key = action + "::" + target;
            if (!existingAudits.Contains(key))
            {
                var ts = SecurityUtil.TruncateToMicroseconds(now.AddMinutes(-minsAgo));
                var entryHash = SecurityUtil.ComputeAuditEntryHash(prevHash, orgId, action, actor, target, detail, allowed, ts);
                db.AuditLogs.Add(new RbacAuditLog
                {
                    OrgId = orgId,
                    Action = action,
                    Actor = actor,
                    Target = target,
                    Detail = detail,
                    Allowed = allowed,
                    AppCode = "MINIRBAC",
                    CorrelationId = "seed-" + Math.Abs(key.GetHashCode()).ToString("x8"),
                    IpAddress = "10.10.0.1",
                    PrevHash = prevHash,
                    EntryHash = entryHash,
                    CreatedAt = ts
                });
                prevHash = entryHash;
                existingAudits.Add(key);
            }
        }

        await db.SaveChangesAsync();
    }

    private static async Task UpsertGlobalAdminsAsync(AppDbContext db, Guid orgId, DateTime now)
    {
        var admins = new (string Email, string EmpCode, string FullName)[]
        {
            ("kientlt59@mmail.com", "VC-9001", "Kien Admin"),
            ("kientlt59@gmail.com", "VC-9004", "Kien Admin (Gmail)"),
            ("tltkien1705@gmail.com", "VC-9002", "Kien TLT Admin"),
            ("vun75584@gmail.com", "VC-9003", "Vu Admin")
        };

        foreach (var (email, empCode, fullName) in admins)
        {
            var emailLow = email.ToLowerInvariant();
            var idUser = await db.IdentityUsers
                .FirstOrDefaultAsync(u => u.OrgId == orgId && u.UserKey.ToLower() == emailLow);
            if (idUser is null)
            {
                db.IdentityUsers.Add(new IdentityUser
                {
                    OrgId = orgId,
                    UserKey = email,
                    EmployeeCode = empCode,
                    FullName = fullName,
                    JobTitle = "Global Administrator",
                    DepartmentUnitCode = "COMP_VN",
                    ManagerUserKey = null,
                    EmploymentType = "FULLTIME",
                    ClearanceLevel = 4,
                    MfaEnabled = true,
                    Status = "ACTIVE",
                    LastLoginUtc = now,
                    LastReviewedUtc = now
                });
            }
            else
            {
                idUser.Status = "ACTIVE";
                if (idUser.ClearanceLevel < 4) idUser.ClearanceLevel = 4;
                if (string.IsNullOrWhiteSpace(idUser.FullName)) idUser.FullName = fullName;
                if (string.IsNullOrWhiteSpace(idUser.DepartmentUnitCode)) idUser.DepartmentUnitCode = "COMP_VN";
            }

            var userRole = await db.UserRoles
                .FirstOrDefaultAsync(ur => ur.OrgId == orgId && ur.UserKey.ToLower() == emailLow && ur.RoleCode == "ADMIN");
            if (userRole is null)
            {
                db.UserRoles.Add(new UserRole
                {
                    OrgId = orgId,
                    UserKey = email,
                    RoleCode = "ADMIN",
                    ScopeUnitCode = "COMP_VN",
                    AssignmentSource = "DIRECT_ADMIN",
                    ValidFromUtc = now,
                    Status = "ACTIVE",
                    GrantedBy = "admin@minisso.dev",
                    GrantReason = "Global Admin Bootstrap",
                    CreatedAtUtc = now
                });
            }
            else
            {
                userRole.Status = "ACTIVE";
                userRole.RevokedAtUtc = null;
                userRole.RevokedBy = null;
                userRole.ValidToUtc = null;
            }
        }
    }

    private static async Task MigrateSchemaAsync(AppDbContext db)
    {
        if (db.Database.IsNpgsql())
        {
            var stmts = new[]
            {
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "OrgCode" text NOT NULL DEFAULT '';""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "ApiKeyHash" text NULL;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "TaxCode" text NULL;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "PlanTier" text NOT NULL DEFAULT 'ENTERPRISE';""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "MaxSeats" integer NOT NULL DEFAULT 100;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "MonthlyApiQuota" bigint NOT NULL DEFAULT 1000000;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "MonthlyBaseFeeVnd" numeric NOT NULL DEFAULT 4500000;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "SsoTenantSlug" text NULL;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "DpoName" text NULL;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "DpoEmail" text NULL;""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "ComplianceProfile" text NOT NULL DEFAULT 'VN_PDPL_2026';""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "Status" text NOT NULL DEFAULT 'ACTIVE';""",
                """ALTER TABLE "Orgs" ADD COLUMN IF NOT EXISTS "UpdatedAtUtc" timestamp NOT NULL DEFAULT now();""",

                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "Description" text NULL;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "RoleType" text NOT NULL DEFAULT 'BUSINESS';""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "ParentRoleCode" text NULL;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "RiskLevel" text NOT NULL DEFAULT 'MEDIUM';""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "MaxApprovalAmountVnd" numeric NULL;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "RequireMfaForAssign" boolean NOT NULL DEFAULT false;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "AllowBreakGlass" boolean NOT NULL DEFAULT false;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "MaxJitHours" integer NULL;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "OwnerUserKey" text NULL;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "IsReviewRequired" boolean NOT NULL DEFAULT true;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "IsActive" boolean NOT NULL DEFAULT true;""",
                """ALTER TABLE "Roles" ADD COLUMN IF NOT EXISTS "UpdatedAtUtc" timestamp NOT NULL DEFAULT now();""",

                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "Description" text NULL;""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "AppCode" text NOT NULL DEFAULT 'CORE';""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "ResourceType" text NOT NULL DEFAULT 'GENERAL';""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "ActionVerb" text NOT NULL DEFAULT 'VIEW';""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "DataClassification" text NOT NULL DEFAULT 'INTERNAL';""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "RiskScore" integer NOT NULL DEFAULT 20;""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "RequiresScope" boolean NOT NULL DEFAULT false;""",
                """ALTER TABLE "Permissions" ADD COLUMN IF NOT EXISTS "IsActive" boolean NOT NULL DEFAULT true;""",

                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "ScopeUnitCode" text NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "AssignmentSource" text NOT NULL DEFAULT 'DIRECT_ADMIN';""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "SourceRequestId" bigint NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "ValidFromUtc" timestamp NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "ValidToUtc" timestamp NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "Status" text NOT NULL DEFAULT 'ACTIVE';""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "GrantedBy" text NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "GrantReason" text NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "RevokedAtUtc" timestamp NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "RevokedBy" text NULL;""",
                """ALTER TABLE "UserRoles" ADD COLUMN IF NOT EXISTS "CreatedAtUtc" timestamp NOT NULL DEFAULT now();""",

                """CREATE TABLE IF NOT EXISTS "AuditLogs" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "Action" text NOT NULL DEFAULT '', "Actor" text NOT NULL DEFAULT 'system', "Target" text NOT NULL DEFAULT '', "Detail" text NULL, "Allowed" boolean NULL, "CreatedAt" timestamp NOT NULL DEFAULT now());""",
                """ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "CorrelationId" text NULL;""",
                """ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "IpAddress" text NULL;""",
                """ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "AppCode" text NULL;""",
                """ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "PrevHash" text NULL;""",
                """ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "EntryHash" text NULL;""",
                """CREATE TABLE IF NOT EXISTS "RbacAuditLogs" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "Action" text NOT NULL DEFAULT '', "Actor" text NOT NULL DEFAULT 'system', "Target" text NOT NULL DEFAULT '', "Detail" text NULL, "Allowed" boolean NULL, "CreatedAt" timestamp NOT NULL DEFAULT now());""",
                """ALTER TABLE "RbacAuditLogs" ADD COLUMN IF NOT EXISTS "CorrelationId" text NULL;""",
                """ALTER TABLE "RbacAuditLogs" ADD COLUMN IF NOT EXISTS "IpAddress" text NULL;""",
                """ALTER TABLE "RbacAuditLogs" ADD COLUMN IF NOT EXISTS "AppCode" text NULL;""",
                """ALTER TABLE "RbacAuditLogs" ADD COLUMN IF NOT EXISTS "PrevHash" text NULL;""",
                """ALTER TABLE "RbacAuditLogs" ADD COLUMN IF NOT EXISTS "EntryHash" text NULL;""",

                """CREATE TABLE IF NOT EXISTS "OrgScopeUnits" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "UnitCode" text NOT NULL, "UnitName" text NOT NULL, "UnitType" text NOT NULL DEFAULT 'BRANCH', "ParentUnitCode" text NULL, "MaterializedPath" text NOT NULL DEFAULT '/', "CostCenterCode" text NULL, "ManagerUserKey" text NULL, "IsActive" boolean NOT NULL DEFAULT true, "CreatedAtUtc" timestamp NOT NULL DEFAULT now());""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_OrgScopeUnits_OrgId_UnitCode" ON "OrgScopeUnits" ("OrgId", "UnitCode");""",

                """CREATE TABLE IF NOT EXISTS "IdentityUsers" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "UserKey" text NOT NULL, "EmployeeCode" text NOT NULL DEFAULT '', "FullName" text NOT NULL DEFAULT '', "JobTitle" text NOT NULL DEFAULT '', "DepartmentUnitCode" text NULL, "ManagerUserKey" text NULL, "EmploymentType" text NOT NULL DEFAULT 'FULLTIME', "ClearanceLevel" integer NOT NULL DEFAULT 2, "MfaEnabled" boolean NOT NULL DEFAULT true, "Status" text NOT NULL DEFAULT 'ACTIVE', "LastLoginUtc" timestamp NULL, "LastReviewedUtc" timestamp NULL);""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_IdentityUsers_OrgId_UserKey" ON "IdentityUsers" ("OrgId", "UserKey");""",

                """CREATE TABLE IF NOT EXISTS "SodConflictRules" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "RuleCode" text NOT NULL, "RuleName" text NOT NULL, "Description" text NULL, "ConflictType" text NOT NULL DEFAULT 'PERM_PAIR', "LeftCode" text NOT NULL, "RightCode" text NOT NULL, "Severity" text NOT NULL DEFAULT 'CRITICAL', "EnforcementMode" text NOT NULL DEFAULT 'HARD_BLOCK', "ComplianceRef" text NOT NULL DEFAULT 'VAS / ISO27001', "MitigationNote" text NULL, "IsActive" boolean NOT NULL DEFAULT true, "CreatedAtUtc" timestamp NOT NULL DEFAULT now());""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_SodConflictRules_OrgId_RuleCode" ON "SodConflictRules" ("OrgId", "RuleCode");""",

                """CREATE TABLE IF NOT EXISTS "AccessRequests" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "RequestNo" text NOT NULL, "RequesterUserKey" text NOT NULL, "TargetUserKey" text NOT NULL, "RoleCode" text NOT NULL, "ScopeUnitCode" text NULL, "DurationHours" integer NULL, "BusinessReason" text NOT NULL DEFAULT '', "Status" text NOT NULL DEFAULT 'Requested', "SodConflictSummary" text NULL, "SodSeverity" text NULL, "ManagerApprovedBy" text NULL, "ManagerApprovedAtUtc" timestamp NULL, "SecurityApprovedBy" text NULL, "SecurityApprovedAtUtc" timestamp NULL, "ProvisionedAtUtc" timestamp NULL, "ExpiresAtUtc" timestamp NULL, "RevokedAtUtc" timestamp NULL, "RejectedBy" text NULL, "RejectReason" text NULL, "CreatedAtUtc" timestamp NOT NULL DEFAULT now());""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_AccessRequests_OrgId_RequestNo" ON "AccessRequests" ("OrgId", "RequestNo");""",

                """CREATE TABLE IF NOT EXISTS "AccessReviewCampaigns" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "Code" text NOT NULL, "Name" text NOT NULL, "Quarter" text NOT NULL DEFAULT 'Q4-2026', "ScopeFilter" text NULL, "Status" text NOT NULL DEFAULT 'IN_PROGRESS', "DueDateUtc" timestamp NOT NULL DEFAULT now(), "CreatedBy" text NOT NULL DEFAULT 'admin', "CreatedAtUtc" timestamp NOT NULL DEFAULT now(), "CompletedAtUtc" timestamp NULL);""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_AccessReviewCampaigns_OrgId_Code" ON "AccessReviewCampaigns" ("OrgId", "Code");""",

                """CREATE TABLE IF NOT EXISTS "AccessReviewItems" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "CampaignId" bigint NOT NULL, "UserKey" text NOT NULL, "RoleCode" text NOT NULL, "RiskLevel" text NOT NULL DEFAULT 'MEDIUM', "HasSodConflict" boolean NOT NULL DEFAULT false, "Decision" text NOT NULL DEFAULT 'PENDING', "ReviewerComment" text NULL, "DecidedBy" text NULL, "DecidedAtUtc" timestamp NULL);""",
                """ALTER TABLE "AccessReviewItems" ADD COLUMN IF NOT EXISTS "ReviewerUserKey" text NULL;""",
                """ALTER TABLE "AccessReviewItems" ADD COLUMN IF NOT EXISTS "EscalateToUserKey" text NULL;""",

                """CREATE TABLE IF NOT EXISTS "AbacPolicyRules" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "PolicyCode" text NOT NULL, "PolicyName" text NOT NULL, "Description" text NULL, "TargetPermissionPattern" text NOT NULL DEFAULT '*', "Effect" text NOT NULL DEFAULT 'ALLOW', "Priority" integer NOT NULL DEFAULT 100, "MaxAmountVnd" numeric NULL, "AllowedStartHourVn" integer NULL, "AllowedEndHourVn" integer NULL, "RequireMfa" boolean NOT NULL DEFAULT false, "DenySelfApproval" boolean NOT NULL DEFAULT false, "AllowedIpPrefix" text NULL, "RestrictedEmploymentTypes" text NULL, "IsActive" boolean NOT NULL DEFAULT true, "UpdatedAtUtc" timestamp NOT NULL DEFAULT now());""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_AbacPolicyRules_OrgId_PolicyCode" ON "AbacPolicyRules" ("OrgId", "PolicyCode");""",

                """CREATE TABLE IF NOT EXISTS "BreakGlassSessions" ("Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, "OrgId" uuid NOT NULL, "SessionNo" text NOT NULL, "UserKey" text NOT NULL, "RoleCode" text NOT NULL, "ScopeUnitCode" text NULL, "IncidentTicketNo" text NOT NULL DEFAULT '', "Reason" text NOT NULL DEFAULT '', "DurationMinutes" integer NOT NULL DEFAULT 120, "Status" text NOT NULL DEFAULT 'REQUESTED', "RequestedBy" text NOT NULL DEFAULT '', "FirstApprover" text NULL, "FirstApprovedAtUtc" timestamp NULL, "SecondApprover" text NULL, "SecondApprovedAtUtc" timestamp NULL, "ActivatedAtUtc" timestamp NULL, "ExpiresAtUtc" timestamp NULL, "ClosedAtUtc" timestamp NULL, "PostReviewBy" text NULL, "PostReviewAtUtc" timestamp NULL, "PostReviewStatus" text NULL, "PostReviewNotes" text NULL, "CreatedAtUtc" timestamp NOT NULL DEFAULT now());""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_BreakGlassSessions_OrgId_SessionNo" ON "BreakGlassSessions" ("OrgId", "SessionNo");"""
            };
            await ExecuteDdlStatementsAsync(db, stmts);
        }
        else if (db.Database.IsSqlite())
        {
            await EnsureSqliteColumnsAsync(db, "Orgs", new (string, string)[]
            {
                ("OrgCode", "TEXT NOT NULL DEFAULT ''"), ("ApiKeyHash", "TEXT NULL"), ("TaxCode", "TEXT NULL"),
                ("PlanTier", "TEXT NOT NULL DEFAULT 'ENTERPRISE'"), ("MaxSeats", "INTEGER NOT NULL DEFAULT 100"),
                ("MonthlyApiQuota", "INTEGER NOT NULL DEFAULT 1000000"), ("MonthlyBaseFeeVnd", "TEXT NOT NULL DEFAULT '4500000'"),
                ("SsoTenantSlug", "TEXT NULL"), ("DpoName", "TEXT NULL"), ("DpoEmail", "TEXT NULL"),
                ("ComplianceProfile", "TEXT NOT NULL DEFAULT 'VN_PDPL_2026'"), ("Status", "TEXT NOT NULL DEFAULT 'ACTIVE'"),
                ("UpdatedAtUtc", "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP")
            });
            await EnsureSqliteColumnsAsync(db, "Roles", new (string, string)[]
            {
                ("Description", "TEXT NULL"), ("RoleType", "TEXT NOT NULL DEFAULT 'BUSINESS'"), ("ParentRoleCode", "TEXT NULL"),
                ("RiskLevel", "TEXT NOT NULL DEFAULT 'MEDIUM'"), ("MaxApprovalAmountVnd", "TEXT NULL"),
                ("RequireMfaForAssign", "INTEGER NOT NULL DEFAULT 0"), ("AllowBreakGlass", "INTEGER NOT NULL DEFAULT 0"),
                ("MaxJitHours", "INTEGER NULL"), ("OwnerUserKey", "TEXT NULL"), ("IsReviewRequired", "INTEGER NOT NULL DEFAULT 1"),
                ("IsActive", "INTEGER NOT NULL DEFAULT 1"), ("UpdatedAtUtc", "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP")
            });
            await EnsureSqliteColumnsAsync(db, "Permissions", new (string, string)[]
            {
                ("Description", "TEXT NULL"), ("AppCode", "TEXT NOT NULL DEFAULT 'CORE'"), ("ResourceType", "TEXT NOT NULL DEFAULT 'GENERAL'"),
                ("ActionVerb", "TEXT NOT NULL DEFAULT 'VIEW'"), ("DataClassification", "TEXT NOT NULL DEFAULT 'INTERNAL'"),
                ("RiskScore", "INTEGER NOT NULL DEFAULT 20"), ("RequiresScope", "INTEGER NOT NULL DEFAULT 0"),
                ("IsActive", "INTEGER NOT NULL DEFAULT 1")
            });
            await EnsureSqliteColumnsAsync(db, "UserRoles", new (string, string)[]
            {
                ("ScopeUnitCode", "TEXT NULL"), ("AssignmentSource", "TEXT NOT NULL DEFAULT 'DIRECT_ADMIN'"),
                ("SourceRequestId", "INTEGER NULL"), ("ValidFromUtc", "TEXT NULL"), ("ValidToUtc", "TEXT NULL"),
                ("Status", "TEXT NOT NULL DEFAULT 'ACTIVE'"), ("GrantedBy", "TEXT NULL"), ("GrantReason", "TEXT NULL"),
                ("RevokedAtUtc", "TEXT NULL"), ("RevokedBy", "TEXT NULL"), ("CreatedAtUtc", "TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP")
            });
            await EnsureSqliteColumnsAsync(db, "AuditLogs", new (string, string)[]
            {
                ("CorrelationId", "TEXT NULL"), ("IpAddress", "TEXT NULL"), ("AppCode", "TEXT NULL"),
                ("PrevHash", "TEXT NULL"), ("EntryHash", "TEXT NULL")
            });
            await EnsureSqliteColumnsAsync(db, "RbacAuditLogs", new (string, string)[]
            {
                ("CorrelationId", "TEXT NULL"), ("IpAddress", "TEXT NULL"), ("AppCode", "TEXT NULL"),
                ("PrevHash", "TEXT NULL"), ("EntryHash", "TEXT NULL")
            });
            await EnsureSqliteColumnsAsync(db, "AccessReviewItems", new (string, string)[]
            {
                ("ReviewerUserKey", "TEXT NULL"), ("EscalateToUserKey", "TEXT NULL")
            });
            await ExecuteDdlStatementsAsync(db, new[]
            {
                """CREATE TABLE IF NOT EXISTS "BreakGlassSessions" ("Id" INTEGER PRIMARY KEY AUTOINCREMENT, "OrgId" TEXT NOT NULL, "SessionNo" TEXT NOT NULL, "UserKey" TEXT NOT NULL, "RoleCode" TEXT NOT NULL, "ScopeUnitCode" TEXT NULL, "IncidentTicketNo" TEXT NOT NULL DEFAULT '', "Reason" TEXT NOT NULL DEFAULT '', "DurationMinutes" INTEGER NOT NULL DEFAULT 120, "Status" TEXT NOT NULL DEFAULT 'REQUESTED', "RequestedBy" TEXT NOT NULL DEFAULT '', "FirstApprover" TEXT NULL, "FirstApprovedAtUtc" TEXT NULL, "SecondApprover" TEXT NULL, "SecondApprovedAtUtc" TEXT NULL, "ActivatedAtUtc" TEXT NULL, "ExpiresAtUtc" TEXT NULL, "ClosedAtUtc" TEXT NULL, "PostReviewBy" TEXT NULL, "PostReviewAtUtc" TEXT NULL, "PostReviewStatus" TEXT NULL, "PostReviewNotes" TEXT NULL, "CreatedAtUtc" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);""",
                """CREATE UNIQUE INDEX IF NOT EXISTS "IX_BreakGlassSessions_OrgId_SessionNo" ON "BreakGlassSessions" ("OrgId", "SessionNo");"""
            });
        }
    }

    private static async Task ExecuteDdlStatementsAsync(AppDbContext db, IEnumerable<string> statements)
    {
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) await conn.OpenAsync();
        try
        {
            foreach (var sql in statements)
            {
                await using var cmd = conn.CreateCommand();
                cmd.CommandText = sql;
                await cmd.ExecuteNonQueryAsync();
            }
        }
        finally
        {
            if (!wasOpen) await conn.CloseAsync();
        }
    }

    private static async Task EnsureSqliteColumnsAsync(AppDbContext db, string table, (string Col, string Def)[] columns)
    {
        var existing = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var conn = db.Database.GetDbConnection();
        var wasOpen = conn.State == System.Data.ConnectionState.Open;
        if (!wasOpen) await conn.OpenAsync();
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"PRAGMA table_info(\"{table}\");";
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync()) existing.Add(reader.GetString(1));

            if (existing.Count == 0) return;

            foreach (var (col, def) in columns)
            {
                if (!existing.Contains(col))
                {
                    await using var alterCmd = conn.CreateCommand();
                    alterCmd.CommandText = $"ALTER TABLE \"{table}\" ADD COLUMN \"{col}\" {def};";
                    await alterCmd.ExecuteNonQueryAsync();
                }
            }
        }
        finally { if (!wasOpen) await conn.CloseAsync(); }
    }
}
