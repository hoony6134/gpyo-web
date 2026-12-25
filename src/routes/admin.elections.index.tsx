import { createFileRoute } from '@tanstack/react-router';

import { ElectionsPage } from '@/features/admin';

export const Route = createFileRoute('/admin/elections/')({
  component: ElectionsPage,
});
