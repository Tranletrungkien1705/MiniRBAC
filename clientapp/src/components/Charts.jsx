import React from 'react';

export function HorizontalRoleBarChart({ items = [], title = 'Phân bố Quyền & Nhân sự theo Vai trò' }) {
  const maxVal = Math.max(1, ...items.map((x) => Math.max(x.grants || 0, x.users || 0)));
  const rowH = 30;
  const padTop = 10;
  const labelW = 140;
  const barMaxW = 300;
  const svgH = Math.max(100, padTop + items.length * rowH + 10);

  return (
    <div>
      {title && <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>{title}</div>}
      <svg viewBox={`0 0 540 ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {items.map((r, idx) => {
          const y = padTop + idx * rowH;
          const grantW = Math.max(4, ((r.grants || 0) / maxVal) * barMaxW);
          const userW = Math.max(2, ((r.users || 0) / maxVal) * barMaxW);
          return (
            <g key={r.code}>
              <text x={4} y={y + 13} fontSize="11" fontWeight="700" fill="#0f172a">
                {r.code}
              </text>
              <rect x={labelW} y={y + 2} width={barMaxW} height={10} rx="4" fill="#f1f5f9" />
              <rect x={labelW} y={y + 2} width={grantW} height={10} rx="4" fill="#0f766e" />
              <rect x={labelW} y={y + 14} width={userW} height={7} rx="3" fill="#2563eb" />
              <text x={labelW + barMaxW + 8} y={y + 12} fontSize="10.5" fill="#475569">
                {r.grants || 0} quyền · {r.users || 0} user
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: 'flex', gap: 16, fontSize: 11.5, color: '#475569', marginTop: 4 }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#0f766e', borderRadius: 2, marginRight: 5 }} />Số quyền Grant</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#2563eb', borderRadius: 2, marginRight: 5 }} />Số nhân sự đang giữ</span>
      </div>
    </div>
  );
}

export function HorizontalModuleChart({ items = [] }) {
  const maxVal = Math.max(1, ...items.map((x) => x.count || 0));
  const rowH = 26;
  const svgH = Math.max(80, 10 + items.length * rowH);
  return (
    <svg viewBox={`0 0 460 ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {items.map((m, idx) => {
        const y = 8 + idx * rowH;
        const w = Math.max(6, ((m.count || 0) / maxVal) * 260);
        return (
          <g key={m.module}>
            <text x={4} y={y + 14} fontSize="11.5" fontWeight="600" fill="#1e293b">
              {m.module}
            </text>
            <rect x={115} y={y + 4} width={260} height={12} rx="4" fill="#f1f5f9" />
            <rect x={115} y={y + 4} width={w} height={12} rx="4" fill="#0ea5e9" />
            <text x={384} y={y + 14} fontSize="11" fontWeight="700" fill="#334155">
              {m.count} quyền
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function GaugeRing({ label, pct = 0, color = '#0f766e' }) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 8 }}>
      <svg width="110" height="110" viewBox="0 0 110 110">
        <circle cx="55" cy="55" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
        <circle
          cx="55"
          cy="55"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 55 55)"
        />
        <text x="55" y="60" textAnchor="middle" fontSize="18" fontWeight="800" fill="#0f172a">
          {clamped.toFixed(1)}%
        </text>
      </svg>
      <div style={{ fontSize: 12, fontWeight: 700, color: '#334155', textAlign: 'center' }}>{label}</div>
    </div>
  );
}
