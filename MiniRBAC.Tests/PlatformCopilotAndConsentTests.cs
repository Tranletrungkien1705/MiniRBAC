using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MiniRBAC.Data;
using Xunit;

namespace MiniRBAC.Tests;

public class PlatformCopilotAndConsentTests
{
    private sealed class HeaderAuthHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue("X-Test-User", out var uid) || string.IsNullOrWhiteSpace(uid))
            {
                return Task.FromResult(AuthenticateResult.NoResult());
            }

            var rolesRaw = Request.Headers.TryGetValue("X-Test-Roles", out var r) ? r.ToString() : "SecurityOfficer";
            var claims = new List<Claim>
            {
                new("sub", uid.ToString()),
                new("name", uid.ToString()),
                new("email", $"{uid}@vinacore.vn")
            };
            foreach (var role in rolesRaw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                claims.Add(new Claim("role", role));
            }

            var identity = new ClaimsIdentity(claims, "TestScheme", "name", "role");
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), "TestScheme")));
        }
    }

    private static WebApplicationFactory<Program> CreateFactory(string dbFile) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("CONNECTION_STRING", $"Data Source={dbFile}");
            builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={dbFile}");
            builder.ConfigureAppConfiguration((_, cfg) =>
            {
                cfg.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["CONNECTION_STRING"] = $"Data Source={dbFile}",
                    ["ConnectionStrings:DefaultConnection"] = $"Data Source={dbFile}"
                });
            });
            builder.ConfigureServices(services =>
            {
                services.AddAuthentication(opts =>
                {
                    opts.DefaultAuthenticateScheme = "TestScheme";
                    opts.DefaultChallengeScheme = "TestScheme";
                }).AddScheme<AuthenticationSchemeOptions, HeaderAuthHandler>("TestScheme", _ => { });
            });
        });

    [Fact]
    public async Task ConsentEndpoints_EnforceTier1_And_SaveRecord()
    {
        var dbFile = Path.Combine(Path.GetTempPath(), $"mrb_consent_{Guid.NewGuid():N}.db");
        try
        {
            await using var factory = CreateFactory(dbFile);
            using var client = factory.CreateClient();
            client.DefaultRequestHeaders.Add("X-Test-User", "hanh.vu");

            var policy = await client.GetFromJsonAsync<JsonElement>("/api/v1/consent/policy");
            Assert.Equal("2026.1", policy.GetProperty("policyVersion").GetString());

            var bad = await client.PostAsJsonAsync("/api/v1/consent/accept", new
            {
                userId = "hanh.vu",
                email = "hanh.vu@vinacore.vn",
                fullName = "Vũ Hồng Hạnh",
                consentProfileAndLogin = false,
                consentPreferencesAndAiHistory = true
            });
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);

            var ok = await client.PostAsJsonAsync("/api/v1/consent/accept", new
            {
                userId = "hanh.vu",
                email = "hanh.vu@vinacore.vn",
                fullName = "Vũ Hồng Hạnh",
                role = "Auditor",
                systemCode = "MiniRBAC",
                consentProfileAndLogin = true,
                consentPreferencesAndAiHistory = false
            });
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);

            var me = await client.GetFromJsonAsync<JsonElement>("/api/v1/consent/me");
            Assert.True(me.GetProperty("hasAcceptedTier1").GetBoolean());
            Assert.False(me.GetProperty("hasAcceptedTier2").GetBoolean());
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(dbFile)) File.Delete(dbFile);
        }
    }

    [Fact]
    public async Task RbacGuardCopilot_EnforcesRbac_And_ExecutesAllFourToolsWithConfirmCard()
    {
        var dbFile = Path.Combine(Path.GetTempPath(), $"mrb_copilot_{Guid.NewGuid():N}.db");
        try
        {
            await using var factory = CreateFactory(dbFile);

            // 1. Guest has 0 tools & 401 Unauthorized
            using var guest = factory.CreateClient();
            var guestMeta = await guest.GetFromJsonAsync<JsonElement>("/api/v1/copilot/meta");
            Assert.Empty(guestMeta.GetProperty("allowedTools").EnumerateArray());
            var guestDenied = await guest.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Quét xung đột phân tách nhiệm vụ SoD toàn hệ thống"
            });
            Assert.Equal(HttpStatusCode.Unauthorized, guestDenied.StatusCode);

            // 2. Auditor can read SoD & BreakGlass, blocked from creating JIT access request
            using var auditor = factory.CreateClient();
            auditor.DefaultRequestHeaders.Add("X-Test-User", "hanh.vu");
            auditor.DefaultRequestHeaders.Add("X-Test-Roles", "Auditor");
            var auditorBlockedJit = await auditor.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Tạo phiếu yêu cầu JIT cấp vai trò SERVICE_MGR cho khanh.bui@vinacore.vn trong 24 giờ"
            });
            Assert.Equal(HttpStatusCode.Forbidden, auditorBlockedJit.StatusCode);

            // 3. SecurityOfficer executes all 4 tools cleanly
            using var officer = factory.CreateClient();
            officer.DefaultRequestHeaders.Add("X-Test-User", "sec.officer");
            officer.DefaultRequestHeaders.Add("X-Test-Roles", "SecurityOfficer,Admin");

            var meta = await officer.GetFromJsonAsync<JsonElement>("/api/v1/copilot/meta");
            Assert.Equal("RbacGuardCopilot", meta.GetProperty("persona").GetProperty("botName").GetString());
            var names = meta.GetProperty("allowedTools").EnumerateArray().Select(t => t.GetProperty("name").GetString()).ToList();
            Assert.Equal(4, names.Count);

            // Tool 1: check_user_effective_permissions
            var effResp = await officer.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Tra cứu quyền hiệu lực của binh.tran@vinacore.vn"
            });
            Assert.Equal(HttpStatusCode.OK, effResp.StatusCode);
            var effJson = await effResp.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("check_user_effective_permissions", effJson.GetProperty("toolExecuted").GetString());
            Assert.Equal("binh.tran@vinacore.vn", effJson.GetProperty("entityCode").GetString());

            // Tool 2: scan_sod_conflicts
            var sodResp = await officer.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Quét xung đột phân tách nhiệm vụ SoD toàn hệ thống"
            });
            Assert.Equal(HttpStatusCode.OK, sodResp.StatusCode);
            var sodJson = await sodResp.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("scan_sod_conflicts", sodJson.GetProperty("toolExecuted").GetString());
            Assert.True(sodJson.GetProperty("table").GetProperty("rows").GetArrayLength() >= 1);

            // Tool 3: list_active_break_glass_sessions
            var bgResp = await officer.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Danh sách phiên khẩn cấp Break-Glass hiện tại"
            });
            Assert.Equal(HttpStatusCode.OK, bgResp.StatusCode);
            var bgJson = await bgResp.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("list_active_break_glass_sessions", bgJson.GetProperty("toolExecuted").GetString());
            Assert.True(bgJson.GetProperty("table").GetProperty("rows").GetArrayLength() >= 1);

            // Tool 4: create_jit_access_request_draft -> Confirm Card -> persists AR-...
            var jitDraft = await officer.PostAsJsonAsync("/api/v1/copilot/chat", new
            {
                message = "Tạo phiếu yêu cầu JIT cấp vai trò SERVICE_MGR cho khanh.bui@vinacore.vn trong 24 giờ"
            });
            Assert.Equal(HttpStatusCode.OK, jitDraft.StatusCode);
            var actionId = (await jitDraft.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("pendingAction").GetProperty("actionId").GetString()!;

            var jitConfirm = await officer.PostAsync($"/api/v1/copilot/confirm/{actionId}", null);
            Assert.Equal(HttpStatusCode.OK, jitConfirm.StatusCode);
            var jitJson = await jitConfirm.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("create_jit_access_request_draft", jitJson.GetProperty("toolExecuted").GetString());
            var reqNo = jitJson.GetProperty("entityCode").GetString()!;
            Assert.StartsWith("AR-", reqNo);

            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var saved = await db.AccessRequests.FirstOrDefaultAsync(r => r.RequestNo == reqNo);
            Assert.NotNull(saved);
            Assert.Equal("khanh.bui@vinacore.vn", saved!.TargetUserKey);
            Assert.Equal("SERVICE_MGR", saved.RoleCode);
            Assert.Equal(24, saved.DurationHours);
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            if (File.Exists(dbFile)) File.Delete(dbFile);
        }
    }
}
