using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using MiniRBAC.Data;
using MiniRBAC.Models;
using MiniRBAC.Services;
using QuestPDF.Infrastructure;
using Serilog;

QuestPDF.Settings.License = LicenseType.Community;
JwtSecurityTokenHandler.DefaultMapInboundClaims = false;
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
FleetObs.ConfigureLogger("minirbac");

var builder = WebApplication.CreateBuilder(args);
builder.Host.UseSerilog();
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PORT") ?? "8080"}");

var conn = Environment.GetEnvironmentVariable("CONNECTION_STRING")
    ?? builder.Configuration.GetConnectionString("DefaultConnection") ?? "Data Source=minirbac.db";
builder.Services.AddDbContext<AppDbContext>(o =>
{
    if (DbUtil.IsPostgres(conn)) o.UseNpgsql(DbUtil.ToNpgsql(conn));
    else o.UseSqlite(conn);
});
builder.Services.AddScoped<ITenantContext, TenantContext>();
builder.Services.AddScoped<IRbacService, RbacService>();
builder.Services.AddScoped<IRbacExportService, RbacExportService>();

var ssoAuthority = Environment.GetEnvironmentVariable("SSO_AUTHORITY") ?? "https://minisso.onrender.com";
var ssoClientSecret = Environment.GetEnvironmentVariable("SSO_CLIENT_SECRET") ?? "service-secret-demo";
builder.Services.AddHttpClient();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.Authority = ssoAuthority;
    o.RequireHttpsMetadata = ssoAuthority.StartsWith("https");
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = ssoAuthority,
        ValidateAudience = false, ValidateLifetime = true, NameClaimType = "name", RoleClaimType = "role"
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

var app = builder.Build();
app.UseForwardedHeaders();
using (var scope = app.Services.CreateScope())
    await Seeder.SeedAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>());

app.UseFleetObs();
FleetObs.ReportLicense(ssoAuthority, "minirbac");
app.UseAuthentication();
app.UseAuthorization();

static string ActorOf(ClaimsPrincipal u) =>
    u.FindFirst("email")?.Value ?? u.Identity?.Name ?? u.FindFirst("sub")?.Value ?? "admin";

app.MapGet("/api/auth/config", () => Results.Ok(new { app = "minirbac", ssoAuthority }));

app.MapPost("/api/auth/login", async (LoginDto dto, HttpContext ctx, IHttpClientFactory hf) =>
{
    var email = (dto.Email ?? "").Trim();
    var password = dto.Password ?? "";
    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        return Results.BadRequest(new { error = "Vui lòng nhập đầy đủ email và mật khẩu." });

    var tokenUrl = $"{ssoAuthority.TrimEnd('/')}/oauth/token";
    var http = hf.CreateClient();
    http.Timeout = TimeSpan.FromSeconds(35);

    HttpResponseMessage? resp = null;
    string body = "";
    for (int attempt = 0; attempt < 2; attempt++)
    {
        try
        {
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "password",
                ["client_id"] = "fleet-service",
                ["client_secret"] = ssoClientSecret,
                ["username"] = email,
                ["password"] = password,
                ["scope"] = "openid profile email roles"
            });
            resp = await http.PostAsync(tokenUrl, form, ctx.RequestAborted);
            body = await resp.Content.ReadAsStringAsync(ctx.RequestAborted);
            if ((int)resp.StatusCode is 502 or 503 or 504 && attempt == 0)
            {
                resp.Dispose();
                await Task.Delay(2000, ctx.RequestAborted);
                continue;
            }
            break;
        }
        catch (Exception) when (attempt == 0 && !ctx.RequestAborted.IsCancellationRequested)
        {
            await Task.Delay(2000, ctx.RequestAborted);
        }
        catch (Exception ex)
        {
            return Results.Json(new { error = $"Không kết nối được máy chủ xác thực SSO: {ex.Message}" }, statusCode: 502);
        }
    }

    if (resp is null)
        return Results.Json(new { error = "Không kết nối được máy chủ xác thực SSO. Vui lòng thử lại." }, statusCode: 502);

    using (resp)
    {
        if (!resp.IsSuccessStatusCode)
        {
            if ((int)resp.StatusCode is 400 or 401 or 403)
                return Results.Json(new { error = "Email hoặc mật khẩu không đúng." }, statusCode: 401);
            return Results.Json(new { error = $"Máy chủ SSO trả về lỗi ({(int)resp.StatusCode}). Vui lòng thử lại." }, statusCode: 502);
        }

        string? accessToken = null;
        int expiresIn = 28800;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("access_token", out var at)) accessToken = at.GetString();
            if (doc.RootElement.TryGetProperty("expires_in", out var ex) && ex.TryGetInt32(out var secs) && secs > 0) expiresIn = secs;
        }
        catch { }

        if (string.IsNullOrWhiteSpace(accessToken))
            return Results.Json(new { error = "Phản hồi từ máy chủ SSO không hợp lệ." }, statusCode: 502);

        ctx.Response.Cookies.Append("vc_access_token", accessToken, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = ctx.Request.IsHttps,
            Path = "/",
            MaxAge = TimeSpan.FromSeconds(expiresIn)
        });

        return Results.Ok(new { access_token = accessToken, token_type = "Bearer", email });
    }
}).AllowAnonymous();

