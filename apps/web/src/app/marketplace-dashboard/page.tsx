import type { Metadata } from 'next';
import { SuperAdminDashboardClient } from '../superadmin/SuperAdminDashboardClient';

export const metadata: Metadata = {
  title: 'Marketplace Operations Dashboard | KRUSHIK AI',
  description:
    'RBAC-scoped Marketplace Manager dashboard for hub onboarding, verification Kanban, and regional listing governance.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function MarketplaceDashboardPage() {
  return (
    <SuperAdminDashboardClient
      initialWorkspace="marketplace"
      lockedWorkspace
    />
  );
}
