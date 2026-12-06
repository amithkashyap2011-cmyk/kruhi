import type { Metadata } from 'next';
import { SuperAdminDashboardClient } from './superadmin/SuperAdminDashboardClient';

export const metadata: Metadata = {
  title: 'KRUSHIK AI | SuperAdmin, Marketplace & Trader Workspace',
  description:
    'RBAC-enforced KRUSHIK AI workspace for SuperAdmin, Marketplace Managers, and Traders with verified mandi price intelligence and local Ollama AI.',
};

export default function HomePage() {
  return <SuperAdminDashboardClient initialWorkspace="superadmin" />;
}
