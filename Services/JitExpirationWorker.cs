using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using VinaCore.Core.Data;

namespace MiniRBAC.Services;

/// <summary>Background worker tự động thu hồi quyền Just-In-Time (JIT) khi hết hạn.</summary>
public sealed class JitExpirationWorker(
    IServiceScopeFactory scopeFactory,
    VinaSeedCoordinator seedCoordinator,
    ILogger<JitExpirationWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Chờ Seeder của host hiện tại hoàn tất trước khi quét định kỳ
        try { await seedCoordinator.WaitForCurrentSeedAsync(stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var tc = scope.ServiceProvider.GetRequiredService<ITenantContext>();
                var rbac = scope.ServiceProvider.GetRequiredService<IRbacService>();

                var orgIds = await db.Orgs.AsNoTracking().Select(o => o.Id).ToListAsync(stoppingToken);
                int totalExpired = 0;
                foreach (var oid in orgIds)
                {
                    tc.OrgId = oid;
                    totalExpired += await rbac.ExpireJitRequestsAsync();
                }
                if (totalExpired > 0)
                    log.LogInformation("JitExpirationWorker auto-revoked {Count} expired JIT assignments/requests.", totalExpired);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning(ex, "JitExpirationWorker tick failed");
            }

            try { await Task.Delay(TimeSpan.FromSeconds(60), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
