using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace MiniRBAC.Tests;

internal sealed class TestAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue("X-Test-User", out var user) || string.IsNullOrWhiteSpace(user))
            return Task.FromResult(AuthenticateResult.NoResult());

        var claims = new[]
        {
            new Claim("sub", user.ToString()),
            new Claim("email", user.ToString()),
            new Claim("name", user.ToString()),
            new Claim("role", Request.Headers.TryGetValue("X-Test-Role", out var role) ? role.ToString() : "ADMIN")
        };
        var identity = new ClaimsIdentity(claims, "TestAuth");
        var principal = new ClaimsPrincipal(identity);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, "TestAuth")));
    }
}

public sealed class MiniRbacWebFactory : WebApplicationFactory<Program>
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"minirbac_test_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("CONNECTION_STRING", $"Data Source={_dbPath}");
        builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={_dbPath}");
        builder.ConfigureServices(services =>
        {
            services.AddAuthentication(o =>
            {
                o.DefaultAuthenticateScheme = "TestAuth";
                o.DefaultChallengeScheme = "TestAuth";
            }).AddScheme<AuthenticationSchemeOptions, TestAuthHandler>("TestAuth", _ => { });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { if (File.Exists(_dbPath)) File.Delete(_dbPath); } catch { }
    }
}

public class SecurityAndApiTests(MiniRbacWebFactory factory) : IClassFixture<MiniRbacWebFactory>
{
    [Fact]
    public async Task Healthz_ReturnsOkImmediately()
    {
        var client = factory.CreateClient();
        var resp = await client.GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
    }

    [Fact]
    public async Task OrgsRegister_WithoutAuth_Returns401Unauthorized()
    {
        var client = factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/orgs/register", new { name = "Rogue Tenant" });
        Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
    }

