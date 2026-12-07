using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using MiniRBAC.Data;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MiniRBAC.Services;

public interface IRbacExportService
{
    Task<(string FileName, byte[] Content)> ExportRbacExcelAsync(CancellationToken ct = default);
    Task<(string FileName, byte[] Content)> ExportRbacMatrixPdfAsync(CancellationToken ct = default);
}

public sealed class RbacExportService(AppDbContext db, ITenantContext tenant) : IRbacExportService
{
    private static readonly string PdfFont = OperatingSystem.IsLinux() ? "DejaVu Sans" : "Arial";

    private static readonly Color BrandTeal = Color.FromHex("#0F766E");
    private static readonly Color SlateDark = Color.FromHex("#0F172A");
    private static readonly Color SlateMuted = Color.FromHex("#475569");
    private static readonly Color BorderLight = Color.FromHex("#CBD5E1");
    private static readonly Color SurfaceAlt = Color.FromHex("#F8FAFC");
    private static readonly Color OkColor = Color.FromHex("#059669");
    private static readonly Color WarnColor = Color.FromHex("#D97706");
    private static readonly Color ErrColor = Color.FromHex("#DC2626");

    static RbacExportService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    private Guid Org => tenant.OrgId;

    public async Task<(string FileName, byte[] Content)> ExportRbacExcelAsync(CancellationToken ct = default)
    {
        var orgName = await db.Orgs.Where(o => o.Id == Org).Select(o => o.Name).FirstOrDefaultAsync(ct) ?? "MiniRBAC";
        var roles = await db.Roles.Where(x => x.OrgId == Org).OrderBy(x => x.Code).ToListAsync(ct);
        var perms = await db.Permissions.Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code).ToListAsync(ct);
        var grants = await db.RolePermissions.Where(x => x.OrgId == Org).ToListAsync(ct);
        var assignments = await db.UserRoles.Where(x => x.OrgId == Org).ToListAsync(ct);

