import { createFileRoute } from '@tanstack/react-router';

import { DashboardPage } from '@/features/admin';

export const Route = createFileRoute('/admin/')({
  component: () => <DashboardPage version={__APP_VERSION__} />,
});
