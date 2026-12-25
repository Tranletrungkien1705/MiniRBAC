using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MiniRBAC.Data;
using MiniRBAC.Models;
using MiniRBAC.Services;
using Serilog;
using VinaCore.Core;
using VinaCore.Core.Auth;
using VinaCore.Core.Copilot;
using VinaCore.Core.Data;
using VinaCore.Core.Excel;
using VinaCore.Core.Pdf;

JwtSecurityTokenHandler.DefaultMapInboundClaims = false;
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
FleetObs.ConfigureLogger("minirbac");

var builder = WebApplication.CreateBuilder(args);
builder.Host.UseSerilog();
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PORT") ?? "8080"}");

static string ResolveConn(IConfiguration cfg) =>
    cfg["CONNECTION_STRING"]
    ?? cfg.GetConnectionString("DefaultConnection") ?? "Data Source=minirbac.db";

builder.Services.AddDbContext<AppDbContext>((sp, o) =>
{
    var conn = ResolveConn(sp.GetRequiredService<IConfiguration>());
    if (DbUtil.IsPostgres(conn)) o.UseNpgsql(DbUtil.ToNpgsql(conn));
    else o.UseSqlite(conn);
});
builder.Services.AddSingleton<RbacRealtimeHub>();
builder.Services.AddScoped<ITenantContext, TenantContext>();
builder.Services.AddScoped<IRbacService, RbacService>();
builder.Services.AddScoped<IRbacExportService, RbacExportService>();
builder.Services.AddHostedService<JitExpirationWorker>();

var ssoAuthority = Environment.GetEnvironmentVariable("SSO_AUTHORITY");
if (string.IsNullOrWhiteSpace(ssoAuthority))
{
    if (builder.Environment.IsDevelopment()) ssoAuthority = "http://localhost:5099";
    else throw new InvalidOperationException("Missing required environment variable SSO_AUTHORITY.");
}
var ssoClientSecret = Environment.GetEnvironmentVariable("SSO_CLIENT_SECRET") ?? string.Empty;
builder.Services.AddHttpClient();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.Authority = ssoAuthority;
    o.RequireHttpsMetadata = ssoAuthority.StartsWith("https");
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = ssoAuthority,
        ValidateAudience = false,
        ValidateLifetime = true,
        NameClaimType = "name",
        RoleClaimType = "role"
    };
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            var auth = ctx.Request.Headers.Authorization.ToString();
            if (string.IsNullOrWhiteSpace(auth) && string.IsNullOrEmpty(ctx.Token)
                && ctx.Request.Cookies.TryGetValue("vc_access_token", out var cookieToken)
                && !string.IsNullOrWhiteSpace(cookieToken))
            {
                ctx.Token = cookieToken;
            }
            return Task.CompletedTask;
        }
    };
});
builder.Services.AddAuthorization();
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedProto | ForwardedHeaders.XForwardedHost;
    o.KnownNetworks.Clear();
    o.KnownProxies.Clear();
});
builder.Services.AddFleetObs();
builder.Services.AddVinaCorePlatform(opts =>
{
    opts.ConnectionString = ResolveConn(builder.Configuration);
    opts.SystemCode = "MiniRBAC";
    opts.Persona = new VinaCopilotPersona(
        BotName: "RbacGuardCopilot",
        SystemCode: "MiniRBAC",
        RoleTitle: "Security Officer · Kiểm toán · Admin",
        WelcomeMessage: "Xin chào! Tôi là RbacGuardCopilot — hỗ trợ tra cứu quyền hiệu lực theo phân cấp, quét xung đột SoD, kiểm tra phiên Break-Glass và tạo phiếu yêu cầu JIT (qua Thẻ Xác Nhận).",
        SuggestedPrompts:
        [
            "Tra cứu quyền hiệu lực của binh.tran@vinacore.vn",
            "Quét xung đột phân tách nhiệm vụ SoD toàn hệ thống",
            "Danh sách phiên khẩn cấp Break-Glass hiện tại",
            "Tạo phiếu yêu cầu JIT cấp vai trò SERVICE_MGR cho khanh.bui@vinacore.vn trong 24 giờ"
        ],
        SystemInstruction: "Luôn ghi nhật ký Audit Hash-Chain, kiểm tra SoD và bắt buộc Thẻ Xác Nhận trước khi tạo phiếu JIT.");
    opts.ResolveActor = http =>
    {
        var actor = VinaCopilotEndpoints.DefaultResolveActor(http, null);
        var claimTenant = http.User.FindFirst("tenant")?.Value;
        var resolvedTenant = Guid.TryParse(claimTenant, out var ctid) && ctid != Guid.Empty
            ? ctid
            : http.RequestServices.GetService<ITenantContext>()?.OrgId ?? TenantContext.DefaultOrgId;
        return string.IsNullOrWhiteSpace(actor.TenantId)
            ? actor with { TenantId = resolvedTenant.ToString() }
            : actor;
    };
});
builder.Services.AddSingleton<IVinaCopilotTool, CheckUserEffectivePermissionsTool>();
builder.Services.AddSingleton<IVinaCopilotTool, ScanSodConflictsTool>();
builder.Services.AddSingleton<IVinaCopilotTool, ListActiveBreakGlassSessionsTool>();
builder.Services.AddSingleton<IVinaCopilotTool, CreateJitAccessRequestDraftTool>();