        var grantSet = grants
            .Select(g => $"{g.RoleCode}::{g.PermissionCode}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        using var wb = new XLWorkbook();

        // Sheet 1: Vai trò (Roles)
        var wsRoles = wb.Worksheets.Add("Vai trò Roles");
        var roleHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Mã vai trò", 20),
            ("Tên mô tả vai trò", 36),
            ("Số quyền được cấp", 20),
            ("Số người dùng", 18),
            ("Tổ chức", 24)
        };
        StyleHeaderRow(wsRoles, roleHeaders);
        for (int i = 0; i < roles.Count; i++)
        {
            var r = roles[i];
            int row = i + 2;
            wsRoles.Cell(row, 1).Value = i + 1;
            wsRoles.Cell(row, 2).Value = r.Code;
            wsRoles.Cell(row, 3).Value = r.Name;
            wsRoles.Cell(row, 4).Value = grants.Count(g => string.Equals(g.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
            wsRoles.Cell(row, 5).Value = assignments.Count(u => string.Equals(u.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
            wsRoles.Cell(row, 6).Value = orgName;
            if (i % 2 == 1)
                wsRoles.Range(row, 1, row, roleHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsRoles.Range(1, 1, Math.Max(1, roles.Count + 1), roleHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 2: Quyền (Permissions)
        var wsPerms = wb.Worksheets.Add("Quyền Permissions");
        var permHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Mã quyền", 28),
            ("Mô tả nghiệp vụ", 40),
            ("Phân hệ", 18),
            ("Số vai trò được cấp", 20),
            ("Các vai trò sở hữu", 42)
        };
        StyleHeaderRow(wsPerms, permHeaders);
        for (int i = 0; i < perms.Count; i++)
        {
            var p = perms[i];
            int row = i + 2;
            var grantedRoles = grants
                .Where(g => string.Equals(g.PermissionCode, p.Code, StringComparison.OrdinalIgnoreCase))
                .Select(g => g.RoleCode)
                .OrderBy(c => c)
                .ToList();

            wsPerms.Cell(row, 1).Value = i + 1;
            wsPerms.Cell(row, 2).Value = p.Code;
            wsPerms.Cell(row, 3).Value = p.Name;
            wsPerms.Cell(row, 4).Value = string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module;
            wsPerms.Cell(row, 5).Value = grantedRoles.Count;
            wsPerms.Cell(row, 6).Value = grantedRoles.Count > 0 ? string.Join(", ", grantedRoles) : "—";
            if (i % 2 == 1)
                wsPerms.Range(row, 1, row, permHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsPerms.Range(1, 1, Math.Max(1, perms.Count + 1), permHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 3: Ma trận Phân quyền
        var wsMatrix = wb.Worksheets.Add("Ma trận Phân quyền");
        var matrixHeaders = new List<(string Title, double Width)>
        {
            ("STT", 7),
            ("Mã quyền", 28),
            ("Mô tả quyền", 38),
            ("Phân hệ", 16)
        };
        foreach (var r in roles)
            matrixHeaders.Add((r.Code, Math.Max(14, r.Code.Length + 5)));
        StyleHeaderRow(wsMatrix, matrixHeaders.ToArray());

        for (int i = 0; i < perms.Count; i++)
        {
            var p = perms[i];
            int row = i + 2;
            wsMatrix.Cell(row, 1).Value = i + 1;
            wsMatrix.Cell(row, 2).Value = p.Code;
            wsMatrix.Cell(row, 3).Value = p.Name;
            wsMatrix.Cell(row, 4).Value = string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module;

            for (int j = 0; j < roles.Count; j++)
            {
                int col = 5 + j;
                bool has = grantSet.Contains($"{roles[j].Code}::{p.Code}");
                var cell = wsMatrix.Cell(row, col);
                cell.Value = has ? "ALLOW" : "—";
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                if (has)
                {
                    cell.Style.Font.Bold = true;
                    cell.Style.Font.FontColor = XLColor.FromHtml("#065F46");
                    cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#ECFDF5");
                }
                else
                {
                    cell.Style.Font.FontColor = XLColor.FromHtml("#94A3B8");
                }
            }
        }
        wsMatrix.Range(1, 1, Math.Max(1, perms.Count + 1), matrixHeaders.Count).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        // Sheet 4: Người dùng & Gán quyền
        var wsUsers = wb.Worksheets.Add("Người dùng Gán quyền");
        var userHeaders = new (string Title, double Width)[]
        {
            ("STT", 7),
            ("Định danh người dùng (UserKey)", 32),
            ("Số vai trò", 14),
            ("Các vai trò được gán", 32),
            ("Số quyền hiệu lực", 18),
            ("Danh sách quyền hiệu lực", 65)
        };
        StyleHeaderRow(wsUsers, userHeaders);

        var userGroups = assignments
            .GroupBy(a => a.UserKey)
            .OrderBy(g => g.Key)
            .ToList();

        for (int i = 0; i < userGroups.Count; i++)
        {
            var g = userGroups[i];
            int row = i + 2;
            var userRoles = g.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(c => c).ToList();
            var effPerms = grants
                .Where(rp => userRoles.Contains(rp.RoleCode, StringComparer.OrdinalIgnoreCase))
                .Select(rp => rp.PermissionCode)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(c => c)
                .ToList();

            wsUsers.Cell(row, 1).Value = i + 1;
            wsUsers.Cell(row, 2).Value = g.Key;
            wsUsers.Cell(row, 3).Value = userRoles.Count;
            wsUsers.Cell(row, 4).Value = string.Join(", ", userRoles);
            wsUsers.Cell(row, 5).Value = effPerms.Count;
            wsUsers.Cell(row, 6).Value = effPerms.Count > 0 ? string.Join(", ", effPerms) : "—";
            wsUsers.Cell(row, 6).Style.Alignment.WrapText = true;

            if (i % 2 == 1)
                wsUsers.Range(row, 1, row, userHeaders.Length).Style.Fill.BackgroundColor = XLColor.FromHtml("#F8FAFC");
        }
        wsUsers.Range(1, 1, Math.Max(1, userGroups.Count + 1), userHeaders.Length).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ($"minirbac-phan-quyen-{DateTime.Now:yyyyMMdd}.xlsx", ms.ToArray());
    }

    public async Task<(string FileName, byte[] Content)> ExportRbacMatrixPdfAsync(CancellationToken ct = default)
    {
        var orgName = await db.Orgs.Where(o => o.Id == Org).Select(o => o.Name).FirstOrDefaultAsync(ct) ?? "MiniRBAC";
        var roles = await db.Roles.Where(x => x.OrgId == Org).OrderBy(x => x.Code).ToListAsync(ct);
        var perms = await db.Permissions.Where(x => x.OrgId == Org).OrderBy(x => x.Module).ThenBy(x => x.Code).ToListAsync(ct);
        var grants = await db.RolePermissions.Where(x => x.OrgId == Org).ToListAsync(ct);
        var assignments = await db.UserRoles.Where(x => x.OrgId == Org).ToListAsync(ct);
        var recentAudits = await db.AuditLogs.Where(x => x.OrgId == Org)
            .OrderByDescending(x => x.Id)
            .Take(15)
            .ToListAsync(ct);

        int allowChecks = await db.AuditLogs.CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == true, ct);
        int denyChecks = await db.AuditLogs.CountAsync(x => x.OrgId == Org && x.Action == "CHECK" && x.Allowed == false, ct);

        var grantSet = grants
            .Select(g => $"{g.RoleCode}::{g.PermissionCode}")
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var userGroups = assignments
            .GroupBy(a => a.UserKey)
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var rList = g.Select(x => x.RoleCode).Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(c => c).ToList();
                var pCount = grants.Where(rp => rList.Contains(rp.RoleCode, StringComparer.OrdinalIgnoreCase))
                    .Select(rp => rp.PermissionCode).Distinct(StringComparer.OrdinalIgnoreCase).Count();
                return (UserKey: g.Key, Roles: rList, EffectivePermsCount: pCount);
            })
            .ToList();

        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(24);
                page.DefaultTextStyle(x => x.FontFamily(PdfFont).FontSize(8.5f).FontColor(SlateDark));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text(orgName.ToUpperInvariant()).FontSize(8.5f).Bold().FontColor(BrandTeal);
                            c.Item().Text("BÁO CÁO KIỂM TOÁN MA TRẬN PHÂN QUYỀN RBAC").FontSize(14).Bold().FontColor(SlateDark);
                            c.Item().Text("Phục vụ kiểm soát truy cập nội bộ & tuân thủ Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân")
                                .FontSize(9).SemiBold().FontColor(SlateMuted);
                        });
                        row.ConstantItem(180).AlignRight().Column(c =>
                        {
                            c.Item().AlignRight().Text("Mô hình: Zero-Trust ALLOW").FontSize(8.5f).Bold().FontColor(BrandTeal);
                            c.Item().AlignRight().Text($"Ngày kiểm toán: {DateTime.Now:dd/MM/yyyy HH:mm}").FontSize(8).FontColor(SlateMuted);
                            c.Item().AlignRight().Text($"Đơn vị: {orgName}").FontSize(8).FontColor(SlateMuted);
                        });
                    });
                    col.Item().PaddingTop(5).LineHorizontal(1.5f).LineColor(BrandTeal);
                });

