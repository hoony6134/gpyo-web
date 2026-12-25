import { createFileRoute } from '@tanstack/react-router';

import { ApprovalsPage } from '@/features/admin';

export const Route = createFileRoute('/admin/approvals')({
  component: ApprovalsPage,
});
