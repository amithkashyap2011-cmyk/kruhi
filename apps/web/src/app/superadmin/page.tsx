import type { Metadata } from 'next';
import { SuperAdminDashboardClient } from './SuperAdminDashboardClient';

export const metadata: Metadata = {
  title: 'SuperAdmin Owner Console',
  description:
    'KRUSHIK AI Owner Dashboard for RBAC user management, module allocation, blog publishing, marketplace onboarding, and local Ollama AI.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function SuperAdminPage() {
  return <SuperAdminDashboardClient />;
}
