using System.Text;
using ClosedXML.Excel;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using MiniRBAC.Services;
using Xunit;

namespace MiniRBAC.Tests;

public class ExportTests
{
    private static async Task<(AppDbContext db, IRbacExportService exp, SqliteConnection conn)> NewExportSvc()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conn).Options;
        var db = new AppDbContext(opt);
        await Seeder.SeedAsync(db);
        var tenant = new TenantContext { OrgId = TenantContext.DefaultOrgId };
        return (db, new RbacExportService(db, tenant), conn);
    }

    [Fact]
    public async Task ExportRbacExcel_ProducesValidXlsx_WithFourSheets()
    {
        var (_, exp, conn) = await NewExportSvc();
        using (conn)
        {
            var file = await exp.ExportRbacExcelAsync();
            Assert.NotNull(file.Content);
            Assert.True(file.Content.Length > 100);
            Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, file.Content[..4]);

            using var ms = new MemoryStream(file.Content);
            using var wb = new XLWorkbook(ms);
            Assert.True(wb.Worksheets.Contains("Vai trò Roles"));
            Assert.True(wb.Worksheets.Contains("Quyền Permissions"));
            Assert.True(wb.Worksheets.Contains("Ma trận Phân quyền"));
            Assert.True(wb.Worksheets.Contains("Người dùng Gán quyền"));

            var wsRoles = wb.Worksheet("Vai trò Roles");
            Assert.Equal("Mã vai trò", wsRoles.Cell(1, 2).GetString());
            Assert.False(string.IsNullOrWhiteSpace(wsRoles.Cell(2, 2).GetString()));

            var wsMatrix = wb.Worksheet("Ma trận Phân quyền");
            Assert.Equal("Mã quyền", wsMatrix.Cell(1, 2).GetString());
            Assert.False(string.IsNullOrWhiteSpace(wsMatrix.Cell(2, 2).GetString()));
        }
    }

    [Fact]
    public async Task ExportRbacMatrixPdf_ProducesValidPdf()
    {
        var (_, exp, conn) = await NewExportSvc();
        using (conn)
        {
            var pdf = await exp.ExportRbacMatrixPdfAsync();
            Assert.NotNull(pdf.Content);
            Assert.True(pdf.Content.Length > 500);
            Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdf.Content[..5]));
        }
    }
}
