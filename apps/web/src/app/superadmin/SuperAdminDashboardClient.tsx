'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ALL_ACTIONS,
  ALL_MODULES,
  DEFAULT_ROLE_MODULES,
  ModuleId,
  PermissionAction,
  ROLE_ACTION_PERMISSIONS,
  ROLE_LABELS,
  RoleId,
  WorkspaceMode,
  canPerform,
} from '../../lib/rbac';
import {
  INITIAL_PAYMENTS,
  INITIAL_SETTLEMENTS,
  PaymentRecord,
  PaymentsModulePanel,
  ReportsModulePanel,
  SettlementItem,
} from './PaymentsAndReportsPanels';

type NavSection =
  | 'overview'
  | 'agents'
  | 'marketplaces'
  | 'trader'
  | 'users'
  | 'payments'
  | 'reports'
  | 'rbac'
  | 'blogs'
  | 'settings';

type SubmenuDef = { id: string; label: string };

const SECTION_SUBMENUS: Record<NavSection, SubmenuDef[]> = {
  overview: [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'price_feed', label: 'Verified Price Feed' },
    { id: 'pipeline', label: 'Pipeline Health' },
  ],
  agents: [
    { id: 'roster', label: 'Agent Roster' },
    { id: 'console', label: 'Run Console' },
    { id: 'automation', label: 'Automation Rules' },
  ],
  marketplaces: [
    { id: 'directory', label: 'Hub Directory' },
    { id: 'board', label: 'Verification Board' },
    { id: 'coverage', label: 'Commodity Coverage' },
  ],
  trader: [
    { id: 'deals', label: 'Deal Board' },
    { id: 'spreads', label: 'Mandi Spreads' },
    { id: 'alerts', label: 'Price Alert Rules' },
  ],
  users: [
    { id: 'directory', label: 'User Directory' },
    { id: 'create', label: 'Add User' },
    { id: 'distribution', label: 'Role Breakdown' },
  ],
  payments: [
    { id: 'plans', label: 'Subscriptions & Plans' },
    { id: 'transactions', label: 'Transactions & Wallet' },
    { id: 'settlements', label: 'Payouts & Settlement' },
  ],
  reports: [
    { id: 'center', label: 'Report Center' },
    { id: 'summary', label: 'Analytics Summary' },
    { id: 'scheduled', label: 'Scheduled Exports' },
  ],
  rbac: [
    { id: 'modules', label: 'Module Matrix' },
    { id: 'actions', label: 'Action Matrix' },
    { id: 'simulator', label: 'Access Simulator' },
  ],
  blogs: [
    { id: 'posts', label: 'All Posts' },
    { id: 'compose', label: 'Compose & SEO' },
  ],
  settings: [
    { id: 'general', label: 'General' },
    { id: 'security', label: 'Security' },
    { id: 'notifications', label: 'Notification' },
    { id: 'rbac_policy', label: 'RBAC Policy' },
  ],
};

type AgentItem = {
  id: string;
  name: string;
  roleScope: string;
  task: 'blog_seo' | 'rbac_audit' | 'market_brief';
  model: string;
  description: string;
  samplePrompt: string;
  enabled: boolean;
  guardrail: string;
};

type AutomationRule = {
  id: string;
  name: string;
  schedule: string;
  targetAgent: string;
  enabled: boolean;
};

type ManagedUser = {
  id: string;
  name: string;
  phoneOrEmail: string;
  role: RoleId;
  region: string;
  plan: 'Free' | 'Pro';
  kycStatus: 'Verified' | 'Pending';
  lastActive: string;
  status: 'Active' | 'Suspended';
  modules: ModuleId[];
};

type BlogPost = {
  id: string;
  title: string;
  slug: string;
  category: string;
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  body: string;
  status: 'Published' | 'Draft';
  updatedAt: string;
};

type MarketplaceEntry = {
  id: string;
  name: string;
  type: 'APMC' | 'MAMCOS' | 'Private Mandi' | 'FPO Hub';
  district: string;
  state: string;
  pincode: string;
  commodities: string;
  status: 'Active' | 'Pending';
};

type WorkflowTask = {
  id: string;
  title: string;
  detail: string;
  meta: string;
  dueLabel: string;
  stage: 'todo' | 'in_progress' | 'done';
  progress: number;
  board: 'marketplace' | 'trader';
};

type LivePriceRow = {
  id: string;
  market: string;
  district?: string | null;
  state?: string | null;
  commodity: string;
  variety?: string | null;
  priceDate: string;
  modalPrice: number | null;
  priceUnit?: string | null;
  source?: string;
  verificationStatus?: string;
};

const INITIAL_AGENTS: AgentItem[] = [
  {
    id: 'agt-market',
    name: 'Mandi Price Analyst Agent',
    roleScope: 'SuperAdmin · Trader · Farmer',
    task: 'market_brief',
    model: 'llama3.2',
    description:
      'Summarizes verified APMC & MAMCOS price movements, consecutive-date trends, and district comparisons without fabricating quotes.',
    samplePrompt:
      'Summarize verified Arecanut Rashi price movement between APMC Thirthahalli and MAMCOS Shivamogga and note what farmers should verify before selling.',
    enabled: true,
    guardrail: 'AUTO-V1 Verified Records Only',
  },
  {
    id: 'agt-rbac',
    name: 'RBAC & Governance Auditor',
    roleScope: 'SuperAdmin · Marketplace Manager',
    task: 'rbac_audit',
    model: 'llama3.2',
    description:
      'Audits Role × Module and Role × Action entitlements across SuperAdmin, Marketplace Managers, Traders, FPOs, and Farmers.',
    samplePrompt:
      'Audit our RBAC separation between SuperAdmin, Marketplace Manager, and Trader roles and flag any over-privileged action.',
    enabled: true,
    guardrail: 'Read-Only Policy Enforcement',
  },
  {
    id: 'agt-hub',
    name: 'Marketplace Verification Agent',
    roleScope: 'SuperAdmin · Marketplace Manager',
    task: 'market_brief',
    model: 'llama3.2',
    description:
      'Reviews newly onboarded APMC, MAMCOS, and FPO hubs for pincode completeness, commodity catalog accuracy, and unit normalization.',
    samplePrompt:
      'Generate a hub verification checklist for onboarding Sagar FPO Collection Center (PIN 577401) for Arecanut and Ginger.',
    enabled: true,
    guardrail: 'Human Approval Required',
  },
  {
    id: 'agt-trader',
    name: 'Trader Spread & Deal Copilot',
    roleScope: 'SuperAdmin · Trader',
    task: 'market_brief',
    model: 'llama3.2',
    description:
      'Prepares concise pre-bid checklists comparing verified mandi spreads, arrival dates, and variety grades (Rashi, Bette, Chali).',
    samplePrompt:
      'Draft a pre-bid spread checklist for comparing Sirsi Black Pepper and Thirthahalli Arecanut lots using verified APMC dates.',
    enabled: true,
    guardrail: 'Advisory Only · No Auto-Order',
  },
  {
    id: 'agt-seo',
    name: 'Farmer Advisory & SEO Writer',
    roleScope: 'SuperAdmin · Agronomist',
    task: 'blog_seo',
    model: 'llama3.2',
    description:
      'Drafts structured farmer advisories, post-harvest guides, and SEO metadata (60-char titles, 160-char descriptions) for Blog CMS.',
    samplePrompt:
      'Write a short, practical farmer advisory on reading APMC modal vs min/max arecanut prices with SEO meta title and description.',
    enabled: true,
    guardrail: 'Draft-First Publishing',
  },
];

const INITIAL_AUTOMATIONS: AutomationRule[] = [
  {
    id: 'auto-1',
    name: 'Morning APMC Verification Digest',
    schedule: 'Daily · 09:00 IST',
    targetAgent: 'Mandi Price Analyst Agent',
    enabled: true,
  },
  {
    id: 'auto-2',
    name: 'MAMCOS Branch Rate Consistency Check',
    schedule: 'Daily · 14:00 IST',
    targetAgent: 'Marketplace Verification Agent',
    enabled: true,
  },
  {
    id: 'auto-3',
    name: 'Weekly RBAC Entitlement Audit',
    schedule: 'Mondays · 08:30 IST',
    targetAgent: 'RBAC & Governance Auditor',
    enabled: false,
  },
];

const INITIAL_USERS: ManagedUser[] = [
  {
    id: 'usr-1',
    name: 'Amith KS',
    phoneOrEmail: 'owner@krushik.ai',
    role: 'superadmin',
    region: 'Shivamogga, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: 'Online now',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.superadmin],
  },
  {
    id: 'usr-2',
    name: 'Prashanth Kulkarni',
    phoneOrEmail: 'admin.ops@krushik.ai',
    role: 'admin',
    region: 'Bengaluru, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '15m ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.admin],
  },
  {
    id: 'usr-3',
    name: 'Shivamogga Hub Ops',
    phoneOrEmail: 'hub.shivamogga@krushik.ai',
    role: 'marketplace_manager',
    region: 'Shivamogga, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '8m ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.marketplace_manager],
  },
  {
    id: 'usr-4',
    name: 'Sirsi APMC Desk',
    phoneOrEmail: 'hub.sirsi@krushik.ai',
    role: 'marketplace_manager',
    region: 'Uttara Kannada, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '1h ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.marketplace_manager],
  },
  {
    id: 'usr-5',
    name: 'Manjunath Gowda',
    phoneOrEmail: '+91 98450 11223',
    role: 'trader',
    region: 'Thirthahalli, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '22m ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.trader],
  },
  {
    id: 'usr-6',
    name: 'Suresh Hegde Traders',
    phoneOrEmail: '+91 94482 55678',
    role: 'trader',
    region: 'Koppa, Chikmagalur',
    plan: 'Pro',
    kycStatus: 'Pending',
    lastActive: '3h ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.trader],
  },
  {
    id: 'usr-7',
    name: 'Malnad Arecanut FPO',
    phoneOrEmail: 'fpo.malnad@krushik.ai',
    role: 'fpo',
    region: 'Sagar, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '40m ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.fpo],
  },
  {
    id: 'usr-8',
    name: 'Sahyadri Spice FPO',
    phoneOrEmail: 'fpo.sahyadri@krushik.ai',
    role: 'fpo',
    region: 'Mudigere, Chikmagalur',
    plan: 'Free',
    kycStatus: 'Pending',
    lastActive: 'Yesterday',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.fpo],
  },
  {
    id: 'usr-9',
    name: 'Dr. Kavitha Rao',
    phoneOrEmail: 'kavitha.agronomy@krushik.ai',
    role: 'agronomist',
    region: 'Bengaluru, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '2h ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.agronomist],
  },
  {
    id: 'usr-10',
    name: 'Ramesh Naik',
    phoneOrEmail: '+91 94480 33445',
    role: 'farmer',
    region: 'Sirsi, Karnataka',
    plan: 'Pro',
    kycStatus: 'Verified',
    lastActive: '12m ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.farmer],
  },
  {
    id: 'usr-11',
    name: 'Lakshmi Narayana',
    phoneOrEmail: '+91 99012 77881',
    role: 'farmer',
    region: 'Tiptur, Tumakuru',
    plan: 'Free',
    kycStatus: 'Verified',
    lastActive: '5h ago',
    status: 'Active',
    modules: [...DEFAULT_ROLE_MODULES.farmer],
  },
  {
    id: 'usr-12',
    name: 'Basavaraj Patil',
    phoneOrEmail: '+91 97410 66219',
    role: 'farmer',
    region: 'Davanagere, Karnataka',
    plan: 'Free',
    kycStatus: 'Pending',
    lastActive: '2d ago',
    status: 'Suspended',
    modules: [...DEFAULT_ROLE_MODULES.farmer],
  },
];

const INITIAL_MARKETPLACES: MarketplaceEntry[] = [
  {
    id: 'mkt-1',
    name: 'APMC Thirthahalli',
    type: 'APMC',
    district: 'Shivamogga',
    state: 'Karnataka',
    pincode: '577432',
    commodities: 'Arecanut, Black Pepper',
    status: 'Active',
  },
  {
    id: 'mkt-2',
    name: 'MAMCOS Shivamogga',
    type: 'MAMCOS',
    district: 'Shivamogga',
    state: 'Karnataka',
    pincode: '577201',
    commodities: 'Arecanut (Rashi, Bette, Chali)',
    status: 'Active',
  },
  {
    id: 'mkt-3',
    name: 'APMC Sirsi',
    type: 'APMC',
    district: 'Uttara Kannada',
    state: 'Karnataka',
    pincode: '581401',
    commodities: 'Arecanut, Pepper, Cardamom',
    status: 'Active',
  },
  {
    id: 'mkt-4',
    name: 'Sagar FPO Collection Center',
    type: 'FPO Hub',
    district: 'Shivamogga',
    state: 'Karnataka',
    pincode: '577401',
    commodities: 'Arecanut, Ginger',
    status: 'Pending',
  },
];

