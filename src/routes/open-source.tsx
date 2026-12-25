import { createFileRoute } from '@tanstack/react-router';

import { LegalPage } from '@/features/legal';

export const Route = createFileRoute('/open-source')({
  component: () => <LegalPage doc="open-source" />,
});
