'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { DEFAULT_ROLE_MODULES, ROLE_LABELS, WorkspaceMode } from '../../lib/rbac';

const ROLE_TO_ROUTE: Record<WorkspaceMode, string> = {
  superadmin: '/superadmin',
  marketplace: '/marketplace-dashboard',
  trader: '/trader-dashboard',
};

export default function WorkspaceLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [workspace, setWorkspace] = useState<WorkspaceMode>('superadmin');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const selectedRole =
    workspace === 'superadmin'
      ? 'superadmin'
      : workspace === 'marketplace'
        ? 'marketplace_manager'
        : 'trader';

  const moduleCount = DEFAULT_ROLE_MODULES[selectedRole].length;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Enter your email or phone number and password to continue.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    router.push(ROLE_TO_ROUTE[workspace]);
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        gridTemplateColumns: 'minmax(320px, 1fr) minmax(360px, 1.08fr)',
        backgroundColor: '#ffffff',
        color: '#181c18',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      }}
      className="ka-auth-grid"
    >
      {/* Left Auth Column (GoAgri Screen 1) */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '36px clamp(24px, 6vw, 72px)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              textDecoration: 'none',
              color: '#181c18',
            }}
          >
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                backgroundColor: '#42b72a',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
                <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
              </svg>
            </span>
            <span style={{ fontWeight: 800, fontSize: 16, letterSpacing: -0.3 }}>KRUSHIK AI</span>
          </Link>

          <button
            type="button"
            onClick={() => setMode((m) => (m === 'login' ? 'register' : 'login'))}
            style={{
              border: '1px solid #e6eae5',
              backgroundColor: '#f7f8f6',
              borderRadius: 20,
              padding: '6px 12px',
              fontSize: 11,
              fontWeight: 700,
              color: '#344035',
              cursor: 'pointer',
            }}
          >
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </div>

        <div style={{ maxWidth: 400, width: '100%', margin: '32px auto' }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: -0.5 }}>
            {mode === 'login' ? 'Sign in to workspace' : 'Create your account!'}
          </h1>
          <p style={{ margin: '8px 0 22px', fontSize: 13, color: '#707b71' }}>
            Manage verified mandis, RBAC permissions, and market operations in one place.
          </p>

          {/* RBAC Workspace Role Selector */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#586459', marginBottom: 6 }}>
              Workspace Role (RBAC)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 6,
                padding: 4,
                borderRadius: 12,
                backgroundColor: '#f5f7f4',
                border: '1px solid #e6eae5',
              }}
            >
              {(
                [
                  { id: 'superadmin', label: 'SuperAdmin' },
                  { id: 'marketplace', label: 'Marketplace' },
                  { id: 'trader', label: 'Trader' },
                ] as { id: WorkspaceMode; label: string }[]
              ).map((item) => {
                const active = workspace === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setWorkspace(item.id)}
                    style={{
                      border: 'none',
                      borderRadius: 9,
                      padding: '8px 6px',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      backgroundColor: active ? '#191c1a' : 'transparent',
                      color: active ? '#ffffff' : '#586459',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {mode === 'register' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  style={{
                    padding: '11px 13px',
                    borderRadius: 10,
                    border: '1px solid #e3e7e2',
                    backgroundColor: '#ffffff',
                    fontSize: 13,
                  }}
                />
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                  style={{
                    padding: '11px 13px',
                    borderRadius: 10,
                    border: '1px solid #e3e7e2',
                    backgroundColor: '#ffffff',
                    fontSize: 13,
                  }}
                />
              </div>
            ) : null}

            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@krushik.ai or +91 phone"
              style={{
                padding: '11px 13px',
                borderRadius: 10,
                border: '1px solid #e3e7e2',
                backgroundColor: '#ffffff',
                fontSize: 13,
              }}
            />

            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                style={{
                  width: '100%',
                  padding: '11px 42px 11px 13px',
                  borderRadius: 10,
                  border: '1px solid #e3e7e2',
                  backgroundColor: '#ffffff',
                  fontSize: 13,
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: 'transparent',
                  color: '#7a857b',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            {mode === 'register' ? (
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                style={{
                  padding: '11px 13px',
                  borderRadius: 10,
                  border: '1px solid #e3e7e2',
                  backgroundColor: '#ffffff',
                  fontSize: 13,
                }}
              />
            ) : null}

            {error ? (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  backgroundColor: '#fdecec',
                  color: '#c62828',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              style={{
                marginTop: 6,
                padding: '12px 16px',
                borderRadius: 10,
                border: 'none',
                backgroundColor: '#191c1a',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {mode === 'login'
                ? `Continue to ${ROLE_LABELS[selectedRole]}`
                : `Create ${ROLE_LABELS[selectedRole]} Account`}
            </button>
          </form>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              margin: '18px 0',
              color: '#9aa39b',
              fontSize: 11,
            }}
          >
            <div style={{ flex: 1, height: 1, backgroundColor: '#ecefe9' }} />
            <span>DIRECT ROUTES</span>
            <div style={{ flex: 1, height: 1, backgroundColor: '#ecefe9' }} />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link
              href="/superadmin"
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '9px 10px',
                borderRadius: 10,
                border: '1px solid #e3e7e2',
                textDecoration: 'none',
                color: '#181c18',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              SuperAdmin
            </Link>
            <Link
              href="/marketplace-dashboard"
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '9px 10px',
                borderRadius: 10,
                border: '1px solid #e3e7e2',
                textDecoration: 'none',
                color: '#181c18',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Marketplace
            </Link>
            <Link
              href="/trader-dashboard"
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '9px 10px',
                borderRadius: 10,
                border: '1px solid #e3e7e2',
                textDecoration: 'none',
                color: '#181c18',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              Trader Desk
            </Link>
          </div>
        </div>

        <div style={{ fontSize: 11, color: '#8a948b' }}>
          © 2026 AalgoLabs (OPC) PVT. LTD. All rights reserved.
        </div>
      </div>

      {/* Right Vibrant Green Showcase Panel (GoAgri Screen 1) */}
      <div
        style={{
          background: 'linear-gradient(150deg, #4cc330 0%, #37a51c 100%)',
          padding: '36px 0 36px 36px',
          display: 'flex',
          alignItems: 'center',
          overflow: 'hidden',
        }}
        className="ka-auth-visual"
      >
        <div
          style={{
            width: '100%',
            backgroundColor: '#f6f7f5',
            borderRadius: '22px 0 0 22px',
            boxShadow: '-12px 24px 50px rgba(15, 48, 12, 0.22)',
            padding: 24,
            minHeight: 480,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: '1px solid #e7ebe5' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: '#42b72a', display: 'inline-block' }} />
              <span style={{ fontWeight: 800, fontSize: 14 }}>KRUSHIK AI · {ROLE_LABELS[selectedRole]}</span>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#42b72a', backgroundColor: '#e9f7e3', padding: '4px 10px', borderRadius: 14 }}>
              RBAC Enforced
            </span>
          </div>

          <div style={{ padding: '24px 4px' }}>
            <div style={{ fontSize: 11, color: '#6f7b70', fontWeight: 700 }}>WORKSPACE PREVIEW</div>
            <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: -1, marginTop: 6 }}>
              {moduleCount} Modules
            </div>
            <div style={{ fontSize: 13, color: '#616e62', marginTop: 6, maxWidth: 360, lineHeight: 1.5 }}>
              AUTO-V1 verified mandi price intelligence, role-scoped operations boards, and local Ollama AI copilot with zero fabricated data.
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <div style={{ backgroundColor: '#42b72a', color: '#ffffff', borderRadius: 14, padding: 14 }}>
              <div style={{ fontSize: 10, opacity: 0.9 }}>Role Scope</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 10 }}>{moduleCount}/8</div>
              <div style={{ fontSize: 10, opacity: 0.85, marginTop: 4 }}>Permitted</div>
            </div>
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e6eae5', borderRadius: 14, padding: 14 }}>
              <div style={{ fontSize: 10, color: '#707b71' }}>Verification</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 10 }}>AUTO-V1</div>
              <div style={{ fontSize: 10, color: '#707b71', marginTop: 4 }}>Provenance</div>
            </div>
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e6eae5', borderRadius: 14, padding: 14 }}>
              <div style={{ fontSize: 10, color: '#707b71' }}>AI Engine</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 10 }}>Ollama</div>
              <div style={{ fontSize: 10, color: '#707b71', marginTop: 4 }}>Local-first</div>
            </div>
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e6eae5', borderRadius: 14, padding: 14 }}>
              <div style={{ fontSize: 10, color: '#707b71' }}>Region</div>
              <div style={{ fontSize: 18, fontWeight: 800, marginTop: 10 }}>IN · KA</div>
              <div style={{ fontSize: 10, color: '#707b71', marginTop: 4 }}>APMC/MAMCOS</div>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        @media (max-width: 900px) {
          .ka-auth-grid {
            grid-template-columns: 1fr !important;
          }
          .ka-auth-visual {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
