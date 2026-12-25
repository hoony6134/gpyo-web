import { createFileRoute } from '@tanstack/react-router';

import { ApprovalReviewPage } from '@/features/admin';

export const Route = createFileRoute('/admin/approvals')({
  component: ApprovalReviewPage,
});
