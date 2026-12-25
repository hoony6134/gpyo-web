import { createFileRoute } from '@tanstack/react-router';

import { AccessPage } from '@/features/admin';

export const Route = createFileRoute('/admin/access')({
  component: AccessPage,
});
