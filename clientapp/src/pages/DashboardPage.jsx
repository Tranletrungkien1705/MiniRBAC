// Overview of who holds which right: a museum wall of locks (scene/keyring.js), one lock per role, then what waits for a decision.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { VinaWorkflowMap } from '../vinacore-ui';
import { VinaScene } from '../scene/VinaScene.jsx';
import { translateAuditAction } from '../utils/rbacLabels';

const num = (n) => Number(n || 0).toLocaleString('vi-VN');
const when = (d) => new Date(d).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** One block loads by itself: undefined = loading, null = failed. */
function useBlock(url) {
  const [data, setData] = useState();
  const load = useCallback(() => apiFetch(url).then(setData).catch(() => setData((old) => old ?? null)), [url]);
  useEffect(() => { load(); }, [load]);
  return [data, load];
}
const Wait = () => <div className="kr-wait" role="status" aria-label="Đang tải" />;
const Fail = ({ again }) => <p className="kr-fail" role="alert">Không tải được. <button type="button" onClick={again}>Thử lại</button></p>;

export function DashboardPage() {
  const navigate = useNavigate();
  const [d, loadDash] = useBlock('/api/dashboard');
  const [reviews, loadReviews] = useBlock('/api/v1/reviews/campaigns');
  const [asks, loadAsks] = useBlock('/api/v1/access-requests?page=1&pageSize=50');
  const [glass, loadGlass] = useBlock('/api/v1/break-glass?page=1&pageSize=50');

  const locks = useMemo(() => {
    const all = (d?.roleCoverage || []).map((r) => ({ code: r.code, label: r.name, value: r.grants, people: r.users })).sort((a, b) => b.people - a.people || b.value - a.value);
    return all.slice(0, 8);
  }, [d]);
  const items = useMemo(() => locks.map((r) => ({ label: r.label, note: `${num(r.value)} quyền, ${num(r.people)} người giữ` })), [locks]);

  const camps = reviews?.items || [];
  const open = camps.filter((c) => !c.completedAtUtc);
  const pending = open.reduce((s, c) => s + c.pendingItems, 0);
  const due = open.filter((c) => c.pendingItems && c.dueDateUtc).sort((a, b) => a.dueDateUtc.localeCompare(b.dueDateUtc))[0];
  const late = due && new Date(due.dueDateUtc) < new Date();

  const wait = (asks?.items || []).filter((r) => ['Requested', 'ManagerApproved', 'SecurityApproved'].includes(r.status));
  const NEXT = { Requested: 'chờ quản lý duyệt', ManagerApproved: 'chờ duyệt bảo mật', SecurityApproved: 'chờ cấp quyền' };
  const urgent = (glass?.items || []).filter((g) => ['REQUESTED', 'PENDING_L2', 'ACTIVE_EMERGENCY', 'POST_REVIEW_PENDING'].includes(g.status));
  const GLASS = { REQUESTED: 'chờ duyệt lần một', PENDING_L2: 'chờ người duyệt thứ hai', ACTIVE_EMERGENCY: 'đang mở', POST_REVIEW_PENDING: 'chờ hậu kiểm' };
  const todo = [
    ...urgent.map((g) => ({ id: `g${g.id}`, to: `/break-glass/${g.id}`, who: g.userKey, what: g.roleCode, state: `Khẩn cấp, ${GLASS[g.status]}`, hot: true })),
    ...wait.map((r) => ({ id: `r${r.id}`, to: `/access-requests/${r.id}`, who: r.targetUserKey, what: r.roleCode, state: `${r.durationHours} giờ, ${NEXT[r.status]}` }))
  ].slice(0, 6);
  const todoFail = asks === null || glass === null;

  const v = (x) => (x === undefined || x === null ? undefined : x);
  const steps = [
    { id: 'b1', stepNo: 1, phase: 'input', title: 'Tổ chức và phạm vi', role: 'Quản trị', count: v(d?.usersCount), countLabel: 'nhân sự', status: 'ok', to: '/masters/scopes' },
    { id: 'b2', stepNo: 2, phase: 'input', title: 'Vai trò và quyền', role: 'Bảo mật', count: v(d?.grantsCount), countLabel: 'quyền đã cấp', status: 'ok', to: '/matrix' },
    { id: 'b3', stepNo: 3, phase: 'process', title: 'Yêu cầu truy cập', role: 'Nhân viên', count: v(d?.pendingJitRequests), countLabel: 'chờ duyệt', status: d?.pendingJitRequests ? 'warn' : 'ok', to: '/access-requests' },
    { id: 'b4', stepNo: 4, phase: 'approve', title: 'Quyền tạm thời', role: 'Quản lý', count: v(d?.activeJitGrants), countLabel: 'đang mở', status: 'ok', to: '/masters/assignments' },
    { id: 'b5', stepNo: 5, phase: 'approve', title: 'Cấp quyền khẩn cấp', role: 'An toàn thông tin', count: glass ? urgent.length : undefined, countLabel: 'phiên chưa đóng', status: urgent.length ? 'warn' : 'ok', to: '/break-glass' },
    { id: 'b6', stepNo: 6, phase: 'finance', phaseLabel: '4. Kiểm soát', title: 'Xung đột quyền', role: 'Kiểm toán', count: v(d?.sodViolationsCount), countLabel: 'xung đột', status: d?.sodViolationsCount ? 'danger' : 'ok', to: '/sod-detector' },
    { id: 'b7', stepNo: 7, phase: 'done', title: 'Rà soát định kỳ', role: 'Kiểm toán', count: reviews ? pending : undefined, countLabel: 'quyền chờ rà soát', status: pending ? 'warn' : 'ok', to: '/recertification' }
  ];

  return (
    <div className="kr" data-dash="tap-chi">
      <section className="kr-cover">
        <div className="kr-scene">
          <VinaScene load={() => import('../scene/keyring.js')} data={locks} items={items} onPick={(i) => locks[i] && navigate(`/masters/roles/${encodeURIComponent(locks[i].code)}`)} label="Tường ổ khóa, mỗi ổ một vai trò" />
          {d && !locks.length && <p className="kr-none">Chưa có vai trò nào</p>}
        </div>
        <div className="kr-title">
          {reviews === undefined ? <Wait /> : reviews === null ? <><h1>Quyền cần rà soát</h1><Fail again={loadReviews} /></> : (
            <>
              <h1><strong>{num(pending)}</strong>quyền cần rà soát</h1>
              <p>{due ? <>Đợt <Link to={`/recertification/${due.id}`}>{due.name}</Link> {late ? <b className="kr-late">đã quá hạn từ {when(due.dueDateUtc).split(' ').pop()}</b> : `hạn ${new Date(due.dueDateUtc).toLocaleDateString('vi-VN')}`}.</> : open.length ? 'Các đợt đang mở đã rà soát xong.' : <>Không có đợt rà soát nào đang mở. <Link to="/recertification">Mở đợt mới</Link></>}</p>
            </>
          )}
        </div>
      </section>

      <section className="kr-todo">
        <h2>Đang chờ quyết định</h2>
        {asks === undefined || glass === undefined ? <Wait /> : todoFail ? <Fail again={() => { loadAsks(); loadGlass(); }} /> : todo.length === 0 ? <p className="kr-note">Không có yêu cầu nào đang chờ.</p> : (
          <ol>{todo.map((t) => <li key={t.id}><Link to={t.to} className={t.hot ? 'is-hot' : ''}><strong>{t.who}</strong><span>{t.what}</span><small>{t.state}</small></Link></li>)}</ol>
        )}
      </section>

      <aside className="kr-side">
        {d === undefined ? <Wait /> : d === null ? <Fail again={loadDash} /> : (
          <dl>
            <div><dt>xung đột quyền</dt><dd><Link to="/sod-detector" className={d.sodViolationsCount ? 'is-bad' : ''}>{num(d.sodViolationsCount)}</Link></dd></div>
            <div><dt>người giữ quá nhiều quyền</dt><dd><Link to="/reports">{num(d.overPrivilegedUsersCount)}</Link></dd></div>
            <div><dt>quyền tạm thời đang mở</dt><dd><Link to="/masters/assignments">{num(d.activeJitGrants)}</Link></dd></div>
          </dl>
        )}
      </aside>

      <section className="kr-rounds">
        <h2>Các đợt rà soát</h2>
        {reviews === undefined ? <Wait /> : reviews === null ? <Fail again={loadReviews} /> : camps.length === 0 ? <p className="kr-note">Chưa có đợt rà soát nào.</p> : (
          <>
            <ul>
              {camps.slice(0, 5).map((c) => (
                <li key={c.id}>
                  <Link to={`/recertification/${c.id}`}>{c.name}</Link>
                  <span className="kr-bar" role="img" aria-label={`Giữ ${c.certifiedCount}, thu hồi ${c.revokedCount}, chuyển cấp ${c.escalatedCount}, chưa xem ${c.pendingItems}`}>
                    {[['giu', c.certifiedCount], ['thu', c.revokedCount], ['cap', c.escalatedCount], ['cho', c.pendingItems]].map(([k, n]) => n > 0 && <i key={k} className={`k-${k}`} style={{ flexGrow: n }}>{num(n)}</i>)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="kr-keys"><span className="k-giu">Giữ quyền</span><span className="k-thu">Thu hồi</span><span className="k-cap">Chuyển cấp</span><span className="k-cho">Chưa xem</span></p>
          </>
        )}
      </section>

      <section className="kr-log">
        <h2>Vừa xảy ra</h2>
        {d === undefined ? <Wait /> : d === null ? <Fail again={loadDash} /> : (d.recentAudits || []).length === 0 ? <p className="kr-note">Nhật ký chưa có dòng nào.</p> : (
          <ul>{d.recentAudits.slice(0, 7).map((a) => <li key={a.id}><time>{when(a.createdAt)}</time><span><strong>{translateAuditAction(a.action)}</strong> {a.target}</span>{a.allowed === false && a.action === 'CHECK' && <em>Từ chối</em>}</li>)}</ul>
        )}
        <Link className="kr-more" to="/audit-logs">Toàn bộ nhật ký</Link>
      </section>

      <div className="kr-flow"><VinaWorkflowMap title="Quy trình phân quyền" steps={steps} activeStepId={pending ? 'b7' : 'b3'} onSelectStep={(s) => s?.to && navigate(s.to)} defaultCollapsed /></div>
    </div>
  );
}
