using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Xunit;

namespace MiniRBAC.Tests;

public class DomainWorkflowE2ETests(MiniRbacWebFactory factory) : IClassFixture<MiniRbacWebFactory>
{
    private HttpClient CreateClientAs(string userEmail)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-User", userEmail);
        return client;
    }

    [Fact]
    public async Task Guest_ProtectedEndpoints_Return401Unauthorized()
    {
        using var guest = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/matrix")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/roles/DEALER/grant", new { permissionCode = "VEHICLE.VIEW" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/v1/access-requests", new { targetUserKey = "x", roleCode = "DEALER", businessReason = "guest" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/v1/break-glass", new { userKey = "x", roleCode = "ACCOUNTANT", incidentTicketNo = "INC-0", reason = "guest unauth" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/sod-violations/scan")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/audit-logs?page=1&pageSize=15")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/export/rbac.xlsx")).StatusCode);
    }

    [Fact]
    public async Task NormalUser_CannotGrantRolesRotateKeysOrSwitchOrg_ButCanRequestAccess()
    {
        using var user = CreateClientAs("staff@vinacore.vn");
        user.DefaultRequestHeaders.Add("X-Test-Role", "Sales");
        var id = Guid.NewGuid();
        foreach (var url in new[] { "/api/users/staff@vinacore.vn/assign", "/api/roles/DEALER/grant", "/api/import/userroles", "/api/orgs/register",
            $"/api/v1/orgs/{id}/rotate-key", $"/api/v1/orgs/{id}/switch", "/api/v1/access-requests/1/action", "/api/v1/break-glass/1/approve-l1" })
            Assert.Equal(HttpStatusCode.Forbidden, (await user.PostAsJsonAsync(url, new { roleCode = "SYSADMIN" })).StatusCode);
        var jit = await user.PostAsJsonAsync("/api/v1/access-requests", new { targetUserKey = "staff@vinacore.vn", roleCode = "DEALER", businessReason = "Hỗ trợ đại lý cuối năm", durationHours = 4 });
        Assert.NotEqual(HttpStatusCode.Forbidden, jit.StatusCode);
    }

    [Fact]
    public async Task MatrixUpdate_BreakGlass_JitRequest_SodCheck_ApproveRevoke_And_AuditTrail_E2E()
    {
        using var admin = CreateClientAs("admin@minisso.dev");
        using var mgr = CreateClientAs("sales@minisso.dev");
        using var l1Approver = CreateClientAs("minh.ngo@vinacore.vn");

        // 1. Matrix Permission Update: create role + permission + grant + verify matrix & policy check
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/roles", new { code = "E2E_OPS", name = "Vận hành E2E" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/permissions", new { code = "E2E.INVOICE.POST", name = "Ghi sổ hóa đơn E2E", module = "Finance" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/roles/E2E_OPS/grant", new { permissionCode = "E2E.INVOICE.POST" })).StatusCode);

        var matrix = await admin.GetFromJsonAsync<JsonElement>("/api/matrix");
        Assert.Contains(matrix.GetProperty("grants").EnumerateArray(),
            g => g.GetProperty("roleCode").GetString() == "E2E_OPS" &&
                 g.GetProperty("permissionCode").GetString() == "E2E.INVOICE.POST");

        // 2. JIT Access Request -> Manager Approve -> Security Approve -> Provision
        var jitCreate = await admin.PostAsJsonAsync("/api/v1/access-requests", new
        {
            targetUserKey = "khanh.bui@vinacore.vn",
            roleCode = "PO_APPROVER",
            scopeUnitCode = "SR_HANOI",
            durationHours = 4,
            businessReason = "Phê duyệt đơn đặt hàng E2E"
        });
        Assert.Equal(HttpStatusCode.OK, jitCreate.StatusCode);
        var jitId = (await jitCreate.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("request").GetProperty("id").GetInt64();

        Assert.Equal(HttpStatusCode.OK, (await mgr.PostAsJsonAsync($"/api/v1/access-requests/{jitId}/action", new { action = "MANAGER_APPROVE", comment = "Quản lý duyệt E2E" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/access-requests/{jitId}/action", new { action = "SECURITY_APPROVE", comment = "Bảo mật duyệt E2E" })).StatusCode);
        var jitProv = await admin.PostAsJsonAsync($"/api/v1/access-requests/{jitId}/action", new { action = "PROVISION", comment = "Cấp phát JIT E2E" });
        Assert.Equal(HttpStatusCode.OK, jitProv.StatusCode);
        Assert.Equal("Provisioned", (await jitProv.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        // 3. SoD Conflict Check: define rule E2E_OPS vs PO_APPROVER, assign E2E_OPS, verify SoD violation detected
        var sodCreate = await admin.PostAsJsonAsync("/api/v1/sod-rules", new
        {
            ruleCode = "SOD-E2E-01",
            ruleName = "Cấm kiêm nhiệm E2E_OPS và PO_APPROVER",
            conflictType = "ROLE_PAIR",
            leftCode = "E2E_OPS",
            rightCode = "PO_APPROVER",
            severity = "HIGH",
            enforcementMode = "WARN",
            complianceRef = "SOX-404",
            mitigationNote = "Tách vai trò lập và duyệt",
            isActive = true
        });
        Assert.Equal(HttpStatusCode.OK, sodCreate.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/users/khanh.bui@vinacore.vn/assign", new { roleCode = "E2E_OPS", scopeUnitCode = "SR_HANOI" })).StatusCode);

        var sodScan = await admin.GetFromJsonAsync<JsonElement>("/api/v1/sod-violations/scan");
        Assert.Contains(sodScan.GetProperty("items").EnumerateArray(),
            v => v.GetProperty("ruleCode").GetString() == "SOD-E2E-01" &&
                 v.GetProperty("userKey").GetString() == "khanh.bui@vinacore.vn");

        // 4. Break-Glass Request -> Dual Approve (L1 + L2) -> Revoke + JIT Revoke
        var bgCreate = await admin.PostAsJsonAsync("/api/v1/break-glass", new
        {
            userKey = "nam.vo@vinacore.vn",
            roleCode = "ACCOUNTANT",
            scopeUnitCode = "WH_BINHDUONG",
            incidentTicketNo = "INC-E2E-77",
            reason = "Khắc phục sự cố hạch toán khẩn cấp E2E",
            durationMinutes = 90
        });
        Assert.Equal(HttpStatusCode.OK, bgCreate.StatusCode);
        var bgId = (await bgCreate.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();

        var bgL1 = await l1Approver.PostAsJsonAsync($"/api/v1/break-glass/{bgId}/approve-l1", new { comment = "Duyệt L1 E2E" });
        Assert.Equal(HttpStatusCode.OK, bgL1.StatusCode);
        Assert.Equal("PENDING_L2", (await bgL1.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        var bgL2 = await admin.PostAsJsonAsync($"/api/v1/break-glass/{bgId}/approve-l2", new { comment = "Duyệt L2 E2E" });
        Assert.Equal(HttpStatusCode.OK, bgL2.StatusCode);
        Assert.Equal("ACTIVE_EMERGENCY", (await bgL2.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        var bgRevoke = await admin.PostAsJsonAsync($"/api/v1/break-glass/{bgId}/revoke", new { comment = "Thu hồi sau xử lý sự cố E2E" });
        Assert.Equal(HttpStatusCode.OK, bgRevoke.StatusCode);
        Assert.Equal("POST_REVIEW_PENDING", (await bgRevoke.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        var jitRevoke = await admin.PostAsJsonAsync($"/api/v1/access-requests/{jitId}/action", new { action = "REVOKE", comment = "Thu hồi JIT E2E" });
        Assert.Equal(HttpStatusCode.OK, jitRevoke.StatusCode);
        Assert.Equal("AutoRevoked", (await jitRevoke.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        // Clean up E2E_OPS assignment so SoD scan clears
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync("/api/users/khanh.bui@vinacore.vn/unassign", new { roleCode = "E2E_OPS" })).StatusCode);

        // 5. Audit Trail & Hash-Chain Integrity Verification
        var auditJson = await admin.GetFromJsonAsync<JsonElement>("/api/v1/audit-logs?page=1&pageSize=50");
        var actions = auditJson.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("action").GetString()).ToHashSet();
        Assert.Contains("GRANT", actions);
        Assert.Contains("JIT.PROVISIONED", actions);
        Assert.Contains("JIT.AUTO_REVOKED", actions);
        Assert.Contains("BREAK_GLASS.ACTIVATED", actions);
        Assert.Contains("BREAK_GLASS.REVOKED", actions);

        var verifyChain = await admin.GetFromJsonAsync<JsonElement>("/api/v1/audit-logs/verify-chain");
        Assert.True(verifyChain.GetProperty("valid").GetBoolean());
        Assert.Equal("VALID", verifyChain.GetProperty("status").GetString());
    }
}