                page.Content().PaddingVertical(8).Column(col =>
                {
                    col.Spacing(10);

                    // KPI strip
                    col.Item().Row(r =>
                    {
                        r.Spacing(8);
                        AddKpiBox(r.RelativeItem(), "Vai trò (Roles)", roles.Count.ToString(), BrandTeal);
                        AddKpiBox(r.RelativeItem(), "Mã quyền (Permissions)", perms.Count.ToString(), SlateDark);
                        AddKpiBox(r.RelativeItem(), "Cặp cấp quyền (Grants)", grants.Count.ToString(), OkColor);
                        AddKpiBox(r.RelativeItem(), "Người dùng đã gán", userGroups.Count.ToString(), BrandTeal);
                        AddKpiBox(r.RelativeItem(), "Kiểm tra ALLOW / DENY", $"{allowChecks} / {denyChecks}", WarnColor);
                    });

                    // Section 1: Roles summary
                    col.Item().Text("1. Danh mục Vai trò & Phạm vi cấp quyền").FontSize(10).Bold().FontColor(BrandTeal);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.ConstantColumn(28);
                            cols.RelativeColumn(1.2f);
                            cols.RelativeColumn(2.4f);
                            cols.ConstantColumn(95);
                            cols.ConstantColumn(95);
                        });
                        table.Header(h =>
                        {
                            AddPdfTableHeader(h, "STT", "Mã vai trò", "Tên mô tả", "Số quyền Grant", "Số người dùng");
                        });
                        for (int i = 0; i < roles.Count; i++)
                        {
                            var r = roles[i];
                            var bg = i % 2 == 1 ? SurfaceAlt : Colors.White;
                            var pCnt = grants.Count(g => string.Equals(g.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
                            var uCnt = assignments.Count(u => string.Equals(u.RoleCode, r.Code, StringComparison.OrdinalIgnoreCase));
                            AddPdfCell(table, (i + 1).ToString(), bg, alignCenter: true);
                            AddPdfCell(table, r.Code, bg, bold: true);
                            AddPdfCell(table, r.Name, bg);
                            AddPdfCell(table, pCnt.ToString(), bg, alignCenter: true);
                            AddPdfCell(table, uCnt.ToString(), bg, alignCenter: true);
                        }
                    });

