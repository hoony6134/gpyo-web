import { createFileRoute } from '@tanstack/react-router';

import { LegalPage } from '@/features/legal';

export const Route = createFileRoute('/terms')({
  component: () => <LegalPage doc="terms" />,
});
