using Microsoft.EntityFrameworkCore;
using MiniRBAC.Models;

namespace MiniRBAC.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> opt) : DbContext(opt)
{
    public DbSet<Org> Orgs => Set<Org>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Permission> Permissions => Set<Permission>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<RbacAuditLog> AuditLogs => Set<RbacAuditLog>();
    public DbSet<OrgScopeUnit> OrgScopeUnits => Set<OrgScopeUnit>();
    public DbSet<IdentityUser> IdentityUsers => Set<IdentityUser>();
    public DbSet<SodConflictRule> SodConflictRules => Set<SodConflictRule>();
    public DbSet<AccessRequest> AccessRequests => Set<AccessRequest>();
    public DbSet<AccessReviewCampaign> AccessReviewCampaigns => Set<AccessReviewCampaign>();
    public DbSet<AccessReviewItem> AccessReviewItems => Set<AccessReviewItem>();
    public DbSet<AbacPolicyRule> AbacPolicyRules => Set<AbacPolicyRule>();
    public DbSet<BreakGlassSession> BreakGlassSessions => Set<BreakGlassSession>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Org>().HasIndex(x => x.ApiKey).IsUnique();
        b.Entity<Role>().HasIndex(x => new { x.OrgId, x.Code }).IsUnique();
        b.Entity<Permission>().HasIndex(x => new { x.OrgId, x.Code }).IsUnique();
        b.Entity<RolePermission>().HasIndex(x => new { x.OrgId, x.RoleCode, x.PermissionCode }).IsUnique();
        b.Entity<UserRole>().HasIndex(x => new { x.OrgId, x.UserKey, x.RoleCode }).IsUnique();
        b.Entity<RbacAuditLog>().HasIndex(x => new { x.OrgId, x.CreatedAt });
        b.Entity<OrgScopeUnit>().HasIndex(x => new { x.OrgId, x.UnitCode }).IsUnique();
        b.Entity<IdentityUser>().HasIndex(x => new { x.OrgId, x.UserKey }).IsUnique();
        b.Entity<SodConflictRule>().HasIndex(x => new { x.OrgId, x.RuleCode }).IsUnique();
        b.Entity<AccessRequest>().HasIndex(x => new { x.OrgId, x.RequestNo }).IsUnique();
        b.Entity<AccessReviewCampaign>().HasIndex(x => new { x.OrgId, x.Code }).IsUnique();
        b.Entity<AccessReviewItem>().HasIndex(x => new { x.OrgId, x.CampaignId, x.UserKey, x.RoleCode });
        b.Entity<AbacPolicyRule>().HasIndex(x => new { x.OrgId, x.PolicyCode }).IsUnique();
        b.Entity<BreakGlassSession>().HasIndex(x => new { x.OrgId, x.SessionNo }).IsUnique();
    }
}
