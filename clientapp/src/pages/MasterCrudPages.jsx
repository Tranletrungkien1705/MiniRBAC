import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx, slugifyFileName } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';

const MASTER_CONFIGS = {
  roles: {
    title: 'Master Vai trò & Phân cấp Kế thừa (Roles & Hierarchy)',
    listUrl: '/api/v1/roles',
    createUrl: '/api/v1/roles',
    updateUrl: (row) => `/api/v1/roles/${encodeURIComponent(row.code)}`,
    deleteUrl: (row) => `/api/v1/roles/${encodeURIComponent(row.code)}`,
    idField: 'code',
    searchPlaceholder: 'Tìm mã vai trò, tên, mô tả...',
    columns: [
      { key: 'code', label: 'Mã vai trò', mono: true, bold: true },
      { key: 'name', label: 'Tên mô tả' },
      { key: 'roleType', label: 'Loại', badge: true },
      { key: 'parentRoleCode', label: 'Vai trò cha', mono: true },
      { key: 'riskLevel', label: 'Mức rủi ro', riskBadge: true },
      { key: 'maxApprovalAmountVnd', label: 'Hạn mức duyệt (VNĐ)', money: true },
      { key: 'maxJitHours', label: 'JIT tối đa (h)' },
      { key: 'permissions', label: 'Số quyền' },
      { key: 'users', label: 'Nhân sự' },
      { key: 'ownerUserKey', label: 'Chủ sở hữu' }
    ],
    fields: [
      { key: 'code', label: 'Mã vai trò (Code)', required: true, lockOnEdit: true },
      { key: 'name', label: 'Tên vai trò', required: true },
      { key: 'roleType', label: 'Loại vai trò', type: 'select', options: ['BUSINESS', 'SYSTEM', 'EMERGENCY_JIT'], defaultValue: 'BUSINESS' },
      { key: 'parentRoleCode', label: 'Vai trò cha (Kế thừa)' },
      { key: 'riskLevel', label: 'Mức rủi ro', type: 'select', options: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], defaultValue: 'MEDIUM' },
      { key: 'maxApprovalAmountVnd', label: 'Hạn mức duyệt (VNĐ)', type: 'number' },
      { key: 'maxJitHours', label: 'Thời hạn JIT tối đa (giờ)', type: 'number', defaultValue: 72 },
      { key: 'ownerUserKey', label: 'Chủ sở hữu vai trò (Email)' },
      { key: 'description', label: 'Mô tả nghiệp vụ', full: true },
      { key: 'allowBreakGlass', label: 'Cho phép Break-Glass khẩn cấp', type: 'checkbox', defaultValue: false },
      { key: 'isActive', label: 'Đang kích hoạt', type: 'checkbox', defaultValue: true }
    ]
  },
  permissions: {
    title: 'Master Quyền Chức năng & Phân loại PII (Permissions)',
    listUrl: '/api/v1/permissions',
    createUrl: '/api/v1/permissions',
    updateUrl: (row) => `/api/v1/permissions/${encodeURIComponent(row.code)}`,
    deleteUrl: (row) => `/api/v1/permissions/${encodeURIComponent(row.code)}`,
    idField: 'code',
    searchPlaceholder: 'Tìm mã quyền, tên, phân hệ...',
    columns: [
      { key: 'code', label: 'Mã quyền', mono: true, bold: true },
      { key: 'name', label: 'Mô tả nghiệp vụ' },
      { key: 'module', label: 'Phân hệ', badge: true },
      { key: 'actionVerb', label: 'Hành động' },
      { key: 'dataClassification', label: 'Phân loại dữ liệu', riskBadge: true },
      { key: 'riskScore', label: 'Điểm rủi ro' },
      { key: 'requiresScope', label: 'Bắt buộc Scope', bool: true },
      { key: 'rolesCount', label: 'Số vai trò' }
    ],
    fields: [
      { key: 'code', label: 'Mã quyền (Code)', required: true, lockOnEdit: true },
      { key: 'name', label: 'Tên quyền', required: true },
      { key: 'module', label: 'Phân hệ (Module)', defaultValue: 'General' },
      { key: 'appCode', label: 'Mã ứng dụng', defaultValue: 'VINACORE-ERP' },
      { key: 'resourceType', label: 'Loại tài nguyên', defaultValue: 'GENERAL' },
      { key: 'actionVerb', label: 'Hành động', type: 'select', options: ['VIEW', 'CREATE', 'UPDATE', 'APPROVE', 'SIGN', 'EXPORT', 'DELETE'], defaultValue: 'VIEW' },
      { key: 'dataClassification', label: 'Phân loại dữ liệu (PDPL 2026)', type: 'select', options: ['PUBLIC', 'INTERNAL', 'BASIC_PII', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL'], defaultValue: 'INTERNAL' },
      { key: 'riskScore', label: 'Điểm rủi ro (1-100)', type: 'number', defaultValue: 20 },
      { key: 'requiresScope', label: 'Yêu cầu giới hạn phạm vi đơn vị', type: 'checkbox', defaultValue: false },
      { key: 'isActive', label: 'Đang kích hoạt', type: 'checkbox', defaultValue: true }
    ]
  },
  scopes: {
    title: 'Master Phạm vi Đơn vị & Kho (Resource Scopes)',
    listUrl: '/api/v1/scopes',
    createUrl: '/api/v1/scopes',
    updateUrl: (row) => `/api/v1/scopes/${encodeURIComponent(row.unitCode)}`,
    deleteUrl: (row) => `/api/v1/scopes/${encodeURIComponent(row.unitCode)}`,
    idField: 'unitCode',
    searchPlaceholder: 'Tìm mã đơn vị, tên chi nhánh/kho...',
    columns: [
      { key: 'unitCode', label: 'Mã đơn vị', mono: true, bold: true },
      { key: 'unitName', label: 'Tên đơn vị / Kho' },
      { key: 'unitType', label: 'Cấp đơn vị', badge: true },
      { key: 'parentUnitCode', label: 'Đơn vị cha', mono: true },
      { key: 'materializedPath', label: 'Đường dẫn cây', mono: true },
      { key: 'costCenterCode', label: 'Cost Center' },
      { key: 'managerUserKey', label: 'Quản lý trực tiếp' },
      { key: 'isActive', label: 'Hiệu lực', bool: true }
    ],
    fields: [
      { key: 'unitCode', label: 'Mã đơn vị', required: true, lockOnEdit: true },
      { key: 'unitName', label: 'Tên đơn vị', required: true },
      { key: 'unitType', label: 'Loại đơn vị', type: 'select', options: ['COMPANY', 'REGION', 'BRANCH', 'WAREHOUSE', 'DEPARTMENT'], defaultValue: 'BRANCH' },
      { key: 'parentUnitCode', label: 'Mã đơn vị cha' },
      { key: 'costCenterCode', label: 'Mã trung tâm chi phí' },
      { key: 'managerUserKey', label: 'Quản lý trực tiếp (Email)' },
      { key: 'isActive', label: 'Đang hoạt động', type: 'checkbox', defaultValue: true }
    ]
  },
  users: {
    title: 'Master Danh bạ Định danh Nhân sự (Identity Directory)',
    listUrl: '/api/v1/users-directory',
    createUrl: '/api/v1/users-directory',
    updateUrl: (row) => `/api/v1/users-directory/${encodeURIComponent(row.userKey)}`,
    deleteUrl: (row) => `/api/v1/users-directory/${encodeURIComponent(row.userKey)}`,
    idField: 'userKey',
    searchPlaceholder: 'Tìm email, mã NV, họ tên...',
    columns: [
      { key: 'employeeCode', label: 'Mã NV', mono: true },
      { key: 'userKey', label: 'Định danh (UserKey)', mono: true, bold: true },
      { key: 'fullName', label: 'Họ và tên' },
      { key: 'jobTitle', label: 'Chức danh' },
      { key: 'departmentUnitCode', label: 'Đơn vị', badge: true },
      { key: 'employmentType', label: 'Loại hình' },
      { key: 'mfaEnabled', label: 'MFA', bool: true },
      { key: 'status', label: 'Trạng thái', riskBadge: true },
      { key: 'roles', label: 'Vai trò đang giữ', arrayBadge: true }
    ],
    fields: [
      { key: 'userKey', label: 'UserKey (Email / Sub)', required: true, lockOnEdit: true },
      { key: 'employeeCode', label: 'Mã nhân viên' },
      { key: 'fullName', label: 'Họ và tên', required: true },
      { key: 'jobTitle', label: 'Chức danh' },
      { key: 'departmentUnitCode', label: 'Mã đơn vị công tác' },
      { key: 'managerUserKey', label: 'Quản lý trực tiếp' },
      { key: 'employmentType', label: 'Loại nhân sự', type: 'select', options: ['FULLTIME', 'CONTRACTOR', 'DEALER', 'SERVICE_ACCT'], defaultValue: 'FULLTIME' },
      { key: 'clearanceLevel', label: 'Mức bảo mật (1-4)', type: 'number', defaultValue: 2 },
      { key: 'status', label: 'Trạng thái (OFFBOARDED tự thu hồi quyền)', type: 'select', options: ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'OFFBOARDED'], defaultValue: 'ACTIVE' },
      { key: 'mfaEnabled', label: 'Đã bật MFA', type: 'checkbox', defaultValue: true }
    ]
  },
  assignments: {
    title: 'Master Gán Vai trò Theo Phạm vi & JIT (Role Assignments)',
    listUrl: '/api/v1/assignments',
    createUrl: (row) => `/api/users/${encodeURIComponent(row.userKey)}/assign`,
    updateUrl: (row) => `/api/users/${encodeURIComponent(row.userKey)}/assign`,
    deleteUrl: (row) => `/api/users/${encodeURIComponent(row.userKey)}/unassign`,
    deleteBody: (row) => ({ roleCode: row.roleCode }),
    idField: 'id',
    searchPlaceholder: 'Tìm userKey, vai trò, đơn vị...',
    columns: [
      { key: 'userKey', label: 'Người dùng', mono: true, bold: true },
      { key: 'roleCode', label: 'Vai trò', badge: true },
      { key: 'scopeUnitCode', label: 'Phạm vi đơn vị', mono: true },
      { key: 'assignmentSource', label: 'Nguồn cấp' },
      { key: 'validToUtc', label: 'Hết hạn JIT', date: true },
      { key: 'status', label: 'Trạng thái', riskBadge: true },
      { key: 'grantedBy', label: 'Người cấp' }
    ],
    fields: [
      { key: 'userKey', label: 'Người dùng (UserKey)', required: true, lockOnEdit: true },
      { key: 'roleCode', label: 'Mã vai trò', required: true, lockOnEdit: true },
      { key: 'scopeUnitCode', label: 'Phạm vi đơn vị (để trống = toàn Org)' },
      { key: 'durationHours', label: 'Thời hạn JIT (giờ, để trống = vĩnh viễn)', type: 'number' },
      { key: 'reason', label: 'Lý do gán quyền', full: true }
    ]
  },
  sodRules: {
    title: 'Danh mục Quy tắc Xung đột Quyền (Kiểm soát Chéo)',
    listUrl: '/api/v1/sod-rules',
    createUrl: '/api/v1/sod-rules',
    updateUrl: (row) => `/api/v1/sod-rules/${encodeURIComponent(row.ruleCode)}`,
    deleteUrl: (row) => `/api/v1/sod-rules/${encodeURIComponent(row.ruleCode)}`,
    idField: 'ruleCode',
    searchPlaceholder: 'Tìm mã quy tắc, tên, cặp quyền...',
    columns: [
      { key: 'ruleCode', label: 'Mã quy tắc', mono: true, bold: true },
      { key: 'ruleName', label: 'Tên quy tắc' },
      { key: 'conflictType', label: 'Loại', badge: true },
      { key: 'leftCode', label: 'Quyền 1', mono: true },
      { key: 'rightCode', label: 'Quyền 2', mono: true },
      { key: 'severity', label: 'Mức độ', riskBadge: true },
      { key: 'enforcementMode', label: 'Chế độ kiểm soát', badge: true },
      { key: 'complianceRef', label: 'Tham chiếu' }
    ],
    fields: [
      { key: 'ruleCode', label: 'Mã quy tắc', required: true, lockOnEdit: true },
      { key: 'ruleName', label: 'Tên quy tắc xung đột', required: true },
      { key: 'conflictType', label: 'Kiểu xung đột', type: 'select', options: ['PERM_PAIR', 'ROLE_PAIR'], defaultValue: 'PERM_PAIR' },
      { key: 'leftCode', label: 'Mã quyền / vai trò 1', required: true },
      { key: 'rightCode', label: 'Mã quyền / vai trò 2', required: true },
      { key: 'severity', label: 'Mức độ nghiêm trọng', type: 'select', options: ['CRITICAL', 'HIGH', 'MEDIUM'], defaultValue: 'CRITICAL' },
      { key: 'enforcementMode', label: 'Chế độ kiểm soát', type: 'select', options: ['HARD_BLOCK', 'REQUIRE_MITIGATION', 'WARN_ONLY'], defaultValue: 'HARD_BLOCK' },
      { key: 'complianceRef', label: 'Chuẩn tham chiếu', defaultValue: 'VAS / ISO27001' },
      { key: 'mitigationNote', label: 'Biện pháp kiểm soát bù đắp', full: true },
      { key: 'isActive', label: 'Đang kích hoạt', type: 'checkbox', defaultValue: true }
    ]
  },
  abacPolicies: {
    title: 'Master Kho Chính sách ABAC (Attribute-Based Policies)',
    listUrl: '/api/v1/abac-policies',
    createUrl: '/api/v1/abac-policies',
    updateUrl: (row) => `/api/v1/abac-policies/${encodeURIComponent(row.policyCode)}`,
    deleteUrl: (row) => `/api/v1/abac-policies/${encodeURIComponent(row.policyCode)}`,
    idField: 'policyCode',
    searchPlaceholder: 'Tìm mã chính sách, pattern quyền...',
    columns: [
      { key: 'policyCode', label: 'Mã chính sách', mono: true, bold: true },
      { key: 'policyName', label: 'Tên chính sách' },
      { key: 'targetPermissionPattern', label: 'Pattern quyền', mono: true },
      { key: 'effect', label: 'Hiệu lực', riskBadge: true },
      { key: 'priority', label: 'Ưu tiên' },
      { key: 'maxAmountVnd', label: 'Hạn mức tiền', money: true },
      { key: 'requireMfa', label: 'Bắt MFA', bool: true },
      { key: 'denySelfApproval', label: 'Chống tự duyệt', bool: true },
      { key: 'isActive', label: 'Kích hoạt', bool: true }
    ],
    fields: [
      { key: 'policyCode', label: 'Mã chính sách', required: true, lockOnEdit: true },
      { key: 'policyName', label: 'Tên chính sách', required: true },
      { key: 'targetPermissionPattern', label: 'Pattern quyền (vd FINANCE.*)', required: true, defaultValue: '*' },
      { key: 'effect', label: 'Hiệu lực', type: 'select', options: ['ALLOW', 'DENY'], defaultValue: 'ALLOW' },
      { key: 'priority', label: 'Độ ưu tiên (nhỏ trước)', type: 'number', defaultValue: 100 },
      { key: 'maxAmountVnd', label: 'Ngưỡng tiền tối đa (VNĐ)', type: 'number' },
      { key: 'allowedStartHourVn', label: 'Giờ bắt đầu (VN)', type: 'number' },
      { key: 'allowedEndHourVn', label: 'Giờ kết thúc (VN)', type: 'number' },
      { key: 'allowedIpPrefix', label: 'Dải IP cho phép (prefix)' },
      { key: 'restrictedEmploymentTypes', label: 'Loại nhân sự bị hạn chế (DEALER,CONTRACTOR)' },
      { key: 'requireMfa', label: 'Bắt buộc MFA', type: 'checkbox', defaultValue: false },
      { key: 'denySelfApproval', label: 'Chống tự phê duyệt', type: 'checkbox', defaultValue: false },
      { key: 'isActive', label: 'Đang kích hoạt', type: 'checkbox', defaultValue: true }
    ]
  },
  orgs: {
    title: 'Master Tổ chức & Thuê bao Đa Tenant (Organizations)',
    listUrl: '/api/v1/orgs',
    createUrl: '/api/v1/orgs',
    updateUrl: (row) => `/api/v1/orgs/${row.id}`,
    deleteUrl: (row) => `/api/v1/orgs/${row.id}`,
    idField: 'id',
    searchPlaceholder: 'Tìm tên tổ chức, mã Org, MST...',
    columns: [
      { key: 'orgCode', label: 'Mã Org', mono: true, bold: true },
      { key: 'name', label: 'Tên tổ chức' },
      { key: 'apiKeyMasked', label: 'API Key (Masked)', mono: true },
      { key: 'taxCode', label: 'MST' },
      { key: 'planTier', label: 'Gói cước', badge: true },
      { key: 'maxSeats', label: 'Số Seat' },
      { key: 'dpoEmail', label: 'Email DPO' },
      { key: 'complianceProfile', label: 'Chuẩn tuân thủ' },
      { key: 'status', label: 'Trạng thái', riskBadge: true }
    ],
    fields: [
      { key: 'orgCode', label: 'Mã Tổ chức (OrgCode)', required: true },
      { key: 'name', label: 'Tên Tổ chức', required: true },
      { key: 'taxCode', label: 'Mã số thuế' },
      { key: 'planTier', label: 'Gói dịch vụ', type: 'select', options: ['STARTER', 'GROWTH', 'ENTERPRISE'], defaultValue: 'ENTERPRISE' },
      { key: 'maxSeats', label: 'Giới hạn người dùng (Seats)', type: 'number', defaultValue: 100 },
      { key: 'monthlyApiQuota', label: 'Hạn mức API / tháng', type: 'number', defaultValue: 2000000 },
      { key: 'monthlyBaseFeeVnd', label: 'Phí nền / tháng (VNĐ)', type: 'number', defaultValue: 4500000 },
      { key: 'dpoName', label: 'Họ tên DPO' },
      { key: 'dpoEmail', label: 'Email DPO' },
      { key: 'complianceProfile', label: 'Hồ sơ tuân thủ', type: 'select', options: ['VN_PDPL_2026', 'ISO27001'], defaultValue: 'VN_PDPL_2026' },
      { key: 'status', label: 'Trạng thái', type: 'select', options: ['ACTIVE', 'TRIAL', 'SUSPENDED'], defaultValue: 'ACTIVE' }
    ]
  }
};

