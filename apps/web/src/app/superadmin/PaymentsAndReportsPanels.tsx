'use client';

import React, { useMemo, useState } from 'react';
import {
  ALL_ACTIONS,
  ALL_MODULES,
  DEFAULT_ROLE_MODULES,
  ModuleId,
  ROLE_ACTION_PERMISSIONS,
  ROLE_LABELS,
  RoleId,
  canPerform,
} from '../../lib/rbac';

export type PaymentRecord = {
  id: string;
  userName: string;
  role: RoleId;
  category: 'Subscription' | 'Wallet Top-Up' | 'Hub Fee';
  planOrItem: string;
  amountInr: number;
  rail: 'UPI' | 'NetBanking' | 'Card';
  status: 'Completed' | 'Pending' | 'Failed';
  date: string;
};

export type SettlementItem = {
  id: string;
  hubName: string;
  district: string;
  cycle: string;
  amountInr: number;
  status: 'Approved' | 'Pending Review';
};

export type ScheduledReport = {
  id: string;
  name: string;
  format: 'CSV' | 'JSON';
  cadence: string;
  enabled: boolean;
};

export const INITIAL_PAYMENTS: PaymentRecord[] = [
  {
    id: 'PAY-2026-101',
    userName: 'Manjunath Gowda',
    role: 'trader',
    category: 'Subscription',
    planOrItem: 'Trader Desk Pro (Monthly)',
    amountInr: 999,
    rail: 'UPI',
    status: 'Completed',
    date: '2026-12-05',
  },
  {
    id: 'PAY-2026-102',
    userName: 'Shivamogga Hub Ops',
    role: 'marketplace_manager',
    category: 'Hub Fee',
    planOrItem: 'APMC Hub Verification Seat',
    amountInr: 2499,
    rail: 'NetBanking',
    status: 'Completed',
    date: '2026-12-04',
  },
  {
    id: 'PAY-2026-103',
    userName: 'Malnad Arecanut FPO',
    role: 'fpo',
    category: 'Subscription',
    planOrItem: 'FPO Cooperative Plan',
    amountInr: 499,
    rail: 'UPI',
    status: 'Pending',
    date: '2026-12-04',
  },
  {
    id: 'PAY-2026-104',
    userName: 'Ramesh Naik',
    role: 'farmer',
    category: 'Wallet Top-Up',
    planOrItem: 'Farmer Pro Wallet Credit',
    amountInr: 199,
    rail: 'UPI',
    status: 'Completed',
    date: '2026-12-03',
  },
  {
    id: 'PAY-2026-105',
    userName: 'Suresh Hegde',
    role: 'trader',
    category: 'Wallet Top-Up',
    planOrItem: 'Trader Alert Credits',
    amountInr: 499,
    rail: 'Card',
    status: 'Failed',
    date: '2026-12-02',
  },
];

export const INITIAL_SETTLEMENTS: SettlementItem[] = [
  {
    id: 'SET-01',
    hubName: 'APMC Thirthahalli',
    district: 'Shivamogga',
    cycle: 'Dec 2026 · Cycle 1',
    amountInr: 4500,
    status: 'Approved',
  },
  {
    id: 'SET-02',
    hubName: 'MAMCOS Shivamogga',
    district: 'Shivamogga',
    cycle: 'Dec 2026 · Cycle 1',
    amountInr: 6200,
    status: 'Pending Review',
  },
  {
    id: 'SET-03',
    hubName: 'Sagar FPO Collection Center',
    district: 'Shivamogga',
    cycle: 'Dec 2026 · Cycle 1',
    amountInr: 2800,
    status: 'Pending Review',
  },
];

const INITIAL_SCHEDULED_REPORTS: ScheduledReport[] = [
  { id: 'rep-1', name: 'Daily Verified Mandi Prices', format: 'CSV', cadence: 'Daily · 09:30 IST', enabled: true },
  { id: 'rep-2', name: 'Weekly RBAC Entitlement Audit', format: 'JSON', cadence: 'Mondays · 08:00 IST', enabled: true },
  { id: 'rep-3', name: 'Monthly Subscription & Wallet Ledger', format: 'CSV', cadence: '1st of Month · 07:00 IST', enabled: false },
];

type ThemeTokens = {
  surface: string;
  subtle: string;
  border: string;
  ink: string;
  muted: string;
  greenVibrant: string;
  mintSurface: string;
  darkPill: string;
  darkPillInk: string;
};