app.MapPost("/api/auth/logout", (HttpContext ctx) =>
{
    ctx.Response.Cookies.Delete("vc_access_token", new CookieOptions
    {
        HttpOnly = true,
        SameSite = SameSiteMode.Lax,
        Secure = ctx.Request.IsHttps,
        Path = "/"
    });
    return Results.Ok(new { ok = true });
}).AllowAnonymous();

app.MapGet("/api/auth/session", (ClaimsPrincipal u) =>
{
    var authenticated = u.Identity?.IsAuthenticated == true;
    if (!authenticated)
        return Results.Ok(new { authenticated = false, name = (string?)null, email = (string?)null, roles = Array.Empty<string>() });
    var name = u.Identity?.Name ?? u.FindFirst("name")?.Value ?? u.FindFirst("sub")?.Value;
    var email = u.FindFirst("email")?.Value;
    var roles = u.FindAll("role").Select(c => c.Value).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    return Results.Ok(new { authenticated = true, name, email, roles });
}).AllowAnonymous();

app.MapGet("/api/whoami", (ClaimsPrincipal u) => Results.Ok(new
{
    app = "minirbac",
    sub = u.FindFirst("sub")?.Value, name = u.Identity?.Name ?? u.FindFirst("name")?.Value,
    email = u.FindFirst("email")?.Value, tenant = u.FindFirst("tenant")?.Value,
    roles = u.FindAll("role").Select(c => c.Value)
})).RequireAuthorization();

app.Use(async (ctx, next) =>
{
    var key = ctx.Request.Headers["X-Api-Key"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(key)) ctx.Request.Cookies.TryGetValue(TenantContext.CookieName, out key);
    if (!string.IsNullOrWhiteSpace(key))
    {
        using var lookup = app.Services.CreateScope();
        var ldb = lookup.ServiceProvider.GetRequiredService<AppDbContext>();
        var org = await ldb.Orgs.FirstOrDefaultAsync(o => o.ApiKey == key);
        if (org != null) ctx.RequestServices.GetRequiredService<ITenantContext>().OrgId = org.Id;
    }
    await next();
});

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapGet("/healthz", () => "ok");

// ===== RBAC (Sys_Access): dashboard / role / permission / matrix / grant / assign / check / audit =====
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