const VI_ENUM_LABELS = {
  PERM_PAIR: 'Cặp quyền xung đột',
  ROLE_PAIR: 'Cặp vai trò xung đột',
  HARD_BLOCK: 'Chặn cứng',
  REQUIRE_MITIGATION: 'Bắt buộc giải trình',
  WARN_ONLY: 'Chỉ cảnh báo',
  CRITICAL: 'Nghiêm trọng',
  HIGH: 'Cao',
  MEDIUM: 'Trung bình',
  LOW: 'Thấp',
  ALLOW: 'Cho phép',
  DENY: 'Từ chối',
  ACTIVE: 'Đang hoạt động',
  TRIAL: 'Dùng thử',
  SUSPENDED: 'Tạm ngưng',
  OFFBOARDED: 'Đã nghỉ việc',
  ON_LEAVE: 'Đang nghỉ phép',
  REVOKED: 'Đã thu hồi',
  EXPIRED: 'Hết hạn',
  SENSITIVE_PII: 'Dữ liệu cá nhân nhạy cảm',
  BASIC_PII: 'Dữ liệu cá nhân cơ bản',
  FINANCIAL_CRITICAL: 'Trọng yếu tài chính',
};

function viEnum(val) {
  if (val === null || val === undefined || val === '') return '—';
  const k = String(val).trim();
  return VI_ENUM_LABELS[k.toUpperCase()] || k;
}