                    // Section 2: RBAC Matrix
                    col.Item().PaddingTop(4).Text("2. Ma trận Phân quyền chi tiết (Vai trò × Quyền chức năng)").FontSize(10).Bold().FontColor(BrandTeal);
                    if (roles.Count > 0 && perms.Count > 0)
                    {
                        // Show up to 10 roles per matrix table cleanly on landscape A4
                        var roleColumns = roles.Take(10).ToList();
                        col.Item().Table(table =>
                        {
                            table.ColumnsDefinition(cols =>
                            {
                                cols.RelativeColumn(2.2f);
                                cols.RelativeColumn(2.2f);
                                cols.ConstantColumn(62);
                                foreach (var _ in roleColumns)
                                    cols.RelativeColumn(1f);
                            });
                            table.Header(h =>
                            {
                                var headers = new List<string> { "Mã quyền", "Mô tả nghiệp vụ", "Phân hệ" };
                                headers.AddRange(roleColumns.Select(r => r.Code));
                                AddPdfTableHeader(h, headers.ToArray());
                            });
                            for (int i = 0; i < perms.Count; i++)
                            {
                                var p = perms[i];
                                var bg = i % 2 == 1 ? SurfaceAlt : Colors.White;
                                AddPdfCell(table, p.Code, bg, bold: true, fontSize: 7.5f);
                                AddPdfCell(table, p.Name, bg, fontSize: 7.5f);
                                AddPdfCell(table, string.IsNullOrWhiteSpace(p.Module) ? "General" : p.Module!, bg, alignCenter: true, fontSize: 7.5f);

                                foreach (var r in roleColumns)
                                {
                                    bool has = grantSet.Contains($"{r.Code}::{p.Code}");
                                    AddPdfCell(table, has ? "✓" : "—", bg, alignCenter: true, bold: has,
                                        textColor: has ? OkColor : SlateMuted, fontSize: 8.5f);
                                }
                            }
                        });
                    }

