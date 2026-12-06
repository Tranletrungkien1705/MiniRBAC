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
            db.Orgs.Add(new Org { Id = org, Name = "VinaCore Demo", ApiKey = "demo-rbac" });

        if (!await db.Roles.AnyAsync())
        {
            db.Roles.AddRange(
                new Role { OrgId = org, Code = "ADMIN", Name = "Quản trị hệ thống" },
                new Role { OrgId = org, Code = "DEALER", Name = "Đại lý ủy quyền" },
                new Role { OrgId = org, Code = "SALES", Name = "Kinh doanh & Hợp đồng" },
                new Role { OrgId = org, Code = "ACCOUNTANT", Name = "Kế toán trưởng" },
                new Role { OrgId = org, Code = "WAREHOUSE", Name = "Quản lý Kho vận" }
            );

            db.Permissions.AddRange(
                new Permission { OrgId = org, Code = "VEHICLE.VIEW", Name = "Xem danh mục xe", Module = "Vehicle" },
                new Permission { OrgId = org, Code = "VEHICLE.DELIVER", Name = "Giao xe đại lý", Module = "Vehicle" },
                new Permission { OrgId = org, Code = "PARTS.ORDER.CREATE", Name = "Tạo đơn phụ tùng", Module = "Parts" },
                new Permission { OrgId = org, Code = "PARTS.ORDER.CONFIRM", Name = "Duyệt đơn phụ tùng", Module = "Parts" },
                new Permission { OrgId = org, Code = "FORM.ALLOCATE", Name = "Cấp số phôi ấn chỉ", Module = "Form" },
                new Permission { OrgId = org, Code = "FORM.PUBLISH", Name = "Phát hành biểu mẫu", Module = "Form" },
                new Permission { OrgId = org, Code = "HR.PAYROLL.RUN", Name = "Tính và chốt bảng lương", Module = "HR" },
                new Permission { OrgId = org, Code = "HR.LEAVE.APPROVE", Name = "Phê duyệt nghỉ phép", Module = "HR" },
                new Permission { OrgId = org, Code = "RBAC.POLICY.MANAGE", Name = "Quản trị ma trận quyền", Module = "System" }
            );

            db.RolePermissions.AddRange(
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "VEHICLE.VIEW" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "VEHICLE.DELIVER" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "PARTS.ORDER.CREATE" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "PARTS.ORDER.CONFIRM" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "FORM.ALLOCATE" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "FORM.PUBLISH" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "HR.PAYROLL.RUN" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "HR.LEAVE.APPROVE" },
                new RolePermission { OrgId = org, RoleCode = "ADMIN", PermissionCode = "RBAC.POLICY.MANAGE" },
                new RolePermission { OrgId = org, RoleCode = "DEALER", PermissionCode = "VEHICLE.VIEW" },
                new RolePermission { OrgId = org, RoleCode = "DEALER", PermissionCode = "PARTS.ORDER.CREATE" },
                new RolePermission { OrgId = org, RoleCode = "DEALER", PermissionCode = "PARTS.ORDER.CONFIRM" },
                new RolePermission { OrgId = org, RoleCode = "SALES", PermissionCode = "VEHICLE.VIEW" },
                new RolePermission { OrgId = org, RoleCode = "SALES", PermissionCode = "VEHICLE.DELIVER" },
                new RolePermission { OrgId = org, RoleCode = "SALES", PermissionCode = "FORM.ALLOCATE" },
                new RolePermission { OrgId = org, RoleCode = "ACCOUNTANT", PermissionCode = "FORM.ALLOCATE" },
                new RolePermission { OrgId = org, RoleCode = "ACCOUNTANT", PermissionCode = "HR.PAYROLL.RUN" },
                new RolePermission { OrgId = org, RoleCode = "WAREHOUSE", PermissionCode = "PARTS.ORDER.CONFIRM" },
                new RolePermission { OrgId = org, RoleCode = "WAREHOUSE", PermissionCode = "VEHICLE.DELIVER" }
            );
        }

        if (!await db.UserRoles.AnyAsync())
        {
            db.UserRoles.AddRange(
                new UserRole { OrgId = org, UserKey = "admin@minisso.dev", RoleCode = "ADMIN" },
                new UserRole { OrgId = org, UserKey = "sales@minisso.dev", RoleCode = "SALES" },
                new UserRole { OrgId = org, UserKey = "dealer@minisso.dev", RoleCode = "DEALER" },
                new UserRole { OrgId = org, UserKey = "ketoan@vinacore.vn", RoleCode = "ACCOUNTANT" },
                new UserRole { OrgId = org, UserKey = "khovan@vinacore.vn", RoleCode = "WAREHOUSE" }
            );
        }

        if (!await db.AuditLogs.AnyAsync())
        {
            var now = DateTime.Now;
            db.AuditLogs.AddRange(
                new RbacAuditLog { OrgId = org, Action = "GRANT", Actor = "admin@minisso.dev", Target = "ADMIN → RBAC.POLICY.MANAGE", Detail = "Khởi tạo ma trận phân quyền mặc định", Allowed = true, CreatedAt = now.AddHours(-4) },
                new RbacAuditLog { OrgId = org, Action = "ASSIGN", Actor = "admin@minisso.dev", Target = "sales@minisso.dev → SALES", Detail = "Gán vai trò Kinh doanh & Hợp đồng", Allowed = true, CreatedAt = now.AddHours(-2) },
                new RbacAuditLog { OrgId = org, Action = "CHECK", Actor = "gateway-svc", Target = "dealer@minisso.dev :: PARTS.ORDER.CONFIRM", Detail = "Kiểm tra quyền duyệt đơn phụ tùng", Allowed = true, CreatedAt = now.AddMinutes(-25) },
                new RbacAuditLog { OrgId = org, Action = "CHECK", Actor = "gateway-svc", Target = "dealer@minisso.dev :: HR.PAYROLL.RUN", Detail = "Mô hình ALLOW: chưa được cấp quyền", Allowed = false, CreatedAt = now.AddMinutes(-10) }
            );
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