function isIn(val, list) {
  return list.includes(val);
}

function formatCellValue(col, row) {
  const v = row[col.key];
  if (col.bool) return v ? <span className="badge badge-green">Có</span> : <span className="badge badge-slate">Không</span>;
  if (col.arrayBadge) {
    const arr = Array.isArray(v) ? v : [];
    return arr.length === 0 ? '—' : arr.map((x) => <span key={x} className="badge badge-blue" style={{ marginRight: 3 }}>{x}</span>);
  }
  if (col.money) return v != null ? `${Number(v).toLocaleString('vi-VN')} ₫` : '—';
  if (col.date) return v ? new Date(v).toLocaleString('vi-VN') : 'Vĩnh viễn';
  if (col.riskBadge) {
    const s = String(v || '').toUpperCase();
    const cls = isIn(s, ['CRITICAL', 'DENY', 'OFFBOARDED', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL'])
      ? 'badge-red'
      : isIn(s, ['HIGH', 'BASIC_PII', 'TRIAL', 'ON_LEAVE'])
        ? 'badge-amber'
        : isIn(s, ['ACTIVE', 'ALLOW', 'LOW'])
          ? 'badge-green'
          : 'badge-blue';
    return <span className={`badge ${cls}`}>{viEnum(v)}</span>;
  }
  if (col.badge) return <span className="badge badge-blue">{viEnum(v)}</span>;
  return v !== null && v !== undefined && v !== '' ? String(v) : '—';
}

function formatExportValue(col, row) {
  const v = row[col.key];
  if (col.bool) return v ? 'Có' : 'Không';
  if (col.arrayBadge) return Array.isArray(v) && v.length > 0 ? v.join(', ') : '—';
  if (col.money) return v != null ? `${Number(v).toLocaleString('vi-VN')} ₫` : '—';
  if (col.date) return v ? new Date(v).toLocaleString('vi-VN') : 'Vĩnh viễn';
  if (col.riskBadge || col.badge) return viEnum(v);
  return v !== null && v !== undefined && v !== '' ? String(v) : '—';
}

export function MasterCrudPage({ type, onNotify, onOrgsChanged }) {
  const navigate = useNavigate();
  const cfg = MASTER_CONFIGS[type];
  const hasFullDetailPage = type === 'roles' || type === 'users';
  const getDetailUrl = (row) => {
    if (type === 'roles') return `/masters/roles/${encodeURIComponent(row.code)}`;
    if (type === 'users') return `/masters/users/${encodeURIComponent(row.userKey)}`;
    return null;
  };
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 15, totalPages: 1 });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [editingRow, setEditingRow] = useState(null);
  const [formState, setFormState] = useState({});
  const [modalOpen, setModalOpen] = useState(false);

  const load = async () => {
    try {
      const qs = new URLSearchParams({ q, page: String(page), pageSize: String(pageSize) });
      const res = await apiFetch(`${cfg.listUrl}?${qs}`);
      setData(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => {
    setQ('');
    setPage(1);
  }, [type]);

  useEffect(() => {
    load();
  }, [type, q, page, pageSize]);

  useVinaPageExport({
    title: cfg.title,
    onExportExcel: () => exportTableXlsx(
      cfg.title,
      `Master_${type}`,
      cfg.columns.map((c) => c.label),
      (data.items || []).map((row) => cfg.columns.map((c) => formatExportValue(c, row))),
      slugifyFileName(cfg.title),
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} bản ghi`
    ),
    onExportPdf: () => exportTablePdf(
      cfg.title.toUpperCase(),
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} bản ghi`,
      cfg.columns.map((c) => c.label),
      (data.items || []).map((row) => cfg.columns.map((c) => formatExportValue(c, row))),
      cfg.columns.length >= 6,
      slugifyFileName(cfg.title)
    )
  }, [type, cfg, data]);

  const openCreate = () => {
    const init = {};
    for (const f of cfg.fields) init[f.key] = f.defaultValue ?? (f.type === 'checkbox' ? false : '');
    setEditingRow(null);
    setFormState(init);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    const init = {};
    for (const f of cfg.fields) {
      const val = row[f.key];
      init[f.key] = val !== undefined && val !== null ? val : (f.type === 'checkbox' ? false : '');
    }
    setEditingRow(row);
    setFormState(init);
    setModalOpen(true);
  };

  const saveForm = async (e) => {
    e.preventDefault();
    const payload = { ...formState };
    for (const f of cfg.fields) {
      if (f.type === 'number') {
        payload[f.key] = payload[f.key] === '' || payload[f.key] === null ? null : Number(payload[f.key]);
      }
    }
    try {
      const isCreate = !editingRow;
      const url = isCreate
        ? (typeof cfg.createUrl === 'function' ? cfg.createUrl(payload) : cfg.createUrl)
        : cfg.updateUrl(editingRow);
      const method = isCreate || typeof cfg.createUrl === 'function' ? 'POST' : 'PUT';
      const res = await apiFetch(url, { method, body: JSON.stringify(payload) });
      if (res?.issuedApiKeyOnce) {
        onNotify?.(`Đã tạo Org! API Key (chỉ hiển thị 1 lần): ${res.issuedApiKeyOnce}`);
      } else if (res?.sodConflicts?.length > 0) {
        onNotify?.(`Đã lưu, phát hiện ${res.sodConflicts.length} cảnh báo SoD!`);
      } else {
        onNotify?.(isCreate ? 'Đã thêm mới thành công' : 'Đã cập nhật thành công');
      }
      setModalOpen(false);
      await load();
      if (type === 'orgs') onOrgsChanged?.();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const deleteRow = async (row) => {
    const label = row[cfg.idField];
    if (!window.confirm(`Xác nhận xóa bản ghi '${label}'?`)) return;
    try {
      const url = cfg.deleteUrl(row);
      const hasBody = typeof cfg.deleteBody === 'function';
      await apiFetch(url, {
        method: hasBody ? 'POST' : 'DELETE',
        body: hasBody ? JSON.stringify(cfg.deleteBody(row)) : undefined
      });
      onNotify?.(`Đã xóa ${label}`);
      await load();
      if (type === 'orgs') onOrgsChanged?.();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const rotateOrgKey = async (row) => {
    if (!window.confirm(`Xoay vòng API Key cho '${row.name}'?`)) return;
    try {
      const res = await apiFetch(`/api/v1/orgs/${row.id}/rotate-key`, { method: 'POST' });
      onNotify?.(`API Key mới (hiển thị 1 lần): ${res.rotatedApiKeyOnce}`);
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">{cfg.title}</h2>
      </div>

      <DataToolbar
        searchValue={q}
        onSearchChange={(val) => { setQ(val); setPage(1); }}
        searchPlaceholder={cfg.searchPlaceholder}
        page={data.page}
        totalPages={data.totalPages}
        total={data.total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
        onCreate={openCreate}
        onNotify={onNotify}
      />

      <div className="table-wrap" data-no-row-detail={hasFullDetailPage ? 'true' : undefined}>
        <table>
          <thead>
            <tr>
              {cfg.columns.map((c) => <th key={c.key}>{c.label}</th>)}
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {(data.items || []).map((row, idx) => {
              const detailUrl = getDetailUrl(row);
              return (
                <tr
                  key={row[cfg.idField] ?? idx}
                  onClick={detailUrl ? () => navigate(detailUrl) : undefined}
                  style={detailUrl ? { cursor: 'pointer' } : undefined}
                >
                  {cfg.columns.map((c) => (
                    <td key={c.key} className={c.mono ? 'mono' : ''} style={c.bold ? { fontWeight: 700 } : undefined}>
                      {formatCellValue(c, row)}
                    </td>
                  ))}
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {detailUrl && (
                        <button type="button" className="btn btn-sm btn-outline-teal" onClick={() => navigate(detailUrl)}>
                          Chi tiết 360°
                        </button>
                      )}
                      <button type="button" className="btn btn-sm" onClick={() => openEdit(row)}>Sửa</button>
                      {type === 'orgs' && (
                        <button type="button" className="btn btn-sm btn-outline-teal" onClick={() => rotateOrgKey(row)}>Xoay Key</button>
                      )}
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => deleteRow(row)}>Xóa</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {(data.items || []).length === 0 && (
              <tr><td colSpan={cfg.columns.length + 1} style={{ textAlign: 'center', color: '#64748b' }}>Không có dữ liệu phù hợp.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setModalOpen(false)}
          label={editingRow ? 'Chỉnh sửa bản ghi' : 'Thêm mới bản ghi'}
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>{editingRow ? 'Chỉnh sửa bản ghi' : 'Thêm mới bản ghi'}</h3>
            <form onSubmit={saveForm} className="form-grid">
              {cfg.fields.map((f) => {
                const locked = Boolean(editingRow && f.lockOnEdit);
                return (
                  <div className={`form-field ${f.full ? 'full' : ''}`} key={f.key}>
                    {f.type === 'checkbox' ? (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(formState[f.key])}
                          onChange={(e) => setFormState({ ...formState, [f.key]: e.target.checked })}
                        />
                        {f.label}
                      </label>
                    ) : f.type === 'select' ? (
                      <>
                        <label>{f.label}</label>
                        <select
                          className="select"
                          disabled={locked}
                          value={formState[f.key] ?? f.options[0] ?? ''}
                          onChange={(e) => setFormState({ ...formState, [f.key]: e.target.value })}
                        >
                          {f.options.length === 0 && <option value="">— Không có lựa chọn —</option>}
                          {f.options.map((o) => <option key={o} value={o}>{viEnum(o)}</option>)}
                          {formState[f.key] && !f.options.includes(formState[f.key]) && (
                            <option value={formState[f.key]}>{viEnum(formState[f.key])}</option>
                          )}
                        </select>
                      </>
                    ) : (
                      <>
                        <label>{f.label}</label>
                        <input
                          type={f.type || 'text'}
                          className="input"
                          required={f.required}
                          disabled={locked}
                          value={formState[f.key] ?? ''}
                          onChange={(e) => setFormState({ ...formState, [f.key]: e.target.value })}
                        />
                      </>
                    )}
                  </div>
                );
              })}
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Lưu vào CSDL</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
