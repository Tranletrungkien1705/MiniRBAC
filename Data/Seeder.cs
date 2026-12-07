using Microsoft.EntityFrameworkCore;
using MiniRBAC.Models;

namespace MiniRBAC.Data;

public static class Seeder
{
    public static async Task SeedAsync(AppDbContext db)
    {
        await db.Database.EnsureCreatedAsync();
        await MigrateSchemaAsync(db);

        var org = TenantContext.DefaultOrgId;
        if (!await db.Orgs.AnyAsync(o => o.Id == org))
        {
            db.Orgs.Add(new Org { Id = org, Name = "VinaCore Demo", ApiKey = "demo-rbac" });
            await db.SaveChangesAsync();
        }

        // 1. Vai trò (8 vai trò doanh nghiệp) — idempotent theo (OrgId, Code)
        var roleDefs = new (string Code, string Name)[]
        {
            ("ADMIN", "Quản trị hệ thống"),
            ("DEALER", "Đại lý ủy quyền"),
            ("SALES", "Kinh doanh & Hợp đồng"),
            ("ACCOUNTANT", "Kế toán trưởng"),
            ("WAREHOUSE", "Quản lý Kho vận"),
            ("SERVICE_MGR", "Quản lý Dịch vụ Xưởng"),
            ("WARRANTY_SPEC", "Chuyên viên Bảo hành"),
            ("AUDITOR", "Kiểm toán & Giám sát")
        };
        var existingRoles = (await db.Roles.Where(r => r.OrgId == org).Select(r => r.Code).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name) in roleDefs)
        {
            if (!existingRoles.Contains(code))
            {
                db.Roles.Add(new Role { OrgId = org, Code = code, Name = name });
                existingRoles.Add(code);
            }
        }

        // 2. Quyền chức năng (28 quyền chi tiết theo phân hệ) — idempotent theo (OrgId, Code)
        var permDefs = new (string Code, string Name, string Module)[]
        {
            ("VEHICLE.VIEW", "Xem danh mục xe", "Vehicle"),
            ("VEHICLE.ALLOCATE", "Phân bổ xe đại lý", "Vehicle"),
            ("VEHICLE.MAPVIN", "Ghép số khung VIN vào đơn", "Vehicle"),
            ("VEHICLE.DELIVER", "Giao xe đại lý", "Vehicle"),
            ("PARTS.VIEW", "Xem danh mục & tồn phụ tùng", "Parts"),
            ("PARTS.ORDER.CREATE", "Tạo đơn phụ tùng", "Parts"),
            ("PARTS.ORDER.CONFIRM", "Duyệt đơn phụ tùng", "Parts"),
            ("PARTS.STOCK.ADJUST", "Điều chỉnh kiểm kê phụ tùng", "Parts"),
            ("SALES.ORDER.CREATE", "Lập đơn đặt hàng xe (SO)", "Sales"),
            ("SALES.ORDER.APPROVE", "Phê duyệt đơn đặt hàng xe", "Sales"),
            ("SALES.CONTRACT.SIGN", "Ký duyệt hợp đồng phân phối", "Sales"),
            ("SALES.DISCOUNT.APPROVE", "Phê duyệt chiết khấu bán hàng", "Sales"),
            ("FINANCE.INVOICE.ISSUE", "Phát hành hóa đơn điện tử VAT", "Finance"),
            ("FINANCE.PAYMENT.APPROVE", "Duyệt thu chi & giải ngân", "Finance"),
            ("FINANCE.GUARANTEE.MANAGE", "Quản lý bảo lãnh ngân hàng", "Finance"),
            ("SERVICE.RO.CREATE", "Tiếp nhận & mở lệnh sửa chữa (RO)", "Service"),
            ("SERVICE.RO.CLOSE", "Nghiệm thu & đóng lệnh sửa chữa", "Service"),
            ("SERVICE.RO.PAID", "Xác nhận thanh toán dịch vụ xưởng", "Service"),
            ("WARRANTY.CLAIM.SUBMIT", "Lập hồ sơ yêu cầu bảo hành", "Warranty"),
            ("WARRANTY.CLAIM.APPROVE", "Thẩm định & duyệt bảo hành hãng", "Warranty"),
            ("FORM.DESIGN", "Thiết kế biểu mẫu động", "Form"),
            ("FORM.PUBLISH", "Phát hành biểu mẫu", "Form"),
            ("FORM.SUBMISSION.REVIEW", "Thẩm định & duyệt hồ sơ nộp", "Form"),
            ("FORM.ALLOCATE", "Cấp số phôi ấn chỉ", "Form"),
            ("HR.PAYROLL.RUN", "Tính và chốt bảng lương", "HR"),
            ("HR.LEAVE.APPROVE", "Phê duyệt nghỉ phép", "HR"),
            ("RBAC.POLICY.MANAGE", "Quản trị ma trận quyền", "System"),
            ("SYSTEM.AUDIT.VIEW", "Tra cứu nhật ký kiểm toán hệ thống", "System")
        };
        var existingPerms = (await db.Permissions.Where(p => p.OrgId == org).Select(p => p.Code).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (code, name, module) in permDefs)
        {
            if (!existingPerms.Contains(code))
            {
                db.Permissions.Add(new Permission { OrgId = org, Code = code, Name = name, Module = module });
                existingPerms.Add(code);
            }
        }