var app = builder.Build();
app.Services.GetRequiredService<VinaCoreOptions>().ConnectionString = ResolveConn(app.Configuration);
app.UseForwardedHeaders();

// Non-blocking background DB seeding per host instance so /healthz responds 200 OK immediately on cold start
var seedCoordinator = app.Services.GetRequiredService<VinaSeedCoordinator>();
seedCoordinator.StartBackgroundSeed(async _ =>
{
    await using var startupLock = await VinaCore.Core.Data.VinaSafeMigrator.LockStartupAsync(ResolveConn(app.Configuration), "minirbac");
    using var scope = app.Services.CreateScope();
    await Seeder.SeedAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>());
}, app.Logger, maxRetries: 3, appStopping: app.Lifetime.ApplicationStopping);

app.UseFleetObs();

// Data that a person can correct answers 400/404/409 with the reason instead of an empty 500.
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (Exception ex) when (!ctx.Response.HasStarted && ctx.Request.Path.StartsWithSegments("/api") && ex is ArgumentException or InvalidOperationException { Source: "MiniRBAC" } or KeyNotFoundException { Source: "MiniRBAC" } or DbUpdateException)
    {
        if (ex is DbUpdateException) Log.Warning(ex, "Save conflict on {Path}", ctx.Request.Path);
        ctx.Response.StatusCode = ex switch { KeyNotFoundException => 404, DbUpdateException => 409, _ => 400 };
        await ctx.Response.WriteAsJsonAsync(new { error = ex is DbUpdateException ? "Dữ liệu vừa được người khác thay đổi hoặc bị trùng mã, hãy tải lại rồi thử lại." : ex.Message });
    }
});
FleetObs.ReportLicense(ssoAuthority, "minirbac");
app.UseAuthentication();
app.UseAuthorization();
app.Use(MiniRBAC.Services.AccountGate.InvokeAsync);

// Mọi thao tác ghi lên vai trò, quyền, tổ chức và phê duyệt chỉ dành cho quản trị viên;
// người dùng thường chỉ được tự gửi yêu cầu JIT hoặc Break-Glass.
string[] adminWrites = ["/api/roles", "/api/permissions", "/api/users", "/api/orgs", "/api/import",
    "/api/v1/roles", "/api/v1/permissions", "/api/v1/scopes", "/api/v1/users-directory", "/api/v1/sod-rules",
    "/api/v1/abac-policies", "/api/v1/reviews", "/api/v1/orgs", "/api/v1/access-requests", "/api/v1/break-glass"];
string[] selfService = ["/api/v1/access-requests", "/api/v1/break-glass"];
app.Use(async (ctx, next) =>
{
    var path = ctx.Request.Path;
    if (!HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method) && !HttpMethods.IsOptions(ctx.Request.Method)
        && adminWrites.Any(p => path.StartsWithSegments(p))
        && !selfService.Contains(path.Value?.TrimEnd('/'), StringComparer.OrdinalIgnoreCase)
        && !IsAdmin(ctx.User))
    {
        ctx.Response.StatusCode = ctx.User.Identity?.IsAuthenticated == true ? StatusCodes.Status403Forbidden : StatusCodes.Status401Unauthorized;
        await ctx.Response.WriteAsJsonAsync(new { error = "Chỉ quản trị viên được thực hiện thao tác này." });
        return;
    }
    await next();
});

static bool IsAdmin(ClaimsPrincipal u) => u.FindAll("role").Any(c => c.Value.ToUpperInvariant() is "ADMIN" or "SUPERADMIN" or "SECURITYOFFICER");

static string ActorOf(ClaimsPrincipal u) =>
    u.FindFirst("email")?.Value ?? u.Identity?.Name ?? u.FindFirst("sub")?.Value ?? "admin";

// Instant liveness probe — never blocked by DB seeding
app.MapGet("/healthz", (VinaSeedCoordinator sc) => Results.Ok(new { status = "ok", seeded = sc.State == VinaSeedState.Ready })).AllowAnonymous();