app.MapGet("/api/matrix", async (IRbacService svc) => Results.Ok(await svc.MatrixAsync())).RequireAuthorization();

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
    var r = await svc.AssignAsync(userKey, d.RoleCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Role không tồn tại." }) : Results.Ok(r);
}).RequireAuthorization();
app.MapPost("/api/users/{userKey}/unassign", async (string userKey, AssignDto d, ClaimsPrincipal u, IRbacService svc) =>
{
    var r = await svc.UnassignAsync(userKey, d.RoleCode, ActorOf(u));
    return r is null ? Results.NotFound(new { error = "Chưa gán." }) : Results.Ok(r);
}).RequireAuthorization();

app.MapGet("/api/users/{userKey}/permissions", async (string userKey, IRbacService svc) =>
    Results.Ok(await svc.EffectiveAsync(userKey))).RequireAuthorization();

// Check quyền — các app fleet gọi để phân quyền tập trung.
app.MapGet("/api/check", async (string user, string permission, ClaimsPrincipal u, IRbacService svc) =>
    string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(permission)
        ? Results.BadRequest(new { error = "Cần user và permission." })
        : Results.Ok(await svc.CheckAsync(user, permission, ActorOf(u)))).RequireAuthorization();

app.MapGet("/api/audit-logs", async (string? action, string? q, int? limit, IRbacService svc) =>
    Results.Ok(await svc.ListAuditLogsAsync(action, q, limit ?? 100))).RequireAuthorization();

// ===== Xuất Excel (.xlsx) & Báo cáo Kiểm toán RBAC PDF =====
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

app.MapGet("/api/orgs", async (AppDbContext db, ITenantContext tc) =>
{
    var orgs = await db.Orgs.OrderBy(o => o.CreatedAt)
        .Select(o => new { o.Id, o.Name, o.ApiKey, o.CreatedAt, current = o.Id == tc.OrgId }).ToListAsync();
    return Results.Ok(new { currentOrgId = tc.OrgId, items = orgs });
}).RequireAuthorization();

// Import hàng loạt Role thật từ Sys_Group + gán UserRole thật cho user có FlagSysAdmin/FlagSysViewer
app.MapPost("/api/import/roles", async (List<CodeNameDto> rows, ClaimsPrincipal u, IRbacService svc) =>
{
    if (rows is null || rows.Count == 0) return Results.BadRequest(new { error = "Không có dữ liệu import." });
    int n = 0;
    foreach (var r in rows)
    {
        if (string.IsNullOrWhiteSpace(r.Code) || string.IsNullOrWhiteSpace(r.Name)) continue;
        await svc.AddRoleAsync(r.Code, r.Name, ActorOf(u)); n++;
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
        if (r.FlagSysAdmin == "1") { await svc.AddRoleAsync("SYSADMIN", "Quản trị hệ thống (Sys_Access)", ActorOf(u)); await svc.AssignAsync(r.UserCode, "SYSADMIN", ActorOf(u)); n++; }
        if (r.FlagSysViewer == "1") { await svc.AddRoleAsync("SYSVIEWER", "Xem hệ thống (Sys_Access)", ActorOf(u)); await svc.AssignAsync(r.UserCode, "SYSVIEWER", ActorOf(u)); n++; }
    }
    return Results.Ok(new { assigned = n, total = rows.Count });
}).RequireAuthorization();

app.MapPost("/api/orgs/register", async (RegisterOrgDto dto, AppDbContext db) =>
{
    if (string.IsNullOrWhiteSpace(dto.Name)) return Results.BadRequest(new { error = "Cần Name." });
    var org = new Org { Name = dto.Name.Trim(), ApiKey = "rbc_" + Guid.NewGuid().ToString("N") };
    db.Orgs.Add(org); await db.SaveChangesAsync();
    return Results.Ok(new { orgId = org.Id, apiKey = org.ApiKey });
});

app.Run();

record LoginDto(string? Email, string? Password);
record RegisterOrgDto(string Name);
record ImportUserRoleDto(string? UserCode, string? FlagSysAdmin, string? FlagSysViewer);
