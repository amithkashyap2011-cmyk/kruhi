'use client';

import { FormEvent, useEffect, useState } from 'react';

type FilterStatus = 'pending' | 'verified' | 'rejected' | 'all';
type Checks = { knownSource: boolean; hasSourceEvidence: boolean; priceRangeValid: boolean; dateNotFuture: boolean; canApprove: boolean };
type RecordItem = {
  id: string; market: string; district?: string; commodity: string; variety?: string | null;
  grade?: string | null; priceDate: string; minPrice?: string | null; maxPrice?: string | null;
  modalPrice: string; priceUnit?: string | null; arrivalsQuantity?: string | null;
  arrivalsUnit?: string | null; sourceName: string; sourceRecordId?: string | null;
  sourceUrl?: string | null; verificationStatus: 'pending' | 'verified' | 'rejected';
  verifiedAt?: string | null; verifiedBy?: string | null; reviewedAt?: string | null;
  reviewedBy?: string | null; rejectionReason?: string | null; verificationNote?: string | null;
  automaticChecks: Checks;
};
type AuditItem = { id: string; action: string; previousStatus: string; newStatus: string; verifierEmail: string; reviewNote?: string | null; rejectionReason?: string | null; createdAt: string };
type Queue = { success: boolean; total: number; counts: Record<string, number>; records: RecordItem[] };

function apiMessage(data: any, fallback: string): string {
  if (typeof data?.message === 'string') return data.message;
  if (Array.isArray(data?.message)) return data.message.join(', ');
  if (typeof data?.error === 'string') return data.error;
  return fallback;
}
function inr(value?: string | null): string {
  if (value == null || value === '') return 'Not supplied';
  const n = Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n) : 'Invalid value';
}
function safeSourceUrl(value?: string | null): string | null {
  if (!value) return null;
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.toString() : null; }
  catch { return null; }
}
function localDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString('en-IN');
}

