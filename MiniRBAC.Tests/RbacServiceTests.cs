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

    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private static JsonElement ToJson(object obj) => JsonSerializer.SerializeToElement(obj, WebJson);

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

    [Fact]
    public async Task JitAccessRequest_FullLifecycle_And_AutoExpiration()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var created = ToJson(await svc.CreateAccessRequestAsync(
                new AccessRequestCreateDto("khanh.bui@vinacore.vn", "PO_APPROVER", "SR_HANOI", 4, "Cần duyệt đơn khẩn cấp"),
                "khanh.bui@vinacore.vn"));
            var reqId = created.GetProperty("request").GetProperty("id").GetInt64();
            Assert.Equal("Requested", created.GetProperty("request").GetProperty("status").GetString());

            var m = ToJson(await svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("MANAGER_APPROVE"), "sales@minisso.dev"));
            Assert.Equal("ManagerApproved", m.GetProperty("status").GetString());

            var s = ToJson(await svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("SECURITY_APPROVE"), "admin@minisso.dev"));
            Assert.Equal("SecurityApproved", s.GetProperty("status").GetString());

            var p = ToJson(await svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("PROVISION"), "admin@minisso.dev"));
            Assert.Equal("Provisioned", p.GetProperty("status").GetString());
            Assert.True(p.GetProperty("expiresAtUtc").ValueKind != JsonValueKind.Null);

            var chkActive = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("khanh.bui@vinacore.vn", "PO.APPROVE", "SR_HANOI", HourVn: 10), "test"));
            Assert.True(chkActive.GetProperty("allowed").GetBoolean());

            // Simulate time passing beyond JIT expiration
            var expiredCount = await svc.ExpireJitRequestsAsync(DateTime.UtcNow.AddHours(6));
            Assert.True(expiredCount >= 1);

            var chkExpired = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("khanh.bui@vinacore.vn", "PO.APPROVE", "SR_HANOI", HourVn: 10), "test"));
            Assert.False(chkExpired.GetProperty("allowed").GetBoolean());
        }
    }

    [Fact]
    public async Task SodConflictDetector_DetectsToxicCombos_And_ClearsOnUnassign()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var scan = ToJson(await svc.ScanSodViolationsAsync());
            Assert.True(scan.GetProperty("totalViolations").GetInt32() >= 1);
            var items = scan.GetProperty("items").EnumerateArray().ToList();
            Assert.Contains(items, x => x.GetProperty("ruleCode").GetString() == "SOD-PO-01"
                                     && x.GetProperty("userKey").GetString() == "binh.tran@vinacore.vn");

            await svc.UnassignAsync("binh.tran@vinacore.vn", "PO_APPROVER", "admin@minisso.dev");
            var rescan = ToJson(await svc.ScanSodViolationsAsync());
            var remaining = rescan.GetProperty("items").EnumerateArray().ToList();
            Assert.DoesNotContain(remaining, x => x.GetProperty("ruleCode").GetString() == "SOD-PO-01"
                                               && x.GetProperty("userKey").GetString() == "binh.tran@vinacore.vn");
        }
    }

    [Fact]
    public async Task PolicyEvaluator_EnforcesAbacExplicitDeny_AntiSelfApprove_And_Scope()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            // Explicit DENY for DEALER on HR.*
            await svc.GrantAsync("DEALER", "HR.LEAVE.APPROVE", "admin@minisso.dev");
            var dealerHr = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("dealer@minisso.dev", "HR.LEAVE.APPROVE", "SR_HANOI", 0, "10.0.0.1", 10, null, true),
                "tester"));
            Assert.False(dealerHr.GetProperty("allowed").GetBoolean());
            Assert.StartsWith("EXPLICIT_DENY", dealerHr.GetProperty("reasonCode").GetString());

            // Anti-self-approval
            var selfApprove = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("sales@minisso.dev", "SALES.ORDER.APPROVE", "REG_NORTH", 50_000_000m, "10.0.0.1", 10, "sales@minisso.dev", true),
                "tester"));
            Assert.False(selfApprove.GetProperty("allowed").GetBoolean());
            Assert.StartsWith("ABAC_SELF_APPROVE", selfApprove.GetProperty("reasonCode").GetString());

            // Out of OrgScope
            var outScope = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("dung.pham@vinacore.vn", "SERVICE.RO.CLOSE", "WH_BINHDUONG", 10_000_000m, "10.0.0.1", 10, "other@vinacore.vn", true),
                "tester"));
            Assert.False(outScope.GetProperty("allowed").GetBoolean());
            Assert.Equal("OUT_OF_SCOPE", outScope.GetProperty("reasonCode").GetString());

            // Valid context within scope & office hours
            var ok = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("dung.pham@vinacore.vn", "SERVICE.RO.CLOSE", "SR_HANOI", 10_000_000m, "10.0.0.1", 10, "other@vinacore.vn", true),
                "tester"));
            Assert.True(ok.GetProperty("allowed").GetBoolean());
        }
    }

    [Fact]
    public async Task RoleHierarchyCycle_IsRejected()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.UpsertRoleAsync(new RoleUpsertDto("ROLE_A", "Role A", ParentRoleCode: "ROLE_B"), "admin");
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                svc.UpsertRoleAsync(new RoleUpsertDto("ROLE_B", "Role B", ParentRoleCode: "ROLE_A"), "admin"));
        }
    }

    [Fact]
    public async Task QuarterlyRecertification_CertifyAndRevoke_And_AuditChainIntegrity()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var detail = ToJson(await svc.CreateReviewCampaignAsync(
                new ReviewCampaignCreateDto("REC-TEST-Q1", "Rà soát Q1", "Q1-2027", "All", 7),
                "hanh.vu@vinacore.vn"));
            var campId = detail.GetProperty("campaign").GetProperty("id").GetInt64();
            var firstItem = detail.GetProperty("items").EnumerateArray().First();
            var itemId = firstItem.GetProperty("id").GetInt64();

            await svc.DecideReviewItemAsync(campId, new ReviewItemDecisionDto(itemId, "CERTIFY", "Hợp lệ"), "hanh.vu@vinacore.vn");
            var completed = ToJson((await svc.CompleteReviewCampaignAsync(campId, "hanh.vu@vinacore.vn"))!);
            Assert.Contains(completed.GetProperty("campaign").GetProperty("status").GetString(), new[] { "COMPLETED", "CLOSED_WITH_AUTO_REVOKE" });

            var chain = ToJson(await svc.VerifyAuditChainAsync());
            Assert.True(chain.GetProperty("valid").GetBoolean());
            Assert.Equal("VALID", chain.GetProperty("status").GetString());

            // Tamper with an audit log row and confirm detection
            var logRow = await db.AuditLogs.OrderByDescending(a => a.Id).FirstAsync();
            logRow.Detail = "TAMPERED_BY_ATTACKER";
            await db.SaveChangesAsync();

            var broken = ToJson(await svc.VerifyAuditChainAsync());
            Assert.False(broken.GetProperty("valid").GetBoolean());
            Assert.StartsWith("TAMPER_DETECTED", broken.GetProperty("status").GetString());
        }
    }

    [Fact]
    public async Task BiReportSummary_And_MasterPagination_Work()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var bi = ToJson(await svc.GetBiReportSummaryAsync());
            Assert.True(bi.GetProperty("leastPrivilegeCoveragePct").GetDouble() >= 0);
            Assert.True(bi.GetProperty("activeSodViolationsCount").GetInt32() >= 1);
            Assert.True(bi.GetProperty("roleDistribution").GetArrayLength() >= 8);

            var pagedPerms = ToJson(await svc.ListPermissionsPagedAsync(null, null, null, 1, 15));
            Assert.Equal(15, pagedPerms.GetProperty("pageSize").GetInt32());
            Assert.True(pagedPerms.GetProperty("total").GetInt32() >= 28);
            Assert.Equal(15, pagedPerms.GetProperty("items").GetArrayLength());

            Assert.True(bi.TryGetProperty("sodRiskHeatmap", out var heatmap));
            Assert.True(heatmap.GetArrayLength() >= 4);
            Assert.True(bi.TryGetProperty("zeroTrustScorecard", out var zt));
            Assert.True(zt.GetProperty("overallZeroTrustScore").GetDouble() > 0);
        }
    }

    [Fact]
    public async Task BreakGlass_DualApproval_AutoExpiry_And_MandatoryPostReview()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var created = ToJson(await svc.RequestBreakGlassAsync(
                new BreakGlassCreateDto("khanh.bui@vinacore.vn", "ACCOUNTANT", "SR_HANOI", "INC-9999", "Sự cố hóa đơn khẩn cấp tại showroom cuối ngày", 120),
                "khanh.bui@vinacore.vn"));
            var bgId = created.GetProperty("id").GetInt64();
            Assert.Equal("REQUESTED", created.GetProperty("status").GetString());

            // Target user cannot self-approve L1
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                svc.ApproveBreakGlassL1Async(bgId, null, "khanh.bui@vinacore.vn"));

            var l1 = ToJson(await svc.ApproveBreakGlassL1Async(bgId, new BreakGlassApproveDto("Manager ok"), "minh.ngo@vinacore.vn"));
            Assert.Equal("PENDING_L2", l1.GetProperty("status").GetString());

            // Same approver cannot perform L2 without distinct co-approver
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                svc.ApproveBreakGlassL2Async(bgId, new BreakGlassApproveDto("Self L2"), "minh.ngo@vinacore.vn"));

            var l2 = ToJson(await svc.ApproveBreakGlassL2Async(bgId, new BreakGlassApproveDto("Security L2"), "admin@minisso.dev"));
            Assert.Equal("ACTIVE_EMERGENCY", l2.GetProperty("status").GetString());

            var chkDuring = ToJson(await svc.EvaluatePolicyAsync(new PolicyCheckRequest("khanh.bui@vinacore.vn", "FINANCE.INVOICE.ISSUE", "SR_HANOI", HourVn: 10), "tester"));
            Assert.True(chkDuring.GetProperty("allowed").GetBoolean());

            // Advance past expiry -> moves to POST_REVIEW_PENDING and revokes role
            var expired = await svc.ExpireJitRequestsAsync(DateTime.UtcNow.AddHours(3));
            Assert.True(expired >= 1);

            var chkAfter = ToJson(await svc.EvaluatePolicyAsync(new PolicyCheckRequest("khanh.bui@vinacore.vn", "FINANCE.INVOICE.ISSUE", "SR_HANOI", HourVn: 10), "tester"));
            Assert.False(chkAfter.GetProperty("allowed").GetBoolean());

            // Post-mortem review required & transitions to AUDITED_CLOSED
            var reviewed = ToJson(await svc.PostReviewBreakGlassAsync(
                bgId,
                new BreakGlassPostReviewDto("PASSED", "Đã đối chiếu toàn bộ thao tác khớp với ticket INC-9999."),
                "hanh.vu@vinacore.vn"));
            Assert.Equal("AUDITED_CLOSED", reviewed.GetProperty("status").GetString());
        }
    }

    [Fact]
    public async Task PolicySimulator_WhatIfRole_And_RecertificationEscalate_Work()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var sim = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest("nam.vo@vinacore.vn", "PO.APPROVE", "WH_BINHDUONG", 50_000_000m, "10.0.0.1", 10, "other@vinacore.vn", true, "PO_APPROVER", true),
                "tester"));
            Assert.True(sim.GetProperty("allowed").GetBoolean());
            Assert.True(sim.GetProperty("dryRun").GetBoolean());
            Assert.Contains("PO_APPROVER", sim.GetProperty("effectiveRoles").EnumerateArray().Select(x => x.GetString()));

            var detail = ToJson(await svc.CreateReviewCampaignAsync(
                new ReviewCampaignCreateDto("REC-ESC-Q2", "Rà soát Q2", "Q2-2027", "All", 14),
                "hanh.vu@vinacore.vn"));
            var campId = detail.GetProperty("campaign").GetProperty("id").GetInt64();
            var itemId = detail.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt64();

            var esc = ToJson((await svc.DecideReviewItemAsync(campId,
                new ReviewItemDecisionDto(itemId, "ESCALATE", "Cần DPO xem xét", "admin@minisso.dev"),
                "hanh.vu@vinacore.vn"))!);
            Assert.Equal("ESCALATE", esc.GetProperty("decision").GetString());
            Assert.Equal("admin@minisso.dev", esc.GetProperty("escalateToUserKey").GetString());
        }
    }

    [Fact]
    public async Task QuanTri_ChiTaoTuBienMoiTruong_KhoiDongLaiKhongGhiDeTaiKhoanDaCo()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            var org = TenantContext.DefaultOrgId;
            async Task Upsert(string? emails) { await Seeder.UpsertGlobalAdminsAsync(db, emails, org, DateTime.UtcNow); await db.SaveChangesAsync(); }
            await Upsert(null);
            Assert.False(await db.IdentityUsers.AnyAsync(u => u.UserKey == "quantri@thu.vn"));

            await Upsert("QuanTri@thu.vn; quantri@thu.vn");
            var user = await db.IdentityUsers.SingleAsync(u => u.UserKey == "quantri@thu.vn");
            var role = await db.UserRoles.SingleAsync(r => r.UserKey == "quantri@thu.vn" && r.RoleCode == "ADMIN");
            Assert.Equal(("ACTIVE", "ACTIVE"), (user.Status, role.Status));
            var eff = ToJson(await svc.EffectiveAsync("quantri@thu.vn"));
            Assert.Contains("RBAC.POLICY.MANAGE", eff.GetProperty("permissions").EnumerateArray().Select(x => x.GetString()));

            user.Status = "SUSPENDED";
            role.Status = "REVOKED";
            await db.SaveChangesAsync();
            async Task<List<string>> Accounts() =>
            [
                .. await db.IdentityUsers.AsNoTracking().OrderBy(u => u.UserKey).Select(u => u.UserKey + u.Status + u.ClearanceLevel).ToListAsync(),
                .. await db.UserRoles.AsNoTracking().OrderBy(r => r.Id).Select(r => r.UserKey + r.RoleCode + r.Status).ToListAsync()
            ];
            var before = await Accounts();
            for (var i = 0; i < 2; i++)
            {
                await Seeder.SeedAsync(db);
                await Upsert("QuanTri@thu.vn");
            }
            Assert.Equal(before, await Accounts());
        }
    }

    [Fact]
    public async Task OrgScope_DeniesMissingResourceScope_And_IgnoresUnrelatedGlobalRole()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            const string user = "scoped.tester@vinacore.vn";
            // Global low-privilege role (AUDITOR has no PO.APPROVE)
            await svc.AssignWithScopeAsync(user, new AssignDto("AUDITOR", "COMP_VN"), "admin@minisso.dev");
            // Scoped role granting PO.APPROVE (RequiresScope == true) only in SR_HANOI
            await svc.AssignWithScopeAsync(user, new AssignDto("PO_APPROVER", "SR_HANOI"), "admin@minisso.dev");

            // 1. Omitting ResourceScope must be denied with OUT_OF_SCOPE
            var missingScope = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest(user, "PO.APPROVE", ResourceScope: null, AmountVnd: 10_000_000m, IpAddress: "10.0.0.1", HourVn: 10, ResourceOwner: "other@vinacore.vn", MfaVerified: true),
                "tester"));
            Assert.False(missingScope.GetProperty("allowed").GetBoolean());
            Assert.Equal("OUT_OF_SCOPE", missingScope.GetProperty("reasonCode").GetString());

            // 2. Different scope must NOT be bypassed by unrelated global AUDITOR role
            var wrongScope = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest(user, "PO.APPROVE", ResourceScope: "WH_BINHDUONG", AmountVnd: 10_000_000m, IpAddress: "10.0.0.1", HourVn: 10, ResourceOwner: "other@vinacore.vn", MfaVerified: true),
                "tester"));
            Assert.False(wrongScope.GetProperty("allowed").GetBoolean());
            Assert.Equal("OUT_OF_SCOPE", wrongScope.GetProperty("reasonCode").GetString());

            // 3. Matching scope is allowed
            var validScope = ToJson(await svc.EvaluatePolicyAsync(
                new PolicyCheckRequest(user, "PO.APPROVE", ResourceScope: "SR_HANOI", AmountVnd: 10_000_000m, IpAddress: "10.0.0.1", HourVn: 10, ResourceOwner: "other@vinacore.vn", MfaVerified: true),
                "tester"));
            Assert.True(validScope.GetProperty("allowed").GetBoolean());
        }
    }

    [Fact]
    public async Task JitAndBreakGlass_DoNotOverwrite_ExistingPermanentUserRole()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            const string user = "perm.holder@vinacore.vn";
            await svc.AssignWithScopeAsync(user, new AssignDto("PO_APPROVER", "SR_HANOI"), "admin@minisso.dev");

            // 1. JIT PROVISION must reject overwriting permanent role
            var createdJit = ToJson(await svc.CreateAccessRequestAsync(
                new AccessRequestCreateDto(user, "PO_APPROVER", "SR_HANOI", 4, "Test redundant JIT"),
                user));
            var reqId = createdJit.GetProperty("request").GetProperty("id").GetInt64();
            await svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("MANAGER_APPROVE"), "sales@minisso.dev");
            await svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("SECURITY_APPROVE"), "admin@minisso.dev");

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                svc.AdvanceAccessRequestAsync(reqId, new AccessRequestActionDto("PROVISION"), "admin@minisso.dev"));

            // 2. Break-Glass L2 must reject overwriting permanent role
            var createdBg = ToJson(await svc.RequestBreakGlassAsync(
                new BreakGlassCreateDto(user, "PO_APPROVER", "SR_HANOI", "INC-8888", "Test redundant Break-Glass elevation", 60),
                user));
            var bgId = createdBg.GetProperty("id").GetInt64();
            await svc.ApproveBreakGlassL1Async(bgId, new BreakGlassApproveDto("L1"), "minh.ngo@vinacore.vn");

            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                svc.ApproveBreakGlassL2Async(bgId, new BreakGlassApproveDto("L2"), "admin@minisso.dev"));

            // Permanent assignment remains untouched (ACTIVE, ValidToUtc == null, DIRECT_ADMIN)
            var ur = await db.UserRoles.AsNoTracking().SingleAsync(x => x.OrgId == TenantContext.DefaultOrgId && x.UserKey == user && x.RoleCode == "PO_APPROVER");
            Assert.Equal("ACTIVE", ur.Status);
            Assert.Null(ur.ValidToUtc);
            Assert.Equal("DIRECT_ADMIN", ur.AssignmentSource);
        }
    }

    [Fact]
    public async Task JitRequest_TargetCannotApprove_LimitHolds_AndOverlapKeepsLaterGrant()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.UpsertRoleAsync(new RoleUpsertDto("JIT_T", "Vai trò thử", MaxJitHours: 10));
            await Assert.ThrowsAsync<ArgumentException>(() => svc.CreateAccessRequestAsync(new AccessRequestCreateDto("a@x.vn", "JIT_T", null, 500, "Cần hỗ trợ kho"), "a@x.vn"));

            async Task<long> Grant(int hours)
            {
                var id = ToJson(await svc.CreateAccessRequestAsync(new AccessRequestCreateDto("a@x.vn", "JIT_T", null, hours, "Cần hỗ trợ kho"), "a@x.vn")).GetProperty("request").GetProperty("id").GetInt64();
                await Assert.ThrowsAsync<InvalidOperationException>(() => svc.AdvanceAccessRequestAsync(id, new AccessRequestActionDto("MANAGER_APPROVE"), "A@x.vn"));
                await svc.AdvanceAccessRequestAsync(id, new AccessRequestActionDto("MANAGER_APPROVE"), "ql@x.vn");
                await svc.AdvanceAccessRequestAsync(id, new AccessRequestActionDto("SECURITY_APPROVE"), "at@x.vn");
                await svc.AdvanceAccessRequestAsync(id, new AccessRequestActionDto("PROVISION"), "at@x.vn");
                return id;
            }
            await Grant(1); await Grant(8);
            await svc.ExpireJitRequestsAsync(DateTime.UtcNow.AddHours(2));
            Assert.Equal("ACTIVE", (await db.UserRoles.AsNoTracking().SingleAsync(x => x.UserKey == "a@x.vn")).Status);
            await svc.ExpireJitRequestsAsync(DateTime.UtcNow.AddHours(9));
            Assert.Equal("EXPIRED", (await db.UserRoles.AsNoTracking().SingleAsync(x => x.UserKey == "a@x.vn")).Status);
        }
    }

    [Fact]
    public async Task ReviewCampaign_ClosedOrRevokedDecisions_StayAsTheyAre()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.AddRoleAsync("REV_T", "Vai trò thử"); await svc.AssignAsync("r@x.vn", "REV_T");
            var camp = ToJson(await svc.CreateReviewCampaignAsync(new ReviewCampaignCreateDto("T-1", "Đợt thử", "Q4-2026"), "admin"));
            var id = camp.GetProperty("campaign").GetProperty("id").GetInt64();
            var item = camp.GetProperty("items").EnumerateArray().First(x => x.GetProperty("userKey").GetString() == "r@x.vn").GetProperty("id").GetInt64();
            await svc.DecideReviewItemAsync(id, new ReviewItemDecisionDto(item, "REVOKE"), "admin");
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.DecideReviewItemAsync(id, new ReviewItemDecisionDto(item, "CERTIFY"), "admin"));

            await svc.CompleteReviewCampaignAsync(id, "admin");
            var first = await db.AccessReviewCampaigns.AsNoTracking().SingleAsync(x => x.Id == id);
            await Task.Delay(20); await svc.CompleteReviewCampaignAsync(id, "admin");
            var second = await db.AccessReviewCampaigns.AsNoTracking().SingleAsync(x => x.Id == id);
            Assert.Equal((first.Status, first.CompletedAtUtc), (second.Status, second.CompletedAtUtc));
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.DecideReviewItemAsync(id, new ReviewItemDecisionDto(item, "REVOKE"), "admin"));
        }
    }

    [Fact]
    public async Task Scope_MovingParent_MovesChildren_AndRefusesLoops()
    {
        var (db, svc, conn) = await NewSvc();
        using (conn)
        {
            await svc.UpsertScopeAsync(new ScopeUnitUpsertDto("P1", "Vùng 1")); await svc.UpsertScopeAsync(new ScopeUnitUpsertDto("P2", "Vùng 2"));
            await svc.UpsertScopeAsync(new ScopeUnitUpsertDto("K1", "Kho 1", ParentUnitCode: "P1")); await svc.UpsertScopeAsync(new ScopeUnitUpsertDto("G1", "Kệ 1", ParentUnitCode: "K1"));
            await svc.UpsertScopeAsync(new ScopeUnitUpsertDto("K1", "Kho 1", ParentUnitCode: "P2"));
            Assert.Equal("/P2/K1/G1/", (await db.OrgScopeUnits.AsNoTracking().SingleAsync(x => x.UnitCode == "G1")).MaterializedPath);
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.UpsertScopeAsync(new ScopeUnitUpsertDto("P2", "Vùng 2", ParentUnitCode: "G1")));
            await Assert.ThrowsAsync<InvalidOperationException>(() => svc.DeleteScopeAsync("K1"));
        }
    }

    [Fact]
    public async Task DenyPolicy_NeedsBlockedGroup_AndNightWindowCrossesMidnight()
    {
        var (_, svc, conn) = await NewSvc();
        using (conn)
        {
            await Assert.ThrowsAsync<ArgumentException>(() => svc.UpsertAbacPolicyAsync(new AbacPolicyUpsertDto("D1", "Chặn", Effect: "DENY")));
            await svc.AddRoleAsync("NIGHT", "Ca đêm"); await svc.AddPermissionAsync("NIGHT.OPEN", "Mở kho đêm", "Kho");
            await svc.GrantAsync("NIGHT", "NIGHT.OPEN"); await svc.AssignAsync("n@x.vn", "NIGHT");
            await svc.UpsertAbacPolicyAsync(new AbacPolicyUpsertDto("N1", "Ca đêm", TargetPermissionPattern: "NIGHT.*", AllowedStartHourVn: 22, AllowedEndHourVn: 6));
            async Task<bool> At(int h) => ToJson(await svc.EvaluatePolicyAsync(new PolicyCheckRequest("n@x.vn", "NIGHT.OPEN", HourVn: h))).GetProperty("allowed").GetBoolean();
            Assert.True(await At(23)); Assert.True(await At(3)); Assert.False(await At(12));
        }
    }
}