        // 3. Ma trận RolePermission — idempotent theo (OrgId, RoleCode, PermissionCode)
        var grantsMap = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["ADMIN"] = permDefs.Select(p => p.Code).ToArray(),
            ["DEALER"] = new[] { "VEHICLE.VIEW", "PARTS.VIEW", "PARTS.ORDER.CREATE", "PARTS.ORDER.CONFIRM", "SALES.ORDER.CREATE", "SERVICE.RO.CREATE", "WARRANTY.CLAIM.SUBMIT" },
            ["SALES"] = new[] { "VEHICLE.VIEW", "VEHICLE.ALLOCATE", "VEHICLE.MAPVIN", "VEHICLE.DELIVER", "SALES.ORDER.CREATE", "SALES.ORDER.APPROVE", "SALES.CONTRACT.SIGN", "SALES.DISCOUNT.APPROVE", "FORM.ALLOCATE" },
            ["ACCOUNTANT"] = new[] { "FINANCE.INVOICE.ISSUE", "FINANCE.PAYMENT.APPROVE", "FINANCE.GUARANTEE.MANAGE", "FORM.ALLOCATE", "HR.PAYROLL.RUN", "SERVICE.RO.PAID" },
            ["WAREHOUSE"] = new[] { "VEHICLE.VIEW", "VEHICLE.ALLOCATE", "VEHICLE.MAPVIN", "VEHICLE.DELIVER", "PARTS.VIEW", "PARTS.ORDER.CONFIRM", "PARTS.STOCK.ADJUST" },
            ["SERVICE_MGR"] = new[] { "SERVICE.RO.CREATE", "SERVICE.RO.CLOSE", "SERVICE.RO.PAID", "PARTS.VIEW", "PARTS.ORDER.CREATE", "WARRANTY.CLAIM.SUBMIT" },
            ["WARRANTY_SPEC"] = new[] { "VEHICLE.VIEW", "WARRANTY.CLAIM.SUBMIT", "WARRANTY.CLAIM.APPROVE", "SERVICE.RO.CREATE" },
            ["AUDITOR"] = new[] { "VEHICLE.VIEW", "PARTS.VIEW", "FORM.SUBMISSION.REVIEW", "SYSTEM.AUDIT.VIEW" }
        };
        var existingGrants = (await db.RolePermissions.Where(rp => rp.OrgId == org)
            .Select(rp => rp.RoleCode + "::" + rp.PermissionCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (roleCode, permCodes) in grantsMap)
        {
            foreach (var permCode in permCodes)
            {
                var key = roleCode + "::" + permCode;
                if (!existingGrants.Contains(key))
                {
                    db.RolePermissions.Add(new RolePermission { OrgId = org, RoleCode = roleCode, PermissionCode = permCode });
                    existingGrants.Add(key);
                }
            }
        }

        // 4. Người dùng & gán vai trò (16 nhân sự thực tế) — idempotent theo (OrgId, UserKey, RoleCode)
        var userRoleDefs = new (string UserKey, string RoleCode)[]
        {
            ("admin@minisso.dev", "ADMIN"),
            ("sales@minisso.dev", "SALES"),
            ("dealer@minisso.dev", "DEALER"),
            ("ketoan@vinacore.vn", "ACCOUNTANT"),
            ("khovan@vinacore.vn", "WAREHOUSE"),
            ("an.nguyen@vinacore.vn", "SALES"),
            ("an.nguyen@vinacore.vn", "SERVICE_MGR"),
            ("binh.tran@vinacore.vn", "WAREHOUSE"),
            ("chi.le@vinacore.vn", "ACCOUNTANT"),
            ("dung.pham@vinacore.vn", "SERVICE_MGR"),
            ("giang.hoang@vinacore.vn", "WARRANTY_SPEC"),
            ("hanh.vu@vinacore.vn", "AUDITOR"),
            ("hung.dang@vinacore.vn", "DEALER"),
            ("khanh.bui@vinacore.vn", "SALES"),
            ("linh.do@vinacore.vn", "WARRANTY_SPEC"),
            ("linh.do@vinacore.vn", "SERVICE_MGR"),
            ("minh.ngo@vinacore.vn", "ADMIN"),
            ("nam.vo@vinacore.vn", "WAREHOUSE"),
            ("thao.trinh@vinacore.vn", "AUDITOR")
        };
        var existingUserRoles = (await db.UserRoles.Where(ur => ur.OrgId == org)
            .Select(ur => ur.UserKey + "::" + ur.RoleCode).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (userKey, roleCode) in userRoleDefs)
        {
            var key = userKey + "::" + roleCode;
            if (!existingUserRoles.Contains(key))
            {
                db.UserRoles.Add(new UserRole { OrgId = org, UserKey = userKey, RoleCode = roleCode });
                existingUserRoles.Add(key);
            }
        }

        // 5. Nhật ký phân quyền & kiểm tra truy cập (18 bản ghi) — idempotent theo (Action, Target)
        var now = DateTime.Now;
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
            ("ASSIGN", "admin@minisso.dev", "an.nguyen@vinacore.vn → SERVICE_MGR", "Kiêm nhiệm quản lý dịch vụ xưởng khu vực Bắc", true, 180),
            ("ASSIGN", "admin@minisso.dev", "giang.hoang@vinacore.vn → WARRANTY_SPEC", "Phân công thẩm định hồ sơ bảo hành", true, 150),
            ("ASSIGN", "minh.ngo@vinacore.vn", "hanh.vu@vinacore.vn → AUDITOR", "Cấp quyền kiểm toán viên nội bộ", true, 120),
            ("CHECK", "gateway-svc", "dealer@minisso.dev :: PARTS.ORDER.CONFIRM", "Kiểm tra quyền duyệt đơn phụ tùng", true, 90),
            ("CHECK", "gateway-svc", "dealer@minisso.dev :: HR.PAYROLL.RUN", "Mô hình ALLOW: chưa được cấp quyền", false, 70),
            ("CHECK", "minihtc-api", "dung.pham@vinacore.vn :: SERVICE.RO.CLOSE", "Đóng lệnh sửa chữa RO-2604-0088", true, 45),
            ("CHECK", "miniform-api", "ketoan@vinacore.vn :: FORM.ALLOCATE", "Cấp phát số phôi hóa đơn GTGT", true, 25),
            ("CHECK", "minihtc-api", "hanh.vu@vinacore.vn :: FINANCE.PAYMENT.APPROVE", "Mô hình ALLOW: AUDITOR chỉ được xem, không có quyền giải ngân", false, 10)
        };
        var existingAudits = (await db.AuditLogs.Where(a => a.OrgId == org)
            .Select(a => a.Action + "::" + a.Target).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (action, actor, target, detail, allowed, minsAgo) in auditDefs)
        {
            var key = action + "::" + target;
            if (!existingAudits.Contains(key))
            {
                db.AuditLogs.Add(new RbacAuditLog
                {
                    OrgId = org,
                    Action = action,
                    Actor = actor,
                    Target = target,
                    Detail = detail,
                    Allowed = allowed,
                    CreatedAt = now.AddMinutes(-minsAgo)
                });
                existingAudits.Add(key);
            }
        }

        await db.SaveChangesAsync();
    }

    private static async Task MigrateSchemaAsync(AppDbContext db)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.ExecuteSqlRawAsync(
                """
                CREATE TABLE IF NOT EXISTS "RbacAuditLogs" (
                    "Id" bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                    "OrgId" uuid NOT NULL,
                    "Action" text NOT NULL DEFAULT '',
                    "Actor" text NOT NULL DEFAULT 'system',
                    "Target" text NOT NULL DEFAULT '',
                    "Detail" text NULL,
                    "Allowed" boolean NULL,
                    "CreatedAt" timestamp NOT NULL DEFAULT now()
                )
                """);
            await db.Database.ExecuteSqlRawAsync(
                """CREATE INDEX IF NOT EXISTS "IX_RbacAuditLogs_OrgId_CreatedAt" ON "RbacAuditLogs" ("OrgId", "CreatedAt")""");
        }
        else if (db.Database.IsSqlite())
        {
            await db.Database.ExecuteSqlRawAsync(
                """
                CREATE TABLE IF NOT EXISTS "RbacAuditLogs" (
                    "Id" INTEGER NOT NULL CONSTRAINT "PK_RbacAuditLogs" PRIMARY KEY AUTOINCREMENT,
                    "OrgId" TEXT NOT NULL,
                    "Action" TEXT NOT NULL DEFAULT '',
                    "Actor" TEXT NOT NULL DEFAULT 'system',
                    "Target" TEXT NOT NULL DEFAULT '',
                    "Detail" TEXT NULL,
                    "Allowed" INTEGER NULL,
                    "CreatedAt" TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """);
            await db.Database.ExecuteSqlRawAsync(
                """CREATE INDEX IF NOT EXISTS "IX_RbacAuditLogs_OrgId_CreatedAt" ON "RbacAuditLogs" ("OrgId", "CreatedAt")""");
        }
    }
}