// Wait for initial DB seed on API routes (never blocks /healthz or static SPA files)
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Path.StartsWithSegments("/api") &&
        !ctx.Request.Path.StartsWithSegments("/api/auth"))
    {
        await ctx.RequestServices.GetRequiredService<VinaSeedCoordinator>().WaitForCurrentSeedAsync(ctx.RequestAborted);
    }
    await next();
});

// Tenant resolution via X-Api-Key (machine clients) or authenticated org_id cookie
app.Use(async (ctx, next) =>
{
    var key = ctx.Request.Headers["X-Api-Key"].FirstOrDefault();
    var orgIdCookie = ctx.Request.Cookies["vc_org_id"];
    var legacyOrgKey = ctx.Request.Cookies[TenantContext.CookieName];

    if (!string.IsNullOrWhiteSpace(key) || !string.IsNullOrWhiteSpace(orgIdCookie) || !string.IsNullOrWhiteSpace(legacyOrgKey))
    {
        using var lookup = app.Services.CreateScope();
        var ldb = lookup.ServiceProvider.GetRequiredService<AppDbContext>();
        Org? org = null;
        if (!string.IsNullOrWhiteSpace(key))
        {
            var hash = SecurityUtil.Sha256Hex(key);
            org = await ldb.Orgs.FirstOrDefaultAsync(o => o.ApiKeyHash == hash || o.ApiKey == key);
        }
        else if (IsAdmin(ctx.User) && Guid.TryParse(orgIdCookie, out var parsedOrgId))
        {
            org = await ldb.Orgs.FirstOrDefaultAsync(o => o.Id == parsedOrgId);
        }
        else if (!string.IsNullOrWhiteSpace(legacyOrgKey))
        {
            org = await ldb.Orgs.FirstOrDefaultAsync(o => o.ApiKey == legacyOrgKey);
        }
        if (org != null) ctx.RequestServices.GetRequiredService<ITenantContext>().OrgId = org.Id;
    }
    await next();
});
app.Use(MiniRBAC.Services.SessionTenant.InvokeAsync);

app.UseDefaultFiles();
app.UseStaticFiles();

// ===== Auth & Session (MiniSSO OIDC + Legacy Password API for tests/automation) =====
app.MapGet("/api/auth/config", () => Results.Ok(new { app = "minirbac", ssoAuthority })).AllowAnonymous();

app.MapVinaSsoAuthEndpoints(o =>
{
    o.Authority = ssoAuthority;
    o.LegacyPasswordClientSecret = ssoClientSecret;
});

app.MapGet("/api/whoami", (ClaimsPrincipal u) => Results.Ok(new
{
    app = "minirbac",
    sub = u.FindFirst("sub")?.Value,
    name = u.Identity?.Name ?? u.FindFirst("name")?.Value,
    email = u.FindFirst("email")?.Value,
    tenant = u.FindFirst("tenant")?.Value,
    roles = u.FindAll("role").Select(c => c.Value)
})).RequireAuthorization();

// ===== Dashboard & Core RBAC (Compatible + Extended) =====
app.MapGet("/api/dashboard", async (IRbacService svc) => Results.Ok(await svc.DashboardAsync())).RequireAuthorization();