const INITIAL_WORKFLOW: WorkflowTask[] = [
  {
    id: 'wf-1',
    title: 'Verify APMC Thirthahalli daily feed',
    detail: 'Check unit consistency (Rs./Quintal) and AUTO-V1 evidence hash.',
    meta: 'Marketplace · Feed QA',
    dueLabel: '09:30 AM – 11:00 AM',
    stage: 'todo',
    progress: 25,
    board: 'marketplace',
  },
  {
    id: 'wf-2',
    title: 'Onboard Sagar FPO Hub profile',
    detail: 'Confirm pincode, commodity catalog, and authorized operator role.',
    meta: 'Marketplace · Onboarding',
    dueLabel: '11:30 AM – 01:00 PM',
    stage: 'in_progress',
    progress: 65,
    board: 'marketplace',
  },
  {
    id: 'wf-3',
    title: 'MAMCOS Shivamogga branch sync',
    detail: 'Rashi, Bette, and Chali branch rates validated against source.',
    meta: 'Marketplace · Verified',
    dueLabel: 'Completed Today',
    stage: 'done',
    progress: 100,
    board: 'marketplace',
  },
  {
    id: 'wf-4',
    title: 'Arecanut Rashi spread check',
    detail: 'Compare Thirthahalli APMC vs. MAMCOS Shivamogga before bidding.',
    meta: 'Trader Desk · Preview',
    dueLabel: '10:00 AM – 12:00 PM',
    stage: 'todo',
    progress: 30,
    board: 'trader',
  },
  {
    id: 'wf-5',
    title: 'Sirsi Black Pepper lot review',
    detail: 'Review grade documentation and arrival dates from verified records.',
    meta: 'Trader Desk · Preview',
    dueLabel: '02:00 PM – 03:30 PM',
    stage: 'in_progress',
    progress: 70,
    board: 'trader',
  },
  {
    id: 'wf-6',
    title: 'Watchlist alert threshold check',
    detail: 'Track verified modal price movement across saved Karnataka mandis.',
    meta: 'Trader Desk · Active',
    dueLabel: 'Verified Active',
    stage: 'done',
    progress: 100,
    board: 'trader',
  },
];

