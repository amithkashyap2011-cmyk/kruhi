import type { Metadata } from 'next';
import { SuperAdminDashboardClient } from '../superadmin/SuperAdminDashboardClient';

export const metadata: Metadata = {
  title: 'Trader Desk Dashboard | KRUSHIK AI',
  description:
    'RBAC-scoped Trader dashboard for verified mandi price comparisons, trend arrows, and enquiry workflows.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function TraderDashboardPage() {
  return (
    <SuperAdminDashboardClient
      initialWorkspace="trader"
      lockedWorkspace
    />
  );
}