                    // Section 3: Users & Effective Permissions
                    col.Item().PaddingTop(4).Text($"3. Người dùng & Vai trò hiệu lực ({userGroups.Count} tài khoản)").FontSize(10).Bold().FontColor(BrandTeal);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.ConstantColumn(28);
                            cols.RelativeColumn(2f);
                            cols.RelativeColumn(2.4f);
                            cols.ConstantColumn(105);
                        });
                        table.Header(h =>
                        {
                            AddPdfTableHeader(h, "STT", "Định danh người dùng", "Vai trò được gán", "Quyền hiệu lực");
                        });
                        if (userGroups.Count == 0)
                        {
                            table.Cell().ColumnSpan(4).Border(0.5f).BorderColor(BorderLight).Padding(6)
                                .Text("Chưa có người dùng nào được gán vai trò.").FontColor(SlateMuted).Italic();
                        }
                        else
                        {
                            for (int i = 0; i < userGroups.Count; i++)
                            {
                                var u = userGroups[i];
                                var bg = i % 2 == 1 ? SurfaceAlt : Colors.White;
                                AddPdfCell(table, (i + 1).ToString(), bg, alignCenter: true);
                                AddPdfCell(table, u.UserKey, bg, bold: true);
                                AddPdfCell(table, string.Join(", ", u.Roles), bg);
                                AddPdfCell(table, $"{u.EffectivePermsCount} quyền", bg, alignCenter: true);
                            }
                        }
                    });

                    // Section 4: Recent Audit Logs
                    col.Item().PaddingTop(4).Text($"4. Nhật ký Kiểm toán Phân quyền gần nhất ({recentAudits.Count} bản ghi)").FontSize(10).Bold().FontColor(BrandTeal);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.ConstantColumn(95);
                            cols.ConstantColumn(95);
                            cols.RelativeColumn(1.4f);
                            cols.RelativeColumn(1.8f);
                            cols.RelativeColumn(2f);
                            cols.ConstantColumn(55);
                        });
                        table.Header(h =>
                        {
                            AddPdfTableHeader(h, "Thời gian", "Hành động", "Tác nhân", "Đối tượng", "Chi tiết", "Kết quả");
                        });
                        for (int i = 0; i < recentAudits.Count; i++)
                        {
                            var a = recentAudits[i];
                            var bg = i % 2 == 1 ? SurfaceAlt : Colors.White;
                            var resText = a.Allowed == true ? "ALLOW" : a.Allowed == false ? "DENY" : "INFO";
                            var resColor = a.Allowed == true ? OkColor : a.Allowed == false ? ErrColor : SlateMuted;
                            AddPdfCell(table, a.CreatedAt.ToString("dd/MM/yy HH:mm"), bg, alignCenter: true, fontSize: 7.5f);
                            AddPdfCell(table, a.Action, bg, bold: true, fontSize: 7.5f);
                            AddPdfCell(table, a.Actor, bg, fontSize: 7.5f);
                            AddPdfCell(table, a.Target, bg, fontSize: 7.5f);
                            AddPdfCell(table, a.Detail ?? "—", bg, fontSize: 7.5f);
                            AddPdfCell(table, resText, bg, alignCenter: true, bold: true, textColor: resColor, fontSize: 7.5f);
                        }
                    });

                    // Compliance Note & Sign-off
                    col.Item().Border(0.75f).BorderColor(BorderLight).Background(SurfaceAlt).Padding(8).Column(c =>
                    {
                        c.Item().Text("CAM KẾT KIỂM SOÁT TRUY CẬP & TUÂN THỦ NĐ 13/2023/NĐ-CP").FontSize(8.5f).Bold().FontColor(BrandTeal);
                        c.Item().Text("Báo cáo này xác nhận cấu hình phân quyền theo nguyên tắc tối thiểu (Least Privilege / Default Deny). Mọi thay đổi Grant/Revoke và gán vai trò đều được lưu vết trong nhật ký kiểm toán phục vụ thanh tra nội bộ.")
                            .FontSize(8).FontColor(SlateMuted);
                    });

                    col.Item().PaddingTop(8).Row(sig =>
                    {
                        sig.RelativeItem().AlignCenter().Column(c =>
                        {
                            c.Item().AlignCenter().Text("NGƯỜI LẬP BÁO CÁO").Bold().FontSize(8.5f);
                            c.Item().AlignCenter().Text("(Quản trị hệ thống)").FontSize(7.5f).FontColor(SlateMuted);
                            c.Item().PaddingTop(28).AlignCenter().Text("........................").FontSize(8.5f);
                        });
                        sig.RelativeItem().AlignCenter().Column(c =>
                        {
                            c.Item().AlignCenter().Text("KIỂM SOÁT NỘI BỘ / DPO").Bold().FontSize(8.5f);
                            c.Item().AlignCenter().Text("(Xác nhận tuân thủ NĐ 13/2023)").FontSize(7.5f).FontColor(SlateMuted);
                            c.Item().PaddingTop(28).AlignCenter().Text("........................").FontSize(8.5f);
                        });
                        sig.RelativeItem().AlignCenter().Column(c =>
                        {
                            c.Item().AlignCenter().Text("LÃNH ĐẠO PHÊ DUYỆT").Bold().FontSize(8.5f);
                            c.Item().AlignCenter().Text("(Ký và đóng dấu)").FontSize(7.5f).FontColor(SlateMuted);
                            c.Item().PaddingTop(28).AlignCenter().Text("........................").FontSize(8.5f);
                        });
                    });
                });

                page.Footer().Column(col =>
                {
                    col.Item().LineHorizontal(0.5f).LineColor(BorderLight);
                    col.Item().PaddingTop(4).Row(r =>
                    {
                        r.RelativeItem().Text($"MiniRBAC · {orgName} · Báo cáo Kiểm toán Phân quyền RBAC (NĐ 13/2023/NĐ-CP)")
                            .FontSize(8).FontColor(SlateMuted);
                        r.ConstantItem(100).AlignRight().Text(t =>
                        {
                            t.DefaultTextStyle(s => s.FontSize(8).FontColor(SlateMuted));
                            t.Span("Trang ");
                            t.CurrentPageNumber();
                            t.Span(" / ");
                            t.TotalPages();
                        });
                    });
                });
            });
        }).GeneratePdf();

        return ($"minirbac-audit-matrix-{DateTime.Now:yyyyMMdd}.pdf", pdfBytes);
    }

    private static void StyleHeaderRow(IXLWorksheet ws, (string Title, double Width)[] headers)
    {
        ws.SheetView.FreezeRows(1);
        ws.Row(1).Height = 26;
        for (int i = 0; i < headers.Length; i++)
        {
            int col = i + 1;
            ws.Column(col).Width = headers[i].Width;
            var cell = ws.Cell(1, col);
            cell.Value = headers[i].Title;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#0F766E");
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
        }
    }

    private static void AddKpiBox(IContainer container, string label, string value, Color accent)
    {
        container.Border(0.75f).BorderColor(BorderLight).Background(Colors.White).Padding(7).Column(c =>
        {
            c.Item().Text(label).FontSize(7.5f).FontColor(SlateMuted);
            c.Item().Text(value).FontSize(13).Bold().FontColor(accent);
        });
    }

    private static void AddPdfTableHeader(TableCellDescriptor header, params string[] titles)
    {
        foreach (var title in titles)
        {
            header.Cell().Background(BrandTeal).Border(0.5f).BorderColor(BrandTeal).Padding(4)
                .Text(title).FontSize(8).Bold().FontColor(Colors.White);
        }
    }

    private static void AddPdfCell(TableDescriptor table, string text, Color bg, bool alignCenter = false, bool bold = false, Color? textColor = null, float fontSize = 8f)
    {
        var cell = table.Cell().Background(bg).Border(0.5f).BorderColor(BorderLight).Padding(4);
        var container = alignCenter ? cell.AlignCenter() : cell;
        var span = container.Text(text).FontSize(fontSize).FontColor(textColor ?? SlateDark);
        if (bold) span.Bold();
    }
}