function formatInr(n: number) {
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return 'no_records\n';
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');
}

export function PaymentsModulePanel({
  submenu,
  activeRole,
  activeModules,
  users,
  payments,
  onAddPayment,
  settlements,
  onToggleSettlement,
  theme,
}: {
  submenu: string;
  activeRole: RoleId;
  activeModules: ModuleId[];
  users: { id: string; name: string; role: RoleId; plan: 'Free' | 'Pro'; status: string }[];
  payments: PaymentRecord[];
  onAddPayment: (record: PaymentRecord) => void;
  settlements: SettlementItem[];
  onToggleSettlement: (id: string) => void;
  theme: ThemeTokens;
}) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | PaymentRecord['category']>('All');
  const [newPayer, setNewPayer] = useState('');
  const [newCategory, setNewCategory] = useState<PaymentRecord['category']>('Subscription');
  const [newPlan, setNewPlan] = useState('Farmer Pro (₹199/mo)');
  const [newAmount, setNewAmount] = useState('199');
  const [newRail, setNewRail] = useState<PaymentRecord['rail']>('UPI');

  const filteredPayments = useMemo(
    () =>
      payments.filter((p) => categoryFilter === 'All' || p.category === categoryFilter),
    [payments, categoryFilter],
  );

  const completedTotal = payments
    .filter((p) => p.status === 'Completed')
    .reduce((sum, p) => sum + p.amountInr, 0);

  const pendingTotal = payments
    .filter((p) => p.status === 'Pending')
    .reduce((sum, p) => sum + p.amountInr, 0);

  const canCreate = canPerform(activeRole, activeModules, 'payments', 'create');
  const canApprove = canPerform(activeRole, activeModules, 'payments', 'approve');

  const handleRecordPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate || !newPayer.trim()) return;
    const amt = Number(newAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    onAddPayment({
      id: `PAY-2026-${Math.floor(200 + Math.random() * 799)}`,
      userName: newPayer.trim(),
      role: 'farmer',
      category: newCategory,
      planOrItem: newPlan.trim() || 'KRUSHIK AI Plan',
      amountInr: amt,
      rail: newRail,
      status: 'Completed',
      date: new Date().toISOString().slice(0, 10),
    });
    setNewPayer('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          padding: '10px 14px',
          borderRadius: 12,
          backgroundColor: theme.mintSurface,
          border: `1px solid ${theme.border}`,
          fontSize: 11,
          color: theme.ink,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span>
          <strong>Payment Module (UI Preview):</strong> Live UPI/Razorpay gateway is in standby — preview ledger entries do not charge real bank accounts.
        </span>
        <span style={{ fontWeight: 700, color: theme.greenVibrant }}>
          Preview Settled: {formatInr(completedTotal)} · Pending: {formatInr(pendingTotal)}
        </span>
      </div>

      {submenu === 'plans' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
          }}
        >
          {[
            {
              name: 'Farmer Free',
              price: '₹0 / mo',
              audience: 'Farmers',
              count: users.filter((u) => u.plan === 'Free').length,
              features: ['Verified daily APMC & MAMCOS prices', 'Watchlist & basic alerts', 'Local AI assistant'],
              highlight: false,
            },
            {
              name: 'Farmer Pro',
              price: '₹199 / mo',
              audience: 'Farmers & FPOs',
              count: users.filter((u) => u.plan === 'Pro' && (u.role === 'farmer' || u.role === 'fpo')).length,
              features: ['30-day experimental forecast context', 'Price swing alerts', 'Farm field analytics'],
              highlight: true,
            },
            {
              name: 'Trader Desk',
              price: '₹999 / mo',
              audience: 'Traders / Buyers',
              count: users.filter((u) => u.role === 'trader').length,
              features: ['Mandi spread comparison board', 'Deal enquiry Kanban', 'CSV/JSON price exports'],
              highlight: false,
            },
            {
              name: 'Marketplace Hub',
              price: '₹2,499 / mo',
              audience: 'APMC · MAMCOS · FPO Hubs',
              count: users.filter((u) => u.role === 'marketplace_manager').length,
              features: ['Multi-operator hub onboarding', 'AUTO-V1 verification queue', 'Settlement & compliance reports'],
              highlight: false,
            },
          ].map((plan) => (
            <div
              key={plan.name}
              style={{
                borderRadius: 18,
                padding: 18,
                backgroundColor: plan.highlight ? theme.greenVibrant : theme.surface,
                color: plan.highlight ? '#ffffff' : theme.ink,
                border: plan.highlight ? 'none' : `1px solid ${theme.border}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: plan.highlight ? 0.9 : 0.7 }}>
                  {plan.audience.toUpperCase()}
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{plan.name}</div>
                <div style={{ fontSize: 24, fontWeight: 800, marginTop: 8 }}>{plan.price}</div>
                <ul style={{ margin: '12px 0 0', paddingLeft: 16, fontSize: 11, lineHeight: 1.6, opacity: plan.highlight ? 0.95 : 0.85 }}>
                  {plan.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
              <div
                style={{
                  paddingTop: 10,
                  borderTop: `1px solid ${plan.highlight ? 'rgba(255,255,255,0.22)' : theme.border}`,
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {plan.count} assigned account(s)
              </div>
            </div>
          ))}
        </div>
      )}

      {submenu === 'transactions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {canCreate ? (
            <form
              onSubmit={handleRecordPreview}
              style={{
                backgroundColor: theme.surface,
                border: `1px solid ${theme.border}`,
                borderRadius: 18,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
                Record Preview Payment / Wallet Credit
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
                <input
                  value={newPayer}
                  onChange={(e) => setNewPayer(e.target.value)}
                  placeholder="User / Hub name"
                  style={{ padding: 9, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.subtle, color: theme.ink, fontSize: 12 }}
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as PaymentRecord['category'])}
                  style={{ padding: 9, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.subtle, color: theme.ink, fontSize: 12 }}
                >
                  <option value="Subscription">Subscription</option>
                  <option value="Wallet Top-Up">Wallet Top-Up</option>
                  <option value="Hub Fee">Hub Fee</option>
                </select>
                <input
                  value={newPlan}
                  onChange={(e) => setNewPlan(e.target.value)}
                  placeholder="Plan / description"
                  style={{ padding: 9, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.subtle, color: theme.ink, fontSize: 12 }}
                />
                <input
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  placeholder="Amount INR"
                  type="number"
                  style={{ padding: 9, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.subtle, color: theme.ink, fontSize: 12 }}
                />
                <select
                  value={newRail}
                  onChange={(e) => setNewRail(e.target.value as PaymentRecord['rail'])}
                  style={{ padding: 9, borderRadius: 10, border: `1px solid ${theme.border}`, backgroundColor: theme.subtle, color: theme.ink, fontSize: 12 }}
                >
                  <option value="UPI">UPI</option>
                  <option value="NetBanking">NetBanking</option>
                  <option value="Card">Card</option>
                </select>
              </div>
              <button
                type="submit"
                style={{
                  marginTop: 10,
                  padding: '8px 14px',
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: theme.darkPill,
                  color: theme.darkPillInk,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                + Add Ledger Entry
              </button>
            </form>
          ) : null}

          <section
            style={{
              backgroundColor: theme.surface,
              border: `1px solid ${theme.border}`,
              borderRadius: 18,
              padding: 18,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                Transactions &amp; Wallet Ledger ({filteredPayments.length})
              </h2>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['All', 'Subscription', 'Wallet Top-Up', 'Hub Fee'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    style={{
                      border: 'none',
                      borderRadius: 10,
                      padding: '5px 10px',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      backgroundColor: categoryFilter === cat ? theme.mintSurface : theme.subtle,
                      color: categoryFilter === cat ? '#1e7e25' : theme.muted,
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${theme.border}`, textAlign: 'left', color: theme.muted, fontSize: 10 }}>
                    <th style={{ padding: '8px 6px' }}>ID</th>
                    <th style={{ padding: '8px 6px' }}>ACCOUNT</th>
                    <th style={{ padding: '8px 6px' }}>ITEM</th>
                    <th style={{ padding: '8px 6px' }}>RAIL</th>
                    <th style={{ padding: '8px 6px' }}>AMOUNT</th>
                    <th style={{ padding: '8px 6px' }}>STATUS</th>
                    <th style={{ padding: '8px 6px' }}>DATE</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.map((p) => (
                    <tr key={p.id} style={{ borderBottom: `1px solid ${theme.border}` }}>
                      <td style={{ padding: '10px 6px', fontWeight: 700 }}>{p.id}</td>
                      <td style={{ padding: '10px 6px' }}>
                        <div style={{ fontWeight: 700 }}>{p.userName}</div>
                        <div style={{ fontSize: 10, color: theme.muted }}>{ROLE_LABELS[p.role]}</div>
                      </td>
                      <td style={{ padding: '10px 6px' }}>
                        {p.planOrItem}
                        <div style={{ fontSize: 10, color: theme.muted }}>{p.category}</div>
                      </td>
                      <td style={{ padding: '10px 6px', color: theme.muted }}>{p.rail}</td>
                      <td style={{ padding: '10px 6px', fontWeight: 800 }}>{formatInr(p.amountInr)}</td>
                      <td style={{ padding: '10px 6px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 8,
                            fontSize: 10,
                            fontWeight: 700,
                            backgroundColor:
                              p.status === 'Completed'
                                ? '#e9f7e3'
                                : p.status === 'Pending'
                                  ? '#fef3c7'
                                  : '#fdecec',
                            color:
                              p.status === 'Completed'
                                ? '#1e7e25'
                                : p.status === 'Pending'
                                  ? '#92400e'
                                  : '#c62828',
                          }}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px 6px', color: theme.muted }}>{p.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {submenu === 'settlements' && (
        <section
          style={{
            backgroundColor: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 18,
            padding: 18,
          }}
        >
          <h2 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>
            Marketplace &amp; FPO Settlement Queue
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: 11, color: theme.muted }}>
            Approval requires RBAC <code>approve</code> permission on the <code>payments</code> module.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {settlements.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '13px 15px',
                  borderRadius: 14,
                  backgroundColor: theme.subtle,
                  border: `1px solid ${theme.border}`,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{s.hubName}</div>
                  <div style={{ fontSize: 11, color: theme.muted }}>
                    {s.district} · {s.cycle} · Preview amount {formatInr(s.amountInr)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!canApprove}
                  onClick={() => onToggleSettlement(s.id)}
                  style={{
                    border: 'none',
                    borderRadius: 10,
                    padding: '7px 12px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: canApprove ? 'pointer' : 'default',
                    backgroundColor: s.status === 'Approved' ? '#e9f7e3' : theme.darkPill,
                    color: s.status === 'Approved' ? '#1e7e25' : theme.darkPillInk,
                  }}
                >
                  {s.status === 'Approved' ? '✓ Approved' : canApprove ? 'Approve Settlement' : 'Pending Review'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function ReportsModulePanel({
  submenu,
  activeRole,
  activeModules,
  users,
  marketplaces,
  livePrices,
  payments,
  theme,
}: {
  submenu: string;
  activeRole: RoleId;
  activeModules: ModuleId[];
  users: Record<string, unknown>[];
  marketplaces: Record<string, unknown>[];
  livePrices: Record<string, unknown>[];
  payments: PaymentRecord[];
  theme: ThemeTokens;
}) {
  const [exportLog, setExportLog] = useState<{ id: string; title: string; format: string; time: string }[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledReport[]>(INITIAL_SCHEDULED_REPORTS);

  const canExport = canPerform(activeRole, activeModules, 'reports', 'export');

  const triggerExport = (title: string, filenameBase: string, rows: Record<string, unknown>[], format: 'CSV' | 'JSON') => {
    if (!canExport) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'CSV') {
      downloadFile(`${filenameBase}-${stamp}.csv`, toCsv(rows), 'text/csv;charset=utf-8;');
    } else {
      downloadFile(`${filenameBase}-${stamp}.json`, JSON.stringify(rows, null, 2), 'application/json');
    }
    setExportLog((prev) => [
      {
        id: `exp-${Date.now()}`,
        title,
        format,
        time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev.slice(0, 7),
    ]);
  };

  const rbacRows = (Object.keys(ROLE_LABELS) as RoleId[]).map((role) => ({
    role,
    label: ROLE_LABELS[role],
    modules: DEFAULT_ROLE_MODULES[role].join('; '),
    actions: ROLE_ACTION_PERMISSIONS[role].join('; '),
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {submenu === 'center' && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 12,
            }}
          >
            {[
              {
                title: 'Users & RBAC Allocation Report',
                detail: `${users.length} accounts with roles, KYC, plans & module assignments`,
                file: 'krushik-users-rbac',
                rows: users,
              },
              {
                title: 'Verified Mandi Prices Report',
                detail: `${livePrices.length} AUTO-V1 verified price rows loaded from API`,
                file: 'krushik-verified-prices',
                rows: livePrices,
              },
              {
                title: 'Marketplace Hubs Directory Report',
                detail: `${marketplaces.length} APMC, MAMCOS & FPO hubs with status`,
                file: 'krushik-marketplaces',
                rows: marketplaces,
              },
              {
                title: 'Payments & Subscriptions Report',
                detail: `${payments.length} preview billing & wallet ledger entries`,
                file: 'krushik-payments-ledger',
                rows: payments as unknown as Record<string, unknown>[],
              },
              {
                title: 'RBAC Policy Matrix Report',
                detail: `${ALL_MODULES.length} modules × ${ALL_ACTIONS.length} actions across all roles`,
                file: 'krushik-rbac-policy',
                rows: rbacRows,
              },
            ].map((rep) => (
              <div
                key={rep.title}
                style={{
                  backgroundColor: theme.surface,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 16,
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{rep.title}</div>
                  <div style={{ fontSize: 11, color: theme.muted, marginTop: 4, lineHeight: 1.45 }}>
                    {rep.detail}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    disabled={!canExport}
                    onClick={() => triggerExport(rep.title, rep.file, rep.rows, 'CSV')}
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: 'none',
                      backgroundColor: canExport ? theme.darkPill : theme.subtle,
                      color: canExport ? theme.darkPillInk : theme.muted,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: canExport ? 'pointer' : 'default',
                    }}
                  >
                    Download CSV
                  </button>
                  <button
                    type="button"
                    disabled={!canExport}
                    onClick={() => triggerExport(rep.title, rep.file, rep.rows, 'JSON')}
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: `1px solid ${theme.border}`,
                      backgroundColor: theme.subtle,
                      color: theme.ink,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: canExport ? 'pointer' : 'default',
                    }}
                  >
                    JSON
                  </button>
                </div>
              </div>
            ))}
          </div>

          {exportLog.length > 0 ? (
            <section
              style={{
                backgroundColor: theme.surface,
                border: `1px solid ${theme.border}`,
                borderRadius: 18,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Recent Exports</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {exportLog.map((e) => (
                  <div
                    key={e.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      padding: '8px 10px',
                      borderRadius: 10,
                      backgroundColor: theme.subtle,
                    }}
                  >
                    <span>
                      <strong>{e.title}</strong> ({e.format})
                    </span>
                    <span style={{ color: theme.muted }}>{e.time}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {submenu === 'summary' && (
        <section
          style={{
            backgroundColor: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 18,
            padding: 18,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
          }}
        >
          {[
            { label: 'Total Managed Accounts', value: String(users.length), sub: 'Across 7 RBAC roles' },
            { label: 'Registered Marketplaces', value: String(marketplaces.length), sub: 'APMC · MAMCOS · FPO' },
            { label: 'Live Verified Observations', value: String(livePrices.length), sub: 'AUTO-V1 API feed' },
            {
              label: 'Preview Ledger Volume',
              value: formatInr(payments.reduce((s, p) => s + p.amountInr, 0)),
              sub: `${payments.length} recorded items`,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                padding: 16,
                borderRadius: 14,
                backgroundColor: theme.subtle,
                border: `1px solid ${theme.border}`,
              }}
            >
              <div style={{ fontSize: 11, color: theme.muted, fontWeight: 600 }}>{stat.label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>{stat.value}</div>
              <div style={{ fontSize: 10, color: theme.greenVibrant, marginTop: 4 }}>{stat.sub}</div>
            </div>
          ))}
        </section>
      )}

      {submenu === 'scheduled' && (
        <section
          style={{
            backgroundColor: theme.surface,
            border: `1px solid ${theme.border}`,
            borderRadius: 18,
            padding: 18,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <h2 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Scheduled Report Exports</h2>
          {scheduled.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 12,
                backgroundColor: theme.subtle,
                border: `1px solid ${theme.border}`,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{item.name}</div>
                <div style={{ fontSize: 11, color: theme.muted }}>
                  {item.cadence} · Format: {item.format}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setScheduled((prev) =>
                    prev.map((r) => (r.id === item.id ? { ...r, enabled: !r.enabled } : r)),
                  )
                }
                style={{
                  border: 'none',
                  borderRadius: 10,
                  padding: '6px 12px',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: item.enabled ? '#e9f7e3' : theme.surface,
                  color: item.enabled ? '#1e7e25' : theme.muted,
                }}
              >
                {item.enabled ? '● Enabled' : '○ Paused'}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