export default function AdminVerificationPage() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [email, setEmail] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<FilterStatus>('pending');
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [evidenceReviewed, setEvidenceReviewed] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [audit, setAudit] = useState<AuditItem[] | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const selected = records.find(r => r.id === selectedId) ?? null;

  async function loadQueue(filter: FilterStatus = status) {
    setLoading(true); setError(''); setStatus(filter); setSelectedId(null); setAudit(null); setEvidenceReviewed(false);
    try {
      const qs = new URLSearchParams({ status: filter, limit: '50', offset: '0' });
      const res = await fetch(`/api/admin/verification/records?${qs}`, { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json();
      if (res.status === 401) { setAuthenticated(false); throw new Error('Session expired. Please sign in again.'); }
      if (!res.ok || data.success !== true) throw new Error(apiMessage(data, 'Unable to load review queue.'));
      const result = data as Queue;
      setRecords(result.records ?? []); setCounts(result.counts ?? {}); setTotal(result.total ?? 0);
    } catch (e) { setRecords([]); setError(e instanceof Error ? e.message : 'Review queue request failed.'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/admin-auth/session', { cache: 'no-store', credentials: 'same-origin' });
        const data = await res.json();
        if (active && res.ok && data.success === true) { setAuthenticated(true); setEmail(data.email ?? 'Administrator'); await loadQueue('pending'); }
      } catch { /* A missing session is the normal sign-in state. */ }
      finally { if (active) setChecking(false); }
    })();
    return () => { active = false; };
    // Initial session check only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/admin-auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: loginEmail, password }) });
      const data = await res.json();
      if (!res.ok || data.success !== true) throw new Error(apiMessage(data, 'Administrator login failed.'));
      setAuthenticated(true); setEmail(data.email ?? loginEmail); setPassword(''); setNotice('Signed in. Inspect the source evidence before making a decision.'); await loadQueue('pending');
    } catch (e) { setError(e instanceof Error ? e.message : 'Login failed.'); }
    finally { setBusy(false); }
  }

  async function signOut() {
    await fetch('/api/admin-auth/logout', { method: 'POST', credentials: 'same-origin' });
    setAuthenticated(false); setEmail(''); setRecords([]); setSelectedId(null); setAudit(null); setNotice('Signed out.');
  }
  function selectRecord(record: RecordItem) { setSelectedId(record.id); setEvidenceReviewed(false); setNote(''); setReason(''); setAudit(null); setError(''); }

  async function approve() {
    if (!selected || !evidenceReviewed || !selected.automaticChecks.canApprove) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch(`/api/admin/verification/records/${selected.id}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ evidenceReviewed: true, note: note.trim() || undefined }) });
      const data = await res.json();
      if (!res.ok || data.success !== true) throw new Error(apiMessage(data, 'Approval failed.'));
      setNotice(`Record ${selected.id} approved. An audit entry was recorded.`); await loadQueue(status);
    } catch (e) { setError(e instanceof Error ? e.message : 'Approval failed.'); }
    finally { setBusy(false); }
  }

  async function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected || reason.trim().length < 5) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await fetch(`/api/admin/verification/records/${selected.id}/reject`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ reason: reason.trim() }) });
      const data = await res.json();
      if (!res.ok || data.success !== true) throw new Error(apiMessage(data, 'Rejection failed.'));
      setNotice(`Record ${selected.id} rejected. The reason was saved to its audit history.`); await loadQueue(status);
    } catch (e) { setError(e instanceof Error ? e.message : 'Rejection failed.'); }
    finally { setBusy(false); }
  }

  async function showAudit(record: RecordItem) {
    setAuditBusy(true); setAudit(null); setError('');
    try {
      const res = await fetch(`/api/admin/verification/records/${record.id}/audit`, { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok || data.success !== true) throw new Error(apiMessage(data, 'Unable to load audit history.'));
      setAudit(data.audit ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Audit request failed.'); }
    finally { setAuditBusy(false); }
  }

  if (checking) return <main className="app admin-app"><div className="admin-loading">Checking administrator session…</div></main>;
  if (!authenticated) return (
    <main className="app admin-app"><section className="admin-login-shell">
      <a className="admin-back-link" href="/">← Back to KRUSHIK AI</a>
      <div className="admin-login-card"><div className="admin-brand-mark">K</div><div className="eyebrow">KRUSHIK AI · RESTRICTED WORKSPACE</div>
        <h1>Administrator sign in</h1><p className="admin-muted">Review agricultural market observations and source evidence.</p>
        {error && <div className="admin-alert admin-alert-error" role="alert">{error}</div>}
        <form className="admin-form" onSubmit={signIn}>
          <label>Email address<input type="email" autoComplete="username" required maxLength={254} value={loginEmail} onChange={e => setLoginEmail(e.target.value)} /></label>
          <label>Password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="admin-primary-button" disabled={busy || !loginEmail || !password}>{busy ? 'Signing in…' : 'Sign in securely'}</button>
        </form><p className="admin-security-note">The session is held in an HttpOnly cookie. Passwords are not stored in browser storage.</p>
      </div>
    </section></main>
  );

  return <main className="app admin-app">
    <aside className="sidebar admin-sidebar"><div className="brand"><div className="brand-icon">K</div><div><b>KRUSHIK <span>AI</span></b><small>SMARTER FARMING</small></div></div>
      <p className="nav-caption">WORKSPACE</p><a className="nav" href="/">▦　Market Intelligence</a><div className="nav active">✓　Price Verification</div><div className="sidebar-status"><i /> Restricted administrator area</div>
    </aside>
    <section className="workspace"><header className="topbar"><div><span>Workspace　/　Administration　/　Verification</span></div><div><span className="local-pill">● AUTHENTICATED</span><span className="admin-user-email">{email}</span><button className="theme-button" onClick={() => void signOut()}>Sign out</button></div></header>
      <div className="content admin-content"><div className="admin-page-heading"><div><div className="eyebrow">MARKET DATA GOVERNANCE</div><h1>Price verification</h1><p>Inspect source-reported observations before marking them as verified.</p></div><button className="admin-secondary-button" onClick={() => void loadQueue(status)} disabled={loading}>{loading ? 'Refreshing…' : '↻ Refresh queue'}</button></div>
        {notice && <div className="admin-alert admin-alert-success" role="status">{notice}</div>}{error && <div className="admin-alert admin-alert-error" role="alert">{error}</div>}
        <div className="admin-stat-grid"><article><small>PENDING REVIEW</small><strong>{counts.pending ?? 0}</strong><span>Awaiting decision</span></article><article><small>VERIFIED</small><strong>{counts.verified ?? 0}</strong><span>Approved with audit record</span></article><article><small>REJECTED</small><strong>{counts.rejected ?? 0}</strong><span>Rejected with a reason</span></article><article><small>RECORDS IN VIEW</small><strong>{total}</strong><span>Selected filter</span></article></div>
        <div className="admin-work-grid"><section className="admin-panel"><div className="admin-panel-heading"><div><h2>Market price review queue</h2><p>Select a record to inspect source evidence and checks.</p></div></div>
          <div className="admin-filter-tabs">{(['pending','verified','rejected','all'] as FilterStatus[]).map(value => <button key={value} className={status === value ? 'selected' : ''} disabled={loading} onClick={() => void loadQueue(value)}>{value[0].toUpperCase()+value.slice(1)} <span>{value === 'all' ? Object.values(counts).reduce((a,b) => a+b,0) : counts[value] ?? 0}</span></button>)}</div>
          {loading ? <div className="admin-empty-state">Loading records…</div> : records.length === 0 ? <div className="admin-empty-state">No {status === 'all' ? '' : `${status} `}records found.</div> : <div className="admin-record-list">{records.map(r => <button type="button" key={r.id} className={`admin-record-item ${selectedId === r.id ? 'active' : ''}`} onClick={() => selectRecord(r)}><span className="admin-record-topline"><strong>{r.variety || r.commodity}</strong><span className={`admin-status status-${r.verificationStatus}`}>{r.verificationStatus}</span></span><span>{r.commodity} · {r.market}</span><span>{r.sourceName}</span><span className="admin-record-bottomline"><b>{inr(r.modalPrice)}</b><time>{r.priceDate}</time></span></button>)}</div>}
          <p className="admin-queue-footnote">Showing up to 50 records. Opening a record does not change its status.</p>
        </section>
        <section className="admin-panel admin-detail-panel">{!selected ? <div className="admin-empty-state admin-detail-empty"><div className="admin-empty-icon">⌕</div><h2>Select a market observation</h2><p>Record evidence, validation and review controls appear here.</p></div> : <>
          <div className="admin-panel-heading"><div><div className="eyebrow">SOURCE RECORD REVIEW</div><h2>{selected.variety || selected.commodity}</h2><p>{selected.commodity} · {selected.market}{selected.district ? ` · ${selected.district}` : ''}</p></div><span className={`admin-status status-${selected.verificationStatus}`}>{selected.verificationStatus}</span></div>
          <div className="admin-price-grid"><div><small>MINIMUM</small><strong>{inr(selected.minPrice)}</strong></div><div><small>MAXIMUM</small><strong>{inr(selected.maxPrice)}</strong></div><div><small>MODAL</small><strong>{inr(selected.modalPrice)}</strong></div></div>
          <dl className="admin-detail-list"><div><dt>Market date</dt><dd>{selected.priceDate}</dd></div><div><dt>Source</dt><dd>{selected.sourceName}</dd></div><div><dt>Source record ID</dt><dd className="admin-break-value">{selected.sourceRecordId || 'Not supplied'}</dd></div><div><dt>Price unit</dt><dd>{selected.priceUnit || 'Not explicitly supplied'}</dd></div><div><dt>Arrivals</dt><dd>{selected.arrivalsQuantity ? `${selected.arrivalsQuantity} ${selected.arrivalsUnit || '(unit not supplied)'}` : 'Not supplied'}</dd></div><div><dt>Grade</dt><dd>{selected.grade || 'Not supplied'}</dd></div></dl>
          <div className="admin-source-evidence"><h3>Original source evidence</h3>{safeSourceUrl(selected.sourceUrl) ? <a href={safeSourceUrl(selected.sourceUrl)!} target="_blank" rel="noopener noreferrer">Open source record ↗</a> : <p>No source URL is stored. Check the source record ID against the official source.</p>}</div>
          <div className="admin-checks"><h3>Automatic validation checks</h3>{([['Known source',selected.automaticChecks.knownSource],['Source evidence reference present',selected.automaticChecks.hasSourceEvidence],['Price range consistency',selected.automaticChecks.priceRangeValid],['Market date is not in the future',selected.automaticChecks.dateNotFuture]] as [string,boolean][]).map(([label,passed]) => <div className="admin-check-row" key={label}><span className={passed?'check-pass':'check-fail'}>{passed?'✓':'!'}</span><span>{label}</span><b>{passed?'Passed':'Needs attention'}</b></div>)}<p className="admin-check-disclaimer">These checks test structure and consistency, not whether the source price is commercially authentic.</p></div>
          {selected.verificationStatus === 'pending' ? <div className="admin-review-actions"><h3>Administrator decision</h3><label className="admin-confirm-evidence"><input type="checkbox" checked={evidenceReviewed} onChange={e => setEvidenceReviewed(e.target.checked)} />I independently checked the original source evidence and confirm it matches this observation.</label><label className="admin-field-label">Review note (optional)<textarea rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder="What did you compare or confirm?" /></label><button className="admin-primary-button" disabled={busy || !evidenceReviewed || !selected.automaticChecks.canApprove} onClick={() => void approve()}>{busy?'Saving…':'Approve as verified'}</button>{!selected.automaticChecks.canApprove && <p className="admin-block-note">Approval is disabled until every automatic check passes.</p>}<form className="admin-reject-form" onSubmit={reject}><label className="admin-field-label">Rejection reason (required)<textarea rows={2} minLength={5} maxLength={1000} required value={reason} onChange={e => setReason(e.target.value)} placeholder="Explain why this record should not be accepted…" /></label><button className="admin-danger-button" disabled={busy || reason.trim().length < 5}>{busy?'Saving…':'Reject record'}</button></form></div> : <div className="admin-reviewed-note"><h3>Previous review</h3><p>Status: <b>{selected.verificationStatus}</b></p><p>Reviewed by: {selected.reviewedBy || selected.verifiedBy || 'Not recorded'}</p><p>Reviewed at: {localDate(selected.reviewedAt || selected.verifiedAt)}</p>{selected.rejectionReason && <p>Reason: {selected.rejectionReason}</p>}{selected.verificationNote && <p>Note: {selected.verificationNote}</p>}</div>}
          <div className="admin-audit-section"><button className="admin-secondary-button" disabled={auditBusy} onClick={() => void showAudit(selected)}>{auditBusy?'Loading audit…':'View audit history'}</button>{audit && (audit.length===0 ? <p className="admin-muted">No review actions recorded.</p> : <div className="admin-audit-list">{audit.map(a => <article key={a.id}><strong>{a.action.toUpperCase()}</strong><span>{a.previousStatus} → {a.newStatus}</span><span>{a.verifierEmail} · {localDate(a.createdAt)}</span>{a.reviewNote && <p>Note: {a.reviewNote}</p>}{a.rejectionReason && <p>Reason: {a.rejectionReason}</p>}</article>)}</div>)}</div>
        </>}</section></div>
        <div className="admin-governance-note"><strong>Verification policy</strong><p>Only an authenticated administrator can approve or reject a pending observation. Approval requires explicit source-evidence confirmation and passing structural checks. Each decision is recorded in an append-only audit table.</p><p>Verification does not guarantee a future transaction price.</p></div>
        <footer>KRUSHIK AI © 2026 <span>Smarter Farming. Better Futures.</span></footer>
      </div>
    </section>
  </main>;
}