app.MapPost("/api/roles", async (CodeNameDto d, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(d.Code) ? Results.BadRequest(new { error = "Cần mã vai trò (Code)." }) : Results.Ok(await svc.AddRoleAsync(d.Code, d.Name, ActorOf(u)))).RequireAuthorization();
app.MapGet("/api/roles", async (IRbacService svc) => Results.Ok(await svc.ListRolesAsync())).RequireAuthorization();
app.MapGet("/api/roles/{roleCode}", async (string roleCode, IRbacService svc) =>
{
    var r = await svc.GetRoleDetailAsync(roleCode);
    return r is null ? Results.NotFound(new { error = "Không tìm thấy vai trò." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapDelete("/api/roles/{roleCode}", async (string roleCode, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteRoleAsync(roleCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy vai trò." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapPost("/api/permissions", async (CodeNameDto d, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(d.Code) ? Results.BadRequest(new { error = "Cần mã quyền (Code)." }) : Results.Ok(await svc.AddPermissionAsync(d.Code, d.Name, d.Module, ActorOf(u)))).RequireAuthorization();
app.MapGet("/api/permissions", async (IRbacService svc) => Results.Ok(await svc.ListPermissionsAsync())).RequireAuthorization();
app.MapDelete("/api/permissions/{permCode}", async (string permCode, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeletePermissionAsync(permCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy quyền." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/matrix", async (IRbacService svc, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate";
    return Results.Ok(await svc.MatrixAsync());
}).RequireAuthorization();

app.MapGet("/api/v1/realtime/rbac", async (HttpContext ctx, ITenantContext tc, RbacRealtimeHub hub, CancellationToken ct) =>
{
    ctx.Response.Headers.ContentType = "text/event-stream; charset=utf-8";
    ctx.Response.Headers.CacheControl = "no-cache, no-store";
    ctx.Response.Headers["X-Accel-Buffering"] = "no";

    var (subId, reader) = hub.Subscribe();
    try
    {
        await ctx.Response.WriteAsync($"event: ready\ndata: {{\"orgId\":\"{tc.OrgId}\",\"atUtc\":\"{DateTime.UtcNow:O}\"}}\n\n", ct);
        await ctx.Response.Body.FlushAsync(ct);

        while (!ct.IsCancellationRequested)
        {
            using var hbCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            hbCts.CancelAfter(TimeSpan.FromSeconds(20));
            try
            {
                if (await reader.WaitToReadAsync(hbCts.Token))
                {
                    while (reader.TryRead(out var evt))
                    {
                        if (evt.OrgId != Guid.Empty && evt.OrgId != tc.OrgId) continue;
                        var json = RbacRealtimeHub.SerializePayload(evt);
                        await ctx.Response.WriteAsync($"event: rbac\ndata: {json}\n\n", ct);
                    }
                    await ctx.Response.Body.FlushAsync(ct);
                }
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                await ctx.Response.WriteAsync(": ping\n\n", ct);
                await ctx.Response.Body.FlushAsync(ct);
            }
        }
    }
    catch (OperationCanceledException)
    {
        Log.Debug("RBAC SSE client disconnected cleanly for org {OrgId}", tc.OrgId);
    }
    finally
    {
        hub.Unsubscribe(subId);
    }
}).RequireAuthorization();

app.MapPost("/api/roles/{roleCode}/grant", async (string roleCode, GrantDto d, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.GrantAsync(roleCode, d.PermissionCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Role hoặc permission không tồn tại." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapPost("/api/roles/{roleCode}/revoke", async (string roleCode, GrantDto d, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.RevokeAsync(roleCode, d.PermissionCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Chưa grant." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/users", async (IRbacService svc) => Results.Ok(await svc.ListUsersAsync())).RequireAuthorization();
app.MapPost("/api/users/{userKey}/assign", async (string userKey, AssignDto d, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.AssignWithScopeAsync(userKey, d, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Role không tồn tại." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapPost("/api/users/{userKey}/unassign", async (string userKey, AssignDto d, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.UnassignAsync(userKey, d.RoleCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Chưa gán." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/users/{userKey}/permissions", async (string userKey, IRbacService svc) =>
    Results.Ok(await svc.EffectiveAsync(userKey))).RequireAuthorization();

// Policy Evaluator (GET backward-compatible + POST interactive context evaluator)
app.MapGet("/api/check", async (string user, string permission, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(permission)
        ? Results.BadRequest(new { error = "Cần user và permission." })
        : Results.Ok(await svc.CheckAsync(user, permission, ActorOf(u)))).RequireAuthorization();

app.MapPost("/api/check", async (PolicyCheckRequest req, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(req.UserKey) || string.IsNullOrWhiteSpace(req.PermissionCode)
        ? Results.BadRequest(new { error = "Cần userKey và permissionCode." })
        : Results.Ok(await svc.EvaluatePolicyAsync(req, ActorOf(u)))).RequireAuthorization();

app.MapGet("/api/audit-logs", async (string? action, string? q, int? limit, IRbacService svc) =>
    Results.Ok(await svc.ListAuditLogsAsync(action, q, limit ?? 100))).RequireAuthorization();

// ===== Export Excel (.xlsx) & PDF (.pdf) =====
app.MapGet("/api/v1/export/rbac.xlsx", async (IRbacExportService exp, CancellationToken ct) =>
{
    var file = await exp.ExportRbacExcelAsync(ct);
    return Results.File(file.Content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", file.FileName);
}).RequireAuthorization();

app.MapGet("/api/v1/export/rbac-matrix.pdf", async (IRbacExportService exp, CancellationToken ct) =>
{
    var file = await exp.ExportRbacMatrixPdfAsync(ct);
    return Results.File(file.Content, "application/pdf", file.FileName);
}).RequireAuthorization();

app.MapPost("/api/v1/export/table.xlsx", (RbacTableExportRequest req) =>
{
    if (req.Columns is null || req.Columns.Count == 0)
        return Results.BadRequest(new { error = "Cần danh sách Columns." });
    var cols = req.Columns.Select(c => new VinaExcelColumn(c, VinaExcelFormat.Text)).ToList();
    var rows = (req.Rows ?? []).Select(r => (IReadOnlyList<object?>)req.Columns.Select((_, idx) => idx < r.Count ? JsonCellToObject(r[idx]) : "").ToList()).ToList();
    var bytes = VinaExcelWriter.GenerateSingleSheet(
        string.IsNullOrWhiteSpace(req.SheetName) ? "DuLieu" : req.SheetName.Trim(),
        cols,
        rows,
        req.Title,
        req.Subtitle);
    var fileName = SanitizeExportFileName(req.FileName, $"minirbac-bao-cao-{DateTime.Now:yyyyMMdd}", ".xlsx");
    return Results.File(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName);
}).RequireAuthorization();

app.MapPost("/api/v1/export/table.pdf", (RbacTableExportRequest req) =>
{
    if (req.Columns is null || req.Columns.Count == 0)
        return Results.BadRequest(new { error = "Cần danh sách Columns." });
    var cols = req.Columns.Select(c => new VinaPdfColumn(c, 1.0, false)).ToList();
    var rows = (req.Rows ?? []).Take(220).Select(r => (IReadOnlyList<string>)req.Columns.Select((_, idx) => idx < r.Count ? JsonCellToString(r[idx]) : "").ToList()).ToList();
    var pdfReq = new VinaPdfDocumentRequest
    {
        Title = string.IsNullOrWhiteSpace(req.Title) ? "BÁO CÁO PHÂN QUYỀN MINIRBAC" : req.Title.Trim(),
        Subtitle = string.IsNullOrWhiteSpace(req.Subtitle) ? $"Tổng số {rows.Count} dòng dữ liệu" : req.Subtitle.Trim(),
        SystemName = "MiniRBAC Enterprise",
        Landscape = req.Landscape ?? (cols.Count > 5),
        MetaLines = [$"Tổng dòng: {rows.Count}", $"Ngày xuất: {DateTime.Now:dd/MM/yyyy HH:mm}"],
        Columns = cols,
        Rows = rows
    };
    var bytes = VinaPdfWriter.Generate(pdfReq);
    var fileName = SanitizeExportFileName(req.FileName, $"minirbac-bao-cao-{DateTime.Now:yyyyMMdd}", ".pdf");
    return Results.File(bytes, "application/pdf", fileName);
}).RequireAuthorization();

// ===== Master Data v1 APIs (Search + Pagination 15/25/50 + Full CRUD) =====
app.MapGet("/api/v1/roles", async (string? q, string? risk, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListRolesPagedAsync(q, risk, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/roles", async (RoleUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    if (string.IsNullOrWhiteSpace(dto.Code)) return Results.BadRequest(new { error = "Cần mã vai trò." });
    try { return Results.Ok(await svc.UpsertRoleAsync(dto, ActorOf(u))); }
    catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPut("/api/v1/roles/{code}", async (string code, RoleUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.UpsertRoleAsync(dto with { Code = code }, ActorOf(u))); }
    catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapDelete("/api/v1/roles/{code}", async (string code, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteRoleAsync(code, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy vai trò." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/v1/permissions", async (string? q, string? module, string? dataClass, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListPermissionsPagedAsync(q, module, dataClass, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/permissions", async (PermissionUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.Code) ? Results.BadRequest(new { error = "Cần mã quyền." }) : Results.Ok(await svc.UpsertPermissionAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/permissions/{code}", async (string code, PermissionUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    Results.Ok(await svc.UpsertPermissionAsync(dto with { Code = code }, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/permissions/{code}", async (string code, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeletePermissionAsync(code, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy quyền." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/v1/scopes", async (string? q, string? unitType, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListScopesAsync(q, unitType, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/scopes", async (ScopeUnitUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.UnitCode) ? Results.BadRequest(new { error = "Cần mã đơn vị." }) : Results.Ok(await svc.UpsertScopeAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/scopes/{unitCode}", async (string unitCode, ScopeUnitUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    Results.Ok(await svc.UpsertScopeAsync(dto with { UnitCode = unitCode }, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/scopes/{unitCode}", async (string unitCode, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteScopeAsync(unitCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy đơn vị." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/v1/users-directory", async (string? q, string? status, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListDirectoryUsersAsync(q, status, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/users-directory", async (IdentityUserUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.UserKey) ? Results.BadRequest(new { error = "Cần UserKey (email/sub)." }) : Results.Ok(await svc.UpsertDirectoryUserAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/users-directory/{userKey}", async (string userKey, IdentityUserUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    Results.Ok(await svc.UpsertDirectoryUserAsync(dto with { UserKey = userKey }, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/users-directory/{userKey}", async (string userKey, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteDirectoryUserAsync(userKey, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy nhân sự." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/v1/assignments", async (string? q, string? roleCode, string? status, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListAssignmentsPagedAsync(q, roleCode, status, page ?? 1, pageSize ?? 15))).RequireAuthorization();

app.MapGet("/api/v1/sod-rules", async (string? q, string? severity, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListSodRulesAsync(q, severity, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/sod-rules", async (SodRuleUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.RuleCode) ? Results.BadRequest(new { error = "Cần mã quy tắc SoD." }) : Results.Ok(await svc.UpsertSodRuleAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/sod-rules/{ruleCode}", async (string ruleCode, SodRuleUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    Results.Ok(await svc.UpsertSodRuleAsync(dto with { RuleCode = ruleCode }, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/sod-rules/{ruleCode}", async (string ruleCode, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteSodRuleAsync(ruleCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy quy tắc SoD." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapGet("/api/v1/sod-violations/scan", async (IRbacService svc) => Results.Ok(await svc.ScanSodViolationsAsync())).RequireAuthorization();

app.MapGet("/api/v1/abac-policies", async (string? q, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListAbacPoliciesAsync(q, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/abac-policies", async (AbacPolicyUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.PolicyCode) ? Results.BadRequest(new { error = "Cần PolicyCode." }) : Results.Ok(await svc.UpsertAbacPolicyAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/abac-policies/{policyCode}", async (string policyCode, AbacPolicyUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    Results.Ok(await svc.UpsertAbacPolicyAsync(dto with { PolicyCode = policyCode }, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/abac-policies/{policyCode}", async (string policyCode, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.DeleteAbacPolicyAsync(policyCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy chính sách ABAC." }) : Results.Ok(r);
}).RequireAuthorization();

// ===== Access Requests & JIT Approval Workflow =====
app.MapGet("/api/v1/access-requests", async (string? status, string? q, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListAccessRequestsAsync(status, q, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/access-requests", async (AccessRequestCreateDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.CreateAccessRequestAsync(dto, ActorOf(u))); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/access-requests/{id:long}/action", async (long id, AccessRequestActionDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.AdvanceAccessRequestAsync(id, dto, ActorOf(u))); }
    catch (KeyNotFoundException ex) { return Results.NotFound(new { error = ex.Message }); }
    catch (Exception ex) when (ex is InvalidOperationException or ArgumentException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();

// ===== Quarterly Access Recertification =====
app.MapGet("/api/v1/reviews/campaigns", async (IRbacService svc) => Results.Ok(await svc.ListReviewCampaignsAsync())).RequireAuthorization();
app.MapGet("/api/v1/reviews/campaigns/{id:long}", async (long id, IRbacService svc) =>
{
    var c = await svc.GetReviewCampaignDetailAsync(id);
    return c is null ? Results.NotFound(new { error = "Không tìm thấy chiến dịch." }) : Results.Ok(c);
}).RequireAuthorization();
app.MapPost("/api/v1/reviews/campaigns", async (ReviewCampaignCreateDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.Name) ? Results.BadRequest(new { error = "Cần tên chiến dịch." }) : Results.Ok(await svc.CreateReviewCampaignAsync(dto, ActorOf(u)))).RequireAuthorization();
app.MapPost("/api/v1/reviews/campaigns/{id:long}/decide", async (long id, ReviewItemDecisionDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try
    {
        var item = await svc.DecideReviewItemAsync(id, dto, ActorOf(u));
        return item is null ? Results.NotFound(new { error = "Không tìm thấy mục rà soát." }) : Results.Ok(item);
    }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/reviews/campaigns/{id:long}/complete", async (long id, ClaimsPrincipal u, IRbacService svc) =>
{
    var res = await svc.CompleteReviewCampaignAsync(id, ActorOf(u));
    return res is null ? Results.NotFound(new { error = "Không tìm thấy chiến dịch." }) : Results.Ok(res);
}).RequireAuthorization();
app.MapGet("/api/v1/reviews/campaigns/{id:long}/evidence.pdf", async (long id, IRbacExportService exp, CancellationToken ct) =>
{
    var file = await exp.ExportCampaignAuditPdfAsync(id, ct);
    return file is null ? Results.NotFound(new { error = "Không tìm thấy chiến dịch." }) : Results.File(file.Value.Content, "application/pdf", file.Value.FileName);
}).RequireAuthorization();

// ===== Break-Glass Emergency Elevation =====
app.MapGet("/api/v1/break-glass", async (string? status, string? q, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListBreakGlassAsync(status, q, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/break-glass", async (BreakGlassCreateDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.RequestBreakGlassAsync(dto, ActorOf(u))); }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/break-glass/{id:long}/approve-l1", async (long id, BreakGlassApproveDto? dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.ApproveBreakGlassL1Async(id, dto, ActorOf(u))); }
    catch (KeyNotFoundException ex) { return Results.NotFound(new { error = ex.Message }); }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/break-glass/{id:long}/approve-l2", async (long id, BreakGlassApproveDto? dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.ApproveBreakGlassL2Async(id, dto, ActorOf(u))); }
    catch (KeyNotFoundException ex) { return Results.NotFound(new { error = ex.Message }); }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/break-glass/{id:long}/revoke", async (long id, AccessRequestActionDto? dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.RevokeBreakGlassAsync(id, dto?.Comment, ActorOf(u))); }
    catch (KeyNotFoundException ex) { return Results.NotFound(new { error = ex.Message }); }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/break-glass/{id:long}/post-review", async (long id, BreakGlassPostReviewDto dto, ClaimsPrincipal u, IRbacService svc) =>
{
    try { return Results.Ok(await svc.PostReviewBreakGlassAsync(id, dto, ActorOf(u))); }
    catch (KeyNotFoundException ex) { return Results.NotFound(new { error = ex.Message }); }
    catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();

// ===== Immutable Audit Logs & Integrity Verification =====
app.MapGet("/api/v1/audit-logs", async (string? action, string? q, string? result, int? page, int? pageSize, IRbacService svc) =>
    Results.Ok(await svc.ListAuditLogsPagedAsync(action, q, result, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapGet("/api/v1/audit-logs/verify-chain", async (IRbacService svc) =>
    Results.Ok(await svc.VerifyAuditChainAsync())).RequireAuthorization();

// ===== Security & Compliance BI Reports =====
app.MapGet("/api/v1/reports/bi", async (IRbacService svc) =>
    Results.Ok(await svc.GetBiReportSummaryAsync())).RequireAuthorization();

// ===== Orgs / Tenants (Masked Keys + Mandatory Auth on /api/orgs/register) =====
app.MapGet("/api/orgs", async (AppDbContext db, ITenantContext tc, ClaimsPrincipal u) =>
{
    var all = IsAdmin(u);
    var orgs = await db.Orgs.AsNoTracking().Where(o => all || o.Id == tc.OrgId).OrderBy(o => o.CreatedAt).ToListAsync();
    var items = orgs.Select(o => new
    {
        o.Id,
        o.OrgCode,
        o.Name,
        apiKeyMasked = SecurityUtil.MaskApiKey(o.ApiKey),
        o.TaxCode,
        o.PlanTier,
        o.MaxSeats,
        o.MonthlyApiQuota,
        o.DpoName,
        o.DpoEmail,
        o.ComplianceProfile,
        o.Status,
        o.CreatedAt,
        current = o.Id == tc.OrgId
    }).ToList();
    return Results.Ok(new { currentOrgId = tc.OrgId, items });
}).RequireAuthorization();

app.MapGet("/api/v1/orgs", async (string? q, int? page, int? pageSize, ClaimsPrincipal u, IRbacService svc) =>
    !IsAdmin(u) ? Results.Json(new { error = "Chỉ quản trị viên được xem danh sách tổ chức." }, statusCode: 403) : Results.Ok(await svc.ListOrgsPagedAsync(q, page ?? 1, pageSize ?? 15))).RequireAuthorization();
app.MapPost("/api/v1/orgs", async (OrgUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.Name) ? Results.BadRequest(new { error = "Cần tên tổ chức." }) : Results.Ok(await svc.UpsertOrgAsync(null, dto, ActorOf(u)))).RequireAuthorization();
app.MapPut("/api/v1/orgs/{id:guid}", async (Guid id, OrgUpsertDto dto, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(dto.Name) ? Results.BadRequest(new { error = "Cần tên tổ chức." }) : Results.Ok(await svc.UpsertOrgAsync(id, dto, ActorOf(u)))).RequireAuthorization();
app.MapDelete("/api/v1/orgs/{id:guid}", async (Guid id, ClaimsPrincipal u, IRbacService svc) =>
{
    try
    {
        var r = await svc.DeleteOrgAsync(id, ActorOf(u));
        return r is null ? Results.NotFound(new { error = "Không tìm thấy tổ chức." }) : Results.Ok(r);
    }
    catch (InvalidOperationException ex) { return Results.BadRequest(new { error = ex.Message }); }
}).RequireAuthorization();
app.MapPost("/api/v1/orgs/{id:guid}/rotate-key", async (Guid id, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.RotateOrgApiKeyAsync(id, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Không tìm thấy tổ chức." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapPost("/api/v1/orgs/{id:guid}/switch", async (Guid id, AppDbContext db, HttpContext ctx) =>
{
    var org = await db.Orgs.FirstOrDefaultAsync(o => o.Id == id);
    if (org is null) return Results.NotFound(new { error = "Không tìm thấy tổ chức." });
    ctx.Response.Cookies.Append("vc_org_id", org.Id.ToString(), new CookieOptions
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        Secure = ctx.Request.IsHttps,
        Path = "/",
        MaxAge = TimeSpan.FromDays(30)
    });
    return Results.Ok(new { currentOrgId = org.Id, name = org.Name });
}).RequireAuthorization();

app.MapPost("/api/orgs/register", async (RegisterOrgDto dto, AppDbContext db, ClaimsPrincipal u) =>
{
    if (string.IsNullOrWhiteSpace(dto.Name)) return Results.BadRequest(new { error = "Cần Name." });
    var rawKey = "rbc_" + Guid.NewGuid().ToString("N");
    var org = new Org
    {
        OrgCode = dto.Name.Trim().ToUpperInvariant().Replace(" ", "_"),
        Name = dto.Name.Trim(),
        ApiKey = rawKey,
        ApiKeyHash = SecurityUtil.Sha256Hex(rawKey),
        Status = "ACTIVE",
        CreatedAt = DateTime.UtcNow,
        UpdatedAtUtc = DateTime.UtcNow
    };
    db.Orgs.Add(org);
    await db.SaveChangesAsync();
    return Results.Ok(new { orgId = org.Id, orgCode = org.OrgCode, apiKeyMasked = SecurityUtil.MaskApiKey(rawKey), issuedBy = ActorOf(u) });
}).RequireAuthorization();

// Bulk Import
app.MapPost("/api/import/roles", async (List<CodeNameDto> rows, ClaimsPrincipal u, IRbacService svc) =>
{
    if (rows is null || rows.Count == 0) return Results.BadRequest(new { error = "Không có dữ liệu import." });
    int n = 0;
    foreach (var r in rows)
    {
        if (string.IsNullOrWhiteSpace(r.Code) || string.IsNullOrWhiteSpace(r.Name)) continue;
        await svc.AddRoleAsync(r.Code, r.Name, ActorOf(u));
        n++;
    }
    return Results.Ok(new { imported = n, total = rows.Count });
}).RequireAuthorization();

app.MapPost("/api/import/userroles", async (List<ImportUserRoleDto> rows, ClaimsPrincipal u, IRbacService svc) =>
{
    if (rows is null || rows.Count == 0) return Results.BadRequest(new { error = "Không có dữ liệu import." });
    int n = 0;
    foreach (var r in rows)
    {
        if (string.IsNullOrWhiteSpace(r.UserCode)) continue;
        if (r.FlagSysAdmin == "1") { await svc.AddRoleAsync("SYSADMIN", "Quản trị hệ thống", ActorOf(u)); await svc.AssignAsync(r.UserCode, "SYSADMIN", ActorOf(u)); n++; }
        if (r.FlagSysViewer == "1") { await svc.AddRoleAsync("SYSVIEWER", "Xem hệ thống", ActorOf(u)); await svc.AssignAsync(r.UserCode, "SYSVIEWER", ActorOf(u)); n++; }
    }
    return Results.Ok(new { assigned = n, total = rows.Count });
}).RequireAuthorization();

app.UseVinaCorePlatform();

// React Router BrowserRouter fallback (never shadows /api/*; explicitly allow emails with dots under /masters/users/*)
app.MapFallbackToFile("/masters/users/{**userKey}", "index.html");
app.MapFallbackToFile("index.html");

app.Run();

record RegisterOrgDto(string Name);
record ImportUserRoleDto(string? UserCode, string? FlagSysAdmin, string? FlagSysViewer);
record RbacTableExportRequest(string? Title, string? Subtitle, string? SheetName, List<string>? Columns, List<List<JsonElement>>? Rows, bool? Landscape = null, string? FileName = null);

public partial class Program
{
    private static object? JsonCellToObject(JsonElement el) => el.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => "",
        JsonValueKind.String => el.GetString() ?? "",
        JsonValueKind.True => "Có",
        JsonValueKind.False => "Không",
        JsonValueKind.Number => el.TryGetDecimal(out var d) ? d : el.ToString(),
        _ => el.ToString()
    };

    private static string JsonCellToString(JsonElement el) => el.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => "—",
        JsonValueKind.String => string.IsNullOrWhiteSpace(el.GetString()) ? "—" : el.GetString()!,
        JsonValueKind.True => "Có",
        JsonValueKind.False => "Không",
        _ => el.ToString()
    };

    private static string SanitizeExportFileName(string? raw, string fallbackBase, string ext)
    {
        var baseName = string.IsNullOrWhiteSpace(raw) ? fallbackBase : Path.GetFileNameWithoutExtension(raw.Trim());
        var clean = new string(baseName.Select(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_' ? ch : '-').ToArray()).Trim('-');
        if (string.IsNullOrWhiteSpace(clean)) clean = fallbackBase;
        return $"{clean}{ext}";
    }
}