const INITIAL_BLOGS: BlogPost[] = [
  {
    id: 'blog-1',
    title: 'How to Read APMC & MAMCOS Arecanut Modal Prices Before Selling',
    slug: 'read-apmc-mamcos-arecanut-modal-prices',
    category: 'Market Guide',
    metaTitle: 'Read APMC & MAMCOS Arecanut Prices | KRUSHIK AI',
    metaDescription:
      'Learn how farmers compare modal, minimum, and maximum arecanut rates across Karnataka mandis before choosing when to sell.',
    keywords: 'arecanut mandi price, APMC Thirthahalli, MAMCOS rates, Karnataka',
    body: 'Compare verified modal prices alongside arrivals and variety grades (Rashi, Bette, Chali) before locking your sale.',
    status: 'Published',
    updatedAt: '2026-12-05',
  },
  {
    id: 'blog-2',
    title: 'Post-Harvest Moisture Management for Better Rashi Grade Realization',
    slug: 'post-harvest-moisture-management-rashi-grade',
    category: 'Agronomy',
    metaTitle: 'Rashi Arecanut Moisture & Grading Guide | KRUSHIK AI',
    metaDescription:
      'Practical drying and storage checklist for Karnataka growers to protect kernel quality and avoid price deductions.',
    keywords: 'arecanut drying, Rashi grade, post-harvest storage',
    body: 'Proper solar drying and moisture checks help preserve colour and weight consistency during peak market arrivals.',
    status: 'Draft',
    updatedAt: '2026-12-04',
  },
];

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function formatInr(value: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)}`;
}

function NavIcon({
  id,
  size = 18,
}: {
  id: NavSection | 'leaf' | 'search' | 'bell' | 'sync' | 'export' | 'clock' | 'logout' | 'menu';
  size?: number;
}) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (id) {
    case 'leaf':
      return (
        <svg {...props}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
    case 'overview':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'agents':
      return (
        <svg {...props}>
          <path d="M12 2v4" />
          <rect x="4" y="6" width="16" height="12" rx="3" />
          <circle cx="9" cy="12" r="1.2" />
          <circle cx="15" cy="12" r="1.2" />
          <path d="M9 18v3" />
          <path d="M15 18v3" />
        </svg>
      );
    case 'marketplaces':
      return (
        <svg {...props}>
          <path d="M3 9l2.45-4.9A2 2 0 0 1 7.24 3h9.52a2 2 0 0 1 1.8 1.1L21 9" />
          <path d="M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Z" />
          <path d="M9 21v-6h6v6" />
        </svg>
      );
    case 'trader':
      return (
        <svg {...props}>
          <path d="M17 3l4 4-4 4" />
          <path d="M3 7h18" />
          <path d="M7 21l-4-4 4-4" />
          <path d="M21 17H3" />
        </svg>
      );
    case 'users':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'rbac':
      return (
        <svg {...props}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'payments':
      return (
        <svg {...props}>
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <line x1="2" y1="10" x2="22" y2="10" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...props}>
          <path d="M3 3v18h18" />
          <path d="M18 17V9" />
          <path d="M13 17V5" />
          <path d="M8 17v-3" />
        </svg>
      );
    case 'blogs':
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...props}>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      );
    case 'sync':
      return (
        <svg {...props}>
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 16h5v5" />
        </svg>
      );
    case 'export':
      return (
        <svg {...props}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 14" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...props}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...props}>
          <line x1="4" y1="7" x2="20" y2="7" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="17" x2="20" y2="17" />
        </svg>
      );
  }
}

function SegmentedSemiGauge({
  percent,
  label,
  activeColor = '#42b72a',
  trackColor = '#e6ece3',
}: {
  percent: number;
  label: string;
  activeColor?: string;
  trackColor?: string;
}) {
  const segments = 24;
  const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * segments);
  const cx = 110;
  const cy = 104;
  const rInner = 68;
  const rOuter = 90;

  return (
    <div style={{ position: 'relative', width: 220, height: 120, margin: '0 auto' }}>
      <svg width="220" height="120" viewBox="0 0 220 120">
        {Array.from({ length: segments }).map((_, idx) => {
          const angleDeg = 180 - (idx / (segments - 1)) * 180;
          const rad = (angleDeg * Math.PI) / 180;
          const x1 = Number((cx + rInner * Math.cos(rad)).toFixed(2));
          const y1 = Number((cy - rInner * Math.sin(rad)).toFixed(2));
          const x2 = Number((cx + rOuter * Math.cos(rad)).toFixed(2));
          const y2 = Number((cy - rOuter * Math.sin(rad)).toFixed(2));
          const isFilled = idx < filled;
          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={isFilled ? activeColor : trackColor}
              strokeWidth="6.5"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 10, textAlign: 'center' }}>
        <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1 }}>
          {percent}%
        </div>
        <div style={{ fontSize: 10, color: '#788379', marginTop: 4, fontWeight: 600 }}>
          {label}
        </div>
      </div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  activeColor = '#42b72a',
  trackColor = '#e2e8e0',
}: {
  checked: boolean;
  onChange: () => void;
  activeColor?: string;
  trackColor?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      style={{
        width: 44,
        height: 24,
        borderRadius: 14,
        border: 'none',
        outline: 'none',
        padding: 3,
        backgroundColor: checked ? activeColor : trackColor,
        cursor: 'pointer',
        display: 'flex',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        alignItems: 'center',
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: '#ffffff',
          display: 'block',
        }}
      />
    </button>
  );
}

export function SuperAdminDashboardClient({
  initialWorkspace = 'superadmin',
  lockedWorkspace = false,
}: {
  initialWorkspace?: WorkspaceMode;
  lockedWorkspace?: boolean;
}) {
  const [workspace, setWorkspace] = useState<WorkspaceMode>(initialWorkspace);
  const [section, setSection] = useState<NavSection>(
    initialWorkspace === 'marketplace'
      ? 'marketplaces'
      : initialWorkspace === 'trader'
        ? 'trader'
        : 'overview',
  );
  const [submenu, setSubmenu] = useState<string>(
    SECTION_SUBMENUS[
      initialWorkspace === 'marketplace'
        ? 'marketplaces'
        : initialWorkspace === 'trader'
          ? 'trader'
          : 'overview'
    ][0].id,
  );
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [dark, setDark] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'general' | 'alerts' | 'tasks'>('general');
  const [boardView, setBoardView] = useState<'board' | 'list'>('board');
  const [activeDay, setActiveDay] = useState('THU');
  const [showAddHubForm, setShowAddHubForm] = useState(false);
  const [selectedHubId, setSelectedHubId] = useState<string>(INITIAL_MARKETPLACES[0].id);

  /* Settings state across all 4 submenus */
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [sessionTimeout, setSessionTimeout] = useState('2h');
  const [notifFeedAlerts, setNotifFeedAlerts] = useState(true);
  const [notifHubReviews, setNotifHubReviews] = useState(true);
  const [notifRbacChanges, setNotifRbacChanges] = useState(true);
  const [notifOllamaAlerts, setNotifOllamaAlerts] = useState(false);
  const [autoV1Strict, setAutoV1Strict] = useState(true);
  const [noFakeDataGuard, setNoFakeDataGuard] = useState(true);
  const [defaultNewRole, setDefaultNewRole] = useState<RoleId>('farmer');

  /* Agents state */
  const [agents, setAgents] = useState<AgentItem[]>(INITIAL_AGENTS);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(INITIAL_AGENTS[0].id);
  const [automations, setAutomations] = useState<AutomationRule[]>(INITIAL_AUTOMATIONS);

  /* RBAC Simulator state */
  const [simRole, setSimRole] = useState<RoleId>('marketplace_manager');
  const [simModule, setSimModule] = useState<ModuleId>('marketplace');
  const [simAction, setSimAction] = useState<PermissionAction>('approve');

  /* Live verified prices */
  const [livePrices, setLivePrices] = useState<LivePriceRow[]>([]);
  const [pricesStatus, setPricesStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  /* Users, Payments, Settlements, Marketplaces, Workflows, Blogs */
  const [users, setUsers] = useState<ManagedUser[]>(INITIAL_USERS);
  const [payments, setPayments] = useState<PaymentRecord[]>(INITIAL_PAYMENTS);
  const [settlements, setSettlements] = useState<SettlementItem[]>(INITIAL_SETTLEMENTS);
  const [roleFilter, setRoleFilter] = useState<'all' | RoleId>('all');
  const [newUserName, setNewUserName] = useState('');
  const [newUserContact, setNewUserContact] = useState('');
  const [newUserRegion, setNewUserRegion] = useState('Shivamogga, Karnataka');
  const [newUserRole, setNewUserRole] = useState<RoleId>('trader');

  const [marketplaces, setMarketplaces] = useState<MarketplaceEntry[]>(INITIAL_MARKETPLACES);
  const [mktName, setMktName] = useState('');
  const [mktType, setMktType] = useState<MarketplaceEntry['type']>('APMC');
  const [mktDistrict, setMktDistrict] = useState('');
  const [mktState, setMktState] = useState('Karnataka');
  const [mktPincode, setMktPincode] = useState('');
  const [mktCommodities, setMktCommodities] = useState('');
  const [workflows, setWorkflows] = useState<WorkflowTask[]>(INITIAL_WORKFLOW);

  const [blogs, setBlogs] = useState<BlogPost[]>(INITIAL_BLOGS);
  const [blogTitle, setBlogTitle] = useState('');
  const [blogCategory, setBlogCategory] = useState('Market Guide');
  const [blogMetaTitle, setBlogMetaTitle] = useState('');
  const [blogMetaDesc, setBlogMetaDesc] = useState('');
  const [blogKeywords, setBlogKeywords] = useState('');
  const [blogBody, setBlogBody] = useState('');

  /* Local Ollama AI */
  const [ollamaStatus, setOllamaStatus] = useState<{
    connected: boolean;
    models: string[];
    message?: string;
  }>({ connected: false, models: [] });
  const [ollamaModel, setOllamaModel] = useState('llama3.2');
  const [ollamaTask, setOllamaTask] = useState<'blog_seo' | 'rbac_audit' | 'market_brief'>('market_brief');
  const [ollamaPrompt, setOllamaPrompt] = useState(INITIAL_AGENTS[0].samplePrompt);
  const [ollamaOutput, setOllamaOutput] = useState('');
  const [ollamaLoading, setOllamaLoading] = useState(false);
  const [ollamaError, setOllamaError] = useState('');

  const activeRole: RoleId =
    workspace === 'superadmin'
      ? 'superadmin'
      : workspace === 'marketplace'
        ? 'marketplace_manager'
        : 'trader';

  const activeModules = DEFAULT_ROLE_MODULES[activeRole];

  const selectSection = (nextSection: NavSection, nextSubmenu?: string) => {
    setSection(nextSection);
    setSubmenu(nextSubmenu ?? SECTION_SUBMENUS[nextSection][0].id);
  };

  const loadLivePrices = () => {
    setPricesStatus('loading');
    fetch('/api/market-intelligence/prices?page=1&limit=40', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('API unavailable'))))
      .then((body) => {
        const rows = Array.isArray(body?.data)
          ? body.data
          : Array.isArray(body?.data?.records)
            ? body.data.records
            : Array.isArray(body?.records)
              ? body.records
              : [];
        const verified = rows.filter(
          (item: LivePriceRow) => item && item.verificationStatus === 'verified',
        );
        setLivePrices(verified);
        setPricesStatus('ready');
      })
      .catch(() => {
        setLivePrices([]);
        setPricesStatus('unavailable');
      });
  };

  useEffect(() => {
    loadLivePrices();
    fetch('/api/superadmin/ollama', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        setOllamaStatus({
          connected: Boolean(data.connected),
          models: Array.isArray(data.models) ? data.models : [],
          message: data.message,
        });
        if (data.defaultModel) setOllamaModel(data.defaultModel);
      })
      .catch(() => {
        setOllamaStatus({
          connected: false,
          models: [],
          message: 'Local Ollama API check unavailable.',
        });
      });
  }, []);

  const priceTrends = useMemo(() => {
    const groups: Record<string, LivePriceRow[]> = {};
    for (const r of livePrices) {
      if (r.modalPrice == null) continue;
      const key = `${r.commodity}|${r.market}|${r.variety || ''}|${r.priceUnit || ''}`.toLowerCase();
      if (!groups[key]) groups[key] = [];
      groups[key].push(r);
    }
    const map: Record<string, { dir: 'up' | 'down' | 'flat'; pct: number; delta: number }> = {};
    for (const list of Object.values(groups)) {
      const sorted = [...list].sort((a, b) => a.priceDate.localeCompare(b.priceDate));
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        if (!prev.modalPrice || !curr.modalPrice || prev.priceDate === curr.priceDate) continue;
        const delta = curr.modalPrice - prev.modalPrice;
        const pct = (delta / prev.modalPrice) * 100;
        map[curr.id] = {
          dir: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat',
          pct,
          delta,
        };
      }
    }
    return map;
  }, [livePrices]);

  const navItems: { id: NavSection; label: string; allowed: boolean }[] = useMemo(
    () => [
      { id: 'overview', label: 'Overview', allowed: true },
      {
        id: 'agents',
        label: 'AI Agents',
        allowed: canPerform(activeRole, activeModules, 'ai_assistant', 'view'),
      },
      {
        id: 'marketplaces',
        label: 'Marketplaces',
        allowed: canPerform(activeRole, activeModules, 'marketplace', 'view'),
      },
      {
        id: 'trader',
        label: 'Trader Desk',
        allowed: canPerform(activeRole, activeModules, 'trade', 'view'),
      },
      {
        id: 'users',
        label: 'Users',
        allowed: (['superadmin', 'admin'] as RoleId[]).includes(activeRole),
      },
      {
        id: 'payments',
        label: 'Payments',
        allowed: canPerform(activeRole, activeModules, 'payments', 'view'),
      },
      {
        id: 'reports',
        label: 'Reports',
        allowed: canPerform(activeRole, activeModules, 'reports', 'view'),
      },
      {
        id: 'rbac',
        label: 'RBAC Matrix',
        allowed: (['superadmin', 'admin', 'marketplace_manager'] as RoleId[]).includes(activeRole),
      },
      {
        id: 'blogs',
        label: 'Blog & SEO',
        allowed: canPerform(activeRole, activeModules, 'blog_cms', 'view'),
      },
      { id: 'settings', label: 'Settings', allowed: true },
    ],
    [activeRole, activeModules],
  );

  const visibleNav = navItems.filter((item) => item.allowed);

  useEffect(() => {
    if (!visibleNav.some((item) => item.id === section)) {
      const fallback = visibleNav[0]?.id ?? 'overview';
      setSection(fallback);
      setSubmenu(SECTION_SUBMENUS[fallback][0].id);
    }
  }, [workspace, visibleNav, section]);

  const filteredUsers = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.phoneOrEmail.toLowerCase().includes(q) ||
        u.region.toLowerCase().includes(q)
      );
    });
  }, [users, globalSearch, roleFilter]);

  const filteredPrices = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return livePrices;
    return livePrices.filter(
      (r) =>
        r.commodity.toLowerCase().includes(q) ||
        r.market.toLowerCase().includes(q) ||
        (r.district || '').toLowerCase().includes(q) ||
        (r.variety || '').toLowerCase().includes(q),
    );
  }, [livePrices, globalSearch]);

  const moduleCoverage = useMemo(
    () =>
      ALL_MODULES.map((mod) => ({
        ...mod,
        count: users.filter((u) => u.modules.includes(mod.id)).length,
      })),
    [users],
  );

  const maxModuleCount = Math.max(1, ...moduleCoverage.map((m) => m.count));

  const readinessPct = Math.round(
    (users.filter((u) => u.status === 'Active').length / Math.max(1, users.length)) * 100,
  );

  const selectedHub = marketplaces.find((m) => m.id === selectedHubId) ?? marketplaces[0] ?? null;
  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0];

  function toggleUserModule(userId: string, moduleId: ModuleId) {
    if (activeRole !== 'superadmin') return;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== userId || u.role === 'superadmin') return u;
        const has = u.modules.includes(moduleId);
        return {
          ...u,
          modules: has ? u.modules.filter((m) => m !== moduleId) : [...u.modules, moduleId],
        };
      }),
    );
  }

  function changeUserRole(userId: string, nextRole: RoleId) {
    if (activeRole !== 'superadmin') return;
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, role: nextRole, modules: [...DEFAULT_ROLE_MODULES[nextRole]] } : u,
      ),
    );
  }

  function toggleUserStatus(userId: string) {
    if (activeRole !== 'superadmin') return;
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId && u.role !== 'superadmin'
          ? { ...u, status: u.status === 'Active' ? 'Suspended' : 'Active' }
          : u,
      ),
    );
  }

  function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    if (activeRole !== 'superadmin' || !newUserName.trim() || !newUserContact.trim()) return;
    setUsers((prev) => [
      {
        id: `usr-${Date.now()}`,
        name: newUserName.trim(),
        phoneOrEmail: newUserContact.trim(),
        role: newUserRole,
        region: newUserRegion.trim() || 'Karnataka',
        plan: newUserRole === 'farmer' ? 'Free' : 'Pro',
        kycStatus: 'Pending',
        lastActive: 'Just added',
        status: 'Active',
        modules: [...DEFAULT_ROLE_MODULES[newUserRole]],
      },
      ...prev,
    ]);
    setNewUserName('');
    setNewUserContact('');
    setSubmenu('directory');
  }

  function handleAddMarketplace(e: React.FormEvent) {
    e.preventDefault();
    if (!canPerform(activeRole, activeModules, 'marketplace', 'create')) return;
    if (!mktName.trim() || !mktDistrict.trim()) return;
    const newId = `mkt-${Date.now()}`;
    setMarketplaces((prev) => [
      {
        id: newId,
        name: mktName.trim(),
        type: mktType,
        district: mktDistrict.trim(),
        state: mktState.trim() || 'Karnataka',
        pincode: mktPincode.trim() || '—',
        commodities: mktCommodities.trim() || 'Arecanut',
        status: activeRole === 'superadmin' ? 'Active' : 'Pending',
      },
      ...prev,
    ]);
    setSelectedHubId(newId);
    setMktName('');
    setMktDistrict('');
    setMktPincode('');
    setMktCommodities('');
    setShowAddHubForm(false);
  }

  function advanceWorkflow(taskId: string) {
    setWorkflows((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const nextStage =
          t.stage === 'todo' ? 'in_progress' : t.stage === 'in_progress' ? 'done' : 'todo';
        return {
          ...t,
          stage: nextStage,
          progress: nextStage === 'todo' ? 25 : nextStage === 'in_progress' ? 70 : 100,
        };
      }),
    );
  }

  function handleCreateBlog(e: React.FormEvent, publish: boolean) {
    e.preventDefault();
    if (!blogTitle.trim()) return;
    setBlogs((prev) => [
      {
        id: `blog-${Date.now()}`,
        title: blogTitle.trim(),
        slug: slugify(blogTitle),
        category: blogCategory,
        metaTitle: (blogMetaTitle.trim() || blogTitle.trim()).slice(0, 60),
        metaDescription: (blogMetaDesc.trim() || blogBody.trim().slice(0, 155)).slice(0, 160),
        keywords: blogKeywords.trim() || 'krushik ai, mandi prices, agriculture',
        body: blogBody.trim(),
        status: publish ? 'Published' : 'Draft',
        updatedAt: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
    setBlogTitle('');
    setBlogMetaTitle('');
    setBlogMetaDesc('');
    setBlogKeywords('');
    setBlogBody('');
    setSubmenu('posts');
  }

  async function runOllama(overridePrompt?: string, overrideTask?: 'blog_seo' | 'rbac_audit' | 'market_brief') {
    const promptToSend = (overridePrompt ?? ollamaPrompt).trim();
    if (!promptToSend) return;
    setOllamaLoading(true);
    setOllamaError('');
    try {
      const res = await fetch('/api/superadmin/ollama', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToSend,
          model: ollamaModel,
          task: overrideTask ?? ollamaTask,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Local Ollama request failed.');
      }
      setOllamaOutput(data.output || '');
    } catch (err) {
      setOllamaError(err instanceof Error ? err.message : 'Unable to reach local Ollama.');
    } finally {
      setOllamaLoading(false);
    }
  }

  /* GoAgri Design Tokens */
  const canvas = dark ? '#0d140f' : '#f6f7f5';
  const surface = dark ? '#141e17' : '#ffffff';
  const subtle = dark ? '#1b281f' : '#f7f8f6';
  const border = dark ? '#243529' : '#ebeeea';
  const ink = dark ? '#eff5ef' : '#181c18';
  const muted = dark ? '#92a395' : '#748075';
  const greenVibrant = '#42b72a';
  const greenPastelBar = dark ? '#2a4d2c' : '#a9e48a';
  const mintSurface = dark ? '#182b1c' : '#eef9e3';
  const yellowInsightBg = dark ? '#2f3817' : '#f1f7a3';
  const yellowInsightInk = dark ? '#eef7b5' : '#323c12';
  const darkPill = dark ? '#8dcc51' : '#191c1a';
  const darkPillInk = dark ? '#111d11' : '#ffffff';

  const workspaceLabel =
    workspace === 'superadmin'
      ? 'SuperAdmin Monitoring'
      : workspace === 'marketplace'
        ? 'Marketplace Operations'
        : 'Trader Desk';

  const activeBoardTasks = workflows.filter((w) =>
    section === 'trader' ? w.board === 'trader' : w.board === 'marketplace',
  );

  const simAllowed = canPerform(simRole, DEFAULT_ROLE_MODULES[simRole], simModule, simAction);

  const notifications = [
    {
      id: 'n1',
      initials: 'AF',
      avatarBg: '#42b72a',
      actor: 'AUTO-V1 Feed',
      action:
        pricesStatus === 'ready'
          ? `verified ${livePrices.length} mandi price records`
          : 'is in standby — start local API on port 3001',
      type: 'alerts' as const,
      time: 'Just now',
      fileChip: 'Verified_Mandi_Feed.json',
    },
    {
      id: 'n2',
      initials: 'SH',
      avatarBg: '#f59e0b',
      actor: 'Shivamogga Hub Ops',
      action: 'submitted Sagar FPO Hub for verification',
      type: 'tasks' as const,
      time: '12 mins ago',
      fileChip: 'Sagar_FPO_Profile.pdf',
    },
    {
      id: 'n3',
      initials: 'AG',
      avatarBg: '#2563eb',
      actor: 'Agent Roster',
      action: `${agents.filter((a) => a.enabled).length}/${agents.length} local Ollama agents active under ${ROLE_LABELS[activeRole]}`,
      type: 'general' as const,
      time: 'Today',
      fileChip: '',
    },
  ].filter((n) => notifTab === 'general' || n.type === notifTab);

  const currentSubmenus = SECTION_SUBMENUS[section];

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        backgroundColor: canvas,
        color: ink,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      {/* Expandable GoAgri Left Sidebar with Nested Submenus */}
      <aside
        aria-label="Workspace Navigation"
        style={{
          width: sidebarExpanded ? 228 : 62,
          flexShrink: 0,
          backgroundColor: surface,
          borderRight: `1px solid ${border}`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: sidebarExpanded ? '14px 12px' : '14px 0',
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflowY: 'auto',
          transition: 'width 160ms ease',
        }}
        className="ka-sidebar"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {/* Brand + Collapse Toggle */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarExpanded ? 'space-between' : 'center',
              padding: sidebarExpanded ? '2px 4px 12px' : '0 0 12px',
              borderBottom: `1px solid ${border}`,
              marginBottom: 6,
            }}
          >
            <Link
              href="/"
              title="KRUSHIK AI"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 9,
                textDecoration: 'none',
                color: ink,
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: greenVibrant,
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <NavIcon id="leaf" size={18} />
              </span>
              {sidebarExpanded ? (
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14, letterSpacing: -0.2 }}>KRUSHIK AI</div>
                  <div style={{ fontSize: 9, color: muted, fontWeight: 700 }}>RBAC WORKSPACE</div>
                </div>
              ) : null}
            </Link>

            {sidebarExpanded ? (
              <button
                type="button"
                title="Collapse sidebar"
                onClick={() => setSidebarExpanded(false)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  border: `1px solid ${border}`,
                  backgroundColor: subtle,
                  color: muted,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <NavIcon id="menu" size={14} />
              </button>
            ) : null}
          </div>

          {!sidebarExpanded ? (
            <button
              type="button"
              title="Expand menu & submenus"
              onClick={() => setSidebarExpanded(true)}
              style={{
                width: 38,
                height: 34,
                margin: '0 auto 6px',
                borderRadius: 10,
                border: `1px solid ${border}`,
                backgroundColor: subtle,
                color: muted,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <NavIcon id="menu" size={15} />
            </button>
          ) : null}

          {visibleNav.map((item) => {
            const active = section === item.id;
            const subs = SECTION_SUBMENUS[item.id];
            return (
              <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <button
                  type="button"
                  title={item.label}
                  onClick={() => selectSection(item.id)}
                  style={{
                    width: sidebarExpanded ? '100%' : 38,
                    height: 38,
                    margin: sidebarExpanded ? 0 : '0 auto',
                    padding: sidebarExpanded ? '0 11px' : 0,
                    borderRadius: 11,
                    border: 'none',
                    outline: 'none',
                    cursor: 'pointer',
                    backgroundColor: active ? darkPill : 'transparent',
                    color: active ? darkPillInk : muted,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: sidebarExpanded ? 'space-between' : 'center',
                    fontSize: 12,
                    fontWeight: active ? 700 : 600,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <NavIcon id={item.id} size={16} />
                    {sidebarExpanded ? <span>{item.label}</span> : null}
                  </span>
                  {sidebarExpanded && subs.length > 0 ? (
                    <span style={{ fontSize: 10, opacity: 0.7 }}>{active ? '▾' : '▸'}</span>
                  ) : null}
                </button>

                {/* Nested Submenu Items inside Expanded Sidebar */}
                {sidebarExpanded && active ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      paddingLeft: 26,
                      marginBottom: 4,
                    }}
                  >
                    {subs.map((sub) => {
                      const subActive = submenu === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSubmenu(sub.id)}
                          style={{
                            textAlign: 'left',
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: 'none',
                            outline: 'none',
                            cursor: 'pointer',
                            fontSize: 11,
                            fontWeight: subActive ? 700 : 500,
                            backgroundColor: subActive ? mintSurface : 'transparent',
                            color: subActive ? '#1e7e25' : muted,
                          }}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div
          style={{
            borderTop: `1px solid ${border}`,
            paddingTop: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <Link
            href="/login"
            title="Switch Workspace Account"
            style={{
              height: 36,
              padding: sidebarExpanded ? '0 11px' : 0,
              borderRadius: 10,
              color: muted,
              display: 'flex',
              alignItems: 'center',
              justifyContent: sidebarExpanded ? 'flex-start' : 'center',
              gap: 10,
              textDecoration: 'none',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <NavIcon id="logout" size={16} />
            {sidebarExpanded ? <span>Switch Role Login</span> : null}
          </Link>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '10px 22px',
            backgroundColor: surface,
            borderBottom: `1px solid ${border}`,
            position: 'sticky',
            top: 0,
            zIndex: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: -0.2 }}>
              {workspaceLabel}
            </div>

            {!lockedWorkspace ? (
              <div
                role="tablist"
                aria-label="RBAC Workspace Mode"
                style={{
                  display: 'inline-flex',
                  backgroundColor: subtle,
                  border: `1px solid ${border}`,
                  borderRadius: 20,
                  padding: 3,
                  gap: 2,
                }}
              >
                {(
                  [
                    { id: 'superadmin', label: 'SuperAdmin' },
                    { id: 'marketplace', label: 'Marketplace' },
                    { id: 'trader', label: 'Trader' },
                  ] as { id: WorkspaceMode; label: string }[]
                ).map((w) => {
                  const active = workspace === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWorkspace(w.id);
                        const nextSec: NavSection =
                          w.id === 'marketplace'
                            ? 'marketplaces'
                            : w.id === 'trader'
                              ? 'trader'
                              : 'overview';
                        selectSection(nextSec);
                      }}
                      style={{
                        border: 'none',
                        outline: 'none',
                        borderRadius: 16,
                        padding: '4px 11px',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        backgroundColor: active ? darkPill : 'transparent',
                        color: active ? darkPillInk : muted,
                      }}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: greenVibrant,
                  backgroundColor: mintSurface,
                  padding: '4px 10px',
                  borderRadius: 14,
                }}
              >
                {ROLE_LABELS[activeRole]} · Scoped
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 20,
                border: `1px solid ${border}`,
                backgroundColor: subtle,
                color: muted,
              }}
            >
              <NavIcon id="search" size={14} />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search"
                style={{
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: ink,
                  fontSize: 12,
                  width: 140,
                }}
              />
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 20,
                border: `1px solid ${border}`,
                backgroundColor: surface,
                fontSize: 11,
                fontWeight: 600,
                color: muted,
              }}
            >
              <NavIcon id="clock" size={13} />
              <span>IST Live</span>
            </div>

            <button
              type="button"
              onClick={loadLivePrices}
              title="Sync Verified Market Feed"
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                border: `1px solid ${border}`,
                backgroundColor: surface,
                color: muted,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <NavIcon id="sync" size={14} />
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 20,
                border: `1px solid ${border}`,
                backgroundColor: notificationsOpen ? darkPill : surface,
                color: notificationsOpen ? darkPillInk : ink,
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <NavIcon id="bell" size={14} />
              <span>Notification</span>
              <span
                style={{
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  fontSize: 9,
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 4px',
                }}
              >
                {notifications.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              title="Toggle Light / Dark Theme"
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                border: `1px solid ${border}`,
                backgroundColor: surface,
                color: ink,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {dark ? '☀' : '☾'}
            </button>
          </div>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 304px',
            gap: 18,
            padding: 20,
            maxWidth: 1460,
            width: '100%',
            margin: '0 auto',
          }}
          className="ka-main-grid"
        >
          <main style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Page Heading + Submenu Bar */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: -0.4 }}>
                    {visibleNav.find((n) => n.id === section)?.label ?? 'Overview'}
                  </h1>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: muted }}>
                    {currentSubmenus.find((s) => s.id === submenu)?.label} · RBAC-enforced KRUSHIK AI workspace
                  </p>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {section === 'marketplaces' &&
                  canPerform(activeRole, activeModules, 'marketplace', 'create') ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmenu('directory');
                        setShowAddHubForm((v) => !v);
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: 'none',
                        backgroundColor: darkPill,
                        color: darkPillInk,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      + Add Hub
                    </button>
                  ) : null}
                  {section === 'agents' ? (
                    <button
                      type="button"
                      onClick={() => setSubmenu('console')}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: 'none',
                        backgroundColor: darkPill,
                        color: darkPillInk,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Run Local Agent
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Universal Horizontal Submenu Bar */}
              <div
                role="tablist"
                aria-label="Section Submenus"
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  padding: 5,
                  borderRadius: 14,
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                }}
              >
                {currentSubmenus.map((sub) => {
                  const active = submenu === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setSubmenu(sub.id)}
                      style={{
                        border: 'none',
                        outline: 'none',
                        borderRadius: 10,
                        padding: '7px 14px',
                        fontSize: 12,
                        fontWeight: active ? 700 : 600,
                        cursor: 'pointer',
                        backgroundColor: active ? mintSurface : 'transparent',
                        color: active ? '#1e7e25' : muted,
                      }}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* KPI Strip */}
            <section
              aria-label="Key Metrics"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                gap: 12,
              }}
            >
              <article
                style={{
                  borderRadius: 16,
                  padding: '16px 18px',
                  backgroundColor: greenVibrant,
                  color: '#ffffff',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.92 }}>
                  Verified Price Records
                </div>
                <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: -0.8, marginTop: 10 }}>
                  {pricesStatus === 'loading' ? '…' : livePrices.length}
                </div>
                <div style={{ fontSize: 11, opacity: 0.9, marginTop: 6 }}>
                  {pricesStatus === 'ready' ? 'AUTO-V1 live from API' : 'Local API standby (:3001)'}
                </div>
              </article>

              <article
                style={{
                  borderRadius: 16,
                  padding: '16px 18px',
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, color: muted }}>Active AI Agents</div>
                <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.8, marginTop: 10 }}>
                  {agents.filter((a) => a.enabled).length}
                  <span style={{ fontSize: 14, color: muted, fontWeight: 500 }}>/{agents.length}</span>
                </div>
                <div style={{ fontSize: 11, color: muted, marginTop: 6 }}>
                  {ollamaStatus.connected ? 'Ollama Connected' : 'Local Ollama Standby'}
                </div>
              </article>

              <article
                style={{
                  borderRadius: 16,
                  padding: '16px 18px',
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, color: muted }}>Active Marketplaces</div>
                <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.8, marginTop: 10 }}>
                  {marketplaces.filter((m) => m.status === 'Active').length}
                  <span style={{ fontSize: 14, color: muted, fontWeight: 500 }}>/{marketplaces.length}</span>
                </div>
                <div style={{ fontSize: 11, color: muted, marginTop: 6 }}>APMC · MAMCOS · FPO</div>
              </article>

              <article
                style={{
                  borderRadius: 16,
                  padding: '16px 18px',
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 600, color: muted }}>RBAC Users</div>
                <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: -0.8, marginTop: 10 }}>
                  {users.length}
                </div>
                <div style={{ fontSize: 11, color: muted, marginTop: 6 }}>
                  {users.filter((u) => u.role === 'trader').length} trader ·{' '}
                  {users.filter((u) => u.role === 'marketplace_manager').length} hub ops
                </div>
              </article>
            </section>

            {/* ================= 1. OVERVIEW SUBMENUS ================= */}
            {section === 'overview' && submenu === 'dashboard' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                    gap: 14,
                  }}
                >
                  <section
                    style={{
                      backgroundColor: surface,
                      border: `1px solid ${border}`,
                      borderRadius: 18,
                      padding: 18,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                      <div>
                        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                          Module Entitlement Distribution
                        </h2>
                        <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                          Users assigned per KRUSHIK AI module
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: greenVibrant,
                          backgroundColor: mintSurface,
                          padding: '3px 9px',
                          borderRadius: 12,
                        }}
                      >
                        {ALL_MODULES.length} Modules
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-end',
                        justifyContent: 'space-between',
                        gap: 8,
                        height: 164,
                        paddingTop: 18,
                      }}
                    >
                      {moduleCoverage.map((mod) => {
                        const isPeak = mod.count === maxModuleCount;
                        const pct = Math.max(18, Math.round((mod.count / maxModuleCount) * 100));
                        return (
                          <div
                            key={mod.id}
                            style={{
                              flex: 1,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              height: '100%',
                              justifyContent: 'flex-end',
                            }}
                          >
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: isPeak ? greenVibrant : muted,
                                backgroundColor: subtle,
                                border: `1px solid ${border}`,
                                padding: '2px 6px',
                                borderRadius: 10,
                                marginBottom: 6,
                              }}
                            >
                              {mod.count}u
                            </span>
                            <div
                              style={{
                                width: '74%',
                                height: `${pct}%`,
                                borderRadius: 9,
                                backgroundColor: isPeak ? greenVibrant : greenPastelBar,
                              }}
                            />
                            <span
                              style={{
                                fontSize: 9,
                                color: muted,
                                marginTop: 7,
                                textAlign: 'center',
                                fontWeight: 600,
                              }}
                            >
                              {mod.label.split(' ')[0]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section
                    style={{
                      backgroundColor: surface,
                      border: `1px solid ${border}`,
                      borderRadius: 18,
                      padding: 18,
                    }}
                  >
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Role Access Coverage</h2>
                    <div style={{ fontSize: 11, color: muted, marginTop: 2, marginBottom: 14 }}>
                      RBAC module footprint per operator role
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                      {(['superadmin', 'marketplace_manager', 'trader', 'fpo', 'farmer'] as RoleId[]).map(
                        (r) => {
                          const count = DEFAULT_ROLE_MODULES[r].length;
                          const pct = Math.round((count / ALL_MODULES.length) * 100);
                          return (
                            <div
                              key={r}
                              style={{
                                display: 'grid',
                                gridTemplateColumns: '124px 1fr 44px',
                                alignItems: 'center',
                                gap: 10,
                                fontSize: 12,
                              }}
                            >
                              <span style={{ fontWeight: 600 }}>{ROLE_LABELS[r]}</span>
                              <div style={{ height: 8, borderRadius: 6, backgroundColor: subtle, overflow: 'hidden' }}>
                                <div style={{ width: `${pct}%`, height: '100%', backgroundColor: greenVibrant, borderRadius: 6 }} />
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 700, color: muted, textAlign: 'right' }}>
                                {pct}%
                              </span>
                            </div>
                          );
                        },
                      )}
                    </div>
                  </section>
                </div>
              </div>
            )}

            {section === 'overview' && submenu === 'price_feed' && (
              <section
                style={{
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                  borderRadius: 18,
                  padding: 18,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                      Verified Mandi Price Feed ({filteredPrices.length})
                    </h2>
                    <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                      Filter via the top Search bar · Consecutive-date green ▲ / red ▼ trend badges
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={loadLivePrices}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 10,
                      border: `1px solid ${border}`,
                      backgroundColor: subtle,
                      color: ink,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Refresh Feed
                  </button>
                </div>

                {filteredPrices.length === 0 ? (
                  <div style={{ padding: 16, borderRadius: 12, backgroundColor: subtle, border: `1px solid ${border}`, fontSize: 12, color: muted }}>
                    {pricesStatus === 'loading'
                      ? 'Checking local verified market feed…'
                      : 'No live verified records loaded. Start `pnpm dev:api` to stream real mandi prices — sample prices are never fabricated.'}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ borderBottom: `1px solid ${border}`, textAlign: 'left', color: muted, fontSize: 10 }}>
                          <th style={{ padding: '8px 6px' }}>COMMODITY</th>
                          <th style={{ padding: '8px 6px' }}>MANDI</th>
                          <th style={{ padding: '8px 6px' }}>DATE</th>
                          <th style={{ padding: '8px 6px' }}>MODAL PRICE</th>
                          <th style={{ padding: '8px 6px' }}>TREND</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPrices.slice(0, 20).map((row) => {
                          const tr = priceTrends[row.id];
                          return (
                            <tr key={row.id} style={{ borderBottom: `1px solid ${border}` }}>
                              <td style={{ padding: '10px 6px', fontWeight: 700 }}>
                                {row.commodity}
                                <div style={{ fontSize: 10, color: muted, fontWeight: 500 }}>{row.variety || 'Standard'}</div>
                              </td>
                              <td style={{ padding: '10px 6px' }}>
                                {row.market}
                                <div style={{ fontSize: 10, color: muted }}>
                                  {[row.district, row.state].filter(Boolean).join(', ')}
                                </div>
                              </td>
                              <td style={{ padding: '10px 6px', color: muted }}>{row.priceDate}</td>
                              <td style={{ padding: '10px 6px', fontWeight: 800 }}>{formatInr(row.modalPrice)}</td>
                              <td style={{ padding: '10px 6px' }}>
                                {tr ? (
                                  <span
                                    style={{
                                      padding: '3px 8px',
                                      borderRadius: 8,
                                      fontSize: 10,
                                      fontWeight: 800,
                                      backgroundColor: tr.dir === 'up' ? '#e9f7e3' : tr.dir === 'down' ? '#fdecec' : subtle,
                                      color: tr.dir === 'up' ? '#1e7e25' : tr.dir === 'down' ? '#c62828' : muted,
                                    }}
                                  >
                                    {tr.dir === 'up' ? '▲' : tr.dir === 'down' ? '▼' : '•'} {tr.pct > 0 ? '+' : ''}
                                    {tr.pct.toFixed(1)}%
                                  </span>
                                ) : (
                                  <span style={{ fontSize: 10, color: muted }}>—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {section === 'overview' && submenu === 'pipeline' && (
              <section
                style={{
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                  borderRadius: 18,
                  padding: 18,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                {[
                  {
                    title: 'Market Intelligence API (:3001)',
                    status: pricesStatus === 'ready' ? 'Connected' : 'Standby',
                    detail: `${livePrices.length} verified records available via /api/market-intelligence/prices`,
                    ok: pricesStatus === 'ready',
                  },
                  {
                    title: 'AUTO-V1 Verification Engine',
                    status: autoV1Strict ? 'Enforced' : 'Paused',
                    detail: 'Ensures only source-verified mandi prices reach mobile & web dashboards.',
                    ok: autoV1Strict,
                  },
                  {
                    title: 'Local Ollama Inference (:11434)',
                    status: ollamaStatus.connected ? 'Online' : 'Standby',
                    detail: ollamaStatus.models.length > 0 ? `Models: ${ollamaStatus.models.join(', ')}` : 'Start Ollama locally for private AI agent runs.',
                    ok: ollamaStatus.connected,
                  },
                  {
                    title: 'Zero-Fabrication Guardrail',
                    status: noFakeDataGuard ? 'Active' : 'Check',
                    detail: 'Never substitutes synthetic prices, soil readings, or fake orders when offline.',
                    ok: noFakeDataGuard,
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      backgroundColor: subtle,
                      border: `1px solid ${border}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700 }}>{card.title}</span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: 10,
                          backgroundColor: card.ok ? '#e9f7e3' : '#fef3c7',
                          color: card.ok ? '#1e7e25' : '#92400e',
                        }}
                      >
                        ● {card.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: muted, lineHeight: 1.5 }}>{card.detail}</div>
                  </div>
                ))}
              </section>
            )}

            {/* ================= 2. AI AGENTS SUBMENUS ================= */}
            {section === 'agents' && submenu === 'roster' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(250px, 0.95fr) minmax(290px, 1.25fr)',
                  gap: 14,
                }}
                className="ka-split-grid"
              >
                <section
                  style={{
                    backgroundColor: surface,
                    border: `1px solid ${border}`,
                    borderRadius: 18,
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>
                    KRUSHIK AI Agent Roster ({agents.length})
                  </div>
                  {agents.map((agt) => {
                    const selected = selectedAgent.id === agt.id;
                    return (
                      <button
                        key={agt.id}
                        type="button"
                        onClick={() => setSelectedAgentId(agt.id)}
                        style={{
                          textAlign: 'left',
                          padding: '12px 13px',
                          borderRadius: 12,
                          border: `1px solid ${selected ? greenVibrant : border}`,
                          backgroundColor: selected ? mintSurface : subtle,
                          color: ink,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>{agt.name}</span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: agt.enabled ? greenVibrant : muted,
                            }}
                          >
                            ● {agt.enabled ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: muted, marginTop: 3 }}>{agt.roleScope}</div>
                      </button>
                    );
                  })}
                </section>

                <section
                  style={{
                    backgroundColor: surface,
                    border: `1px solid ${border}`,
                    borderRadius: 18,
                    padding: 18,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: greenVibrant }}>
                          LOCAL OLLAMA AGENT · {selectedAgent.model.toUpperCase()}
                        </div>
                        <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700 }}>
                          {selectedAgent.name}
                        </h2>
                      </div>
                      <ToggleSwitch
                        checked={selectedAgent.enabled}
                        onChange={() =>
                          setAgents((prev) =>
                            prev.map((a) =>
                              a.id === selectedAgent.id ? { ...a, enabled: !a.enabled } : a,
                            ),
                          )
                        }
                      />
                    </div>

                    <p style={{ fontSize: 12, color: muted, lineHeight: 1.55, marginTop: 10 }}>
                      {selectedAgent.description}
                    </p>

                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        backgroundColor: yellowInsightBg,
                        color: yellowInsightInk,
                        fontSize: 11,
                        lineHeight: 1.5,
                      }}
                    >
                      <strong>Sample Prompt:</strong> {selectedAgent.samplePrompt}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ fontSize: 11, color: muted }}>
                      Guardrail: <strong style={{ color: ink }}>{selectedAgent.guardrail}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOllamaTask(selectedAgent.task);
                        setOllamaPrompt(selectedAgent.samplePrompt);
                        setSubmenu('console');
                      }}
                      style={{
                        padding: '8px 14px',
                        borderRadius: 10,
                        border: 'none',
                        backgroundColor: darkPill,
                        color: darkPillInk,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Launch in Run Console →
                    </button>
                  </div>
                </section>
              </div>
            )}

            {section === 'agents' && submenu === 'console' && (
              <section
                style={{
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                  borderRadius: 18,
                  padding: 18,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                      Local Ollama Agent Console
                    </h2>
                    <div style={{ fontSize: 11, color: muted }}>
                      Private local execution via 127.0.0.1:11434 · Active agent: {selectedAgent.name}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: 12,
                      fontSize: 10,
                      fontWeight: 700,
                      backgroundColor: ollamaStatus.connected ? '#e9f7e3' : '#fef3c7',
                      color: ollamaStatus.connected ? '#1e7e25' : '#92400e',
                    }}
                  >
                    {ollamaStatus.connected ? '● Ollama Online' : '○ Ollama Standby'}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                  <select
                    value={selectedAgentId}
                    onChange={(e) => {
                      const next = agents.find((a) => a.id === e.target.value);
                      setSelectedAgentId(e.target.value);
                      if (next) {
                        setOllamaTask(next.task);
                        setOllamaPrompt(next.samplePrompt);
                      }
                    }}
                    style={{ padding: 8, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                    style={{ padding: 8, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}
                  >
                    {(ollamaStatus.models.length > 0 ? ollamaStatus.models : ['llama3.2', 'qwen2.5:7b']).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  value={ollamaPrompt}
                  onChange={(e) => setOllamaPrompt(e.target.value)}
                  rows={4}
                  style={{ width: '100%', padding: 11, borderRadius: 12, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12, boxSizing: 'border-box' }}
                />

                <button
                  type="button"
                  disabled={ollamaLoading}
                  onClick={() => void runOllama()}
                  style={{
                    marginTop: 10,
                    padding: '9px 16px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: darkPill,
                    color: darkPillInk,
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {ollamaLoading ? 'Running Agent…' : `Run ${selectedAgent.name}`}
                </button>

                {ollamaError ? (
                  <div style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#fdecec', color: '#c62828', fontSize: 11 }}>
                    {ollamaError}
                  </div>
                ) : null}
                {ollamaOutput ? (
                  <pre style={{ marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: subtle, border: `1px solid ${border}`, whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.55 }}>
                    {ollamaOutput}
                  </pre>
                ) : null}
              </section>
            )}

            {section === 'agents' && submenu === 'automation' && (
              <section
                style={{
                  backgroundColor: surface,
                  border: `1px solid ${border}`,
                  borderRadius: 18,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    Scheduled Agent Automation Rules
                  </h2>
                  <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                    Toggle recurring verification &amp; audit windows managed by local agents
                  </div>
                </div>
                {automations.map((rule) => (
                  <div
                    key={rule.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      padding: '13px 15px',
                      borderRadius: 14,
                      backgroundColor: subtle,
                      border: `1px solid ${border}`,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{rule.name}</div>
                      <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                        {rule.schedule} · {rule.targetAgent}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={rule.enabled}
                      onChange={() =>
                        setAutomations((prev) =>
                          prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)),
                        )
                      }
                    />
                  </div>
                ))}
              </section>
            )}

            {/* ================= 3. MARKETPLACES SUBMENUS ================= */}
            {section === 'marketplaces' && submenu === 'directory' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {showAddHubForm &&
                canPerform(activeRole, activeModules, 'marketplace', 'create') ? (
                  <form
                    onSubmit={handleAddMarketplace}
                    style={{
                      backgroundColor: surface,
                      border: `1px solid ${border}`,
                      borderRadius: 18,
                      padding: 18,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                        Onboard New Marketplace / Mandi Hub
                      </h2>
                      <button
                        type="button"
                        onClick={() => setShowAddHubForm(false)}
                        style={{ border: 'none', background: 'transparent', color: muted, cursor: 'pointer', fontSize: 12 }}
                      >
                        Cancel
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                      <input value={mktName} onChange={(e) => setMktName(e.target.value)} placeholder="Mandi / Hub name" style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                      <select value={mktType} onChange={(e) => setMktType(e.target.value as MarketplaceEntry['type'])} style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                        <option value="APMC">APMC</option>
                        <option value="MAMCOS">MAMCOS</option>
                        <option value="Private Mandi">Private Mandi</option>
                        <option value="FPO Hub">FPO Hub</option>
                      </select>
                      <input value={mktDistrict} onChange={(e) => setMktDistrict(e.target.value)} placeholder="District" style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                      <input value={mktState} onChange={(e) => setMktState(e.target.value)} placeholder="State" style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                      <input value={mktPincode} onChange={(e) => setMktPincode(e.target.value)} placeholder="Pincode" style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                      <input value={mktCommodities} onChange={(e) => setMktCommodities(e.target.value)} placeholder="Commodities" style={{ padding: 9, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                    </div>
                    <button type="submit" style={{ marginTop: 12, padding: '9px 16px', borderRadius: 10, border: 'none', backgroundColor: darkPill, color: darkPillInk, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                      Register Hub
                    </button>
                  </form>
                ) : null}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(240px, 0.9fr) minmax(280px, 1.3fr)',
                    gap: 14,
                  }}
                  className="ka-split-grid"
                >
                  <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>Hub Directory</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div style={{ backgroundColor: greenVibrant, color: '#ffffff', borderRadius: 12, padding: '10px 12px' }}>
                        <div style={{ fontSize: 10, opacity: 0.9 }}>Active</div>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
                          {marketplaces.filter((m) => m.status === 'Active').length}
                        </div>
                      </div>
                      <div style={{ backgroundColor: subtle, border: `1px solid ${border}`, borderRadius: 12, padding: '10px 12px' }}>
                        <div style={{ fontSize: 10, color: muted }}>Pending</div>
                        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
                          {marketplaces.filter((m) => m.status === 'Pending').length}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {marketplaces.map((m) => {
                        const selected = selectedHub?.id === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedHubId(m.id)}
                            style={{
                              textAlign: 'left',
                              padding: '11px 12px',
                              borderRadius: 12,
                              border: `1px solid ${selected ? greenVibrant : border}`,
                              backgroundColor: selected ? mintSurface : subtle,
                              color: ink,
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontWeight: 700, fontSize: 13 }}>{m.name}</span>
                              <span style={{ fontSize: 10, fontWeight: 700, color: m.status === 'Active' ? greenVibrant : '#b45309' }}>
                                ● {m.status}
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: muted, marginTop: 3 }}>
                              {m.type} · {m.district}, {m.state}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {selectedHub ? (
                    <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: greenVibrant }}>{selectedHub.type} HUB PROFILE</div>
                            <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700 }}>{selectedHub.name}</h2>
                          </div>
                          <button
                            type="button"
                            disabled={!canPerform(activeRole, activeModules, 'marketplace', 'approve')}
                            onClick={() =>
                              setMarketplaces((prev) =>
                                prev.map((item) =>
                                  item.id === selectedHub.id
                                    ? { ...item, status: item.status === 'Active' ? 'Pending' : 'Active' }
                                    : item,
                                ),
                              )
                            }
                            style={{
                              border: 'none',
                              borderRadius: 10,
                              padding: '7px 12px',
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: canPerform(activeRole, activeModules, 'marketplace', 'approve') ? 'pointer' : 'default',
                              backgroundColor: selectedHub.status === 'Active' ? '#e9f7e3' : '#fef3c7',
                              color: selectedHub.status === 'Active' ? '#1e7e25' : '#92400e',
                            }}
                          >
                            {selectedHub.status === 'Active' ? '✓ Verified Active' : 'Approve Hub'}
                          </button>
                        </div>
                        <div style={{ marginTop: 14, padding: 16, borderRadius: 14, backgroundColor: mintSurface, border: `1px solid ${border}` }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: muted }}>COVERED COMMODITIES</div>
                          <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{selectedHub.commodities}</div>
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, paddingTop: 12, borderTop: `1px solid ${border}` }}>
                        <div><div style={{ fontSize: 10, color: muted }}>District</div><div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>{selectedHub.district}</div></div>
                        <div><div style={{ fontSize: 10, color: muted }}>State</div><div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>{selectedHub.state}</div></div>
                        <div><div style={{ fontSize: 10, color: muted }}>Pincode</div><div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>{selectedHub.pincode}</div></div>
                        <div><div style={{ fontSize: 10, color: muted }}>RBAC Scope</div><div style={{ fontSize: 12, fontWeight: 700, marginTop: 2, color: greenVibrant }}>{canPerform(activeRole, activeModules, 'marketplace', 'approve') ? 'Approve' : 'View'}</div></div>
                      </div>
                    </section>
                  ) : null}
                </div>
              </div>
            )}

            {section === 'marketplaces' && submenu === 'board' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Marketplace Verification Board</h2>
                    <div style={{ fontSize: 11, color: muted }}>Advance onboarding &amp; feed QA stages</div>
                  </div>
                  <div style={{ display: 'inline-flex', backgroundColor: subtle, border: `1px solid ${border}`, borderRadius: 10, padding: 3, gap: 2 }}>
                    {(['board', 'list'] as const).map((v) => (
                      <button key={v} type="button" onClick={() => setBoardView(v)} style={{ border: 'none', borderRadius: 7, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer', textTransform: 'capitalize', backgroundColor: boardView === v ? surface : 'transparent', color: boardView === v ? ink : muted }}>
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                {boardView === 'board' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                    {([{ key: 'todo', label: 'To Do', dot: '#94a3b8' }, { key: 'in_progress', label: 'In Progress', dot: '#f59e0b' }, { key: 'done', label: 'Verified', dot: greenVibrant }] as const).map((col) => {
                      const items = activeBoardTasks.filter((t) => t.stage === col.key);
                      return (
                        <div key={col.key} style={{ borderRadius: 14, backgroundColor: subtle, border: `1px solid ${border}`, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: col.dot }} />
                              {col.label}
                            </span>
                            <span style={{ color: muted }}>{items.length}</span>
                          </div>
                          {items.map((task) => (
                            <div key={task.id} style={{ backgroundColor: surface, borderRadius: 12, border: `1px solid ${border}`, padding: 12 }}>
                              <div style={{ fontSize: 13, fontWeight: 700 }}>{task.title}</div>
                              <div style={{ fontSize: 11, color: muted, marginTop: 4 }}>{task.detail}</div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                                <div style={{ flex: 1, height: 5, borderRadius: 5, backgroundColor: subtle, overflow: 'hidden' }}>
                                  <div style={{ width: `${task.progress}%`, height: '100%', backgroundColor: greenVibrant }} />
                                </div>
                                <span style={{ fontSize: 10, fontWeight: 700, color: muted }}>{task.progress}%</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                                <span style={{ fontSize: 10, color: muted }}>{task.dueLabel}</span>
                                <button type="button" onClick={() => advanceWorkflow(task.id)} style={{ border: 'none', borderRadius: 8, padding: '4px 9px', fontSize: 10, fontWeight: 700, backgroundColor: mintSurface, color: '#1e7e25', cursor: 'pointer' }}>
                                  Move →
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {activeBoardTasks.map((task) => (
                      <div key={task.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 12, backgroundColor: subtle, border: `1px solid ${border}` }}>
                        <div><div style={{ fontSize: 13, fontWeight: 700 }}>{task.title}</div><div style={{ fontSize: 11, color: muted }}>{task.detail}</div></div>
                        <button type="button" onClick={() => advanceWorkflow(task.id)} style={{ border: 'none', borderRadius: 8, padding: '6px 10px', fontSize: 11, fontWeight: 700, backgroundColor: mintSurface, color: '#1e7e25', cursor: 'pointer' }}>{task.progress}% · Advance →</button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {section === 'marketplaces' && submenu === 'coverage' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Commodity &amp; District Coverage</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  {marketplaces.map((m) => (
                    <div key={m.id} style={{ padding: 14, borderRadius: 14, backgroundColor: subtle, border: `1px solid ${border}` }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: greenVibrant }}>{m.district} · PIN {m.pincode}</div>
                      <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: muted, marginTop: 6 }}>{m.commodities}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ================= 4. TRADER DESK SUBMENUS ================= */}
            {section === 'trader' && submenu === 'deals' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <div style={{ marginBottom: 14 }}>
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Trader Enquiry &amp; Deal Board</h2>
                  <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>
                    Workflow preview — physical trade execution connects once order services are enabled
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                  {([{ key: 'todo', label: 'New Enquiries', dot: '#94a3b8' }, { key: 'in_progress', label: 'Negotiating', dot: '#f59e0b' }, { key: 'done', label: 'Ready / Tracked', dot: greenVibrant }] as const).map((col) => {
                    const items = activeBoardTasks.filter((t) => t.stage === col.key);
                    return (
                      <div key={col.key} style={{ borderRadius: 14, backgroundColor: subtle, border: `1px solid ${border}`, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: col.dot }} />
                            {col.label}
                          </span>
                          <span style={{ color: muted }}>{items.length}</span>
                        </div>
                        {items.map((task) => (
                          <div key={task.id} style={{ backgroundColor: surface, borderRadius: 12, border: `1px solid ${border}`, padding: 12 }}>
                            <div style={{ fontSize: 13, fontWeight: 700 }}>{task.title}</div>
                            <div style={{ fontSize: 11, color: muted, marginTop: 4 }}>{task.detail}</div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                              <span style={{ fontSize: 10, color: muted }}>{task.meta}</span>
                              <button type="button" onClick={() => advanceWorkflow(task.id)} style={{ border: 'none', borderRadius: 8, padding: '4px 9px', fontSize: 10, fontWeight: 700, backgroundColor: mintSurface, color: '#1e7e25', cursor: 'pointer' }}>
                                Advance →
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {section === 'trader' && submenu === 'spreads' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700 }}>Verified Mandi Spreads</h2>
                {livePrices.length === 0 ? (
                  <div style={{ padding: 16, borderRadius: 12, backgroundColor: subtle, fontSize: 12, color: muted }}>
                    Start `pnpm dev:api` to load live verified APMC &amp; MAMCOS modal prices for spread comparison.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                    {livePrices.slice(0, 8).map((row) => (
                      <div key={row.id} style={{ padding: 14, borderRadius: 14, backgroundColor: subtle, border: `1px solid ${border}` }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: greenVibrant }}>{row.market}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 3 }}>{row.commodity} {row.variety ? `· ${row.variety}` : ''}</div>
                        <div style={{ fontSize: 20, fontWeight: 800, marginTop: 8 }}>{formatInr(row.modalPrice)}</div>
                        <div style={{ fontSize: 10, color: muted, marginTop: 3 }}>{row.priceDate}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {section === 'trader' && submenu === 'alerts' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700 }}>Trader Price Alert Rules</h2>
                <p style={{ margin: '0 0 12px', fontSize: 12, color: muted }}>
                  Alert delivery connects to verified AUTO-V1 observations without fabricated triggers.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    { label: 'Arecanut Rashi +3% daily movement (Thirthahalli)', active: true },
                    { label: 'Black Pepper arrival update (Sirsi APMC)', active: true },
                    { label: 'MAMCOS Shivamogga branch rate publication', active: false },
                  ].map((item) => (
                    <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderRadius: 12, backgroundColor: subtle, border: `1px solid ${border}`, fontSize: 12, fontWeight: 600 }}>
                      <span>{item.label}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: item.active ? greenVibrant : muted }}>
                        {item.active ? '● Armed' : '○ Standby'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ================= 5. USERS SUBMENUS ================= */}
            {section === 'users' && submenu === 'directory' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Directory ({filteredUsers.length})</h2>
                  <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | RoleId)} style={{ padding: '6px 10px', borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                    <option value="all">All Roles</option>
                    {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredUsers.map((u) => (
                    <div key={u.id} style={{ borderRadius: 14, border: `1px solid ${border}`, backgroundColor: subtle, padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: 14 }}>{u.name}</span>
                            <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 8, backgroundColor: u.plan === 'Pro' ? mintSurface : surface, color: u.plan === 'Pro' ? '#1e7e25' : muted, border: `1px solid ${border}` }}>
                              {u.plan}
                            </span>
                            <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 8, backgroundColor: u.kycStatus === 'Verified' ? '#e9f7e3' : '#fef3c7', color: u.kycStatus === 'Verified' ? '#1e7e25' : '#92400e' }}>
                              KYC {u.kycStatus}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>{u.phoneOrEmail} · {u.region} · {u.lastActive}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <select value={u.role} disabled={u.role === 'superadmin'} onChange={(e) => changeUserRole(u.id, e.target.value as RoleId)} style={{ padding: '5px 9px', borderRadius: 8, border: `1px solid ${border}`, backgroundColor: surface, color: ink, fontSize: 11, fontWeight: 700 }}>
                            {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                            ))}
                          </select>
                          <button type="button" disabled={u.role === 'superadmin'} onClick={() => toggleUserStatus(u.id)} style={{ border: 'none', borderRadius: 8, padding: '5px 9px', fontSize: 10, fontWeight: 700, backgroundColor: u.status === 'Active' ? '#e9f7e3' : '#fdecec', color: u.status === 'Active' ? '#1e7e25' : '#c62828', cursor: u.role === 'superadmin' ? 'default' : 'pointer' }}>
                            {u.status}
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                        {ALL_MODULES.map((mod) => {
                          const enabled = u.modules.includes(mod.id);
                          return (
                            <button key={mod.id} type="button" disabled={u.role === 'superadmin'} onClick={() => toggleUserModule(u.id, mod.id)} style={{ padding: '4px 9px', borderRadius: 14, border: `1px solid ${enabled ? greenVibrant : border}`, backgroundColor: enabled ? mintSurface : surface, color: enabled ? '#1e7e25' : muted, fontSize: 10, fontWeight: 700, cursor: u.role === 'superadmin' ? 'default' : 'pointer' }}>
                              {enabled ? '✓ ' : '+ '}{mod.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {section === 'users' && submenu === 'create' && (
              <form onSubmit={handleAddUser} style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Add User &amp; Assign RBAC Role</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  <input value={newUserName} onChange={(e) => setNewUserName(e.target.value)} placeholder="Full name or organization" style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                  <input value={newUserContact} onChange={(e) => setNewUserContact(e.target.value)} placeholder="Phone or email" style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                  <input value={newUserRegion} onChange={(e) => setNewUserRegion(e.target.value)} placeholder="District, State" style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                  <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as RoleId)} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                    {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </div>
                <div style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: mintSurface, fontSize: 11 }}>
                  <strong>Default modules for {ROLE_LABELS[newUserRole]}:</strong>{' '}
                  {DEFAULT_ROLE_MODULES[newUserRole].join(', ')}
                </div>
                <button type="submit" style={{ marginTop: 12, padding: '9px 16px', borderRadius: 10, border: 'none', backgroundColor: darkPill, color: darkPillInk, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  + Create User &amp; Apply Role Defaults
                </button>
              </form>
            )}

            {section === 'users' && submenu === 'distribution' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Role Breakdown</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                  {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => {
                    const count = users.filter((u) => u.role === r).length;
                    return (
                      <div key={r} style={{ padding: 14, borderRadius: 14, backgroundColor: subtle, border: `1px solid ${border}` }}>
                        <div style={{ fontSize: 11, color: muted, fontWeight: 600 }}>{ROLE_LABELS[r]}</div>
                        <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>{count}</div>
                        <div style={{ fontSize: 10, color: greenVibrant, marginTop: 4 }}>
                          {DEFAULT_ROLE_MODULES[r].length} default modules
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ================= 6. RBAC MATRIX SUBMENUS ================= */}
            {section === 'rbac' && submenu === 'modules' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Role × Module Entitlement Matrix</h2>
                <p style={{ margin: '0 0 12px', fontSize: 11, color: muted }}>Enforced centrally via <code>apps/web/src/lib/rbac.ts</code></p>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${border}`, textAlign: 'left', color: muted }}>
                        <th style={{ padding: '8px 6px' }}>MODULE</th>
                        {(Object.keys(ROLE_LABELS) as RoleId[]).map((role) => (
                          <th key={role} style={{ padding: '8px 6px' }}>{ROLE_LABELS[role]}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ALL_MODULES.map((mod) => (
                        <tr key={mod.id} style={{ borderBottom: `1px solid ${border}` }}>
                          <td style={{ padding: '9px 6px', fontWeight: 700 }}>{mod.label}</td>
                          {(Object.keys(ROLE_LABELS) as RoleId[]).map((role) => {
                            const allowed = DEFAULT_ROLE_MODULES[role].includes(mod.id);
                            return (
                              <td key={role} style={{ padding: '9px 6px' }}>
                                <span style={{ padding: '3px 7px', borderRadius: 7, fontSize: 9, fontWeight: 800, backgroundColor: allowed ? '#e9f7e3' : subtle, color: allowed ? '#1e7e25' : muted }}>
                                  {allowed ? 'ALLOW' : '—'}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {section === 'rbac' && submenu === 'actions' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Role × Action Permission Matrix</h2>
                <p style={{ margin: '0 0 12px', fontSize: 11, color: muted }}>Granular CRUD, approval, and export controls checked by <code>canPerform()</code></p>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${border}`, textAlign: 'left', color: muted }}>
                        <th style={{ padding: '8px 6px' }}>ROLE</th>
                        {ALL_ACTIONS.map((a) => (
                          <th key={a.id} style={{ padding: '8px 6px' }}>{a.label.toUpperCase()}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(Object.keys(ROLE_LABELS) as RoleId[]).map((role) => (
                        <tr key={role} style={{ borderBottom: `1px solid ${border}` }}>
                          <td style={{ padding: '9px 6px', fontWeight: 700 }}>{ROLE_LABELS[role]}</td>
                          {ALL_ACTIONS.map((action) => {
                            const ok = ROLE_ACTION_PERMISSIONS[role].includes(action.id);
                            return (
                              <td key={action.id} style={{ padding: '9px 6px' }}>
                                <span style={{ padding: '3px 7px', borderRadius: 7, fontSize: 9, fontWeight: 800, backgroundColor: ok ? mintSurface : subtle, color: ok ? '#1e7e25' : muted }}>
                                  {ok ? '✓' : '—'}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {section === 'rbac' && submenu === 'simulator' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <h2 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>RBAC Access Simulator</h2>
                <p style={{ margin: '0 0 14px', fontSize: 11, color: muted }}>
                  Test any Role + Module + Action combination live against <code>canPerform()</code>.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                  <select value={simRole} onChange={(e) => setSimRole(e.target.value as RoleId)} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                    {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                  <select value={simModule} onChange={(e) => setSimModule(e.target.value as ModuleId)} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                    {ALL_MODULES.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                  <select value={simAction} onChange={(e) => setSimAction(e.target.value as PermissionAction)} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }}>
                    {ALL_ACTIONS.map((a) => (
                      <option key={a.id} value={a.id}>{a.label}</option>
                    ))}
                  </select>
                </div>
                <div
                  style={{
                    marginTop: 14,
                    padding: 16,
                    borderRadius: 14,
                    backgroundColor: simAllowed ? '#e9f7e3' : '#fdecec',
                    color: simAllowed ? '#1e7e25' : '#c62828',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  {simAllowed ? '✓ ALLOWED' : '✕ DENIED'} — {ROLE_LABELS[simRole]} trying to{' '}
                  <strong>{simAction}</strong> on <strong>{simModule}</strong>
                </div>
              </section>
            )}

            {/* ================= 7. BLOG & SEO SUBMENUS ================= */}
            {section === 'blogs' && submenu === 'posts' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Advisory &amp; Blog Posts ({blogs.length})</h2>
                  <button type="button" onClick={() => setSubmenu('compose')} style={{ padding: '7px 12px', borderRadius: 10, border: 'none', backgroundColor: darkPill, color: darkPillInk, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                    + New Post
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {blogs.map((post) => (
                    <div key={post.id} style={{ padding: 14, borderRadius: 12, border: `1px solid ${border}`, backgroundColor: subtle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: greenVibrant }}>{post.category} · {post.updatedAt}</div>
                        <div style={{ fontWeight: 700, fontSize: 14, marginTop: 3 }}>{post.title}</div>
                        <div style={{ fontSize: 11, color: muted, marginTop: 3 }}>{post.metaDescription}</div>
                      </div>
                      <span style={{ padding: '4px 9px', borderRadius: 10, fontSize: 10, fontWeight: 700, backgroundColor: post.status === 'Published' ? '#e9f7e3' : '#fef3c7', color: post.status === 'Published' ? '#1e7e25' : '#92400e' }}>
                        {post.status}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {section === 'blogs' && submenu === 'compose' && (
              <form onSubmit={(e) => handleCreateBlog(e, true)} style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Compose Advisory &amp; SEO Metadata</h2>
                <input value={blogTitle} onChange={(e) => setBlogTitle(e.target.value)} placeholder="Headline..." style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input value={blogCategory} onChange={(e) => setBlogCategory(e.target.value)} placeholder="Category" style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                  <input value={blogMetaTitle} onChange={(e) => setBlogMetaTitle(e.target.value)} placeholder="SEO Meta Title (max 60)" maxLength={60} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                </div>
                <input value={blogMetaDesc} onChange={(e) => setBlogMetaDesc(e.target.value)} placeholder="SEO Meta Description (max 160)" maxLength={160} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                <input value={blogKeywords} onChange={(e) => setBlogKeywords(e.target.value)} placeholder="Keywords (comma separated)" style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                <textarea value={blogBody} onChange={(e) => setBlogBody(e.target.value)} placeholder="Article body..." rows={5} style={{ padding: 10, borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12 }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" style={{ padding: '10px 18px', borderRadius: 10, border: 'none', backgroundColor: darkPill, color: darkPillInk, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Publish Post</button>
                  <button type="button" onClick={(e) => handleCreateBlog(e, false)} style={{ padding: '10px 16px', borderRadius: 10, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>Save Draft</button>
                </div>
              </form>
            )}

            {/* ================= PAYMENTS & REPORTS MODULES ================= */}
            {section === 'payments' && (
              <PaymentsModulePanel
                submenu={submenu}
                activeRole={activeRole}
                activeModules={activeModules}
                users={users}
                payments={payments}
                onAddPayment={(rec) => setPayments((prev) => [rec, ...prev])}
                settlements={settlements}
                onToggleSettlement={(id) =>
                  setSettlements((prev) =>
                    prev.map((s) =>
                      s.id === id
                        ? { ...s, status: s.status === 'Approved' ? 'Pending Review' : 'Approved' }
                        : s,
                    ),
                  )
                }
                theme={{ surface, subtle, border, ink, muted, greenVibrant, mintSurface, darkPill, darkPillInk }}
              />
            )}

            {section === 'reports' && (
              <ReportsModulePanel
                submenu={submenu}
                activeRole={activeRole}
                activeModules={activeModules}
                users={users as unknown as Record<string, unknown>[]}
                marketplaces={marketplaces as unknown as Record<string, unknown>[]}
                livePrices={livePrices as unknown as Record<string, unknown>[]}
                payments={payments}
                theme={{ surface, subtle, border, ink, muted, greenVibrant, mintSurface, darkPill, darkPillInk }}
              />
            )}

            {/* ================= 8. SETTINGS — 4 DISTINCT SUBMENU VIEWS ================= */}
            {section === 'settings' && submenu === 'general' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Organization</div>
                    <div style={{ fontSize: 11, color: muted }}>Legal entity shown on platform footers &amp; exports</div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>AalgoLabs (OPC) PVT. LTD.</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Owner Email Address</div>
                    <div style={{ fontSize: 11, color: muted }}>Primary workspace &amp; alert contact</div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>owner@krushik.ai</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Primary Market Region</div>
                    <div style={{ fontSize: 11, color: muted }}>Default state &amp; currency for mandi comparisons</div>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>Karnataka, India · INR (₹)</div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Dedicated Workspace Routes</div>
                    <div style={{ fontSize: 11, color: muted }}>Direct scoped dashboards for each operator class</div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <Link href="/superadmin" style={{ fontSize: 12, fontWeight: 700, color: greenVibrant }}>/superadmin</Link>
                    <Link href="/marketplace-dashboard" style={{ fontSize: 12, fontWeight: 700, color: greenVibrant }}>/marketplace-dashboard</Link>
                    <Link href="/trader-dashboard" style={{ fontSize: 12, fontWeight: 700, color: greenVibrant }}>/trader-dashboard</Link>
                    <Link href="/login" style={{ fontSize: 12, fontWeight: 700, color: greenVibrant }}>/login</Link>
                  </div>
                </div>
              </section>
            )}

            {section === 'settings' && submenu === 'security' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>2-Step Verification</div>
                    <div style={{ fontSize: 11, color: muted }}>Require verification code for SuperAdmin &amp; Marketplace logins</div>
                  </div>
                  <ToggleSwitch checked={twoFactorEnabled} onChange={() => setTwoFactorEnabled((v) => !v)} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Session Timeout</div>
                    <div style={{ fontSize: 11, color: muted }}>Automatically lock idle admin consoles</div>
                  </div>
                  <select value={sessionTimeout} onChange={(e) => setSessionTimeout(e.target.value)} style={{ padding: '6px 10px', borderRadius: 8, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12, fontWeight: 600 }}>
                    <option value="30m">30 minutes</option>
                    <option value="2h">2 hours</option>
                    <option value="8h">8 hours</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>Active Browsers &amp; Devices</div>
                  {[
                    { device: 'Chrome · macOS Desktop', location: 'Bengaluru, India · Current session' },
                    { device: 'KRUSHIK Mobile Web Preview (:8083)', location: 'Localhost · Active' },
                  ].map((s) => (
                    <div key={s.device} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, backgroundColor: subtle, border: `1px solid ${border}`, marginBottom: 8, fontSize: 12 }}>
                      <strong>{s.device}</strong>
                      <span style={{ color: muted, fontSize: 11 }}>{s.location}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {section === 'settings' && submenu === 'notifications' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {[
                  { title: 'Verified Mandi Feed Updates', sub: 'Notify when new AUTO-V1 verified price rows arrive', checked: notifFeedAlerts, toggle: () => setNotifFeedAlerts((v) => !v) },
                  { title: 'Marketplace Hub Verification Requests', sub: 'Alert when a new APMC, MAMCOS, or FPO hub is submitted', checked: notifHubReviews, toggle: () => setNotifHubReviews((v) => !v) },
                  { title: 'RBAC Role & Permission Changes', sub: 'Audit alert whenever a user role or module entitlement changes', checked: notifRbacChanges, toggle: () => setNotifRbacChanges((v) => !v) },
                  { title: 'Local Ollama Engine Status', sub: 'Notify when local model runtime goes online or enters standby', checked: notifOllamaAlerts, toggle: () => setNotifOllamaAlerts((v) => !v) },
                ].map((row) => (
                  <div key={row.title} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottom: `1px solid ${border}`, gap: 12 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{row.title}</div>
                      <div style={{ fontSize: 11, color: muted }}>{row.sub}</div>
                    </div>
                    <ToggleSwitch checked={row.checked} onChange={row.toggle} />
                  </div>
                ))}
              </section>
            )}

            {section === 'settings' && submenu === 'rbac_policy' && (
              <section style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Strict AUTO-V1 Verification Gate</div>
                    <div style={{ fontSize: 11, color: muted }}>Block unverified price rows from Trader Desk and Mobile views</div>
                  </div>
                  <ToggleSwitch checked={autoV1Strict} onChange={() => setAutoV1Strict((v) => !v)} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>No Fabricated Operational Data Guard</div>
                    <div style={{ fontSize: 11, color: muted }}>Show honest standby states when local API or Ollama is offline</div>
                  </div>
                  <ToggleSwitch checked={noFakeDataGuard} onChange={() => setNoFakeDataGuard((v) => !v)} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 14, borderBottom: `1px solid ${border}`, gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>Default Role for New Signups</div>
                    <div style={{ fontSize: 11, color: muted }}>Least-privilege baseline applied on registration</div>
                  </div>
                  <select value={defaultNewRole} onChange={(e) => setDefaultNewRole(e.target.value as RoleId)} style={{ padding: '6px 10px', borderRadius: 8, border: `1px solid ${border}`, backgroundColor: subtle, color: ink, fontSize: 12, fontWeight: 600 }}>
                    {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontSize: 12, color: muted }}>
                    Inspect full Role × Module &amp; Role × Action tables or test access rules:
                  </div>
                  <button
                    type="button"
                    onClick={() => selectSection('rbac', 'simulator')}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 10,
                      border: 'none',
                      backgroundColor: darkPill,
                      color: darkPillInk,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Open Access Simulator →
                  </button>
                </div>
              </section>
            )}
          </main>

          {/* GOAGRI RIGHT INSIGHT RAIL */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: '16px 16px 14px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Platform Readiness</div>
              <SegmentedSemiGauge
                percent={readinessPct}
                label="Active RBAC Accounts"
                activeColor={greenVibrant}
                trackColor={dark ? '#253528' : '#e6ece3'}
              />
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8, fontSize: 10, color: muted }}>
                <span><span style={{ color: greenVibrant }}>●</span> Active</span>
                <span><span style={{ color: '#f59e0b' }}>●</span> Pending</span>
                <span><span style={{ color: '#94a3b8' }}>●</span> Standby</span>
              </div>
            </div>

            <div style={{ backgroundColor: surface, border: `1px solid ${border}`, borderRadius: 18, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ padding: '4px 10px', borderRadius: 12, backgroundColor: greenVibrant, color: '#ffffff', fontSize: 10, fontWeight: 700 }}>
                  AI Insight
                </span>
                <button
                  type="button"
                  onClick={() => selectSection('agents', 'console')}
                  style={{ border: 'none', background: 'transparent', color: muted, fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                >
                  Open Agents ↗
                </button>
              </div>
              <div style={{ backgroundColor: yellowInsightBg, color: yellowInsightInk, borderRadius: 12, padding: 12, fontSize: 11, lineHeight: 1.5, fontWeight: 500 }}>
                Active role <strong>{ROLE_LABELS[activeRole]}</strong> has{' '}
                <strong>{agents.filter((a) => a.enabled).length}</strong> AI agents active across{' '}
                <strong>{activeModules.length}</strong> permitted modules.
              </div>
            </div>

            <div style={{ borderRadius: 18, padding: 16, backgroundColor: greenVibrant, color: '#ffffff' }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Operations Status</div>
              <div style={{ fontSize: 11, opacity: 0.88, marginTop: 2, marginBottom: 12 }}>
                Live provenance &amp; RBAC guardrails
              </div>
              {[
                { title: 'AUTO-V1 Verification', sub: 'Active on mandi records', ok: autoV1Strict },
                { title: 'No Fabricated Data', sub: 'Standby when API offline', ok: noFakeDataGuard },
                { title: 'Local Ollama Engine', sub: ollamaStatus.connected ? 'Connected on 11434' : 'Standby mode', ok: ollamaStatus.connected },
              ].map((item) => (
                <div
                  key={item.title}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '9px 11px',
                    borderRadius: 12,
                    backgroundColor: 'rgba(255,255,255,0.16)',
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>{item.title}</div>
                    <div style={{ fontSize: 10, opacity: 0.85 }}>{item.sub}</div>
                  </div>
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: item.ok ? '#ffffff' : 'rgba(0,0,0,0.22)',
                      color: item.ok ? greenVibrant : '#ffffff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {item.ok ? '✓' : '•'}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ borderRadius: 18, padding: 16, backgroundColor: mintSurface, border: `1px solid ${border}` }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Activity Overview</div>
              <div style={{ fontSize: 10, color: muted, marginTop: 2, marginBottom: 10 }}>
                Scheduled verification &amp; sync windows
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4, marginBottom: 12 }}>
                {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((day) => {
                  const active = activeDay === day;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setActiveDay(day)}
                      style={{
                        flex: 1,
                        border: 'none',
                        outline: 'none',
                        borderRadius: 10,
                        padding: '5px 2px',
                        fontSize: 9,
                        fontWeight: 700,
                        cursor: 'pointer',
                        backgroundColor: active ? greenVibrant : 'transparent',
                        color: active ? '#ffffff' : muted,
                      }}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { title: 'APMC Price Verification', time: '09:00 – 10:00' },
                  { title: 'MAMCOS Branch Sync', time: '14:00 – 15:00' },
                ].map((slot) => (
                  <div
                    key={slot.title}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '9px 11px',
                      borderRadius: 12,
                      backgroundColor: surface,
                      border: `1px solid ${border}`,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700 }}>{slot.title}</div>
                      <div style={{ fontSize: 10, color: muted }}>{slot.time}</div>
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 700, color: muted, padding: '3px 8px', borderRadius: 8, border: `1px solid ${border}` }}>
                      {activeDay}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>

        <footer style={{ marginTop: 'auto', padding: '14px 24px', borderTop: `1px solid ${border}`, fontSize: 11, color: muted, textAlign: 'center', fontWeight: 600 }}>
          © 2026 AalgoLabs (OPC) PVT. LTD. All rights reserved.
        </footer>
      </div>

      {/* Slide-Over Notifications Drawer */}
      {notificationsOpen ? (
        <div
          role="dialog"
          aria-label="Notifications"
          style={{
            position: 'fixed',
            top: 14,
            right: 14,
            bottom: 14,
            width: 356,
            maxWidth: '92vw',
            backgroundColor: surface,
            border: `1px solid ${border}`,
            borderRadius: 20,
            boxShadow: '0 20px 50px rgba(0,0,0,0.16)',
            zIndex: 60,
            display: 'flex',
            flexDirection: 'column',
            padding: 18,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Notifications</span>
              <span style={{ fontSize: 11, fontWeight: 700, backgroundColor: subtle, border: `1px solid ${border}`, borderRadius: 10, padding: '1px 7px', color: muted }}>
                {notifications.length}
              </span>
            </div>
            <button type="button" onClick={() => setNotificationsOpen(false)} style={{ border: 'none', background: 'transparent', color: muted, fontSize: 16, cursor: 'pointer' }}>
              ✕
            </button>
          </div>
          <div style={{ display: 'flex', gap: 14, borderBottom: `1px solid ${border}`, paddingBottom: 8, marginBottom: 14 }}>
            {(['general', 'alerts', 'tasks'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setNotifTab(tab)}
                style={{
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  padding: '2px 0 6px',
                  fontSize: 12,
                  fontWeight: notifTab === tab ? 700 : 500,
                  color: notifTab === tab ? ink : muted,
                  borderBottom: notifTab === tab ? `2px solid ${greenVibrant}` : '2px solid transparent',
                  cursor: 'pointer',
                  textTransform: 'capitalize',
                }}
              >
                {tab}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
            {notifications.map((n) => (
              <div key={n.id} style={{ display: 'flex', gap: 10, paddingBottom: 12, borderBottom: `1px solid ${border}` }}>
                <div style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: n.avatarBg, color: '#ffffff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {n.initials}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, lineHeight: 1.4 }}>
                    <strong>{n.actor}</strong> {n.action}
                  </div>
                  <div style={{ fontSize: 10, color: muted, marginTop: 3 }}>{n.time}</div>
                  {n.fileChip ? (
                    <div style={{ marginTop: 7, padding: '6px 10px', borderRadius: 10, backgroundColor: subtle, border: `1px solid ${border}`, fontSize: 11, fontWeight: 600, color: ink }}>
                      {n.fileChip}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <style jsx>{`
        @media (max-width: 1080px) {
          .ka-main-grid {
            grid-template-columns: 1fr !important;
          }
        }
        @media (max-width: 780px) {
          .ka-split-grid {
            grid-template-columns: 1fr !important;
          }
          .ka-sidebar {
            width: 60px !important;
          }
        }
      `}</style>
    </div>
  );
}
