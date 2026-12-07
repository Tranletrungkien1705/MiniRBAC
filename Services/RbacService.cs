using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Models;

namespace MiniRBAC.Services;

public record CodeNameDto(string Code, string Name, string? Module);
public record GrantDto(string PermissionCode);
public record AssignDto(string RoleCode);

public interface IRbacService
{
    Task<object> AddRoleAsync(string code, string name, string? actor = null);
    Task<object> ListRolesAsync();
    Task<object?> GetRoleDetailAsync(string roleCode);
    Task<object?> DeleteRoleAsync(string roleCode, string? actor = null);
    Task<object> AddPermissionAsync(string code, string name, string? module, string? actor = null);
    Task<object> ListPermissionsAsync();
    Task<object?> DeletePermissionAsync(string permCode, string? actor = null);
    Task<object?> GrantAsync(string roleCode, string permCode, string? actor = null);
    Task<object?> RevokeAsync(string roleCode, string permCode, string? actor = null);
    Task<object?> AssignAsync(string userKey, string roleCode, string? actor = null);
    Task<object?> UnassignAsync(string userKey, string roleCode, string? actor = null);
    Task<object> EffectiveAsync(string userKey);
    Task<object> CheckAsync(string userKey, string permCode, string? actor = null, bool writeAudit = true);
    Task<object> ListUsersAsync();
    Task<object> MatrixAsync();
    Task<object> DashboardAsync();
    Task<object> ListAuditLogsAsync(string? action = null, string? q = null, int limit = 100);
}

public sealed class RbacService(AppDbContext db, ITenantContext tenant) : IRbacService
{
    private Guid Org => tenant.OrgId;

    private void AddAudit(string action, string? actor, string target, string? detail = null, bool? allowed = null)
    {
        db.AuditLogs.Add(new RbacAuditLog
        {
            OrgId = Org,
            Action = action,
            Actor = string.IsNullOrWhiteSpace(actor) ? "system" : actor.Trim(),
            Target = target,
            Detail = detail,
            Allowed = allowed,
            CreatedAt = DateTime.Now
        });
    }

    public async Task<object> AddRoleAsync(string code, string name, string? actor = null)
    {
        code = code.Trim().ToUpperInvariant();
        var cleanName = string.IsNullOrWhiteSpace(name) ? code : name.Trim();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = r is null;
        if (r is null) { r = new Role { OrgId = Org, Code = code, Name = cleanName }; db.Roles.Add(r); }
        else r.Name = cleanName;
        AddAudit(isNew ? "ROLE.CREATE" : "ROLE.UPDATE", actor, code, $"Vai trò: {cleanName}", true);
        await db.SaveChangesAsync();
        return new { r.Code, r.Name };
    }

    public async Task<object> ListRolesAsync()
    {
        var items = await db.Roles.Where(x => x.OrgId == Org).OrderBy(x => x.Code).Select(x => new
        {
            x.Code,
            x.Name,
            permissions = db.RolePermissions.Count(p => p.OrgId == Org && p.RoleCode == x.Code),
            users = db.UserRoles.Count(u => u.OrgId == Org && u.RoleCode == x.Code)
        }).ToListAsync();
        return new { count = items.Count, items };
    }