    [Fact]
    public async Task ProtectedEndpoints_WithoutAuth_Return401()
    {
        var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/orgs")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/reports/bi")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/access-requests?page=1&pageSize=15")).StatusCode);
    }

    [Fact]
    public async Task Authenticated_OrgsEndpoint_MasksApiKeys_And_AllowsAuthorizedRegister()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-User", "admin@minisso.dev");

        var orgsResp = await client.GetAsync("/api/orgs");
        Assert.Equal(HttpStatusCode.OK, orgsResp.StatusCode);
        var json = await orgsResp.Content.ReadFromJsonAsync<JsonElement>();
        var rawText = json.GetRawText();
        Assert.DoesNotContain("demo-rbac", rawText);
        Assert.Contains("apiKeyMasked", rawText);

        var regResp = await client.PostAsJsonAsync("/api/orgs/register", new { name = "VinaCore South" });
        Assert.Equal(HttpStatusCode.OK, regResp.StatusCode);
        var regJson = await regResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("VINACORE_SOUTH", regJson.GetProperty("orgCode").GetString());
        Assert.Contains("****", regJson.GetProperty("apiKeyMasked").GetString());
    }

    [Fact]
    public async Task SpaFallback_ServesReactIndexHtml()
    {
        var client = factory.CreateClient();
        var resp = await client.GetAsync("/masters/roles");
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var html = await resp.Content.ReadAsStringAsync();
        Assert.Contains("<div id=\"root\"></div>", html);
    }

    [Fact]
    public async Task Authenticated_Exports_ReturnValidXlsxAndPdf()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-User", "admin@minisso.dev");

        var xlsx = await client.GetAsync("/api/v1/export/rbac.xlsx");
        Assert.Equal(HttpStatusCode.OK, xlsx.StatusCode);
        var xBytes = await xlsx.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, xBytes[..4]);

        var pdf = await client.GetAsync("/api/v1/export/rbac-matrix.pdf");
        Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
        var pBytes = await pdf.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(pBytes[..5]));
    }

    [Fact]
    public async Task Wave2_3_BreakGlass_And_CampaignAuditPdf_And_BiHeatmap_Work()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-User", "admin@minisso.dev");

        // Break-Glass list + create + L1 (different actor) + L2 (admin)
        var listResp = await client.GetAsync("/api/v1/break-glass?page=1&pageSize=15");
        Assert.Equal(HttpStatusCode.OK, listResp.StatusCode);
        var listJson = await listResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(listJson.GetProperty("total").GetInt32() >= 4);

        var createResp = await client.PostAsJsonAsync("/api/v1/break-glass", new
        {
            userKey = "nam.vo@vinacore.vn",
            roleCode = "ACCOUNTANT",
            scopeUnitCode = "WH_BINHDUONG",
            incidentTicketNo = "INC-8888",
            reason = "Kiểm tra sự cố xuất hóa đơn khẩn cấp kho Bình Dương",
            durationMinutes = 120
        });
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var bgId = (await createResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt64();

        var l1Client = factory.CreateClient();
        l1Client.DefaultRequestHeaders.Add("X-Test-User", "minh.ngo@vinacore.vn");
        var l1Resp = await l1Client.PostAsJsonAsync($"/api/v1/break-glass/{bgId}/approve-l1", new { comment = "Duyệt L1" });
        Assert.Equal(HttpStatusCode.OK, l1Resp.StatusCode);

        var l2Resp = await client.PostAsJsonAsync($"/api/v1/break-glass/{bgId}/approve-l2", new { comment = "Duyệt L2" });
        Assert.Equal(HttpStatusCode.OK, l2Resp.StatusCode);
        Assert.Equal("ACTIVE_EMERGENCY", (await l2Resp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());

        // Campaign Evidence PDF
        var campsJson = await (await client.GetAsync("/api/v1/reviews/campaigns")).Content.ReadFromJsonAsync<JsonElement>();
        var campId = campsJson.GetProperty("items")[0].GetProperty("id").GetInt64();
        var campPdf = await client.GetAsync($"/api/v1/reviews/campaigns/{campId}/evidence.pdf");
        Assert.Equal(HttpStatusCode.OK, campPdf.StatusCode);
        var campBytes = await campPdf.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF-", System.Text.Encoding.ASCII.GetString(campBytes[..5]));

        // BI Heatmap
        var biJson = await (await client.GetAsync("/api/v1/reports/bi")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(biJson.GetProperty("sodRiskHeatmap").GetArrayLength() >= 4);
        Assert.True(biJson.GetProperty("zeroTrustScorecard").GetProperty("overallZeroTrustScore").GetDouble() > 0);
    }

    [Fact]
    public async Task OrgCookie_IsIgnoredForNormalUsers()
    {
        var admin = factory.CreateClient(); admin.DefaultRequestHeaders.Add("X-Test-User", "admin@minisso.dev");
        var other = (await (await admin.PostAsJsonAsync("/api/v1/orgs", new { name = "Công ty khác" })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        async Task<JsonElement> Orgs(string role)
        {
            var c = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
            c.DefaultRequestHeaders.Add("X-Test-User", "u@x.vn"); c.DefaultRequestHeaders.Add("X-Test-Role", role); c.DefaultRequestHeaders.Add("Cookie", $"vc_org_id={other}");
            return await c.GetFromJsonAsync<JsonElement>("/api/orgs");
        }
        Assert.Equal(other, (await Orgs("ADMIN")).GetProperty("currentOrgId").GetGuid());
        var user = await Orgs("STAFF");
        Assert.NotEqual(other, user.GetProperty("currentOrgId").GetGuid());
        Assert.Single(user.GetProperty("items").EnumerateArray());
    }

    [Fact]
    public async Task EmptyBodies_Return400_AndParallelWritesKeepAuditChainValid()
    {
        var c = factory.CreateClient(); c.DefaultRequestHeaders.Add("X-Test-User", "admin@minisso.dev");
        foreach (var (method, url) in new[] { ("POST", "/api/roles/ADMIN/grant"), ("POST", "/api/roles/ADMIN/revoke"), ("POST", "/api/users/u1/assign"), ("POST", "/api/users/u1/unassign"),
                     ("PUT", "/api/v1/scopes/Z1"), ("PUT", "/api/v1/sod-rules/Z1"), ("PUT", "/api/v1/abac-policies/Z1") })
        {
            var r = await c.SendAsync(new HttpRequestMessage(new HttpMethod(method), url) { Content = JsonContent.Create(new { }) });
            Assert.True(r.StatusCode == HttpStatusCode.BadRequest, $"{method} {url}: {r.StatusCode}");
        }
        await Task.WhenAll(Enumerable.Range(0, 24).Select(i => c.GetAsync($"/api/check?user=u{i}@x.vn&permission=HR.PAYROLL.RUN")));
        Assert.True((await c.GetFromJsonAsync<JsonElement>("/api/v1/audit-logs/verify-chain")).GetProperty("valid").GetBoolean());
    }
}

