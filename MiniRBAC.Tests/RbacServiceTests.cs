using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Services;
using Xunit;

namespace MiniRBAC.Tests;

public class RbacServiceTests
{
    private static async Task<(AppDbContext db, IRbacService svc, SqliteConnection conn)> NewSvc()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conn).Options;
        var db = new AppDbContext(opt);
        await Seeder.SeedAsync(db);
        var tenant = new TenantContext { OrgId = TenantContext.DefaultOrgId };
        return (db, new RbacService(db, tenant), conn);
    }

    private static JsonElement ToJson(object obj) => JsonSerializer.SerializeToElement(obj);

    [Fact]
    public async Task Role_Permission_Grant_Assign_Check_Workflow()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.AddRoleAsync("AUDITOR", "Kiểm toán viên", "admin@minisso.dev");
            await svc.AddPermissionAsync("AUDIT.EXPORT", "Xuất báo cáo kiểm toán", "System", "admin@minisso.dev");
            var granted = await svc.GrantAsync("AUDITOR", "AUDIT.EXPORT", "admin@minisso.dev");
            Assert.NotNull(granted);

            var assigned = await svc.AssignAsync("auditor@vinacore.vn", "AUDITOR", "admin@minisso.dev");
            Assert.NotNull(assigned);

            var allowed = ToJson(await svc.CheckAsync("auditor@vinacore.vn", "AUDIT.EXPORT", "test"));
            Assert.True(allowed.GetProperty("allowed").GetBoolean());

            var denied = ToJson(await svc.CheckAsync("auditor@vinacore.vn", "HR.PAYROLL.RUN", "test"));
            Assert.False(denied.GetProperty("allowed").GetBoolean());

            await svc.RevokeAsync("AUDITOR", "AUDIT.EXPORT", "admin@minisso.dev");
            var afterRevoke = ToJson(await svc.CheckAsync("auditor@vinacore.vn", "AUDIT.EXPORT", "test"));
            Assert.False(afterRevoke.GetProperty("allowed").GetBoolean());
        }
    }

    [Fact]
    public async Task EffectivePermissions_And_Unassign_RemovesAccess()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var eff = ToJson(await svc.EffectiveAsync("dealer@minisso.dev"));
            Assert.Contains("DEALER", eff.GetProperty("roles").EnumerateArray().Select(x => x.GetString()));
            Assert.Contains("PARTS.ORDER.CONFIRM", eff.GetProperty("permissions").EnumerateArray().Select(x => x.GetString()));

            await svc.UnassignAsync("dealer@minisso.dev", "DEALER", "admin@minisso.dev");
            var after = ToJson(await svc.EffectiveAsync("dealer@minisso.dev"));
            Assert.Empty(after.GetProperty("roles").EnumerateArray());
            Assert.Empty(after.GetProperty("permissions").EnumerateArray());
        }
    }

    [Fact]
    public async Task Matrix_Dashboard_And_AuditLogs_ReflectMutations()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var matrix = ToJson(await svc.MatrixAsync());
            Assert.True(matrix.GetProperty("roles").GetArrayLength() >= 5);
            Assert.True(matrix.GetProperty("permissions").GetArrayLength() >= 9);
            Assert.True(matrix.GetProperty("grants").GetArrayLength() > 0);

            var dash = ToJson(await svc.DashboardAsync());
            Assert.True(dash.GetProperty("rolesCount").GetInt32() >= 5);
            Assert.True(dash.GetProperty("auditsCount").GetInt32() >= 4);

            var logs = ToJson(await svc.ListAuditLogsAsync("CHECK", "dealer", 20));
            Assert.True(logs.GetProperty("count").GetInt32() >= 1);
        }
    }

    [Fact]
    public async Task DeleteRole_CleansUpGrantsAndAssignments()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.AddRoleAsync("TEMP", "Tạm thời", "admin@minisso.dev");
            await svc.GrantAsync("TEMP", "VEHICLE.VIEW", "admin@minisso.dev");
            await svc.AssignAsync("temp@vinacore.vn", "TEMP", "admin@minisso.dev");

            var del = await svc.DeleteRoleAsync("TEMP", "admin@minisso.dev");
            Assert.NotNull(del);
            Assert.Null(await svc.GetRoleDetailAsync("TEMP"));

            var chk = ToJson(await svc.CheckAsync("temp@vinacore.vn", "VEHICLE.VIEW", "test"));
            Assert.False(chk.GetProperty("allowed").GetBoolean());
        }
    }
}