    public async Task<object?> GetRoleDetailAsync(string roleCode)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode);
        if (r is null) return null;

        var grantedCodes = await db.RolePermissions.Where(p => p.OrgId == Org && p.RoleCode == roleCode)
            .Select(p => p.PermissionCode).ToListAsync();
        var perms = await db.Permissions.Where(p => p.OrgId == Org && grantedCodes.Contains(p.Code))
            .OrderBy(p => p.Module).ThenBy(p => p.Code)
            .Select(p => new { p.Code, p.Name, p.Module }).ToListAsync();
        var users = await db.UserRoles.Where(u => u.OrgId == Org && u.RoleCode == roleCode)
            .OrderBy(u => u.UserKey).Select(u => u.UserKey).ToListAsync();

        return new { r.Code, r.Name, permissions = perms, users };
    }

    public async Task<object?> DeleteRoleAsync(string roleCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant();
        var r = await db.Roles.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == roleCode);
        if (r is null) return null;

        var rps = await db.RolePermissions.Where(x => x.OrgId == Org && x.RoleCode == roleCode).ToListAsync();
        var urs = await db.UserRoles.Where(x => x.OrgId == Org && x.RoleCode == roleCode).ToListAsync();
        db.RolePermissions.RemoveRange(rps);
        db.UserRoles.RemoveRange(urs);
        db.Roles.Remove(r);
        AddAudit("ROLE.DELETE", actor, roleCode, $"Gỡ vai trò {r.Name} ({rps.Count} quyền, {urs.Count} người dùng)", true);
        await db.SaveChangesAsync();
        return new { deleted = roleCode };
    }

    public async Task<object> AddPermissionAsync(string code, string name, string? module, string? actor = null)
    {
        code = code.Trim().ToUpperInvariant();
        var cleanName = string.IsNullOrWhiteSpace(name) ? code : name.Trim();
        var cleanModule = string.IsNullOrWhiteSpace(module) ? "General" : module.Trim();
        var p = await db.Permissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == code);
        var isNew = p is null;
        if (p is null) { p = new Permission { OrgId = Org, Code = code, Name = cleanName, Module = cleanModule }; db.Permissions.Add(p); }
        else { p.Name = cleanName; p.Module = cleanModule; }
        AddAudit(isNew ? "PERMISSION.CREATE" : "PERMISSION.UPDATE", actor, code, $"[{cleanModule}] {cleanName}", true);
        await db.SaveChangesAsync();
        return new { p.Code, p.Name, p.Module };
    }

    public async Task<object> ListPermissionsAsync()
    {
        var items = await db.Permissions.Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code)
            .Select(x => new
            {
                x.Code,
                x.Name,
                x.Module,
                rolesCount = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.PermissionCode == x.Code)
            }).ToListAsync();
        return new { count = items.Count, items };
    }

    public async Task<object?> DeletePermissionAsync(string permCode, string? actor = null)
    {
        permCode = permCode.Trim().ToUpperInvariant();
        var p = await db.Permissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.Code == permCode);
        if (p is null) return null;

        var rps = await db.RolePermissions.Where(x => x.OrgId == Org && x.PermissionCode == permCode).ToListAsync();
        db.RolePermissions.RemoveRange(rps);
        db.Permissions.Remove(p);
        AddAudit("PERMISSION.DELETE", actor, permCode, $"Gỡ quyền {p.Name} khỏi {rps.Count} vai trò", true);
        await db.SaveChangesAsync();
        return new { deleted = permCode };
    }

    public async Task<object?> GrantAsync(string roleCode, string permCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant(); permCode = permCode.Trim().ToUpperInvariant();
        if (!await db.Roles.AnyAsync(x => x.OrgId == Org && x.Code == roleCode)) return null;
        if (!await db.Permissions.AnyAsync(x => x.OrgId == Org && x.Code == permCode)) return null;
        if (!await db.RolePermissions.AnyAsync(x => x.OrgId == Org && x.RoleCode == roleCode && x.PermissionCode == permCode))
        {
            db.RolePermissions.Add(new RolePermission { OrgId = Org, RoleCode = roleCode, PermissionCode = permCode });
            AddAudit("GRANT", actor, $"{roleCode} → {permCode}", "Cấp quyền cho vai trò", true);
            await db.SaveChangesAsync();
        }
        return new { roleCode, permissionCode = permCode, granted = true };
    }

    public async Task<object?> RevokeAsync(string roleCode, string permCode, string? actor = null)
    {
        roleCode = roleCode.Trim().ToUpperInvariant(); permCode = permCode.Trim().ToUpperInvariant();
        var rp = await db.RolePermissions.FirstOrDefaultAsync(x => x.OrgId == Org && x.RoleCode == roleCode && x.PermissionCode == permCode);
        if (rp is null) return null;
        db.RolePermissions.Remove(rp);
        AddAudit("REVOKE", actor, $"{roleCode} ✕ {permCode}", "Thu hồi quyền khỏi vai trò", false);
        await db.SaveChangesAsync();
        return new { roleCode, permissionCode = permCode, granted = false };
    }

    public async Task<object?> AssignAsync(string userKey, string roleCode, string? actor = null)
    {
        userKey = userKey.Trim(); roleCode = roleCode.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(userKey)) return null;
        if (!await db.Roles.AnyAsync(x => x.OrgId == Org && x.Code == roleCode)) return null;
        if (!await db.UserRoles.AnyAsync(x => x.OrgId == Org && x.UserKey == userKey && x.RoleCode == roleCode))
        {
            db.UserRoles.Add(new UserRole { OrgId = Org, UserKey = userKey, RoleCode = roleCode });
            AddAudit("ASSIGN", actor, $"{userKey} → {roleCode}", "Gán vai trò cho người dùng", true);
            await db.SaveChangesAsync();
        }
        return new { userKey, roleCode, assigned = true };
    }

    public async Task<object?> UnassignAsync(string userKey, string roleCode, string? actor = null)
    {
        userKey = userKey.Trim(); roleCode = roleCode.Trim().ToUpperInvariant();
        var ur = await db.UserRoles.FirstOrDefaultAsync(x => x.OrgId == Org && x.UserKey == userKey && x.RoleCode == roleCode);
        if (ur is null) return null;
        db.UserRoles.Remove(ur);
        AddAudit("UNASSIGN", actor, $"{userKey} ✕ {roleCode}", "Gỡ vai trò khỏi người dùng", false);
        await db.SaveChangesAsync();
        return new { userKey, roleCode, assigned = false };
    }

    public async Task<object> EffectiveAsync(string userKey)
    {
        userKey = userKey.Trim();
        var roles = await db.UserRoles.Where(x => x.OrgId == Org && x.UserKey == userKey)
            .OrderBy(x => x.RoleCode).Select(x => x.RoleCode).ToListAsync();
        var perms = await db.RolePermissions.Where(x => x.OrgId == Org && roles.Contains(x.RoleCode))
            .Select(x => x.PermissionCode).Distinct().OrderBy(x => x).ToListAsync();
        return new { userKey, roles, permissions = perms };
    }

    // Mô hình ALLOW (Sys_Access): chưa grant = chặn. allowed = user có role nào grant quyền này.
    public async Task<object> CheckAsync(string userKey, string permCode, string? actor = null, bool writeAudit = true)
    {
        userKey = userKey.Trim(); permCode = permCode.Trim().ToUpperInvariant();
        var roles = await db.UserRoles.Where(x => x.OrgId == Org && x.UserKey == userKey).Select(x => x.RoleCode).ToListAsync();
        var allowed = roles.Count > 0 && await db.RolePermissions.AnyAsync(x => x.OrgId == Org && roles.Contains(x.RoleCode) && x.PermissionCode == permCode);
        if (writeAudit)
        {
            AddAudit("CHECK", actor, $"{userKey} :: {permCode}", allowed ? $"ALLOW qua vai trò [{string.Join(", ", roles)}]" : "DENY (chưa được grant)", allowed);
            await db.SaveChangesAsync();
        }
        return new { userKey, permission = permCode, allowed, roles };
    }

    public async Task<object> ListUsersAsync()
    {
        var assignments = await db.UserRoles.Where(x => x.OrgId == Org).ToListAsync();
        var rolePerms = await db.RolePermissions.Where(x => x.OrgId == Org).ToListAsync();
        var items = assignments.GroupBy(x => x.UserKey)
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var roleList = g.Select(x => x.RoleCode).OrderBy(x => x).ToList();
                var permSet = rolePerms.Where(rp => roleList.Contains(rp.RoleCode)).Select(rp => rp.PermissionCode).Distinct().OrderBy(x => x).ToList();
                return new { userKey = g.Key, roles = roleList, permissionCount = permSet.Count, permissions = permSet };
            }).ToList();
        return new { count = items.Count, items };
    }

    public async Task<object> MatrixAsync()
    {
        var roles = await db.Roles.Where(x => x.OrgId == Org).OrderBy(x => x.Code)
            .Select(x => new { x.Code, x.Name }).ToListAsync();
        var permissions = await db.Permissions.Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code)
            .Select(x => new { x.Code, x.Name, x.Module }).ToListAsync();
        var grants = await db.RolePermissions.Where(x => x.OrgId == Org)
            .Select(x => new { x.RoleCode, x.PermissionCode }).ToListAsync();
        return new { roles, permissions, grants };
    }

    public async Task<object> DashboardAsync()
    {
        var rolesCount = await db.Roles.CountAsync(x => x.OrgId == Org);
        var permsCount = await db.Permissions.CountAsync(x => x.OrgId == Org);
        var grantsCount = await db.RolePermissions.CountAsync(x => x.OrgId == Org);
        var assignmentsCount = await db.UserRoles.CountAsync(x => x.OrgId == Org);
        var usersCount = await db.UserRoles.Where(x => x.OrgId == Org).Select(x => x.UserKey).Distinct().CountAsync();
        var auditsCount = await db.AuditLogs.CountAsync(x => x.OrgId == Org);
        var allowChecks = await db.AuditLogs.CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == true);
        var denyChecks = await db.AuditLogs.CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == false);

        var perms = await db.Permissions.Where(x => x.OrgId == Org).ToListAsync();
        var byModule = perms.GroupBy(p => string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module!)
            .Select(g => new { module = g.Key, count = g.Count() })
            .OrderByDescending(x => x.count).ToList();

        var roleCoverage = await db.Roles.Where(x => x.OrgId == Org).OrderBy(x => x.Code)
            .Select(r => new
            {
                r.Code,
                r.Name,
                grants = db.RolePermissions.Count(rp => rp.OrgId == Org && rp.RoleCode == r.Code),
                users = db.UserRoles.Count(ur => ur.OrgId == Org && ur.RoleCode == r.Code)
            }).ToListAsync();

        var recentAudits = await db.AuditLogs.Where(x => x.OrgId == Org)
            .OrderByDescending(x => x.Id).Take(10)
            .Select(x => new { x.Id, x.Action, x.Actor, x.Target, x.Detail, x.Allowed, x.CreatedAt })
            .ToListAsync();

        return new
        {
            rolesCount,
            permsCount,
            grantsCount,
            assignmentsCount,
            usersCount,
            auditsCount,
            allowChecks,
            denyChecks,
            byModule,
            roleCoverage,
            recentAudits
        };
    }

    public async Task<object> ListAuditLogsAsync(string? action = null, string? q = null, int limit = 100)
    {
        var query = db.AuditLogs.Where(x => x.OrgId == Org);
        if (!string.IsNullOrWhiteSpace(action))
        {
            var act = action.Trim().ToUpperInvariant();
            query = query.Where(x => x.Action == act);
        }
        if (!string.IsNullOrWhiteSpace(q))
        {
            var pat = $"%{q.Trim()}%";
            query = db.Database.IsNpgsql()
                ? query.Where(x => EF.Functions.ILike(x.Target, pat) || EF.Functions.ILike(x.Actor, pat) || (x.Detail != null && EF.Functions.ILike(x.Detail, pat)))
                : query.Where(x => EF.Functions.Like(x.Target, pat) || EF.Functions.Like(x.Actor, pat) || (x.Detail != null && EF.Functions.Like(x.Detail, pat)));
        }
        var items = await query.OrderByDescending(x => x.Id).Take(Math.Clamp(limit, 1, 200))
            .Select(x => new { x.Id, x.Action, x.Actor, x.Target, x.Detail, x.Allowed, x.CreatedAt })
            .ToListAsync();
        return new { count = items.Count, items };
    }
}
