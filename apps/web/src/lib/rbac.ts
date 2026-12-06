export type RoleId =
  | 'superadmin'
  | 'admin'
  | 'marketplace_manager'
  | 'trader'
  | 'fpo'
  | 'agronomist'
  | 'farmer';

export type ModuleId =
  | 'mandis'
  | 'marketplace'
  | 'trade'
  | 'forecasts'
  | 'ai_assistant'
  | 'farm_management'
  | 'blog_cms'
  | 'payments'
  | 'reports'
  | 'analytics';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'approve'
  | 'delete'
  | 'export';

export type WorkspaceMode = 'superadmin' | 'marketplace' | 'trader';

export type ModuleDefinition = {
  id: ModuleId;
  label: string;
  description: string;
  category: 'Core' | 'Commerce' | 'Intelligence' | 'Operations';
};

export const ALL_MODULES: ModuleDefinition[] = [
  {
    id: 'mandis',
    label: 'Mandis & Prices',
    description: 'Verified APMC & cooperative daily mandi price feeds',
    category: 'Core',
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    description: 'Seeds, fertilizers, farm machinery & mandi hub listings',
    category: 'Commerce',
  },
  {
    id: 'trade',
    label: 'Trade & Buyers',
    description: 'Direct produce offers, enquiries & buyer discovery',
    category: 'Commerce',
  },
  {
    id: 'forecasts',
    label: 'Price Forecasts',
    description: '7, 14 & 30-day price outlook & model backtest context',
    category: 'Intelligence',
  },
  {
    id: 'ai_assistant',
    label: 'AI Assistant',
    description: 'Multilingual farmer & market assistant powered by Ollama',
    category: 'Intelligence',
  },
  {
    id: 'farm_management',
    label: 'Farm Management',
    description: 'Plot records, harvest logs & input tracking',
    category: 'Operations',
  },
  {
    id: 'blog_cms',
    label: 'Blog & Advisories',
    description: 'Publish SEO crop advisories & market news',
    category: 'Operations',
  },
  {
    id: 'payments',
    label: 'Payments & Billing',
    description: 'Subscriptions, wallet ledger & marketplace settlement approvals',
    category: 'Commerce',
  },
  {
    id: 'reports',
    label: 'Reports & Exports',
    description: 'CSV/JSON exports, compliance audits & scheduled reports',
    category: 'Operations',
  },
  {
    id: 'analytics',
    label: 'Owner Analytics',
    description: 'Platform-wide monitoring, RBAC & audit controls',
    category: 'Operations',
  },
];

export const ALL_ACTIONS: { id: PermissionAction; label: string }[] = [
  { id: 'view', label: 'View' },
  { id: 'create', label: 'Create' },
  { id: 'edit', label: 'Edit' },
  { id: 'approve', label: 'Approve' },
  { id: 'delete', label: 'Delete' },
  { id: 'export', label: 'Export' },
];

export const ROLE_LABELS: Record<RoleId, string> = {
  superadmin: 'SuperAdmin (Owner)',
  admin: 'Admin',
  marketplace_manager: 'Marketplace Manager',
  trader: 'Trader / Buyer',
  fpo: 'FPO Manager',
  agronomist: 'Agronomist',
  farmer: 'Farmer',
};

export const DEFAULT_ROLE_MODULES: Record<RoleId, ModuleId[]> = {
  superadmin: [
    'mandis',
    'marketplace',
    'trade',
    'forecasts',
    'ai_assistant',
    'farm_management',
    'blog_cms',
    'payments',
    'reports',
    'analytics',
  ],
  admin: ['mandis', 'marketplace', 'trade', 'forecasts', 'blog_cms', 'payments', 'reports', 'analytics'],
  marketplace_manager: ['mandis', 'marketplace', 'trade', 'payments', 'reports', 'analytics'],
  trader: ['mandis', 'marketplace', 'trade', 'forecasts', 'ai_assistant', 'payments', 'reports'],
  fpo: ['mandis', 'marketplace', 'trade', 'forecasts', 'farm_management', 'reports'],
  agronomist: ['mandis', 'ai_assistant', 'farm_management', 'blog_cms'],
  farmer: ['mandis', 'marketplace', 'ai_assistant', 'farm_management'],
};

export const ROLE_ACTION_PERMISSIONS: Record<RoleId, PermissionAction[]> = {
  superadmin: ['view', 'create', 'edit', 'approve', 'delete', 'export'],
  admin: ['view', 'create', 'edit', 'approve', 'export'],
  marketplace_manager: ['view', 'create', 'edit', 'approve', 'export'],
  trader: ['view', 'create', 'edit', 'export'],
  fpo: ['view', 'create', 'edit', 'export'],
  agronomist: ['view', 'create', 'edit'],
  farmer: ['view', 'create'],
};

export function hasModuleAccess(
  role: RoleId,
  allocatedModules: ModuleId[],
  moduleId: ModuleId,
): boolean {
  if (role === 'superadmin') return true;
  return allocatedModules.includes(moduleId);
}

export function canPerform(
  role: RoleId,
  allocatedModules: ModuleId[],
  moduleId: ModuleId,
  action: PermissionAction,
): boolean {
  if (role === 'superadmin') return true;
  if (!hasModuleAccess(role, allocatedModules, moduleId)) return false;
  return ROLE_ACTION_PERMISSIONS[role].includes(action);
}
