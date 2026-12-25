import { createFileRoute } from '@tanstack/react-router';

import { LegalPage } from '@/features/legal';

export const Route = createFileRoute('/privacy')({
  component: () => <LegalPage doc="privacy" />,
});
